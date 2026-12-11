import secrets
from collections import deque
from functools import lru_cache

import pytest
from fastapi.testclient import TestClient
from . import admin_auth

TEST_PASSWORD = "test-only-reservation-password"


@lru_cache(maxsize=1)
def _test_password_hash():
    salt = secrets.token_bytes(16)
    return salt.hex() + "$" + admin_auth._hash(TEST_PASSWORD, salt)


@pytest.fixture
def admin_test_login(monkeypatch):
    monkeypatch.setattr(admin_auth, "dotenv_values", lambda *a, **kw: {
        "RESERVATION_ADMIN_PASSWORD_HASH": _test_password_hash()
    })
    monkeypatch.setattr(admin_auth, "_sessions", {})
    monkeypatch.setattr(admin_auth, "_attempts", deque())
    clients = []

    def login(client):
        client.cookies.clear()
        clients.append(client)
        page = client.get("/admin/login", follow_redirects=False)
        assert page.status_code == 200
        nonce = page.cookies.get(admin_auth.LOGIN_COOKIE)
        assert nonce
        response = client.post("/admin/login", data={
            "username": "admin", "password": TEST_PASSWORD,
            "login_nonce": nonce,
        }, follow_redirects=False)
        assert response.status_code == 303
        assert response.headers["location"] == "/admin/"
        assert client.cookies.get(admin_auth.COOKIE)
        return client

    yield login
    for client in clients:
        client.cookies.clear()


@pytest.fixture(autouse=True)
def authenticate_legacy_admin_tests(request):
    # Only existing functional test modules use automatic login.
    # Authentication tests themselves start without a session.
    module = request.module.__name__.rsplit(".", 1)[-1]
    if module == "test_stage2":
        if request.node.originalname not in (
            "test_borrow_and_return", "test_borrow_before_approval"
        ):
            return
        login = request.getfixturevalue("admin_test_login")
        login(request.getfixturevalue("setup")[2])
        return
    if module not in ("test_admin", "test_unified"):
        return
    clients = []
    for value in vars(request.module).values():
        if isinstance(value, TestClient) and value.base_url.host in ("127.0.0.1", "localhost"):
            if all(value is not c for c in clients):
                clients.append(value)
    if not clients and "client" in request.fixturenames:
        client = request.getfixturevalue("client")
        if isinstance(client, TestClient) and client.base_url.host in ("127.0.0.1", "localhost"):
            clients.append(client)
    if not clients:
        raise RuntimeError("Cannot locate local TestClient in " + module)
    login = request.getfixturevalue("admin_test_login")
    for client in clients:
        login(client)
