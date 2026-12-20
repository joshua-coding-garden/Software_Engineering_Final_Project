"""帳號註冊與管理：學生、老師註冊；管理員審核、編輯與刪除帳號、產生老師邀請碼、查看系統日誌。"""
import logging
import re
import secrets
from datetime import timedelta
from typing import Literal, Optional

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from auth import db_connection, require_admin
from logging_config import read_recent_logs

router = APIRouter(prefix="/api", tags=["帳號管理"])
logger = logging.getLogger(__name__)

# 學生用學校信箱註冊：s學號@mail1.ncnu.edu.tw，帳號就是學號
STUDENT_EMAIL = re.compile(r"s(\d{8,10})@mail1\.ncnu\.edu\.tw")
# 中文姓名；原住民族姓名中間可以有間隔號，例如「瓦歷斯·諾幹」
CHINESE_NAME = re.compile(r"[一-鿿]+(?:[·‧・][一-鿿]+)*")
EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
USERNAME = re.compile(r"[A-Za-z0-9_.-]{3,50}")

# 邀請碼不用 0、O、1、I、L，避免看錯
INVITE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
INVITE_LENGTH = 8

USER_FIELDS = ("id, username, name, role, department, email, phone, student_id, "
               "status, is_active, created_at")

# 錯誤訊息都是「中文\nEnglish」：前端的 setBi()（static/site-header.js）會分成中文一行、英文小字一行
UNIQUE_MESSAGES = {
    "users_username_key": "這個帳號已經有人使用\nThis username is already taken.",
    "users_email_key": "這個信箱已經註冊過\nThis email address is already registered.",
    "users_student_id_key": "這個學號已經註冊過\nThis student ID is already registered.",
}
# 學生註冊時這三個重複：學號（帳號就是學號）或學校信箱已經註冊過
STUDENT_DUPLICATE_KEYS = ("users_username_key", "users_email_key", "users_student_id_key")

INVITE_SELECT = """
    SELECT i.code, i.note, i.created_at, i.expires_at, i.used_at,
           c.name AS created_by_name,
           u.name AS used_by_name, u.username AS used_by_username,
           CASE WHEN i.used_at IS NOT NULL THEN 'used'
                WHEN i.expires_at <= NOW() THEN 'expired'
                ELSE 'unused' END AS state
    FROM invite_codes i
    LEFT JOIN users c ON c.id = i.created_by
    LEFT JOIN users u ON u.id = i.used_by
"""


class RegisterInput(BaseModel):
    role: Literal["student", "teacher"]
    email: str = Field(max_length=150)
    name: str = Field(max_length=100)
    department: str = Field(max_length=100)
    phone: Optional[str] = Field(default=None, max_length=30)
    password: str = Field(max_length=100)
    username: Optional[str] = Field(default=None, max_length=50)      # 只有老師要填
    invite_code: Optional[str] = Field(default=None, max_length=20)   # 只有老師要填
    confirmed: bool = False  # 前端二次確認學號、姓名後才會是 True


class UserUpdate(BaseModel):
    """管理員編輯帳號：沒送的欄位不改；密碼留空不改。"""
    name: Optional[str] = Field(default=None, max_length=100)
    role: Optional[Literal["admin", "teacher", "student"]] = None
    department: Optional[str] = Field(default=None, max_length=100)
    email: Optional[str] = Field(default=None, max_length=150)
    phone: Optional[str] = Field(default=None, max_length=30)
    student_id: Optional[str] = Field(default=None, max_length=20)
    status: Optional[Literal["pending", "approved", "rejected"]] = None
    is_active: Optional[bool] = None
    password: Optional[str] = Field(default=None, max_length=100)


class InviteInput(BaseModel):
    note: Optional[str] = Field(default=None, max_length=100)
    days: int = Field(default=14, ge=1, le=90)


def blank_to_none(value: Optional[str]) -> Optional[str]:
    value = (value or "").strip()
    return value or None


def check_password(password: str):
    if not 6 <= len(password) <= 100:
        raise HTTPException(status_code=422, detail="密碼要 6 到 100 個字元\nPassword must be 6–100 characters.")


def check_chinese_name(name: str):
    if not (2 <= len(name) <= 20 and CHINESE_NAME.fullmatch(name)):
        raise HTTPException(
            status_code=422,
            detail="姓名請填中文全名（至少 2 個中文字）\nPlease enter your full name in Chinese (at least 2 characters).",
        )


def check_email(email: str):
    if not EMAIL.fullmatch(email):
        raise HTTPException(status_code=422, detail="請輸入有效的電子郵件\nPlease enter a valid email address.")


def unique_error(error: psycopg.errors.UniqueViolation) -> HTTPException:
    message = UNIQUE_MESSAGES.get(error.diag.constraint_name,
                                  "資料重複，請檢查後再送出\nSome of this data already exists. Please check and try again.")
    return HTTPException(status_code=409, detail=message)


# ===== 註冊（不用登入）=====

@router.post("/register", status_code=201)
def register(data: RegisterInput):
    """學生：學校信箱＋中文姓名，註冊後等管理員審核；學號、學校信箱都只能註冊一次（資料庫的 UNIQUE 擋重複），姓名不限制。
    老師：輸入邀請碼，註冊後直接可以登入。
    """
    if not data.confirmed:
        raise HTTPException(status_code=422,
                            detail="請先確認資料正確再送出\nPlease confirm your details before submitting.")
    email = data.email.strip().lower()
    name = data.name.strip()
    department = data.department.strip()
    if not name or not department:
        raise HTTPException(status_code=422,
                            detail="請填寫姓名和系所\nPlease enter your name and department.")
    check_password(data.password)

    code = None
    student_id = None
    if data.role == "student":
        match = STUDENT_EMAIL.fullmatch(email)
        if match is None:
            raise HTTPException(status_code=422,
                                detail="學生請用學校信箱註冊，格式是 s學號@mail1.ncnu.edu.tw\n"
                                       "Students must register with their school email: s<student ID>@mail1.ncnu.edu.tw")
        check_chinese_name(name)
        student_id = match.group(1)
        username = student_id
        status = "pending"
    else:
        check_email(email)
        username = (data.username or "").strip()
        if not USERNAME.fullmatch(username):
            raise HTTPException(status_code=422,
                                detail="帳號請用 3 到 50 個英文字母、數字或 _ . -\n"
                                       "Username must be 3–50 letters, digits, or _ . -")
        code = (data.invite_code or "").strip().upper()
        if not code:
            raise HTTPException(status_code=422,
                                detail="老師註冊要輸入系辦給的邀請碼\n"
                                       "Teachers must enter the invite code from the department office.")
        status = "approved"

    try:
        with db_connection() as connection, connection.cursor() as cursor:
            if code is not None:
                # FOR UPDATE：同一組邀請碼同時被兩個人送出時，只有一個人能用
                cursor.execute(
                    """SELECT code FROM invite_codes
                       WHERE code = %s AND used_at IS NULL AND expires_at > NOW()
                       FOR UPDATE""",
                    (code,),
                )
                if cursor.fetchone() is None:
                    logger.warning("老師註冊失敗：邀請碼無效 code=%r", code)
                    raise HTTPException(status_code=422,
                                        detail="邀請碼不正確、已經用過或已過期\n"
                                               "The invite code is wrong, already used, or expired.")

            cursor.execute(
                """INSERT INTO users (username, password, name, role, department, email,
                                      phone, student_id, status)
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
                (username, data.password, name, data.role, department, email,
                 blank_to_none(data.phone), student_id, status),
            )
            user_id = cursor.fetchone()["id"]

            if code is not None:
                cursor.execute(
                    "UPDATE invite_codes SET used_by = %s, used_at = NOW() WHERE code = %s",
                    (user_id, code),
                )
    except psycopg.errors.UniqueViolation as error:
        # 學生用學號和學校信箱限制：兩個都只能註冊一次（資料庫的 UNIQUE 擋）。
        # 學生的帳號就是學號，所以帳號重複也是學號重複
        constraint = error.diag.constraint_name
        if data.role == "student" and constraint in STUDENT_DUPLICATE_KEYS:
            logger.warning("學生註冊失敗：%s 重複 username=%s", constraint, username)
            if constraint == "users_email_key":
                taken, taken_en = f"信箱 {email} 已經註冊過", f"The email {email} is already registered."
            else:
                taken, taken_en = f"學號 {student_id} 已經註冊過", f"Student ID {student_id} is already registered."
            raise HTTPException(status_code=409,
                                detail=f"{taken}，一個學號、一個學校信箱都只能註冊一次\n"
                                       f"{taken_en} Each student ID and school email can be registered only once.") from error
        raise unique_error(error) from error

    logger.info("註冊 user_id=%s username=%s role=%s status=%s invite_code=%s",
                user_id, username, data.role, status, code)
    return {"username": username, "role": data.role, "status": status}


# ===== 帳號管理（限管理員）=====

@router.get("/admin/users")
def list_users(_: dict = Depends(require_admin)):
    """所有帳號；等待審核的排最前面。篩選在前端做。
    department_en：系所英文，查 departments 中英對照表，查不到就是 None（畫面只顯示中文）
    enrollment_count、google_linked：刪除帳號時會一起刪掉的資料（刪除前的確認視窗列出來）
    course_count、reservation_count：有的話不能刪除帳號（見 delete_user）
    """
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute(
            f"SELECT {USER_FIELDS}, "
            "(SELECT d.name_en FROM departments d WHERE d.name = users.department) AS department_en, "
            "(SELECT count(*) FROM course_enrollments e WHERE e.user_id = users.id) AS enrollment_count, "
            "EXISTS (SELECT 1 FROM google_account_links g WHERE g.user_id = users.id) AS google_linked, "
            "(SELECT count(*) FROM courses c WHERE c.teacher_id = users.id) AS course_count, "
            "(SELECT count(*) FROM reservations r WHERE r.user_id = users.id) AS reservation_count "
            "FROM users "
            "ORDER BY status = 'pending' DESC, created_at DESC, id"
        )
        return cursor.fetchall()


@router.patch("/admin/users/{user_id}")
def update_user(user_id: int, data: UserUpdate, admin: dict = Depends(require_admin)):
    changes = data.model_dump(exclude_unset=True)

    for field in ("role", "status", "is_active"):
        if field in changes and changes[field] is None:
            del changes[field]
    if "name" in changes:
        changes["name"] = (changes["name"] or "").strip()
        if not changes["name"]:
            raise HTTPException(status_code=422, detail="姓名不能空白\nName cannot be blank.")
    if "department" in changes:
        changes["department"] = (changes["department"] or "").strip()
    if "email" in changes:
        changes["email"] = blank_to_none(changes["email"])
        if changes["email"] is not None:
            changes["email"] = changes["email"].lower()
            check_email(changes["email"])
    if "phone" in changes:
        changes["phone"] = blank_to_none(changes["phone"])
    if "student_id" in changes:
        changes["student_id"] = blank_to_none(changes["student_id"])
        if changes["student_id"] is not None and not changes["student_id"].isdigit():
            raise HTTPException(status_code=422, detail="學號只能是數字\nStudent ID must contain digits only.")
    if "password" in changes:
        if not changes["password"]:
            del changes["password"]  # 留空 = 不改密碼
        else:
            check_password(changes["password"])

    try:
        with db_connection() as connection, connection.cursor() as cursor:
            cursor.execute(f"SELECT {USER_FIELDS} FROM users WHERE id = %s FOR UPDATE", (user_id,))
            current = cursor.fetchone()
            if current is None:
                raise HTTPException(status_code=404, detail="找不到這個帳號\nAccount not found.")

            # 只留下真的有變的欄位（表單整份送出時，沒改的欄位不算）
            changes = {field: value for field, value in changes.items()
                       if field == "password" or current[field] != value}
            if not changes:
                return current

            # 退回註冊 = 刪除帳號（DELETE /api/admin/users/{id}），不能再把帳號改成「未通過」
            if changes.get("status") == "rejected":
                raise HTTPException(status_code=422,
                                    detail="不能改成「未通過」：要退回註冊申請，請按「等待審核的註冊」的「退回」，帳號會直接刪除；"
                                           "已核准的帳號要禁止登入，請把帳號改成停用\n"
                                           "Accounts can no longer be set to Rejected. To reject a registration, use Reject under "
                                           "Registrations Awaiting Review (the account is deleted). To stop an approved account "
                                           "from logging in, set it to Disabled.")

            if user_id == admin["id"] and changes.keys() & {"role", "status", "is_active"}:
                raise HTTPException(status_code=422,
                                    detail="不能變更自己的身分、審核狀態或停用自己的帳號\n"
                                           "You cannot change your own role or review status, or disable your own account.")

            # 欄位名稱只會是 UserUpdate 裡定義的欄位，不會是使用者輸入的字
            assignments = ", ".join(f"{field} = %s" for field in changes)
            cursor.execute(
                f"UPDATE users SET {assignments} WHERE id = %s RETURNING {USER_FIELDS}",
                (*changes.values(), user_id),
            )
            updated = cursor.fetchone()

            # 身分、狀態、密碼改了：讓對方重新登入，新的權限才會生效
            if user_id != admin["id"] and changes.keys() & {"role", "status", "is_active", "password"}:
                cursor.execute("DELETE FROM user_sessions WHERE user_id = %s", (user_id,))
    except psycopg.errors.UniqueViolation as error:
        raise unique_error(error) from error

    summary = {field: changes[field] for field in ("role", "status", "is_active") if field in changes}
    logger.info("管理員 user_id=%s 修改帳號 user_id=%s 欄位=%s %s",
                admin["id"], user_id, ",".join(sorted(changes)), summary or "")
    return updated


@router.delete("/admin/users/{user_id}", status_code=204)
def delete_user(user_id: int, admin: dict = Depends(require_admin)):
    """刪除帳號（限管理員），刪了不能復原。兩個地方會用到：
    - 「等待審核的註冊」的「退回」：退回註冊 = 直接刪除帳號，對方可以用同一個學號、信箱重新註冊。
    - 「編輯帳號」的「刪除帳號」：任何狀態的帳號都可以刪。
    選課紀錄、Google 登入綁定、登入狀態會一起刪除（資料表設定 ON DELETE CASCADE）；
    用過的邀請碼保留，只是「使用者」變成空白。
    不能刪自己；有授課課程或借用預約紀錄的帳號不能刪（刪了會留下沒有老師的課、找不到申請人的預約），請改成停用。
    """
    if user_id == admin["id"]:
        raise HTTPException(status_code=422, detail="不能刪除自己的帳號\nYou cannot delete your own account.")
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute("SELECT id, username, name, role, status FROM users WHERE id = %s FOR UPDATE", (user_id,))
        user = cursor.fetchone()
        if user is None:
            raise HTTPException(status_code=404, detail="找不到這個帳號\nAccount not found.")
        cursor.execute("SELECT count(*) AS n FROM courses WHERE teacher_id = %s", (user_id,))
        courses = cursor.fetchone()["n"]
        if courses:
            raise HTTPException(status_code=409,
                                detail=f"這個帳號有 {courses} 門授課課程，不能刪除；請先把課程改給別的老師或刪除，或把帳號改成停用\n"
                                       f"This account teaches {courses} course(s), so it cannot be deleted. Reassign or "
                                       "delete those courses first, or disable the account instead.")
        cursor.execute("SELECT count(*) AS n FROM reservations WHERE user_id = %s", (user_id,))
        reservations = cursor.fetchone()["n"]
        if reservations:
            raise HTTPException(status_code=409,
                                detail=f"這個帳號有 {reservations} 筆借用預約紀錄，不能刪除，請把帳號改成停用\n"
                                       f"This account has {reservations} reservation(s), so it cannot be deleted. "
                                       "Please disable it instead.")
        try:
            cursor.execute("DELETE FROM users WHERE id = %s", (user_id,))
        except psycopg.errors.ForeignKeyViolation as error:
            # 上面檢查過了；這裡是保險（例如以後新增了參照 users 的資料表）
            raise HTTPException(status_code=409,
                                detail="這個帳號還有其他資料參照它，不能刪除，請把帳號改成停用\n"
                                       "Other records still refer to this account, so it cannot be deleted. "
                                       "Please disable it instead.") from error

    action = "退回註冊並刪除帳號" if user["status"] == "pending" else "刪除帳號"
    logger.info("管理員 user_id=%s %s user_id=%s username=%s role=%s status=%s",
                admin["id"], action, user_id, user["username"], user["role"], user["status"])


# ===== 老師邀請碼（限管理員）=====

@router.get("/admin/invite-codes")
def list_invite_codes(_: dict = Depends(require_admin)):
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute(INVITE_SELECT + " ORDER BY i.created_at DESC")
        return cursor.fetchall()


@router.post("/admin/invite-codes", status_code=201)
def create_invite_code(data: InviteInput, admin: dict = Depends(require_admin)):
    with db_connection() as connection, connection.cursor() as cursor:
        for _ in range(5):  # 萬一產生到重複的碼就重來
            code = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(INVITE_LENGTH))
            cursor.execute(
                """INSERT INTO invite_codes (code, note, created_by, expires_at)
                   VALUES (%s, %s, %s, NOW() + %s)
                   ON CONFLICT (code) DO NOTHING RETURNING code""",
                (code, blank_to_none(data.note), admin["id"], timedelta(days=data.days)),
            )
            if cursor.fetchone() is not None:
                break
        else:
            raise HTTPException(status_code=503, detail="產生邀請碼失敗，請再試一次\nCould not create an invite code. Please try again.")
        cursor.execute(INVITE_SELECT + " WHERE i.code = %s", (code,))
        created = cursor.fetchone()

    logger.info("管理員 user_id=%s 產生邀請碼 code=%s 有效 %s 天", admin["id"], code, data.days)
    return created


@router.delete("/admin/invite-codes/{code}", status_code=204)
def delete_invite_code(code: str, admin: dict = Depends(require_admin)):
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute("SELECT used_at FROM invite_codes WHERE code = %s", (code,))
        row = cursor.fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="找不到這組邀請碼\nInvite code not found.")
        if row["used_at"] is not None:
            raise HTTPException(status_code=409, detail="已經用過的邀請碼要留著當紀錄，不能刪除\n"
                                                        "Used invite codes are kept as records and cannot be deleted.")
        cursor.execute("DELETE FROM invite_codes WHERE code = %s", (code,))
    logger.info("管理員 user_id=%s 刪除邀請碼 code=%s", admin["id"], code)


# ===== 系統日誌（限管理員）=====

@router.get("/admin/logs")
def recent_logs(limit: int = Query(default=200, ge=1, le=1000),
                _: dict = Depends(require_admin)):
    """最近的系統日誌，最新的在最前面。"""
    return read_recent_logs(limit)
