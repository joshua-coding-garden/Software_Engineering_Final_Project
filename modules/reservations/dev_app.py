from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import RedirectResponse

from .controller import router, get_current_user_id


BASE_DIR = Path(__file__).resolve().parent

app = FastAPI(
    title="校園空間與物品預約借用系統",
    version="1.0.0"
)


# 本機開發專用測試帳戶
def get_test_user_id():
    return 1


app.dependency_overrides[
    get_current_user_id
] = get_test_user_id


# 載入 CSS、JavaScript 等靜態檔案
app.mount(
    "/reservations/static",
    StaticFiles(directory=str(BASE_DIR / "static")),
    name="reservations_static"
)


# 載入第二模組
app.include_router(router)


# 進入首頁時轉向借用管理系統
@app.get("/")
def home():
    return RedirectResponse(
        url="/reservations/"
    )