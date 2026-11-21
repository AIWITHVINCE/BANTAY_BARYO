from fastapi.testclient import TestClient

from app.main import app


client = TestClient(app)


def test_health_and_linear_search_endpoint() -> None:
    assert client.get("/api/health").json()["status"] == "ok"
    result = client.get("/api/search", params={"q": "drain"})
    assert result.status_code == 200
    assert result.json()["projects"][0]["name"] == "Drainage Construction"


def test_project_filters_are_composable() -> None:
    result = client.get("/api/projects", params={"status": "ongoing", "category": "Drainage", "page_size": 100})
    assert result.status_code == 200
    assert all(item["status"] == "ongoing" and item["category"] == "Drainage" for item in result.json()["items"])


def test_concern_submission_is_queued_and_requires_official_pin_for_review() -> None:
    payload = {"type": "question", "title": "Test queue concern", "message": "This is a test concern for the review queue."}
    created = client.post("/api/concerns", json=payload)
    assert created.status_code == 200
    assert created.json()["status"] == "queued"
    assert created.json()["queue_position"] > 0
    assert client.get("/api/review/queue").status_code == 401
    assert client.get("/api/review/queue", headers={"X-Official-Pin": "1234"}).status_code == 200
