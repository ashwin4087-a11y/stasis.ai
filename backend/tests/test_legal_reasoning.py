from fastapi.testclient import TestClient

from app.main import app
from app.schemas.legal_reasoning import ComparisonModelOutput

client = TestClient(app)


def _request_body():
    return {
        "provisionA": {
            "documentId": "DOC-A",
            "documentTitle": "Act A",
            "section": "Section 1",
            "page": 1,
            "text": "An employer shall submit a return within 30 days.",
            "jurisdiction": "Central",
            "publicationDate": "2020-01-01",
            "commencementDate": "2020-02-01",
            "effectiveFrom": "2020-02-01",
        },
        "provisionB": {
            "documentId": "DOC-B",
            "documentTitle": "Act B",
            "section": "Rule 2",
            "page": 3,
            "text": "An employer shall submit a return within 45 days.",
            "jurisdiction": "Central",
            "publicationDate": "2021-01-01",
            "commencementDate": "2021-02-01",
            "effectiveFrom": "2021-02-01",
        },
        "asOfDate": "2022-01-01",
    }


def test_different_text_is_not_automatically_classified_as_contradiction(monkeypatch):
    from app.services import legal_reasoning

    monkeypatch.setattr(
        legal_reasoning,
        "generate_json",
        lambda **_: ComparisonModelOutput(
            evidenceSufficient=True,
            semanticRelationship="neutral",
            legalRelationship="none",
            explanation="The passages state different time periods.",
            uncertaintyNote="Legal applicability depends on source context.",
        ),
    )

    response = client.post("/api/v1/findings/compare", json=_request_body())

    assert response.status_code == 200
    assert response.json()["semanticRelationship"] == "neutral"
    assert response.json()["outputLabel"] == "No contradiction established"


def test_unknown_dates_require_context_instead_of_definite_contradiction(monkeypatch):
    from app.services import legal_reasoning

    monkeypatch.setattr(
        legal_reasoning,
        "generate_json",
        lambda **_: ComparisonModelOutput(
            evidenceSufficient=True,
            semanticRelationship="contradiction",
            legalRelationship="none",
            explanation="The stated deadlines differ.",
            uncertaintyNote="Commencement and effective dates are not supplied.",
        ),
    )
    body = _request_body()
    body["provisionA"]["publicationDate"] = None
    body["provisionA"]["commencementDate"] = None
    body["provisionA"]["effectiveFrom"] = None
    body["provisionB"]["publicationDate"] = None
    body["provisionB"]["commencementDate"] = None
    body["provisionB"]["effectiveFrom"] = None

    response = client.post("/api/v1/findings/compare", json=body)

    assert response.status_code == 200
    assert (
        response.json()["outputLabel"]
        == "Possible contradiction; legal context required"
    )
    assert response.json()["temporalApplicability"]["provisionAActive"] is None


def test_evidence_abstention_is_preserved(monkeypatch):
    from app.services import legal_reasoning

    monkeypatch.setattr(
        legal_reasoning,
        "generate_json",
        lambda **_: ComparisonModelOutput(
            evidenceSufficient=False,
            semanticRelationship="neutral",
            legalRelationship="none",
            explanation="The supplied text does not establish a comparison.",
            uncertaintyNote="Additional source context is required.",
        ),
    )

    response = client.post("/api/v1/findings/compare", json=_request_body())

    assert response.status_code == 200
    assert response.json()["outputLabel"] == "Insufficient evidence"


def test_effective_until_is_exclusive_at_period_boundary(monkeypatch):
    from app.services import legal_reasoning

    monkeypatch.setattr(
        legal_reasoning,
        "generate_json",
        lambda **_: ComparisonModelOutput(
            evidenceSufficient=True,
            semanticRelationship="contradiction",
            legalRelationship="none",
            explanation="The stated deadlines differ.",
            uncertaintyNote="The periods must be compared.",
        ),
    )
    body = _request_body()
    body["provisionA"]["effectiveUntil"] = "2022-01-01"
    body["provisionB"]["effectiveFrom"] = "2022-01-01"
    body["provisionB"]["commencementDate"] = "2022-01-01"

    response = client.post("/api/v1/findings/compare", json=body)

    assert response.status_code == 200
    temporal = response.json()["temporalApplicability"]
    assert temporal["provisionAActive"] is False
    assert temporal["effectivePeriodsOverlap"] is False
    assert response.json()["outputLabel"] == "No contradiction established"


def test_expired_effective_until_overrides_missing_start_dates(monkeypatch):
    from app.services import legal_reasoning

    monkeypatch.setattr(
        legal_reasoning,
        "generate_json",
        lambda **_: ComparisonModelOutput(
            evidenceSufficient=True,
            semanticRelationship="contradiction",
            legalRelationship="none",
            explanation="The stated deadlines differ.",
            uncertaintyNote="Start dates are omitted.",
        ),
    )
    body = _request_body()
    body["provisionB"]["publicationDate"] = None
    body["provisionB"]["commencementDate"] = None
    body["provisionB"]["effectiveFrom"] = None
    body["provisionB"]["effectiveUntil"] = "2021-12-31"

    response = client.post("/api/v1/findings/compare", json=body)

    assert response.status_code == 200
    assert response.json()["temporalApplicability"]["provisionBActive"] is False
    assert response.json()["outputLabel"] == "No contradiction established"


def test_jurisdiction_comparison_ignores_case_and_whitespace(monkeypatch):
    from app.services import legal_reasoning

    monkeypatch.setattr(
        legal_reasoning,
        "generate_json",
        lambda **_: ComparisonModelOutput(
            evidenceSufficient=True,
            semanticRelationship="contradiction",
            legalRelationship="none",
            explanation="Both provisions apply centrally.",
            uncertaintyNote="Dates verified.",
        ),
    )
    body = _request_body()
    body["provisionA"]["jurisdiction"] = " Central "
    body["provisionB"]["jurisdiction"] = "central"

    response = client.post("/api/v1/findings/compare", json=body)

    assert response.status_code == 200
    assert response.json()["temporalApplicability"]["sameJurisdiction"] is True
    assert response.json()["outputLabel"] == "Potential contradiction detected"
