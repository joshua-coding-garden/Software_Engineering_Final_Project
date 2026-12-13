import os
from pathlib import Path

import psycopg
from psycopg.rows import dict_row
from dotenv import load_dotenv

# 與 main.py 共用專案根目錄的 .env（DATABASE_URL），三個模組連同一個資料庫
PROJECT_DIR = Path(__file__).resolve().parents[2]

load_dotenv(PROJECT_DIR / ".env")


def get_connection():
    database_url = os.getenv("DATABASE_URL")

    if not database_url:
        raise RuntimeError("尚未在專案根目錄的 .env 設定 DATABASE_URL")

    return psycopg.connect(
        database_url,
        row_factory=dict_row
    )
