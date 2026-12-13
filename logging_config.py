"""全站日誌：同時寫到終端機和 logs/app.log（超過 1 MB 會換檔，最多留 3 個舊檔）。

各模組用 logging.getLogger(__name__) 取得 logger，記錄「誰在什麼時候做了什麼」，
不記錄密碼。管理員可以在「帳號管理 → 系統日誌」看最近的紀錄。
"""
import logging
from collections import deque
from logging.handlers import RotatingFileHandler
from pathlib import Path

LOG_DIR = Path(__file__).resolve().parent / "logs"
LOG_FILE = LOG_DIR / "app.log"
LOG_FORMAT = "%(asctime)s %(levelname)s [%(name)s] %(message)s"
DATE_FORMAT = "%Y-%m-%d %H:%M:%S"


def setup_logging() -> None:
    root = logging.getLogger()
    # uvicorn --reload 重新載入時不要重複加 handler
    if any(getattr(handler, "baseFilename", None) == str(LOG_FILE) for handler in root.handlers):
        return

    LOG_DIR.mkdir(exist_ok=True)
    formatter = logging.Formatter(LOG_FORMAT, DATE_FORMAT)

    file_handler = RotatingFileHandler(LOG_FILE, maxBytes=1_000_000, backupCount=3,
                                       encoding="utf-8")
    file_handler.setFormatter(formatter)
    console_handler = logging.StreamHandler()
    console_handler.setFormatter(formatter)

    root.addHandler(file_handler)
    root.addHandler(console_handler)
    root.setLevel(logging.INFO)


def read_recent_logs(limit: int) -> list[str]:
    """最近的 limit 行日誌，最新的在最前面。"""
    if not LOG_FILE.exists():
        return []
    with LOG_FILE.open(encoding="utf-8", errors="replace") as file:
        lines = deque(file, maxlen=limit)
    return [line.rstrip("\n") for line in reversed(lines)]
