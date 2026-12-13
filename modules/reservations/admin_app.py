import secrets
from psycopg.errors import ExclusionViolation
from pathlib import Path
from datetime import date

from fastapi import (
    FastAPI,
    Request,
    HTTPException,
    Form
)

from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .db import get_connection
from fastapi import Depends
from .admin_auth import require_admin, router as auth_router


BASE_DIR = Path(__file__).resolve().parent

app = FastAPI(
    title="校園借用管理員系統",
    docs_url=None,
    redoc_url=None,
    openapi_url=None
)

app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["127.0.0.1", "localhost"]
)

app.mount(
    "/reservations/static",
    StaticFiles(
        directory=str(BASE_DIR / "static")
    ),
    name="reservations_static"
)

templates = Jinja2Templates(
    directory=str(BASE_DIR / "templates")
)

CSRF_TOKEN = secrets.token_urlsafe(32)

ADMIN_USER = {
    "name": "系統管理員",
    "role": "管理員",
    "department": "借用審核管理",
    "email": "",
    "phone": ""
}

CLEANUP_DATE_FIELDS = {
    "booking": "r.reserve_date",
    "created": "r.created_at::date",
    "reviewed": "(r.reviewed_at AT TIME ZONE 'Asia/Taipei')::date"
}

CLEANUP_DISPLAY_STATUS = "r.status"

CLEANUP_STATUSES = [
    "退件",
    "已歸還",
    "審核通過"
]


def get_review_records():

    with get_connection() as conn:

        with conn.cursor() as cur:

            cur.execute("""
                SELECT
                    r.*,
                    s.room_code,
                    s.room_name,
                    s.floor_code,
                    s.floor_code AS location,
                    s.space_type,
                    s.capacity,
                    s.management_unit,
                    s.is_active,
                    s.is_bookable,

                    COALESCE(
                        r.applicant_name,
                        u.name
                    ) AS review_name,

                    COALESCE(
                        r.applicant_role,
                        CASE u.role
                            WHEN 'admin' THEN '行政人員'
                            WHEN 'teacher' THEN '教師'
                            ELSE '學生'
                        END
                    ) AS review_role,

                    COALESCE(
                        r.applicant_department,
                        u.department
                    ) AS review_department,

                    COALESCE(
                        r.applicant_email,
                        u.email
                    ) AS review_email,

                    COALESCE(
                        r.applicant_phone,
                        u.phone
                    ) AS review_phone,

                    (
                        SELECT STRING_AGG(
                            i.item_name,
                            '、' ORDER BY i.id
                        )

                        FROM reservation_items ri

                        JOIN items i
                            ON ri.item_id = i.id

                        WHERE ri.reservation_id = r.id

                    ) AS equipment_names,

                    r.status AS display_status,
                    r.borrowed_at AT TIME ZONE 'Asia/Taipei' AS borrowed_at_local,
                    r.returned_at AT TIME ZONE 'Asia/Taipei' AS returned_at_local,

                    r.reviewed_at
                        AT TIME ZONE 'Asia/Taipei'
                        AS reviewed_at_local

                FROM reservations r

                JOIN users u
                    ON r.user_id = u.id

                JOIN public.spaces AS s
                    ON r.space_id = s.space_id

                WHERE r.status <> '待申請'

                ORDER BY

                    CASE

                        WHEN r.status = '審核中'
                            THEN 1

                        WHEN r.status = '已申請'
                            THEN 2

                        ELSE 3

                    END,

                    r.created_at DESC

            """)

            return cur.fetchall()


@app.get("/")
def home():

    return RedirectResponse(
        url="/admin/",
        status_code=303
    )


@app.get("/admin/", dependencies=[Depends(require_admin)])
def admin_dashboard(
    request: Request,
    notice: str = ""
):

    records = get_review_records()

    counts = {
        "已申請": 0,
        "審核中": 0,
        "審核通過": 0,
        "退件": 0,
        "已借出": 0,
        "已歸還": 0
    }

    for record in records:

        status = record["display_status"]

        if status in counts:

            counts[status] += 1

    messages = {
        "started": "已開始審核申請",
        "approved": "借用申請審核通過",
        "rejected": "借用申請已退件",
        "borrowed": "已確認借出",
        "returned": "已確認歸還"
    }

    response = templates.TemplateResponse(
        request=request,
        name="admin_review.html",
        context={
            "user": ADMIN_USER,
            "records": records,
            "counts": counts,
            "page_title": "管理員審核",
            "success": messages.get(notice),
            "error": None,
            "csrf_token": CSRF_TOKEN
        }
    )

    response.headers["Cache-Control"] = "no-store"

    return response


@app.post("/admin/{reservation_id}/review", dependencies=[Depends(require_admin)])
def review_reservation(
    reservation_id: int,
    action: str = Form(...),
    review_comment: str = Form(""),
    csrf_token: str = Form(...)
):

    if not secrets.compare_digest(
        csrf_token.encode("utf-8"),
        CSRF_TOKEN.encode("utf-8")
    ):

        raise HTTPException(
            status_code=403,
            detail="無效的表單驗證"
        )

    review_comment = review_comment.strip()

    if len(review_comment) > 1000:

        raise HTTPException(
            status_code=400,
            detail="審核意見不可超過 1000 字"
        )

    actions = {
        "borrow": ("審核通過", "已借出", "borrowed"),
        "return": ("已借出", "已歸還", "returned"),
        "start": (
            "已申請",
            "審核中",
            "started"
        ),
        "approve": (
            "審核中",
            "審核通過",
            "approved"
        ),
        "reject": (
            "審核中",
            "退件",
            "rejected"
        )
    }

    if action not in actions:

        raise HTTPException(
            status_code=400,
            detail="無效的審核操作"
        )

    old_status, new_status, notice = actions[action]

    try:
        with get_connection() as conn:

            with conn.cursor() as cur:

                if action in ("borrow", "return"):
                    cur.execute("""
                        UPDATE public.reservations
                        SET status = %s,
                            borrowed_at = CASE
                                WHEN %s = 'borrow' THEN clock_timestamp()
                                ELSE borrowed_at END,
                            returned_at = CASE
                                WHEN %s = 'return' THEN clock_timestamp()
                                ELSE returned_at END
                        WHERE id = %s AND status = %s
                    """, (
                        new_status, action, action,
                        reservation_id, old_status
                    ))
                elif action == "start":

                    cur.execute("""
                        UPDATE reservations

                        SET status = %s

                        WHERE id = %s
                            AND status = %s

                    """, (
                        new_status,
                        reservation_id,
                        old_status
                    ))

                else:

                    cur.execute("""
                        UPDATE reservations

                        SET
                            status = %s,
                            review_comment = %s,
                            reviewed_at = CURRENT_TIMESTAMP

                        WHERE id = %s
                            AND status = %s

                    """, (
                        new_status,
                        review_comment or None,
                        reservation_id,
                        old_status
                    ))

                if cur.rowcount == 0:

                    raise HTTPException(
                        status_code=409,
                        detail="此申請不存在或目前不可審核"
                    )

    except ExclusionViolation:

        raise HTTPException(
            status_code=409,
            detail="此教室的預約時間發生衝突，無法完成審核"
        )


    return RedirectResponse(
        url=f"/admin/?notice={notice}",
        status_code=303
    )


def validate_cleanup(
    date_type,
    start_date,
    end_date,
    status
):

    if date_type not in CLEANUP_DATE_FIELDS:

        raise HTTPException(
            status_code=400,
            detail="無效的日期類型"
        )

    if status not in CLEANUP_STATUSES:

        raise HTTPException(
            status_code=400,
            detail="無效的刪除狀態"
        )

    if start_date > end_date:

        raise HTTPException(
            status_code=400,
            detail="開始日期不可晚於結束日期"
        )


def get_cleanup_records(
    date_type,
    start_date,
    end_date,
    status
):

    validate_cleanup(
        date_type,
        start_date,
        end_date,
        status
    )

    date_field = CLEANUP_DATE_FIELDS[date_type]

    with get_connection() as conn:

        with conn.cursor() as cur:

            cur.execute(f"""
                SELECT
                    r.id,
                    r.event_name,
                    r.reserve_date,
                    r.created_at,
                    r.space_id,
                    s.room_code,
                    s.room_name,
                    s.floor_code,
                    s.floor_code AS location,

                    COALESCE(
                        r.applicant_name,
                        u.name
                    ) AS applicant_name,

                    {CLEANUP_DISPLAY_STATUS}
                        AS display_status

                FROM reservations r

                JOIN public.spaces AS s
                    ON r.space_id = s.space_id

                JOIN users u
                    ON r.user_id = u.id

                WHERE {date_field}
                    BETWEEN %s AND %s

                AND ({CLEANUP_DISPLAY_STATUS}) = %s

                ORDER BY r.reserve_date DESC, r.id DESC

            """, (
                start_date,
                end_date,
                status
            ))

            return cur.fetchall()


@app.get("/admin/cleanup", dependencies=[Depends(require_admin)])
def cleanup_page(
    request: Request,
    date_type: str = "booking",
    start_date: date | None = None,
    end_date: date | None = None,
    status: str = "退件",
    deleted: int | None = None,
    requested: int | None = None
):

    records = []

    searched = False

    if start_date is not None and end_date is not None:

        records = get_cleanup_records(
            date_type,
            start_date,
            end_date,
            status
        )

        searched = True

    response = templates.TemplateResponse(
        request=request,
        name="admin_cleanup.html",
        context={
            "user": ADMIN_USER,
            "records": records,
            "date_type": date_type,
            "start_date": start_date,
            "end_date": end_date,
            "status": status,
            "searched": searched,
            "deleted": deleted,
            "requested": requested,
            "csrf_token": CSRF_TOKEN,
            "success": None,
            "error": None
        }
    )

    response.headers["Cache-Control"] = "no-store"

    return response


@app.post("/admin/cleanup", dependencies=[Depends(require_admin)])
def cleanup_delete(
    date_type: str = Form(...),
    start_date: date = Form(...),
    end_date: date = Form(...),
    status: str = Form(...),
    ids: list[int] = Form(...),
    confirm: str = Form(""),
    csrf_token: str = Form(...)
):

    if not secrets.compare_digest(
        csrf_token.encode("utf-8"),
        CSRF_TOKEN.encode("utf-8")
    ):

        raise HTTPException(
            status_code=403,
            detail="無效的表單驗證"
        )

    if confirm != "yes":

        raise HTTPException(
            status_code=400,
            detail="請先確認刪除操作"
        )

    validate_cleanup(
        date_type,
        start_date,
        end_date,
        status
    )

    date_field = CLEANUP_DATE_FIELDS[date_type]

    ids = list(set(ids))

    with get_connection() as conn:

        with conn.cursor() as cur:

            cur.execute(f"""
                DELETE FROM reservations AS r

                WHERE r.id = ANY(%s)

                AND {date_field}
                    BETWEEN %s AND %s

                AND ({CLEANUP_DISPLAY_STATUS}) = %s

                RETURNING r.id

            """, (
                ids,
                start_date,
                end_date,
                status
            ))

            deleted_records = cur.fetchall()

    deleted_count = len(deleted_records)

    return RedirectResponse(
        url=(
            f"/admin/cleanup?deleted={deleted_count}"
            f"&requested={len(ids)}"
        ),
        status_code=303
    )


@app.get("/reservations/")
@app.get("/reservations/{path:path}")
def back_to_user_site(request: Request):

    return RedirectResponse(
        url="http://127.0.0.1:8000"
            + request.url.path,
        status_code=303
    )

app.include_router(auth_router)
