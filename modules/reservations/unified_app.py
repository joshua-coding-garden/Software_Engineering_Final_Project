from fastapi import APIRouter, Depends, HTTPException, Request

from .dev_app import app
from . import admin_app
from .admin_auth import require_admin, router as auth_router


def require_local_admin_host(request: Request):

    if request.url.hostname not in ("127.0.0.1", "localhost"):

        raise HTTPException(
            status_code=400,
            detail="管理員功能僅供本機展示使用"
        )


admin_router = APIRouter(
    prefix="/admin",
    tags=["管理員審核管理"],
    dependencies=[Depends(require_local_admin_host), Depends(require_admin)]
)


admin_router.add_api_route(
    "/",
    admin_app.admin_dashboard,
    methods=["GET"]
)


admin_router.add_api_route(
    "/{reservation_id}/review",
    admin_app.review_reservation,
    methods=["POST"]
)


admin_router.add_api_route(
    "/cleanup",
    admin_app.cleanup_page,
    methods=["GET"]
)


admin_router.add_api_route(
    "/cleanup",
    admin_app.cleanup_delete,
    methods=["POST"]
)


app.include_router(auth_router)
app.include_router(admin_router)