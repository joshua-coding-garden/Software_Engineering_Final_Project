from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import RedirectResponse

from .controller import router
from .user_auth import router as user_auth_router
from fastapi import Request


BASE_DIR = Path(__file__).resolve().parent

app = FastAPI(
    title="校園空間與物品預約借用系統",
    version="1.0.0"
)


# Prevent browsers from caching authenticated reservation pages.
@app.middleware("http")
async def private_pages(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/reservations") and not request.url.path.startswith("/reservations/static/"):
        response.headers["Cache-Control"] = "no-store"
    return response


# 載入 CSS、JavaScript 等靜態檔案
app.mount(
    "/reservations/static",
    StaticFiles(directory=str(BASE_DIR / "static")),
    name="reservations_static"
)


# 載入第二模組
app.include_router(user_auth_router)
app.include_router(router)


# 進入首頁時轉向借用管理系統
@app.get("/")
def home():
    return RedirectResponse(
        url="/reservations/"
    )
