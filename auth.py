"""全組共用登入：三個模組都用這裡的登入、登出與權限檢查。"""
import hashlib
import logging
import os
import secrets
from datetime import timedelta
from typing import Optional
from urllib.parse import quote

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from psycopg.rows import dict_row
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api", tags=["共用登入"])
logger = logging.getLogger(__name__)

SESSION_COOKIE = "session_token"
SESSION_HOURS = 8  # 登入後 8 小時內有效

# ---------- 每個分頁各自登入 ----------
# 同一個瀏覽器可以開好幾個分頁，各自登入不同帳號（例如管理員、老師、學生各開一個分頁）。
# - session_token cookie 存這個瀏覽器所有還沒登出的 token，用「.」隔開（token 只有英數字、- 和 _）。
#   仍然是 HttpOnly：JavaScript 讀不到 token。
# - 每個 token 有一個代號（slot）：token 雜湊後的前 16 碼，只用來分辨是哪一個登入，拿到代號也不能登入。
# - 分頁把自己的代號記在 sessionStorage（static/site-header.js），請求時告訴伺服器要用哪一個登入：
#   fetch 會加上 X-Session-Slot 標頭；換頁、送出表單時瀏覽器只會帶 cookie，
#   所以分頁被點到、被切到前面時，site-header.js 會先把 session_slot cookie 改成自己的代號。
# - 代號「-」表示這個分頁已經登出；完全沒有代號時（舊版的 cookie、測試程式）用最後登入的那一個。
SLOT_COOKIE = "session_slot"
SLOT_HEADER = "X-Session-Slot"
LOGGED_OUT_SLOT = "-"
MAX_BROWSER_SESSIONS = 8  # 一個瀏覽器最多同時登入幾個帳號；再多時最早登入的會被登出

# 回傳給前端的錯誤訊息都是「中文\nEnglish」：前端的 setBi()（static/site-header.js）會分成中文一行、英文小字一行

# 回傳給前端的使用者欄位（不含密碼）
USER_COLUMNS = "u.id, u.username, u.name, u.role, u.department, u.email, u.phone"


class LoginInput(BaseModel):
    username: str = Field(min_length=1, max_length=150)  # 帳號或註冊信箱
    password: str = Field(min_length=1, max_length=100)


def db_connection():
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(status_code=503, detail="尚未設定 DATABASE_URL\nDATABASE_URL is not set.")
    try:
        return psycopg.connect(database_url, row_factory=dict_row)
    except psycopg.OperationalError as error:
        raise HTTPException(status_code=503, detail="資料庫連線失敗\nCannot connect to the database.") from error


def session_tokens(request: Request) -> list:
    """這個瀏覽器還沒登出的 token：先登入的在前面，最後登入的在最後。"""
    return [token for token in (request.cookies.get(SESSION_COOKIE) or "").split(".") if token]


def session_slot(token: str) -> str:
    """token 的代號：讓分頁記住自己用的是哪一個登入；從代號推不回 token。"""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()[:16]


def request_token(request: Request) -> Optional[str]:
    """這個請求用哪一個登入：先看 X-Session-Slot 標頭（fetch），再看 session_slot cookie（換頁、表單）。"""
    tokens = session_tokens(request)
    slot = request.headers.get(SLOT_HEADER) or request.cookies.get(SLOT_COOKIE)
    if not slot:
        return tokens[-1] if tokens else None
    return next((token for token in tokens if session_slot(token) == slot), None)


def find_session_user(request: Request) -> Optional[dict]:
    """找出這個分頁目前登入的使用者（見上面「每個分頁各自登入」）；沒登入或已過期回傳 None。"""
    token = request_token(request)
    if not token:
        return None
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute(
            f"""SELECT {USER_COLUMNS}
                FROM user_sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token = %s AND s.expires_at > NOW()
                  AND u.is_active AND u.status = 'approved'""",
            (token,),
        )
        return cursor.fetchone()


def get_current_user(request: Request) -> dict:
    """API 用的權限檢查：沒登入回 401。"""
    user = find_session_user(request)
    if user is None:
        raise HTTPException(status_code=401, detail="請先登入\nPlease log in first.")
    return user


def require_admin(user: dict = Depends(get_current_user)) -> dict:
    """API 用的權限檢查：只有管理員（系辦行政人員）可以使用。"""
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="只有管理員可以使用這個功能\nOnly administrators can use this feature.")
    return user


def require_login_page(request: Request) -> dict:
    """網頁用的權限檢查：沒登入時，瀏覽網頁會轉到登入頁（登入後回到原頁面）；
    送出表單或呼叫網址含 /api/ 的資料介面則回 401。"""
    user = find_session_user(request)
    if user is None:
        if request.method in ("GET", "HEAD") and "/api/" not in request.url.path:
            target = request.url.path + (f"?{request.url.query}" if request.url.query else "")
            raise HTTPException(status_code=303, headers={"Location": f"/login?next={quote(target)}"})
        raise HTTPException(status_code=401, detail="請先登入\nPlease log in first.")
    return user


def require_admin_page(user: dict = Depends(require_login_page)) -> dict:
    """網頁用的權限檢查：只有管理員（系辦行政人員）可以進入。"""
    if user["role"] != "admin":
        raise HTTPException(
            status_code=403,
            detail="只有管理員（系辦行政人員）可以使用這個頁面\nOnly administrators (department office staff) can use this page.",
        )
    return user


@router.get("/me")
def read_me(user: dict = Depends(get_current_user)):
    """目前登入的使用者；沒登入回 401。"""
    return user


LOGIN_BLOCKED = {
    "pending": "帳號還在審核中，管理員核准後才能登入\n"
               "Your account is awaiting approval. You can log in after an administrator approves it.",
    "rejected": "註冊申請沒有通過，請洽系辦\n"
                "Your registration was not approved. Please contact the department office.",
}


def authenticate_password(cursor, data: LoginInput):
    account = data.username.strip()
    # 帳號欄可以填帳號，也可以填註冊用的信箱（學生的帳號是學號）
    cursor.execute(
        f"SELECT {USER_COLUMNS}, u.password, u.status, u.is_active FROM users u "
        "WHERE u.username = %s OR LOWER(u.email) = LOWER(%s) "
        "ORDER BY u.username = %s DESC LIMIT 1",
        (account, account, account),
    )
    user = cursor.fetchone()
    # 密碼依會議決議以明碼儲存；用 compare_digest 比對，避免從回應時間猜出密碼
    if user is None or not secrets.compare_digest(
        user.pop("password").encode("utf-8"), data.password.encode("utf-8")
    ):
        logger.warning("登入失敗：帳號或密碼錯誤 account=%r", account)
        raise HTTPException(status_code=401, detail="帳號或密碼錯誤\nIncorrect username or password.")

    # 密碼正確才告訴對方帳號狀態，避免別人用來試探帳號
    status = user.pop("status")
    is_active = user.pop("is_active")
    if not is_active:
        logger.warning("登入失敗：帳號已停用 user_id=%s", user["id"])
        raise HTTPException(
            status_code=403,
            detail="帳號已停用，請洽系辦\nThis account has been disabled. Please contact the department office.",
        )
    if status != "approved":
        logger.warning("登入失敗：帳號狀態 %s user_id=%s", status, user["id"])
        raise HTTPException(
            status_code=403,
            detail=LOGIN_BLOCKED.get(status, "帳號尚未核准\nYour account has not been approved yet."),
        )

    return user


def create_session(cursor, user_id):
    token = secrets.token_urlsafe(32)
    cursor.execute(
        "INSERT INTO user_sessions (token, user_id, expires_at) "
        "VALUES (%s, %s, NOW() + %s)",
        (token, user_id, timedelta(hours=SESSION_HOURS)),
    )
    cursor.execute("DELETE FROM user_sessions WHERE expires_at <= NOW()")  # 順便清掉過期的

    return token


def add_browser_session(cursor, request: Request, token: str) -> list:
    """剛登入：把新的 token 加進這個瀏覽器的登入清單，其他分頁的登入不受影響。
    清單裡已登出、已過期的順便拿掉；超過 MAX_BROWSER_SESSIONS 個時，最早登入的直接登出。"""
    tokens = [old for old in session_tokens(request) if old != token]
    if tokens:
        cursor.execute(
            "SELECT token FROM user_sessions WHERE token = ANY(%s) AND expires_at > NOW()", (tokens,)
        )
        alive = {row["token"] for row in cursor.fetchall()}
        tokens = [old for old in tokens if old in alive]
    tokens.append(token)
    dropped = tokens[:-MAX_BROWSER_SESSIONS]
    if dropped:
        cursor.execute("DELETE FROM user_sessions WHERE token = ANY(%s)", (dropped,))
    return tokens[-MAX_BROWSER_SESSIONS:]


def set_session_cookies(response, tokens: list, active: Optional[str]):
    """把登入清單寫回 cookie；active 是這個分頁現在的登入（None = 這個分頁剛登出）。"""
    if not tokens:
        response.delete_cookie(SESSION_COOKIE, path="/")
        response.delete_cookie(SLOT_COOKIE, path="/")
        return
    # httponly：JavaScript 讀不到 token；samesite=lax：其他網站送來的表單不會帶上 cookie
    response.set_cookie(
        SESSION_COOKIE, ".".join(tokens),
        max_age=SESSION_HOURS * 3600, httponly=True, samesite="lax", path="/",
    )
    # 代號不是密碼，site-header.js 要能改寫，所以不設 httponly；關掉瀏覽器就會清掉
    response.set_cookie(
        SLOT_COOKIE, session_slot(active) if active else LOGGED_OUT_SLOT,
        samesite="lax", path="/",
    )


@router.post("/login")
def login(data: LoginInput, request: Request, response: Response):
    with db_connection() as connection, connection.cursor() as cursor:
        user = authenticate_password(cursor, data)
        token = create_session(cursor, user["id"])
        tokens = add_browser_session(cursor, request, token)

    logger.info("登入成功 user_id=%s username=%s role=%s", user["id"], user["username"], user["role"])
    set_session_cookies(response, tokens, token)
    # session_slot：登入頁的 login.js 把它記在這個分頁，之後這個分頁就用這個登入
    return {**user, "session_slot": session_slot(token)}


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response):
    """只登出這個分頁的帳號；同一個瀏覽器其他分頁的登入不受影響。"""
    token = request_token(request)
    if token:
        with db_connection() as connection, connection.cursor() as cursor:
            cursor.execute("DELETE FROM user_sessions WHERE token = %s RETURNING user_id", (token,))
            row = cursor.fetchone()
        if row is not None:
            logger.info("登出 user_id=%s", row["user_id"])
    set_session_cookies(response, [old for old in session_tokens(request) if old != token], None)
