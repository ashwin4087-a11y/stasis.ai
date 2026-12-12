"""Seed the isolated demo PostgreSQL database with real, openly available PDFs."""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from datetime import date
import json
from pathlib import Path
import sys

_BACKEND_DIR = Path(__file__).resolve().parents[1]
_REPO_ROOT = _BACKEND_DIR.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.core.config import settings  # noqa: E402
from app.core.database import dispose_engine, get_session_factory  # noqa: E402
from app.core.errors import DuplicateDocumentError  # noqa: E402
from app.services.ingestion import ingest_pdf  # noqa: E402


@dataclass(frozen=True)
class DemoDocumentSpec:
    path: Path
    title: str
    domain: str
    source_url: str
    license_name: str
    jurisdiction: str | None = None
    publication_date: date | None = None
    commencement_date: date | None = None
    effective_from: date | None = None
    effective_until: date | None = None


DEFAULT_DEMO_DOCUMENTS: tuple[DemoDocumentSpec, ...] = (
    DemoDocumentSpec(
        path=_REPO_ROOT / "test-documents" / "attention-is-all-you-need.pdf",
        title="Attention Is All You Need (Vaswani et al., 2017)",
        domain="academic",
        source_url="https://arxiv.org/abs/1706.03762",
        license_name="arXiv.org perpetual, non-exclusive license",
        jurisdiction="Academic ML",
        publication_date=date(2017, 6, 12),
    ),
)


def _load_manifest(manifest_path: Path) -> list[DemoDocumentSpec]:
    raw_items = json.loads(manifest_path.read_text(encoding="utf-8"))
    specs: list[DemoDocumentSpec] = []
    for item in raw_items:
        pdf_path = Path(item["path"])
        if not pdf_path.is_absolute():
            pdf_path = (_REPO_ROOT / pdf_path).resolve()
        specs.append(
            DemoDocumentSpec(
                path=pdf_path,
                title=str(item["title"]),
                domain=str(item.get("domain", "academic")),
                source_url=str(item["source_url"]),
                license_name=str(item["license"]),
                jurisdiction=item.get("jurisdiction"),
                publication_date=(
                    date.fromisoformat(item["publication_date"])
                    if item.get("publication_date")
                    else None
                ),
                commencement_date=(
                    date.fromisoformat(item["commencement_date"])
                    if item.get("commencement_date")
                    else None
                ),
                effective_from=(
                    date.fromisoformat(item["effective_from"])
                    if item.get("effective_from")
                    else None
                ),
                effective_until=(
                    date.fromisoformat(item["effective_until"])
                    if item.get("effective_until")
                    else None
                ),
            )
        )
    return specs


def seed_demo_database(
    specs: tuple[DemoDocumentSpec, ...] | list[DemoDocumentSpec],
    *,
    storage_dir: str,
) -> list[dict[str, str]]:
    """Ingest real public documents into STASIS_EVALUATOR_DATABASE_URL."""
    eval_db_url = settings.get_evaluator_database_url()
    if not eval_db_url:
        raise RuntimeError(
            "STASIS_EVALUATOR_DATABASE_URL must be configured to seed the demo database."
        )
    dev_db_url = settings.get_database_url()
    if dev_db_url and eval_db_url == dev_db_url:
        raise RuntimeError(
            "Refusing to seed: STASIS_EVALUATOR_DATABASE_URL must differ from DATABASE_URL."
        )

    settings.STASIS_EVALUATOR_MODE = True
    settings.STORAGE_DIR = storage_dir
    dispose_engine()

    session_factory = get_session_factory()
    db = session_factory()
    results: list[dict[str, str]] = []
    try:
        for spec in specs:
            if not spec.path.is_file():
                raise FileNotFoundError(
                    f"Missing real demo PDF at {spec.path}. Add the file or adjust the manifest."
                )
            pdf_bytes = spec.path.read_bytes()
            try:
                doc = ingest_pdf(
                    db,
                    original_filename=spec.path.name,
                    pdf_bytes=pdf_bytes,
                    domain=spec.domain,  # type: ignore[arg-type]
                    jurisdiction=spec.jurisdiction,
                    publication_date=spec.publication_date,
                    commencement_date=spec.commencement_date,
                    effective_from=spec.effective_from,
                    effective_until=spec.effective_until,
                )
                status = "ingested"
                doc_id = doc.id
                checksum = doc.sha256_checksum
            except DuplicateDocumentError:
                db.rollback()
                status = "already_present"
                doc_id = "(existing)"
                checksum = "(duplicate_sha256)"

            results.append(
                {
                    "title": spec.title,
                    "file": spec.path.name,
                    "domain": spec.domain,
                    "status": status,
                    "document_id": doc_id,
                    "sha256": checksum,
                    "source_url": spec.source_url,
                    "license": spec.license_name,
                }
            )
    finally:
        db.close()
        dispose_engine()
    return results


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--manifest",
        type=Path,
        default=None,
        help="Optional JSON manifest listing real demo PDFs (defaults to Attention Is All You Need).",
    )
    parser.add_argument(
        "--storage-dir",
        default="./storage_demo",
        help="Dedicated PDF storage directory for the demo database.",
    )
    args = parser.parse_args()
    specs = _load_manifest(args.manifest) if args.manifest else DEFAULT_DEMO_DOCUMENTS
    seeded = seed_demo_database(specs, storage_dir=args.storage_dir)
    print(json.dumps(seeded, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
