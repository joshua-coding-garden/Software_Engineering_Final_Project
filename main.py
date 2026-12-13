import os
from pathlib import Path
from typing import Optional

import psycopg
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.security import HTTPBasic, HTTPBasicCredentials
from pydantic import BaseModel, Field
import secrets
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from psycopg.rows import dict_row
from courses import router as courses_router
from auth import router as auth_router

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
load_dotenv(BASE_DIR / ".env")
DATABASE_URL = os.getenv("DATABASE_URL")
ADMIN_USERNAME = os.getenv("ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD")
SPACE_TYPES = {"研討室", "會議室", "會議廳", "一般教室", "階梯教室", "研究室", "辦公室", "系辦"}
FLOORS = {"B1", "1F", "2F", "3F", "4F", "5F"}
security = HTTPBasic()

app = FastAPI(title="管理學院空間查詢 API", version="1.1.0")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
app.include_router(courses_router)
app.include_router(auth_router)

class SpaceInput(BaseModel):
    room_code: str = Field(min_length=1, max_length=20)
    room_name: str = Field(min_length=1, max_length=120)
    space_type: str
    floor_code: str
    capacity: Optional[int] = Field(default=None, ge=0)
    management_unit: Optional[str] = Field(default=None, max_length=100)
    is_bookable: Optional[bool] = None
    notes: Optional[str] = None


def require_admin(credentials: HTTPBasicCredentials = Depends(security)):
    if not ADMIN_PASSWORD:
        raise HTTPException(status_code=503, detail="請先在 .env 設定 ADMIN_PASSWORD")
    if not (secrets.compare_digest(credentials.username, ADMIN_USERNAME) and
            secrets.compare_digest(credentials.password, ADMIN_PASSWORD)):
        raise HTTPException(status_code=401, detail="管理員帳號或密碼錯誤",
                            headers={"WWW-Authenticate": "Basic"})
    return credentials.username


def validate_space(space: SpaceInput):
    if space.space_type not in SPACE_TYPES:
        raise HTTPException(status_code=422, detail="不支援的空間類型")
    if space.floor_code not in FLOORS:
        raise HTTPException(status_code=422, detail="不支援的樓層")


def db_connection():
    if not DATABASE_URL:
        raise HTTPException(status_code=503, detail="尚未設定 DATABASE_URL")
    return psycopg.connect(DATABASE_URL, row_factory=dict_row)


@app.get("/")
def home():
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/admin")
def admin_page():
    return FileResponse(STATIC_DIR / "admin.html")


@app.get("/courses")
def courses_page():
    return FileResponse(STATIC_DIR / "courses.html")


@app.get("/login")
def login_page():
    return FileResponse(STATIC_DIR / "login.html")

@app.get("/api/spaces")
def list_spaces(
    q: Optional[str] = Query(default=None, description="空間編號或名稱"),
    space_type: Optional[str] = Query(default=None),
    floor: Optional[str] = Query(default=None),
    min_capacity: Optional[int] = Query(default=None, ge=0),
    management_unit: Optional[str] = Query(default=None),
):
    if not DATABASE_URL:
        raise HTTPException(status_code=503, detail="尚未設定 DATABASE_URL")

    conditions = ["is_active = TRUE"]
    params = []
    if q:
        conditions.append("(room_code ILIKE %s OR room_name ILIKE %s)")
        params.extend([f"%{q}%", f"%{q}%"])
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
        SELECT space_id, room_code, room_name, space_type, floor_code,
               capacity, management_unit, is_bookable, notes
        FROM spaces
        WHERE """ + " AND ".join(conditions) + " ORDER BY floor_code, room_code"
    try:
        with psycopg.connect(DATABASE_URL, row_factory=dict_row) as connection:
            with connection.cursor() as cursor:
                cursor.execute(sql, params)
                return cursor.fetchall()
    except psycopg.Error as error:
        raise HTTPException(status_code=503, detail="資料庫連線或查詢失敗") from error


@app.get("/api/spaces/{space_id}")
def get_space(space_id: int):
    if not DATABASE_URL:
        raise HTTPException(status_code=503, detail="尚未設定 DATABASE_URL")
    try:
        with psycopg.connect(DATABASE_URL, row_factory=dict_row) as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT space_id, room_code, room_name, space_type, floor_code,
                           capacity, management_unit, is_active, is_bookable, notes,
                           source_url, updated_at
                    FROM spaces WHERE space_id = %s
                    """,
                    (space_id,),
                )
                space = cursor.fetchone()
    except psycopg.Error as error:
        raise HTTPException(status_code=503, detail="資料庫連線或查詢失敗") from error
    if space is None:
        raise HTTPException(status_code=404, detail="找不到這個空間")
    return space


@app.get("/api/admin/session")
def admin_session(_: str = Depends(require_admin)):
    return {"authenticated": True}


@app.post("/api/admin/spaces", status_code=201)
def create_space(space: SpaceInput, _: str = Depends(require_admin)):
    validate_space(space)
    try:
        with db_connection() as connection, connection.cursor() as cursor:
            cursor.execute("""INSERT INTO spaces (room_code, room_name, space_type, floor_code,
                capacity, management_unit, is_bookable, notes) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)
                RETURNING space_id""", tuple(space.model_dump().values()))
            return {"space_id": cursor.fetchone()["space_id"]}
    except psycopg.errors.UniqueViolation as error:
        raise HTTPException(status_code=409, detail="空間編號已存在") from error


@app.put("/api/admin/spaces/{space_id}")
def update_space(space_id: int, space: SpaceInput, _: str = Depends(require_admin)):
    validate_space(space)
    try:
        with db_connection() as connection, connection.cursor() as cursor:
            cursor.execute("""UPDATE spaces SET room_code=%s, room_name=%s, space_type=%s,
                floor_code=%s, capacity=%s, management_unit=%s, is_bookable=%s, notes=%s,
                updated_at=NOW() WHERE space_id=%s RETURNING space_id""",
                (*space.model_dump().values(), space_id))
            if cursor.fetchone() is None:
                raise HTTPException(status_code=404, detail="找不到這個空間")
            return {"space_id": space_id}
    except psycopg.errors.UniqueViolation as error:
        raise HTTPException(status_code=409, detail="空間編號已存在") from error


@app.delete("/api/admin/spaces/{space_id}", status_code=204)
def delete_space(space_id: int, _: str = Depends(require_admin)):
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute("DELETE FROM spaces WHERE space_id=%s", (space_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="找不到這個空間")
