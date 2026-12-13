"""全組共用登入：三個模組都用這裡的登入、登出與權限檢查。"""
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

SESSION_COOKIE = "session_token"
SESSION_HOURS = 8  # 登入後 8 小時內有效

# 回傳給前端的使用者欄位（不含密碼）
USER_COLUMNS = "u.id, u.username, u.name, u.role, u.department, u.email, u.phone"


class LoginInput(BaseModel):
    username: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=1, max_length=100)


def db_connection():
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(status_code=503, detail="尚未設定 DATABASE_URL")
    try:
        return psycopg.connect(database_url, row_factory=dict_row)
    except psycopg.OperationalError as error:
        raise HTTPException(status_code=503, detail="資料庫連線失敗") from error


def find_session_user(request: Request) -> Optional[dict]:
    """依瀏覽器 cookie 找出目前登入的使用者；沒登入或已過期回傳 None。"""
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        return None
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute(
            f"""SELECT {USER_COLUMNS}
                FROM user_sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token = %s AND s.expires_at > NOW() AND u.is_active""",
            (token,),
        )
        return cursor.fetchone()


def get_current_user(request: Request) -> dict:
    """API 用的權限檢查：沒登入回 401。"""
    user = find_session_user(request)
    if user is None:
        raise HTTPException(status_code=401, detail="請先登入")
    return user


def require_admin(user: dict = Depends(get_current_user)) -> dict:
    """API 用的權限檢查：只有管理員（系辦行政人員）可以使用。"""
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="只有管理員可以使用這個功能")
    return user


def require_login_page(request: Request) -> dict:
    """網頁用的權限檢查：沒登入時，瀏覽網頁會轉到登入頁（登入後回到原頁面）；
    送出表單或呼叫網址含 /api/ 的資料介面則回 401。"""
    user = find_session_user(request)
    if user is None:
        if request.method in ("GET", "HEAD") and "/api/" not in request.url.path:
            target = request.url.path + (f"?{request.url.query}" if request.url.query else "")
            raise HTTPException(status_code=303, headers={"Location": f"/login?next={quote(target)}"})
        raise HTTPException(status_code=401, detail="請先登入")
    return user


def require_admin_page(user: dict = Depends(require_login_page)) -> dict:
    """網頁用的權限檢查：只有管理員（系辦行政人員）可以進入。"""
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="只有管理員（系辦行政人員）可以使用這個頁面")
    return user


@router.get("/me")
def read_me(user: dict = Depends(get_current_user)):
    """目前登入的使用者；沒登入回 401。"""
    return user


@router.post("/login")
def login(data: LoginInput, response: Response):
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute(
            f"SELECT {USER_COLUMNS}, u.password FROM users u "
            "WHERE u.username = %s AND u.is_active",
            (data.username,),
        )
        user = cursor.fetchone()
        # 密碼依會議決議以明碼儲存；用 compare_digest 比對，避免從回應時間猜出密碼
        if user is None or not secrets.compare_digest(
            user.pop("password").encode("utf-8"), data.password.encode("utf-8")
        ):
            raise HTTPException(status_code=401, detail="帳號或密碼錯誤")

        token = secrets.token_urlsafe(32)
        cursor.execute(
            "INSERT INTO user_sessions (token, user_id, expires_at) "
            "VALUES (%s, %s, NOW() + %s)",
            (token, user["id"], timedelta(hours=SESSION_HOURS)),
        )
        cursor.execute("DELETE FROM user_sessions WHERE expires_at <= NOW()")  # 順便清掉過期的

    # httponly：JavaScript 讀不到 token；samesite=lax：其他網站送來的表單不會帶上 cookie
    response.set_cookie(
        SESSION_COOKIE, token,
        max_age=SESSION_HOURS * 3600, httponly=True, samesite="lax", path="/",
    )
    return user


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response):
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        with db_connection() as connection, connection.cursor() as cursor:
            cursor.execute("DELETE FROM user_sessions WHERE token = %s", (token,))
    response.delete_cookie(SESSION_COOKIE, path="/")
