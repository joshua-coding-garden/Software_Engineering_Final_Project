"""匯入示範資料：python scripts/seed_demo.py

要先執行 alembic upgrade head 建好資料表。可以重複執行，已經有的資料不會重複新增。
"""
import os
import sys
from pathlib import Path

import psycopg
from dotenv import load_dotenv

PROJECT_DIR = Path(__file__).resolve().parents[1]
SEED_FILE = PROJECT_DIR / "seeds" / "demo.sql"


def main() -> None:
    load_dotenv(PROJECT_DIR / ".env")
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        sys.exit("尚未在專案根目錄的 .env 設定 DATABASE_URL")

    with psycopg.connect(database_url, autocommit=True) as connection:
        connection.execute(SEED_FILE.read_text(encoding="utf-8"))
    print("示範資料匯入完成")


if __name__ == "__main__":
    main()
