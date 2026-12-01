import os
from pathlib import Path
from typing import Optional

import psycopg
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from psycopg.rows import dict_row

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
load_dotenv(BASE_DIR / ".env")
DATABASE_URL = os.getenv("DATABASE_URL")

app = FastAPI(title="管理學院空間查詢 API", version="1.1.0")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
def home():
    return FileResponse(STATIC_DIR / "index.html")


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
