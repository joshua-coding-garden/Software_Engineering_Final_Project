from datetime import date
from unittest.mock import MagicMock

import pytest

from fastapi.testclient import TestClient

from auth import require_admin_page
from main import app
from modules.reservations import admin_app


# 這個檔案的測試都以管理員身分執行：直接指定登入者，不需要連資料庫登入
ADMIN = {
    "id": 1,
    "username": "admin",
    "name": "系辦管理員",
    "role": "admin",
    "department": "管理學院系辦",
    "email": "admin@example.com",
    "phone": None
}


@pytest.fixture(autouse=True)
def login_as_admin(monkeypatch):

    monkeypatch.setitem(
        app.dependency_overrides,
        require_admin_page,
        lambda: ADMIN
    )


client = TestClient(
    app,
    base_url="http://127.0.0.1"
)


@pytest.fixture
def fake_db(monkeypatch):

    conn = MagicMock()
    cursor = MagicMock()

    conn.__enter__.return_value = conn
    conn.cursor.return_value.__enter__.return_value = cursor

    cursor.rowcount = 1
    cursor.fetchall.return_value = []

    monkeypatch.setattr(
        admin_app,
        "get_connection",
        lambda: conn
    )

    return cursor


@pytest.fixture
def cleanup_data():

    return {
        "date_type": "booking",
        "start_date": "2026-12-01",
        "end_date": "2026-12-10",
        "status": "退件",
        "ids": ["12", "13"],
        "confirm": "yes",
        "csrf_token": admin_app.CSRF_TOKEN
    }


def test_admin_dashboard(monkeypatch):

    monkeypatch.setattr(
        admin_app,
        "get_review_records",
        lambda: []
    )

    response = client.get("/reservations/admin/")

    assert response.status_code == 200
    assert "借用審核管理" in response.text
    assert "批次刪除紀錄" in response.text


def test_start_review(fake_db):

    response = client.post(
        "/reservations/admin/100/review",
        data={
            "action": "start",
            "csrf_token": admin_app.CSRF_TOKEN
        },
        follow_redirects=False
    )

    assert response.status_code == 303

    assert response.headers["location"] == (
        "/reservations/admin/?notice=started"
    )

    assert fake_db.execute.call_args.args[1] == (
        "審核中",
        100,
        "已申請"
    )


def test_approve_review(fake_db):

    response = client.post(
        "/reservations/admin/100/review",
        data={
            "action": "approve",
            "review_comment": "同意借用",
            "csrf_token": admin_app.CSRF_TOKEN
        },
        follow_redirects=False
    )

    assert response.status_code == 303

    assert response.headers["location"] == (
        "/reservations/admin/?notice=approved"
    )

    assert fake_db.execute.call_args.args[1] == (
        "審核通過",
        "同意借用",
        100,
        "審核中"
    )


def test_reject_review(fake_db):

    response = client.post(
        "/reservations/admin/100/review",
        data={
            "action": "reject",
            "review_comment": "時間滿了",
            "csrf_token": admin_app.CSRF_TOKEN
        },
        follow_redirects=False
    )

    assert response.status_code == 303

    assert response.headers["location"] == (
        "/reservations/admin/?notice=rejected"
    )

    assert fake_db.execute.call_args.args[1] == (
        "退件",
        "時間滿了",
        100,
        "審核中"
    )


def test_empty_review_comment(fake_db):

    response = client.post(
        "/reservations/admin/100/review",
        data={
            "action": "approve",
            "review_comment": "",
            "csrf_token": admin_app.CSRF_TOKEN
        },
        follow_redirects=False
    )

    assert response.status_code == 303

    assert fake_db.execute.call_args.args[1] == (
        "審核通過",
        None,
        100,
        "審核中"
    )


def test_invalid_action(fake_db):

    response = client.post(
        "/reservations/admin/100/review",
        data={
            "action": "invalid",
            "csrf_token": admin_app.CSRF_TOKEN
        }
    )

    assert response.status_code == 400

    fake_db.execute.assert_not_called()


def test_invalid_csrf_token(fake_db):

    response = client.post(
        "/reservations/admin/100/review",
        data={
            "action": "approve",
            "csrf_token": "invalid-token"
        }
    )

    assert response.status_code == 403

    fake_db.execute.assert_not_called()


def test_review_comment_too_long(fake_db):

    response = client.post(
        "/reservations/admin/100/review",
        data={
            "action": "approve",
            "review_comment": "測" * 1001,
            "csrf_token": admin_app.CSRF_TOKEN
        }
    )

    assert response.status_code == 400

    fake_db.execute.assert_not_called()


def test_review_conflict(fake_db):

    fake_db.rowcount = 0

    response = client.post(
        "/reservations/admin/100/review",
        data={
            "action": "approve",
            "review_comment": "同意借用",
            "csrf_token": admin_app.CSRF_TOKEN
        }
    )

    assert response.status_code == 409


def test_cleanup_page(fake_db):

    response = client.get("/reservations/admin/cleanup")

    assert response.status_code == 200
    assert "批次刪除紀錄" in response.text
    assert "預覽刪除紀錄" in response.text

    fake_db.execute.assert_not_called()


def test_cleanup_preview(fake_db):

    fake_db.fetchall.return_value = [
        {
            "id": 12,
            "event_name": "批次刪除測試",
            "reserve_date": date(2026, 12, 5),
            "applicant_name": "測試學生",
            "room_name": "B102",
            "display_status": "退件"
        }
    ]

    response = client.get(
        "/reservations/admin/cleanup",
        params={
            "date_type": "booking",
            "start_date": "2026-12-01",
            "end_date": "2026-12-10",
            "status": "退件"
        }
    )

    assert response.status_code == 200
    assert "批次刪除測試" in response.text
    assert "測試學生" in response.text
    assert "確認批次刪除" in response.text

    sql, params = fake_db.execute.call_args.args

    assert "SELECT" in sql
    assert "r.reserve_date" in sql
    assert "DELETE FROM" not in sql

    assert params == (
        date(2026, 12, 1),
        date(2026, 12, 10),
        "退件"
    )


def test_cleanup_delete(fake_db, cleanup_data):

    fake_db.fetchall.return_value = [
        {"id": 12},
        {"id": 13}
    ]

    response = client.post(
        "/reservations/admin/cleanup",
        data=cleanup_data,
        follow_redirects=False
    )

    assert response.status_code == 303

    assert response.headers["location"] == (
        "/reservations/admin/cleanup?deleted=2&requested=2"
    )

    sql, params = fake_db.execute.call_args.args

    assert "DELETE FROM reservations" in sql
    assert "r.id = ANY(%s)" in sql
    assert "BETWEEN %s AND %s" in sql
    assert "RETURNING r.id" in sql

    assert set(params[0]) == {12, 13}

    assert params[1:] == (
        date(2026, 12, 1),
        date(2026, 12, 10),
        "退件"
    )


def test_cleanup_partial_delete(
    fake_db,
    cleanup_data
):

    fake_db.fetchall.return_value = [
        {"id": 12}
    ]

    response = client.post(
        "/reservations/admin/cleanup",
        data=cleanup_data,
        follow_redirects=False
    )

    assert response.status_code == 303

    assert response.headers["location"] == (
        "/reservations/admin/cleanup?deleted=1&requested=2"
    )


def test_cleanup_without_confirm(
    fake_db,
    cleanup_data
):

    cleanup_data["confirm"] = ""

    response = client.post(
        "/reservations/admin/cleanup",
        data=cleanup_data
    )

    assert response.status_code == 400

    fake_db.execute.assert_not_called()


def test_cleanup_invalid_csrf(
    fake_db,
    cleanup_data
):

    cleanup_data["csrf_token"] = "invalid-token"

    response = client.post(
        "/reservations/admin/cleanup",
        data=cleanup_data
    )

    assert response.status_code == 403

    fake_db.execute.assert_not_called()


@pytest.mark.parametrize(
    "field,value",
    [
        ("date_type", "invalid"),
        ("status", "審核中"),
        ("start_date", "2026-12-20")
    ]
)
def test_cleanup_invalid_conditions(
    fake_db,
    cleanup_data,
    field,
    value
):

    cleanup_data[field] = value

    response = client.post(
        "/reservations/admin/cleanup",
        data=cleanup_data
    )

    assert response.status_code == 400

    fake_db.execute.assert_not_called()