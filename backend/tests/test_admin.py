from fastapi.testclient import TestClient

from app.main import app, repo


client = TestClient(app)


def test_admin_login_and_protected_dashboard() -> None:
    assert client.get("/api/admin/dashboard").status_code == 401
    login = client.post("/api/admin/auth/login", json={"username": "admin", "password": "admin123"})
    assert login.status_code == 200
    token = login.json()["token"]
    assert client.get("/api/admin/dashboard", headers={"Authorization": f"Bearer {token}"}).status_code == 200


def test_admin_can_create_and_archive_project() -> None:
    token = client.post("/api/admin/auth/login", json={"username": "admin", "password": "admin123"}).json()["token"]
    project = {
        "id": "admin-test-project",
        "name": "Admin Test Project",
        "description": "A temporary project used by the admin API test.",
        "category": "Infrastructure",
        "purok_or_location_name": "Purok Test",
        "latitude": 14.6,
        "longitude": 120.984,
        "budget_allocated": 1000,
        "budget_spent": 0,
        "start_date": "2026-01-01",
        "target_end_date": "2026-12-31",
        "status": "planned",
        "updates": [],
        "documents": [],
    }
    headers = {"Authorization": f"Bearer {token}"}
    assert client.post("/api/admin/projects", json=project, headers=headers).status_code == 200
    assert client.delete("/api/admin/projects/admin-test-project", headers=headers).status_code == 200
    assert repo.projects["admin-test-project"].archived is True
