import logging
import os
from pathlib import Path
from typing import Optional

import psycopg
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, Field, ValidationError
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from psycopg.rows import dict_row
from logging_config import setup_logging
from accounts import router as accounts_router
from google_login import router as google_router
from courses import router as courses_router
from auth import require_admin, require_admin_page, router as auth_router
from modules.reservations.admin_app import router as reservations_admin_router
from modules.reservations.controller import router as reservations_router
from modules.reservations.items_admin import router as reservations_items_router
from space_photos import PhotoSelection, save_photos, validate_photo_selection

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
RESERVATIONS_DIR = BASE_DIR / "modules" / "reservations"
load_dotenv(BASE_DIR / ".env")
setup_logging()
logger = logging.getLogger(__name__)
DATABASE_URL = os.getenv("DATABASE_URL")
SPACE_TYPES = {"研討室", "會議室", "會議廳", "一般教室", "階梯教室", "研究室", "辦公室", "系辦"}
FLOORS = {"B1", "1F", "2F", "3F", "4F", "5F"}

app = FastAPI(title="管理學院空間查詢 API", version="1.1.0")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
# 第二模組（借用預約）的 CSS、JS、圖片；模板用 reservations_static 這個名稱找檔案
app.mount("/reservations/static", StaticFiles(directory=RESERVATIONS_DIR / "static"),
          name="reservations_static")
# 手機版（React，原始碼在 mobile/）：在 mobile 資料夾執行 npm install、npm run build 後才有 dist，
# 沒有 build 過就不掛載，其他頁面照常
MOBILE_DIR = BASE_DIR / "mobile" / "dist"
if MOBILE_DIR.is_dir():
    app.mount("/m", StaticFiles(directory=MOBILE_DIR, html=True), name="mobile")
app.include_router(courses_router)
app.include_router(auth_router)
app.include_router(google_router)
app.include_router(accounts_router)
app.include_router(reservations_admin_router)  # /reservations/admin/...（要放在申請者路由前面）
app.include_router(reservations_items_router)  # /reservations/admin/items：物品管理
app.include_router(reservations_router)        # /reservations/...


@app.middleware("http")
async def no_cache_reservation_pages(request: Request, call_next):
    """借用預約的頁面含個人資料，不讓瀏覽器快取（沿用第二模組原本 dev_app.py 的設定）。"""
    response = await call_next(request)
    path = request.url.path
    if path.startswith("/reservations") and not path.startswith("/reservations/static/"):
        response.headers["Cache-Control"] = "no-store"
    return response

class SpaceInput(BaseModel):
    room_code: str = Field(min_length=1, max_length=20)
    room_name: str = Field(min_length=1, max_length=120)
    room_name_en: Optional[str] = Field(default=None, max_length=200)  # 英文名稱，選填
    space_type: str
    floor_code: str
    capacity: Optional[int] = Field(default=None, ge=0)
    management_unit: Optional[str] = Field(default=None, max_length=100)
    is_bookable: Optional[bool] = None
    notes: Optional[str] = None


class SpacePhotoInput(PhotoSelection):
    space: SpaceInput


def validate_space(space: SpaceInput):
    if space.space_type not in SPACE_TYPES:
        raise HTTPException(status_code=422, detail="不支援的空間類型\nUnsupported space type.")
    if space.floor_code not in FLOORS:
        raise HTTPException(status_code=422, detail="不支援的樓層\nUnsupported floor.")


def space_values(space: SpaceInput) -> dict:
    """要寫進資料庫的欄位（用欄位名稱對應 SQL，不依順序）；英文名稱空白就存 NULL"""
    values = space.model_dump()
    values["room_name_en"] = (space.room_name_en or "").strip() or None
    return values


def db_connection():
    if not DATABASE_URL:
        raise HTTPException(status_code=503, detail="尚未設定 DATABASE_URL\nDATABASE_URL is not set.")
    return psycopg.connect(DATABASE_URL, row_factory=dict_row)


@app.get("/")
def home():
    return FileResponse(STATIC_DIR / "index.html", headers={"Cache-Control": "no-cache"})


@app.get("/admin")
def admin_page(_: dict = Depends(require_admin_page)):
    return FileResponse(STATIC_DIR / "admin.html")


@app.get("/courses")
def courses_page():
    return FileResponse(STATIC_DIR / "courses.html")


@app.get("/login")
def login_page():
    return FileResponse(STATIC_DIR / "login.html")


@app.get("/register")
def register_page():
    return FileResponse(STATIC_DIR / "register.html")


@app.get("/admin/users")
def users_page(_: dict = Depends(require_admin_page)):
    return FileResponse(STATIC_DIR / "users.html")


@app.get("/api/admin/pending-reviews")
def pending_reviews(response: Response, _: dict = Depends(require_admin)):
    try:
        with db_connection() as connection, connection.cursor() as cursor:
            cursor.execute("""
                SELECT
                    (SELECT count(*) FROM courses WHERE status = 'pending') AS courses,
                    (SELECT count(*) FROM reservations
                     WHERE status IN ('已申請', '審核中')) AS reservations,
                    (SELECT count(*) FROM users WHERE status = 'pending') AS accounts
            """)
            counts = cursor.fetchone()
    except psycopg.Error as error:
        raise HTTPException(
            status_code=503,
            detail="目前無法取得待審核件數\nPending review counts are temporarily unavailable."
        ) from error

    response.headers["Cache-Control"] = "no-store"
    return counts


@app.get("/api/spaces")
def list_spaces(
    q: Optional[str] = Query(default=None, description="空間編號或名稱"),
    space_type: Optional[str] = Query(default=None),
    floor: Optional[str] = Query(default=None),
    min_capacity: Optional[int] = Query(default=None, ge=0),
    management_unit: Optional[str] = Query(default=None),
):
    if not DATABASE_URL:
        raise HTTPException(status_code=503, detail="尚未設定 DATABASE_URL\nDATABASE_URL is not set.")

    conditions = ["is_active = TRUE"]
    params = []
    if q:
        conditions.append("(room_code ILIKE %s OR room_name ILIKE %s OR room_name_en ILIKE %s)")
        params.extend([f"%{q}%", f"%{q}%", f"%{q}%"])
    if space_type:
        conditions.append("space_type = %s")
        params.append(space_type)
    if floor:
        conditions.append("floor_code = %s")
        params.append(floor)
    if min_capacity is not None:
        conditions.append("capacity >= %s")
        params.append(min_capacity)
    if management_unit:
        conditions.append("management_unit = %s")
        params.append(management_unit)

    sql = """
        SELECT space_id, room_code, room_name, room_name_en, space_type, floor_code,
               capacity, management_unit, is_bookable, notes,
               ARRAY(SELECT photo_id FROM space_photos WHERE space_id = spaces.space_id
                     ORDER BY position, photo_id) AS photo_ids
        FROM spaces
        WHERE """ + " AND ".join(conditions) + " ORDER BY floor_code, room_code"
    try:
        with psycopg.connect(DATABASE_URL, row_factory=dict_row) as connection:
            with connection.cursor() as cursor:
                cursor.execute(sql, params)
                return cursor.fetchall()
    except psycopg.Error as error:
        raise HTTPException(status_code=503, detail="資料庫連線或查詢失敗\nCould not connect to or query the database.") from error


@app.get("/api/spaces/{space_id}")
def get_space(space_id: int):
    if not DATABASE_URL:
        raise HTTPException(status_code=503, detail="尚未設定 DATABASE_URL\nDATABASE_URL is not set.")
    try:
        with psycopg.connect(DATABASE_URL, row_factory=dict_row) as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT space_id, room_code, room_name, room_name_en, space_type, floor_code,
                           capacity, management_unit, is_active, is_bookable, notes,
                           source_url, updated_at,
                           ARRAY(SELECT photo_id FROM space_photos WHERE space_id = spaces.space_id
                                 ORDER BY position, photo_id) AS photo_ids
                    FROM spaces WHERE space_id = %s
                    """,
                    (space_id,),
                )
                space = cursor.fetchone()
    except psycopg.Error as error:
        raise HTTPException(status_code=503, detail="資料庫連線或查詢失敗\nCould not connect to or query the database.") from error
    if space is None:
        raise HTTPException(status_code=404, detail="找不到這個空間\nSpace not found.")
    return space


@app.get("/api/spaces/{space_id}/photos/{photo_id}")
def get_space_photo(space_id: int, photo_id: int):
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute("""
            SELECT p.media_type, p.content
            FROM space_photos p JOIN spaces s ON s.space_id = p.space_id
            WHERE p.space_id = %s AND p.photo_id = %s AND s.is_active
        """, (space_id, photo_id))
        photo = cursor.fetchone()
    if photo is None:
        raise HTTPException(404, "找不到這張照片\nPhoto not found.")
    return Response(photo["content"], media_type=photo["media_type"], headers={
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff",
    })


def save_space(
    space: SpaceInput,
    user: dict,
    space_id: int | None = None,
    photo_edit: tuple[PhotoSelection, list[tuple[str, bytes]]] | None = None,
):
    validate_space(space)
    values = space_values(space)
    try:
        with db_connection() as connection, connection.cursor() as cursor:
            if space_id is None:
                cursor.execute("""INSERT INTO spaces (room_code, room_name, room_name_en, space_type,
                    floor_code, capacity, management_unit, is_bookable, notes)
                    VALUES (%(room_code)s, %(room_name)s, %(room_name_en)s, %(space_type)s,
                    %(floor_code)s, %(capacity)s, %(management_unit)s, %(is_bookable)s, %(notes)s)
                    RETURNING space_id""", values)
            else:
                cursor.execute("""UPDATE spaces SET room_code=%(room_code)s, room_name=%(room_name)s,
                    room_name_en=%(room_name_en)s, space_type=%(space_type)s, floor_code=%(floor_code)s,
                    capacity=%(capacity)s, management_unit=%(management_unit)s,
                    is_bookable=%(is_bookable)s, notes=%(notes)s,
                    updated_at=NOW() WHERE space_id=%(space_id)s RETURNING space_id""",
                    {**values, "space_id": space_id})
            saved = cursor.fetchone()
            if saved is None:
                raise HTTPException(404, "找不到這個空間\nSpace not found.")
            if photo_edit is not None:
                save_photos(cursor, saved["space_id"], *photo_edit)
    except psycopg.errors.UniqueViolation as error:
        raise HTTPException(status_code=409, detail="空間編號已存在\nThis room code already exists.") from error
    logger.info("管理員 user_id=%s %s空間 space_id=%s room_code=%r",
                user["id"], "新增" if space_id is None else "修改", saved["space_id"], space.room_code)
    return saved


@app.post("/api/admin/spaces", status_code=201)
def create_space(space: SpaceInput, user: dict = Depends(require_admin)):
    return save_space(space, user)


@app.put("/api/admin/spaces/{space_id}")
def update_space(space_id: int, space: SpaceInput, user: dict = Depends(require_admin)):
    return save_space(space, user, space_id)


def save_space_with_photos(details: str, uploads: list[UploadFile], user: dict, space_id: int | None = None):
    try:
        selection = SpacePhotoInput.model_validate_json(details)
    except ValidationError as error:
        raise HTTPException(422, "請檢查空間欄位與照片數量\nCheck the space fields and photo count.") from error
    photos = validate_photo_selection(selection, uploads)
    return save_space(selection.space, user, space_id, photo_edit=(selection, photos))


@app.post("/api/admin/spaces/with-photos", status_code=201)
def create_space_with_photos(
    details: str = Form(),
    uploads: list[UploadFile] | None = File(None),
    user: dict = Depends(require_admin),
):
    return save_space_with_photos(details, uploads or [], user)


@app.put("/api/admin/spaces/{space_id}/with-photos")
def update_space_with_photos(
    space_id: int,
    details: str = Form(),
    uploads: list[UploadFile] | None = File(None),
    user: dict = Depends(require_admin),
):
    return save_space_with_photos(details, uploads or [], user, space_id)


@app.delete("/api/admin/spaces/{space_id}", status_code=204)
def delete_space(space_id: int, user: dict = Depends(require_admin)):
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute("DELETE FROM spaces WHERE space_id=%s", (space_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="找不到這個空間\nSpace not found.")
    logger.info("管理員 user_id=%s 刪除空間 space_id=%s", user["id"], space_id)
