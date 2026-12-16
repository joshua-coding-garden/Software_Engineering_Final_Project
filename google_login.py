"""Local-only Google OIDC for the shared account system. No Google tokens stored."""
import base64
import hashlib
import secrets
import time
from dataclasses import dataclass
from pathlib import Path
from threading import Lock
from urllib.parse import urlencode

import psycopg
import requests
from dotenv import dotenv_values
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token

from auth import (LoginInput, add_browser_session, authenticate_password,
                  create_session, db_connection, set_session_cookies)

router = APIRouter(prefix="/auth/google", tags=["Google 登入"])
BASE = Path(__file__).resolve().parent
ORIGIN = "http://127.0.0.1:8001"
CALLBACK = ORIGIN + "/auth/google/callback"
FLOW_COOKIE = "ncnu_google_flow"
TTL = 300
MAX_FLOWS = 256


@dataclass(frozen=True)
class Flow:
    browser: str
    nonce: str
    verifier: str
    user_id: int | None
    expires: float


_flows: dict[str, Flow] = {}
_lock = Lock()


def config():
    values = dotenv_values(BASE / ".env.google.local")
    cid = values.get("GOOGLE_CLIENT_ID") or ""
    secret = values.get("GOOGLE_CLIENT_SECRET") or ""
    if (not cid.endswith(".apps.googleusercontent.com") or not secret
            or values.get("GOOGLE_REDIRECT_URI") != CALLBACK):
        raise HTTPException(503, "Google 登入尚未正確設定\nGoogle sign-in is not set up correctly.")
    return cid, secret


def local_only(request: Request):
    if (request.url.scheme != "http" or request.headers.get("host") != "127.0.0.1:8001"
            or not request.client or request.client.host != "127.0.0.1"):
        raise HTTPException(400, "Google 登入目前只提供本機測試\nGoogle sign-in is only available for local testing.")


def start_flow(client_id: str, user_id: int | None = None):
    state, browser, nonce = (secrets.token_urlsafe(32) for _ in range(3))
    verifier = secrets.token_urlsafe(48)
    now = time.monotonic()
    with _lock:
        for key in list(_flows):
            if _flows[key].expires <= now:
                del _flows[key]
        if len(_flows) >= MAX_FLOWS:
            raise HTTPException(429, "登入請求過多，請稍後再試\nToo many sign-in requests. Please try again later.")
        _flows[state] = Flow(browser, nonce, verifier, user_id, now + TTL)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    url = "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode({
        "client_id": client_id, "redirect_uri": CALLBACK, "response_type": "code",
        "scope": "openid email profile", "state": state, "nonce": nonce,
        "code_challenge": challenge, "code_challenge_method": "S256", "prompt": "select_account",
    })
    return url, browser


def flow_cookie(response, browser):
    response.set_cookie(FLOW_COOKIE, browser, max_age=TTL, httponly=True, samesite="lax", path="/auth/google")
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


def consume_flow(state, browser):
    if not state or not browser:
        return None
    with _lock:
        flow = _flows.get(state)
        if flow is None or flow.expires <= time.monotonic():
            return None
        if not secrets.compare_digest(flow.browser, browser):
            return None
        del _flows[state]
        return flow


@router.get("/start")
def google_start(request: Request):
    local_only(request)
    cid, _ = config()
    url, browser = start_flow(cid)
    return flow_cookie(RedirectResponse(url, status_code=303), browser)


@router.post("/link")
def google_link(data: LoginInput, request: Request):
    local_only(request)
    if request.headers.get("origin") != ORIGIN:
        raise HTTPException(403, "請從本站登入頁面發起綁定\nPlease start linking from this site's login page.")
    cid, _ = config()
    with db_connection() as connection, connection.cursor() as cursor:
        user = authenticate_password(cursor, data)
        if user["role"] not in ("student", "teacher"):
            raise HTTPException(403, "管理員請使用原本帳密登入\nAdministrators must sign in with username and password.")
        cursor.execute("SELECT 1 FROM google_account_links WHERE user_id = %s", (user["id"],))
        if cursor.fetchone():
            raise HTTPException(409, "此帳號已綁定 Google，請直接使用 Google 登入\n"
                                     "This account is already linked to Google. Please sign in with Google.")
    url, browser = start_flow(cid, user["id"])
    return flow_cookie(JSONResponse({"url": url}), browser)


def verified_identity(code: str, flow: Flow, cid: str, secret: str):
    response = requests.post("https://oauth2.googleapis.com/token", data={
        "code": code, "client_id": cid, "client_secret": secret,
        "redirect_uri": CALLBACK, "grant_type": "authorization_code",
        "code_verifier": flow.verifier,
    }, timeout=15, allow_redirects=False)
    if response.status_code != 200:
        raise ValueError("token exchange failed")
    claims = id_token.verify_oauth2_token(response.json()["id_token"], GoogleRequest(), audience=cid)
    if (claims.get("nonce") != flow.nonce or claims.get("email_verified") is not True
            or not isinstance(claims.get("sub"), str) or not claims["sub"]
            or not isinstance(claims.get("email"), str) or not claims["email"]):
        raise ValueError("invalid identity claims")
    if claims.get("azp", cid) != cid:
        raise ValueError("wrong authorized party")
    return claims["sub"], claims["email"]


def finish(error=None):
    response = RedirectResponse("/" if error is None else "/login?google_error=" + error, status_code=303)
    response.delete_cookie(FLOW_COOKIE, path="/auth/google")
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@router.get("/callback")
def google_callback(request: Request, state: str = "", code: str = "", error: str = ""):
    local_only(request)
    flow = consume_flow(state, request.cookies.get(FLOW_COOKIE))
    if not flow:
        return finish("state")
    if error or not code:
        return finish("cancelled")
    try:
        cid, secret = config()
        sub, email = verified_identity(code, flow, cid, secret)
    except Exception:
        # Never put codes, tokens, client secrets, or provider error bodies in logs or URLs.
        return finish("verification")
    try:
        with db_connection() as connection, connection.cursor() as cursor:
            if flow.user_id is not None:
                cursor.execute("SELECT id FROM users WHERE id=%s AND is_active AND status='approved' AND role IN ('student','teacher') FOR UPDATE", (flow.user_id,))
                if cursor.fetchone() is None:
                    return finish("blocked")
                cursor.execute("INSERT INTO google_account_links (user_id, google_sub, google_email) VALUES (%s,%s,%s)", (flow.user_id, sub, email))
                user_id = flow.user_id
            else:
                cursor.execute("SELECT u.id FROM google_account_links g JOIN users u ON u.id=g.user_id WHERE g.google_sub=%s AND u.is_active AND u.status='approved' AND u.role IN ('student','teacher') FOR UPDATE OF u", (sub,))
                row = cursor.fetchone()
                if row is None:
                    return finish("unavailable")
                user_id = row["id"]
            # 加進這個瀏覽器的登入清單，不登出其他分頁的帳號（見 auth.py「每個分頁各自登入」）；
            # 登入頁按 Google 登入時已清掉這個分頁的代號，回到首頁時會改用這裡設定的代號
            token = create_session(cursor, user_id)
            tokens = add_browser_session(cursor, request, token)
    except psycopg.errors.UniqueViolation:
        return finish("linked")
    except (psycopg.Error, HTTPException):
        return finish("database")
    response = finish()
    set_session_cookies(response, tokens, token)
    return response
