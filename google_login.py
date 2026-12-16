"""Google OIDC for the shared account system. No Google tokens stored.

預設只能在本機 http://127.0.0.1:8001 使用。要讓手機透過 ngrok 之類的公開網址也能用，
在 .env.google.local 加上 GOOGLE_PUBLIC_REDIRECT_URI=https://公開網域/auth/google/callback，
並把同一個網址加進 Google Cloud Console 的「已授權的重新導向 URI」。
"""
import base64
import hashlib
import re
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
LOCAL_ORIGIN = "http://127.0.0.1:8001"
CALLBACK_PATH = "/auth/google/callback"
LOCAL_CALLBACK = LOCAL_ORIGIN + CALLBACK_PATH
# 公開網址只接受 https、只有網域（不能有帳號密碼、其他路徑或查詢字串）
PUBLIC_CALLBACK = re.compile(r"https://[A-Za-z0-9.-]+(:\d+)?" + re.escape(CALLBACK_PATH))
# 登入完成後可以回到的頁面：桌面版首頁、手機版
NEXT_PAGES = ("/", "/m/")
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
    redirect_uri: str  # 這次登入用的重新導向網址（本機或公開網址），換 token 時要用同一個
    next_page: str


_flows: dict[str, Flow] = {}
_lock = Lock()


def config():
    """回傳 (client_id, client_secret, 公開網址的重新導向 URI 或空字串)"""
    values = dotenv_values(BASE / ".env.google.local")
    cid = values.get("GOOGLE_CLIENT_ID") or ""
    secret = values.get("GOOGLE_CLIENT_SECRET") or ""
    public = (values.get("GOOGLE_PUBLIC_REDIRECT_URI") or "").strip()
    if (not cid.endswith(".apps.googleusercontent.com") or not secret
            or values.get("GOOGLE_REDIRECT_URI") != LOCAL_CALLBACK
            or (public and not PUBLIC_CALLBACK.fullmatch(public))):
        raise HTTPException(503, "Google 登入尚未正確設定\nGoogle sign-in is not set up correctly.")
    return cid, secret, public


def request_callback(request: Request, public: str) -> str:
    """這個請求是從哪個網址來的，就用那個網址的重新導向 URI；不是本機也不是設定的公開網址就拒絕。

    本機：http://127.0.0.1:8001，而且連線來自這台電腦。
    公開網址：https，網域和 GOOGLE_PUBLIC_REDIRECT_URI 相同。ngrok 會用 X-Forwarded-Proto
    告訴後端原本是 https，uvicorn 預設相信從 127.0.0.1 轉進來的這個標頭。
    """
    origin = f"{request.url.scheme}://{request.headers.get('host', '')}"
    if (origin == LOCAL_ORIGIN and request.client
            and request.client.host == "127.0.0.1"):
        return LOCAL_CALLBACK
    if public and origin + CALLBACK_PATH == public:
        return public
    raise HTTPException(400, "Google 登入只能從本機或設定好的公開網址使用\n"
                             "Google sign-in is only available locally or from the configured public URL.")


def safe_next(next_page: str) -> str:
    return next_page if next_page in NEXT_PAGES else "/"


def start_flow(client_id: str, redirect_uri: str, next_page: str, user_id: int | None = None):
    state, browser, nonce = (secrets.token_urlsafe(32) for _ in range(3))
    verifier = secrets.token_urlsafe(48)
    now = time.monotonic()
    with _lock:
        for key in list(_flows):
            if _flows[key].expires <= now:
                del _flows[key]
        if len(_flows) >= MAX_FLOWS:
            raise HTTPException(429, "登入請求過多，請稍後再試\nToo many sign-in requests. Please try again later.")
        _flows[state] = Flow(browser, nonce, verifier, user_id, now + TTL, redirect_uri, next_page)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    url = "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode({
        "client_id": client_id, "redirect_uri": redirect_uri, "response_type": "code",
        "scope": "openid email profile", "state": state, "nonce": nonce,
        "code_challenge": challenge, "code_challenge_method": "S256", "prompt": "select_account",
    })
    return url, browser


def flow_cookie(response, browser, redirect_uri: str):
    response.set_cookie(FLOW_COOKIE, browser, max_age=TTL, httponly=True, samesite="lax",
                        path="/auth/google", secure=redirect_uri.startswith("https://"))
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
def google_start(request: Request, next: str = "/"):
    cid, _, public = config()
    callback = request_callback(request, public)
    url, browser = start_flow(cid, callback, safe_next(next))
    return flow_cookie(RedirectResponse(url, status_code=303), browser, callback)


@router.post("/link")
def google_link(data: LoginInput, request: Request, next: str = "/"):
    cid, _, public = config()
    callback = request_callback(request, public)
    if (request.headers.get("origin") or "") + CALLBACK_PATH != callback:
        raise HTTPException(403, "請從本站登入頁面發起綁定\nPlease start linking from this site's login page.")
    with db_connection() as connection, connection.cursor() as cursor:
        user = authenticate_password(cursor, data)
        if user["role"] not in ("student", "teacher"):
            raise HTTPException(403, "管理員請使用原本帳密登入\nAdministrators must sign in with username and password.")
        cursor.execute("SELECT 1 FROM google_account_links WHERE user_id = %s", (user["id"],))
        if cursor.fetchone():
            raise HTTPException(409, "此帳號已綁定 Google，請直接使用 Google 登入\n"
                                     "This account is already linked to Google. Please sign in with Google.")
    url, browser = start_flow(cid, callback, safe_next(next), user["id"])
    return flow_cookie(JSONResponse({"url": url}), browser, callback)


def verified_identity(code: str, flow: Flow, cid: str, secret: str):
    response = requests.post("https://oauth2.googleapis.com/token", data={
        "code": code, "client_id": cid, "client_secret": secret,
        "redirect_uri": flow.redirect_uri, "grant_type": "authorization_code",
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


def finish(error=None, next_page="/"):
    """成功回到 next_page；失敗時手機版回 /m/，桌面版回登入頁，網址帶錯誤代碼。"""
    if error is None:
        target = next_page
    elif next_page == "/m/":
        target = "/m/?google_error=" + error
    else:
        target = "/login?google_error=" + error
    response = RedirectResponse(target, status_code=303)
    response.delete_cookie(FLOW_COOKIE, path="/auth/google")
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@router.get("/callback")
def google_callback(request: Request, state: str = "", code: str = "", error: str = ""):
    cid, secret, public = config()
    callback = request_callback(request, public)
    flow = consume_flow(state, request.cookies.get(FLOW_COOKIE))
    # 從哪個網址開始登入，就要回到同一個網址
    if not flow or flow.redirect_uri != callback:
        return finish("state")
    if error or not code:
        return finish("cancelled", flow.next_page)
    try:
        sub, email = verified_identity(code, flow, cid, secret)
    except Exception:
        # Never put codes, tokens, client secrets, or provider error bodies in logs or URLs.
        return finish("verification", flow.next_page)
    try:
        with db_connection() as connection, connection.cursor() as cursor:
            if flow.user_id is not None:
                cursor.execute("SELECT id FROM users WHERE id=%s AND is_active AND status='approved' AND role IN ('student','teacher') FOR UPDATE", (flow.user_id,))
                if cursor.fetchone() is None:
                    return finish("blocked", flow.next_page)
                cursor.execute("INSERT INTO google_account_links (user_id, google_sub, google_email) VALUES (%s,%s,%s)", (flow.user_id, sub, email))
                user_id = flow.user_id
            else:
                cursor.execute("SELECT u.id FROM google_account_links g JOIN users u ON u.id=g.user_id WHERE g.google_sub=%s AND u.is_active AND u.status='approved' AND u.role IN ('student','teacher') FOR UPDATE OF u", (sub,))
                row = cursor.fetchone()
                if row is None:
                    return finish("unavailable", flow.next_page)
                user_id = row["id"]
            # 加進這個瀏覽器的登入清單，不登出其他分頁的帳號（見 auth.py「每個分頁各自登入」）；
            # 登入頁按 Google 登入時已清掉這個分頁的代號，回到首頁時會改用這裡設定的代號
            token = create_session(cursor, user_id)
            tokens = add_browser_session(cursor, request, token)
    except psycopg.errors.UniqueViolation:
        return finish("linked", flow.next_page)
    except (psycopg.Error, HTTPException):
        return finish("database", flow.next_page)
    response = finish(next_page=flow.next_page)
    set_session_cookies(response, tokens, token)
    return response
