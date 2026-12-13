import pytest

from fastapi.testclient import TestClient

from .unified_app import app
from . import admin_app
from . import controller


client = TestClient(
    app,
    base_url="http://127.0.0.1:8000"
)


def test_unified_applicant_dashboard(monkeypatch):

    monkeypatch.setitem(
        app.dependency_overrides,
        controller.get_current_user_id,
        lambda: 1
    )

    monkeypatch.setattr(
        controller.model,
        "get_user",
        lambda user_id: {
            "id": 1,
            "name": "測試學生",
            "role": "學生",
            "department": "資訊管理學系",
            "email": "student@example.com",
            "phone": "0900000000"
        }
    )

    monkeypatch.setattr(
        controller.model,
        "get_reservations",
        lambda user_id: []
    )

    response = client.get("/reservations/")

    assert response.status_code == 200

    assert "帳戶借用管理" in response.text

    assert 'href="/admin/"' in response.text


def test_unified_admin_dashboard(monkeypatch):

    monkeypatch.setattr(
        admin_app,
        "get_review_records",
        lambda: []
    )

    response = client.get("/admin/")

    assert response.status_code == 200

    assert "借用審核管理" in response.text

    assert 'href="/reservations/"' in response.text


def test_unified_cleanup_page():

    response = client.get("/admin/cleanup")

    assert response.status_code == 200

    assert "批次刪除紀錄" in response.text


def test_unified_review_csrf():

    response = client.post(
        "/admin/100/review",
        data={
            "action": "approve",
            "csrf_token": "invalid-token"
        }
    )

    assert response.status_code == 403


def test_unified_cleanup_csrf():

    response = client.post(
        "/admin/cleanup",
        data={
            "date_type": "booking",
            "start_date": "2026-12-01",
            "end_date": "2026-12-10",
            "status": "退件",
            "ids": ["100"],
            "confirm": "yes",
            "csrf_token": "invalid-token"
        }
    )

    assert response.status_code == 403


def test_unified_invalid_host(monkeypatch):

    monkeypatch.setattr(
        admin_app,
        "get_review_records",
        lambda: []
    )

    response = client.get(
        "/admin/",
        headers={"host": "example.com"}
    )

    assert response.status_code == 400