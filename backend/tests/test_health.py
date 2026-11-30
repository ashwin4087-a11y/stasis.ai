from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_root_health_endpoint() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["horizon"] == "Horizon 1 Foundation"


def test_v1_health_endpoint() -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["api_version"] == "v1"
    assert "ingestion" in payload["services"]
    assert "temporal" in payload["services"]
