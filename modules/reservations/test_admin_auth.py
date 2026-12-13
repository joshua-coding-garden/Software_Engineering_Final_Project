import pytest
from fastapi.testclient import TestClient
from . import admin_auth, admin_app
from .unified_app import app


@pytest.mark.parametrize("application", [app, admin_app.app], ids=["unified", "standalone"])
def test_guest_cannot_view_admin(application):
    with TestClient(application, base_url="http://127.0.0.1") as client:
        for path in ("/admin/", "/admin/cleanup"):
            response = client.get(path, follow_redirects=False)
            assert response.status_code == 303
            assert response.headers["location"] == "/admin/login"


@pytest.mark.parametrize("application", [app, admin_app.app], ids=["unified", "standalone"])
def test_guest_cannot_change_records(application):
    with TestClient(application, base_url="http://127.0.0.1") as client:
        for action in ("start", "approve", "reject", "borrow", "return"):
            response = client.post("/admin/1/review", data={
                "action": action, "csrf_token": admin_app.CSRF_TOKEN,
            }, follow_redirects=False)
            assert response.status_code == 403
        response = client.post("/admin/cleanup", data={
            "date_type": "booking", "start_date": "2026-12-01",
            "end_date": "2026-12-31", "status": "退件", "ids": "1",
            "confirm": "yes", "csrf_token": admin_app.CSRF_TOKEN,
        }, follow_redirects=False)
        assert response.status_code == 403


def test_login_wrong_password_then_success_and_logout(admin_test_login):
    with TestClient(app, base_url="http://127.0.0.1") as client:
        page = client.get("/admin/login", follow_redirects=False)
        nonce = page.cookies.get(admin_auth.LOGIN_COOKIE)
        assert nonce
        response = client.post("/admin/login", data={
            "username": "admin", "password": "wrong-password",
            "login_nonce": nonce,
        }, follow_redirects=False)
        assert response.status_code == 401
        assert client.cookies.get(admin_auth.COOKIE) is None
        admin_test_login(client)
        token = client.cookies.get(admin_auth.COOKIE)
        response = client.post("/admin/logout", data={
            "csrf_token": admin_app.CSRF_TOKEN,
        }, follow_redirects=False)
        assert response.status_code == 303
        assert response.headers["location"] == "/admin/login"
        assert client.cookies.get(admin_auth.COOKIE) is None
        # A revoked session cannot be used again.
        client.cookies.set(admin_auth.COOKIE, token, domain="127.0.0.1", path="/admin")
        response = client.get("/admin/", follow_redirects=False)
        assert response.status_code == 303
        assert response.headers["location"] == "/admin/login"
