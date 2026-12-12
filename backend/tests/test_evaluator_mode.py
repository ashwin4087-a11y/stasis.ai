import asyncio
from datetime import datetime, timezone
import json
from pathlib import Path
import threading
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
import httpx
import pytest
from pydantic import ValidationError

from app.api.v1.routes import copilot as copilot_route
from app.core.config import Settings
from app.core.database import get_db
from app.core.evaluator import (
    EVALUATOR_CSP,
    SESSION_COOKIE_NAME,
    create_session_token,
    extract_client_ip,
    hash_evaluator_password,
    verify_session_token,
)
from app.main import create_app
from app.schemas.capabilities import CopilotResponse
from app.services import copilot as copilot_service
from app.services.llm_service import LLMGeneration
from app.services.retrieval import RetrievedPassage

VALID_PASSWORD = "eval-pass-20plus-chars-strong"
VALID_SECRET = "evaluator-session-secret-minimum-32-chars"
DEMO_DB_URL = "sqlite:///:memory:"


def _evaluator_settings(**overrides) -> Settings:
    params = {
        "_env_file": None,
        "ENVIRONMENT": "production",
        "STASIS_EVALUATOR_MODE": True,
        "STASIS_EVALUATOR_PASSWORD": VALID_PASSWORD,
        "STASIS_EVALUATOR_SESSION_SECRET": VALID_SECRET,
        "STASIS_EVALUATOR_DATABASE_URL": DEMO_DB_URL,
        "STASIS_EVALUATOR_COOKIE_SECURE": False,
        "SENTENCE_TRANSFORMER_MODEL_NAME": "sentence-transformers/all-MiniLM-L6-v2",
        "CROSS_ENCODER_MODEL_NAME": "cross-encoder/ms-marco-MiniLM-L-6-v2",
    }
    params.update(overrides)
    return Settings(**params)


def test_evaluator_startup_validation_rejects_weak_secrets_and_shared_db() -> None:
    # Password shorter than 20 chars is rejected.
    with pytest.raises(ValidationError, match="20 characters"):
        _evaluator_settings(STASIS_EVALUATOR_PASSWORD="19-characters-pass!")

    # Session secret shorter than 32 chars is rejected.
    with pytest.raises(ValidationError, match="32 characters"):
        _evaluator_settings(STASIS_EVALUATOR_SESSION_SECRET="too-short-secret")

    # Missing demo database URL is rejected.
    with pytest.raises(ValidationError, match="STASIS_EVALUATOR_DATABASE_URL"):
        _evaluator_settings(STASIS_EVALUATOR_DATABASE_URL="")

    # Sharing the dev DATABASE_URL database is rejected.
    with pytest.raises(ValidationError, match="separate demo database"):
        _evaluator_settings(
            DATABASE_URL="postgresql://user:pass@localhost:5432/stasis_shared",
            STASIS_EVALUATOR_DATABASE_URL="postgresql+psycopg://ro:pass@localhost:5432/stasis_shared",
        )

    # Non-loopback host binding is rejected.
    with pytest.raises(ValidationError, match="loopback"):
        _evaluator_settings(STASIS_EVALUATOR_HOST="0.0.0.0")

    # Active database URL resolves strictly to STASIS_EVALUATOR_DATABASE_URL.
    cfg = _evaluator_settings(
        DATABASE_URL="postgresql://dev:pw@localhost:5432/stasis_dev",
        STASIS_EVALUATOR_DATABASE_URL="postgresql://ro:pw@localhost:5432/stasis_demo",
    )
    assert cfg.get_active_database_url().endswith("/stasis_demo")

    # Scrypt password hash mode also validates cleanly without plaintext password.
    pw_hash = hash_evaluator_password(VALID_PASSWORD)
    hashed_cfg = _evaluator_settings(
        STASIS_EVALUATOR_PASSWORD="",
        STASIS_EVALUATOR_PASSWORD_HASH=pw_hash,
    )
    assert hashed_cfg.STASIS_EVALUATOR_MODE is True


def test_route_inventory_is_allowlisted_or_requires_session() -> None:
    app = create_app(_evaluator_settings())
    client = TestClient(app)

    allowlisted_public = {
        ("GET", "/"),
        ("GET", "/login"),
        ("GET", "/assets/{asset_path:path}"),
        ("GET", "/src/assets/{asset_path:path}"),
        ("GET", "/health"),
        ("GET", "/api/v1/health"),
        ("POST", "/api/auth/login"),
        ("POST", "/api/auth/logout"),
    }

    for route in app.routes:
        if not isinstance(route, APIRoute):
            continue
        for method in sorted(m for m in route.methods if m != "HEAD"):
            if (method, route.path) in allowlisted_public:
                continue
            test_path = route.path.replace("{document_id}", "doc-1").replace("{job_id}", "job-1")
            resp = client.request(
                method,
                test_path,
                headers={"X-Requested-With": "STASIS"},
            )
            assert resp.status_code == 401, (
                f"Unallowlisted route {method} {route.path} returned {resp.status_code} instead of 401"
            )

    # Docs routes remain completely disabled in evaluator mode.
    for doc_path in ("/docs", "/redoc", "/api/v1/openapi.json"):
        assert client.get(doc_path).status_code in {401, 404}

    # Health endpoints return only {"status": "ok"} and robots.txt disallows everything.
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/api/v1/health").json() == {"status": "ok"}
    robots = client.get("/robots.txt")
    assert robots.status_code == 200
    assert "Disallow: /" in robots.text


def test_evaluator_login_rate_limits_lockout_and_client_ip_spoofing(caplog) -> None:
    now = [1000.0]
    cfg = _evaluator_settings(
        STASIS_EVALUATOR_LOGIN_MAX_ATTEMPTS_PER_IP=2,
        STASIS_EVALUATOR_LOGIN_WINDOW_SECONDS=60,
        STASIS_EVALUATOR_LOGIN_GLOBAL_FAILURE_LIMIT=4,
        STASIS_EVALUATOR_LOGIN_LOCKOUT_SECONDS=120,
    )
    app = create_app(cfg)
    from app.core.evaluator import EvaluatorRuntimeState

    app.state.evaluator = EvaluatorRuntimeState.from_settings(cfg, clock=lambda: now[0])
    client = TestClient(app)

    # Client IP ignores X-Forwarded-For unless direct peer is loopback.
    spoof_req = SimpleNamespace(
        client=SimpleNamespace(host="198.51.100.10"),
        headers={"X-Forwarded-For": "203.0.113.5"},
    )
    assert extract_client_ip(spoof_req, 1) == "198.51.100.10"
    loopback_req = SimpleNamespace(
        client=SimpleNamespace(host="127.0.0.1"),
        headers={"X-Forwarded-For": "203.0.113.5, 198.51.100.9"},
    )
    assert extract_client_ip(loopback_req, 1) == "198.51.100.9"
    assert extract_client_ip(loopback_req, 2) == "203.0.113.5"

    # Generic identical error for wrong password, missing password, malformed JSON, and extra keys.
    caplog.clear()
    with caplog.at_level("INFO"):
        r_wrong = client.post("/api/auth/login", json={"password": "wrong"})
        r_missing = client.post("/api/auth/login", json={})
        for r in (r_wrong, r_missing):
            assert r.status_code == 401
            assert r.json() == {"detail": "Invalid credentials"}

        # 3rd attempt from same IP hits per-IP rate limit (max=2).
        r_limited = client.post("/api/auth/login", json={"password": VALID_PASSWORD})
        assert r_limited.status_code == 429

        # Window recovery clears per-IP rate limit.
        now[0] += 61.0
        r_bad_json = client.post(
            "/api/auth/login",
            content=b"{not-json",
            headers={"Content-Type": "application/json"},
        )
        r_extra = client.post(
            "/api/auth/login",
            json={"password": VALID_PASSWORD, "extra": "ignored"},
        )
        assert r_bad_json.status_code == 401
        assert r_extra.status_code == 401
        assert r_bad_json.json() == {"detail": "Invalid credentials"}
        assert r_extra.json() == {"detail": "Invalid credentials"}

        # Global failure limit (4) locks out login globally until lockout expires.
        r_locked = client.post("/api/auth/login", json={"password": VALID_PASSWORD})
        assert r_locked.status_code == 429

        now[0] += 121.0
        r_ok = client.post("/api/auth/login", json={"password": VALID_PASSWORD})
        assert r_ok.status_code == 200
        assert r_ok.json() == {"role": "evaluator"}

    assert VALID_PASSWORD not in caplog.text
    assert VALID_SECRET not in caplog.text
    assert "ip_failures=" in caplog.text
    assert "total_successes=1" in caplog.text


def test_cookie_flags_expiry_rotation_csrf_and_evaluator_authorization() -> None:
    cfg = _evaluator_settings(
        STASIS_EVALUATOR_COOKIE_SECURE=True,
        STASIS_EVALUATOR_COOKIE_SAMESITE="strict",
        STASIS_EVALUATOR_SESSION_TTL_SECONDS=120,
        STASIS_EVALUATOR_IDLE_TIMEOUT_SECONDS=30,
    )
    app = create_app(cfg)
    client = TestClient(app, base_url="https://testserver")

    login_resp = client.post("/api/auth/login", json={"password": VALID_PASSWORD})
    assert login_resp.status_code == 200
    set_cookie = login_resp.headers["set-cookie"]
    assert "HttpOnly" in set_cookie
    assert "Secure" in set_cookie
    assert "SameSite=strict" in set_cookie
    assert "Path=/" in set_cookie

    # Verify session role call and read-only enforcement.
    assert client.get("/api/auth/session").json() == {"role": "evaluator"}

    # Missing CSRF proof on state-changing request is blocked.
    csrf_blocked = client.post(
        "/api/v1/documents/compare",
        content=b"plain-body",
        headers={"Content-Type": "text/plain"},
    )
    assert csrf_blocked.status_code == 403

    # Every blocked write, delete, admin, stub, and raw LLM route returns 403 for evaluator.
    blocked_calls = [
        ("POST", "/api/v1/documents/upload", {"files": {"file": ("a.pdf", b"%PDF-1.7", "application/pdf")}}),
        ("DELETE", "/api/v1/documents/doc-1", {}),
        ("GET", "/api/v1/documents/storage/reconciliation", {}),
        ("POST", "/api/v1/copilot/generate", {"json": {"prompt": "hello"}}),
        ("POST", "/api/v1/claims/extract", {"json": {}}),
        ("POST", "/api/v1/findings/compare", {"json": {}}),
        ("POST", "/api/v1/policy-audit/", {"json": {}}),
        ("POST", "/api/v1/agent-workflow/", {"json": {"researchObjective": "test"}}),
        ("GET", "/api/v1/claims/", {}),
        ("GET", "/api/v1/findings/", {}),
        ("POST", "/api/v1/analysis/jobs", {}),
        ("GET", "/api/v1/analysis/jobs/1", {}),
    ]
    for method, path, kwargs in blocked_calls:
        headers = {"X-Requested-With": "STASIS"}
        resp = client.request(method, path, headers=headers, **kwargs)
        assert resp.status_code == 403, f"Expected 403 for {method} {path}, got {resp.status_code}"

    # Allowed read endpoints work cleanly.
    doc_stub = SimpleNamespace(
        id="doc-1",
        title="attention-is-all-you-need",
        original_filename="attention-is-all-you-need.pdf",
        sha256_checksum="abc123",
        page_count=15,
        domain="academic",
        jurisdiction="Academic ML",
        publication_date=None,
        commencement_date=None,
        effective_from=None,
        effective_until=None,
        created_at=datetime(2026, 12, 1, tzinfo=timezone.utc),
        storage_path="doc.pdf",
    )

    class FakeQuery:
        def filter(self, *_args):
            return self

        def order_by(self, *_args):
            return self

        def all(self):
            return [doc_stub]

    class FakeDB:
        def query(self, *_args):
            return FakeQuery()

    app.dependency_overrides[get_db] = lambda: FakeDB()
    try:
        docs_resp = client.get("/api/v1/documents/")
        assert docs_resp.status_code == 200
        assert docs_resp.json()["items"][0]["id"] == "doc-1"
    finally:
        app.dependency_overrides.clear()

    # Tampered cookie is rejected with 401.
    raw_cookie = login_resp.cookies[SESSION_COOKIE_NAME]
    tampered = raw_cookie[:-1] + ("A" if raw_cookie[-1] != "A" else "B")
    assert verify_session_token(tampered, cfg) is None

    # Expired idle timeout or absolute expiry is rejected.
    token = create_session_token(cfg, now=1000)
    assert verify_session_token(token, cfg, now=1010) is not None
    assert verify_session_token(token, cfg, now=1030) is None
    assert verify_session_token(token, cfg, now=1120) is None

    # Rotating SESSION_SECRET immediately invalidates active sessions.
    rotated_cfg = _evaluator_settings(
        STASIS_EVALUATOR_SESSION_SECRET="rotated-session-secret-more-than-32-chars"
    )
    assert verify_session_token(raw_cookie, rotated_cfg) is None
    rotated_client = TestClient(create_app(rotated_cfg), base_url="https://testserver")
    assert (
        rotated_client.get(
            "/api/v1/documents/", cookies={SESSION_COOKIE_NAME: raw_cookie}
        ).status_code
        == 401
    )

    # Logout clears cookie and blocks subsequent authenticated access.
    logout_resp = client.post("/api/auth/logout", json={})
    assert logout_resp.status_code == 200
    assert client.get("/api/auth/session").status_code == 401


def test_evaluator_copilot_concurrency_cap_and_timeout(monkeypatch) -> None:
    cfg = _evaluator_settings(
        STASIS_EVALUATOR_COPILOT_CONCURRENCY=1,
        STASIS_EVALUATOR_COPILOT_TIMEOUT_SECONDS=0.05,
        STASIS_EVALUATOR_COPILOT_MAX_QUERY_CHARS=100,
    )
    app = create_app(cfg)
    app.dependency_overrides[get_db] = lambda: None
    app.dependency_overrides[copilot_route.get_ollama_service] = lambda: Mock()

    token = create_session_token(cfg)
    cookies = {SESSION_COOKIE_NAME: token}
    headers = {"X-Requested-With": "STASIS"}

    async def _run() -> None:
        gate = asyncio.Event()

        async def slow_copilot(*_args, **_kwargs):
            await gate.wait()
            return CopilotResponse(
                assumed_date_used="2026-12-07",
                abstention_triggered=True,
                direct_statutory_summary="No answer",
                contextual_inference="",
                citations=[],
                verification_notice="Abstained",
            )

        monkeypatch.setattr(copilot_route, "answer_copilot", slow_copilot)

        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://127.0.0.1:8001",
        ) as async_client:
            # Exceeding evaluator max query length fails cleanly.
            too_long = await async_client.post(
                "/api/v1/copilot/",
                json={"query": "x" * 101},
                cookies=cookies,
                headers=headers,
            )
            assert too_long.status_code == 422

            # Trigger timeout when answer_copilot exceeds configured timeout.
            timed_out = await async_client.post(
                "/api/v1/copilot/",
                json={"query": "What is scaled dot-product attention?"},
                cookies=cookies,
                headers=headers,
            )
            assert timed_out.status_code == 504

            # Verify concurrency cap returns 503 while a request holds the single slot.
            cfg.STASIS_EVALUATOR_COPILOT_TIMEOUT_SECONDS = 5.0
            first_task = asyncio.create_task(
                async_client.post(
                    "/api/v1/copilot/",
                    json={"query": "What is scaled dot-product attention?"},
                    cookies=cookies,
                    headers=headers,
                )
            )
            await asyncio.sleep(0.05)
            second = await async_client.post(
                "/api/v1/copilot/",
                json={"query": "Second concurrent query"},
                cookies=cookies,
                headers=headers,
            )
            assert second.status_code == 503
            assert "busy" in second.json()["detail"].lower()

            gate.set()
            first = await first_task
            assert first.status_code == 200
            assert first.json()["abstentionTriggered"] is True

    try:
        asyncio.run(_run())
    finally:
        app.dependency_overrides.clear()


def test_evaluator_csp_headers_and_static_dist_serving(tmp_path: Path) -> None:
    dist_dir = tmp_path / "dist"
    (dist_dir / "assets").mkdir(parents=True)
    (dist_dir / "index.html").write_text("<html><body>STASIS</body></html>", encoding="utf-8")
    (dist_dir / "assets" / "app.js").write_text("console.log('ok');", encoding="utf-8")

    app = create_app(_evaluator_settings(STASIS_EVALUATOR_DIST_DIR=str(dist_dir)))
    client = TestClient(app)

    home = client.get("/")
    assert home.status_code == 200
    assert home.headers["content-security-policy"] == EVALUATOR_CSP
    assert home.headers["x-content-type-options"] == "nosniff"
    assert home.headers["x-frame-options"] == "DENY"
    assert home.headers["referrer-policy"] == "no-referrer"
    assert "noindex" in home.headers["x-robots-tag"]
    assert VALID_PASSWORD not in home.text
    assert VALID_SECRET not in home.text

    asset = client.get("/assets/app.js")
    assert asset.status_code == 200
    assert "console.log" in asset.text

    # Path traversal outside dist/assets fails closed.
    traversal = client.get("/assets/../../secret.txt")
    assert traversal.status_code in {401, 404}


def test_evaluator_session_responds_while_slow_copilot_runs(monkeypatch) -> None:
    cfg = _evaluator_settings(
        STASIS_EVALUATOR_COPILOT_CONCURRENCY=1,
        STASIS_EVALUATOR_COPILOT_TIMEOUT_SECONDS=5.0,
    )
    app = create_app(cfg)
    app.dependency_overrides[get_db] = lambda: None

    passage = RetrievedPassage(
        document_id="doc-1",
        document_title="attention-is-all-you-need",
        jurisdiction="Academic ML",
        page_number=5,
        section_reference="Section 3.2.2",
        content=(
            "Multi-head attention allows the model to jointly attend to information "
            "from different representation subspaces."
        ),
        source_page_text=(
            "Multi-head attention allows the model to jointly attend to information "
            "from different representation subspaces."
        ),
        relevance_score=0.95,
        publication_date=None,
        commencement_date=None,
        effective_from=None,
        effective_until=None,
        domain="academic",
    )

    search_entered = threading.Event()
    release_search = threading.Event()

    def blocking_search_hybrid(*_args, **_kwargs):
        search_entered.set()
        assert release_search.wait(timeout=4.0), "Timed out releasing blocking search_hybrid"
        return [passage]

    class FakeLLMService:
        async def generate(self, *_args, **_kwargs) -> LLMGeneration:
            payload = {
                "assumedDateUsed": "2026-12-07",
                "abstentionTriggered": False,
                "directStatutorySummary": "Multi-head attention attends across subspaces.",
                "contextualInference": "Supported by Section 3.2.2.",
                "citations": [
                    {
                        "evidenceIndex": 1,
                        "verbatimQuote": (
                            "Multi-head attention allows the model to jointly attend to "
                            "information from different representation subspaces."
                        ),
                        "roleInAnswer": "Defines multi-head attention.",
                    }
                ],
                "verificationNotice": "Verified verbatim.",
            }
            return LLMGeneration(model="fake-qwen", response=json.dumps(payload))

    monkeypatch.setattr(copilot_service, "search_hybrid", blocking_search_hybrid)
    app.dependency_overrides[copilot_route.get_ollama_service] = lambda: FakeLLMService()

    token = create_session_token(cfg)
    headers = {"X-Requested-With": "STASIS"}

    async def _run() -> None:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://127.0.0.1:8001",
            cookies={SESSION_COOKIE_NAME: token},
        ) as async_client:
            copilot_task = asyncio.create_task(
                async_client.post(
                    "/api/v1/copilot/",
                    json={"query": "What is multi-head attention?", "domain": "academic"},
                    headers=headers,
                )
            )
            deadline = asyncio.get_running_loop().time() + 3.0
            while not search_entered.is_set():
                if asyncio.get_running_loop().time() > deadline:
                    raise AssertionError("search_hybrid was not entered in time")
                await asyncio.sleep(0.01)

            # Event loop remains responsive for /api/auth/session and /health while threadpool blocks.
            session_resp = await asyncio.wait_for(
                async_client.get("/api/auth/session"), timeout=0.5
            )
            assert session_resp.status_code == 200
            assert session_resp.json() == {"role": "evaluator"}

            health_resp = await asyncio.wait_for(
                async_client.get("/api/v1/health"), timeout=0.5
            )
            assert health_resp.status_code == 200
            assert health_resp.json() == {"status": "ok"}

            busy_resp = await asyncio.wait_for(
                async_client.post(
                    "/api/v1/copilot/",
                    json={"query": "Second concurrent question", "domain": "academic"},
                    headers=headers,
                ),
                timeout=0.5,
            )
            assert busy_resp.status_code == 503

            release_search.set()
            first_resp = await copilot_task
            assert first_resp.status_code == 200
            body = first_resp.json()
            assert body["abstentionTriggered"] is False
            assert len(body["citations"]) == 1

    try:
        asyncio.run(_run())
    finally:
        release_search.set()
        app.dependency_overrides.clear()
