"""物品管理（限管理員）：新增、修改、查詢、停用、刪除可借用的物品。

由 main.py 掛載，網址為 /reservations/admin/items。
quantity 是總數量；NULL 表示不計數量（例如鑰匙，跟著教室一起借）。
借用過的物品不能刪除，只能停用，舊的借用紀錄才不會壞掉。
"""
import logging
import secrets

import psycopg
from fastapi import APIRouter, Depends, Form, HTTPException, Request
from fastapi.responses import RedirectResponse

from auth import require_admin_page
from .admin_app import CSRF_TOKEN, templates
from .db import get_connection


router = APIRouter(
    prefix="/reservations/admin/items",
    tags=["物品管理"],
    dependencies=[Depends(require_admin_page)]
)

logger = logging.getLogger(__name__)

PAGE_URL = "/reservations/admin/items"

# 訊息格式是「中文\nEnglish」：模板顯示時第一行是中文，下面一行小字英文
NOTICES = {
    "created": "已新增物品\nEquipment added.",
    "updated": "已儲存物品\nEquipment saved.",
    "activated": "已重新啟用物品，借用表單會再列出\nEquipment reactivated; it appears in the reservation form again.",
    "deactivated": "已停用物品，借用表單不會再列出\nEquipment deactivated; it no longer appears in the reservation form.",
    "deleted": "已刪除物品\nEquipment deleted."
}

STATUS_FILTERS = {
    "all": "全部",
    "active": "使用中",
    "inactive": "已停用"
}

# reservation_count：被借用過幾次；有借用紀錄就不能刪除
ITEM_SELECT = """
    SELECT
        i.id,
        i.item_name,
        i.item_name_en,
        i.quantity,
        i.is_active,
        (
            SELECT COUNT(*)
            FROM reservation_items AS ri
            WHERE ri.item_id = i.id
        ) AS reservation_count
    FROM items AS i
"""


def check_csrf(csrf_token):

    if not secrets.compare_digest(
        csrf_token.encode("utf-8"),
        CSRF_TOKEN.encode("utf-8")
    ):

        raise HTTPException(
            status_code=403,
            detail="無效的表單驗證 / Invalid form token."
        )


def parse_item_form(item_name, quantity):
    """檢查表單：回傳（物品名稱, 總數量）；數量留空代表不計數量（None）"""

    name = item_name.strip()

    if not name:
        raise ValueError("請填寫物品名稱\nPlease enter the equipment name.")

    if len(name) > 100:
        raise ValueError(
            "物品名稱不可超過 100 個字\n"
            "The equipment name cannot be longer than 100 characters."
        )

    quantity = quantity.strip()

    if not quantity:
        return name, None

    try:
        number = int(quantity)
    except ValueError:
        raise ValueError(
            "數量請填整數；不計數量就留空\n"
            "Please enter a whole number, or leave it blank if it is not counted."
        )

    if number < 0 or number > 9999:
        raise ValueError(
            "數量必須介於 0 到 9999\n"
            "The quantity must be between 0 and 9999."
        )

    return name, number


def parse_item_name_en(item_name_en):
    """英文名稱選填：空白就存 NULL（畫面只顯示中文）"""

    name_en = item_name_en.strip()

    if len(name_en) > 150:
        raise ValueError(
            "英文名稱不可超過 150 個字\n"
            "The English name cannot be longer than 150 characters."
        )

    return name_en or None


def list_items(keyword, status):

    conditions = []
    params = []

    if keyword:
        conditions.append("(i.item_name ILIKE %s OR i.item_name_en ILIKE %s)")
        params.extend([f"%{keyword}%", f"%{keyword}%"])

    if status == "active":
        conditions.append("i.is_active")
    elif status == "inactive":
        conditions.append("NOT i.is_active")

    sql = ITEM_SELECT

    if conditions:
        sql += " WHERE " + " AND ".join(conditions)

    sql += " ORDER BY i.is_active DESC, i.id"

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            return cur.fetchall()


def get_item(item_id):

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(ITEM_SELECT + " WHERE i.id = %s", (item_id,))
            return cur.fetchone()


def redirect_items(notice):

    return RedirectResponse(
        url=f"{PAGE_URL}?notice={notice}",
        status_code=303
    )


def render_items_page(
    request,
    user,
    *,
    keyword="",
    status="all",
    edit_id=None,
    form=None,
    success=None,
    error=None,
    status_code=200
):

    if status not in STATUS_FILTERS:
        status = "all"

    editing = None

    if edit_id is not None:

        editing = get_item(edit_id)

        if editing is None:
            error = error or "找不到這個物品\nEquipment not found."

    # 表單預設值：編輯時帶入原本的資料；送出失敗時保留使用者剛填的內容
    if form is None and editing is not None:
        form = {
            "item_name": editing["item_name"],
            "item_name_en": editing["item_name_en"] or "",
            "quantity": "" if editing["quantity"] is None else editing["quantity"]
        }

    response = templates.TemplateResponse(
        request=request,
        name="admin_items.html",
        context={
            "user": user,
            "items": list_items(keyword.strip(), status),
            "keyword": keyword,
            "status": status,
            "status_filters": STATUS_FILTERS,
            "editing": editing,
            "form": form or {"item_name": "", "item_name_en": "", "quantity": ""},
            "csrf_token": CSRF_TOKEN,
            "success": success,
            "error": error
        },
        status_code=status_code
    )

    response.headers["Cache-Control"] = "no-store"

    return response


@router.get("")
def items_page(
    request: Request,
    q: str = "",
    status: str = "all",
    edit: int | None = None,
    notice: str = "",
    user: dict = Depends(require_admin_page)
):

    return render_items_page(
        request,
        user,
        keyword=q,
        status=status,
        edit_id=edit,
        success=NOTICES.get(notice)
    )


@router.post("")
def create_item(
    request: Request,
    item_name: str = Form(""),
    item_name_en: str = Form(""),
    quantity: str = Form(""),
    csrf_token: str = Form(...),
    user: dict = Depends(require_admin_page)
):

    check_csrf(csrf_token)

    try:

        name, number = parse_item_form(item_name, quantity)
        name_en = parse_item_name_en(item_name_en)

        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "INSERT INTO items (item_name, item_name_en, quantity) VALUES (%s, %s, %s) RETURNING id",
                    (name, name_en, number)
                )
                item_id = cur.fetchone()["id"]

    except ValueError as e:
        error = str(e)

    except psycopg.errors.UniqueViolation:
        error = f"已經有叫「{name}」的物品\nThere is already equipment named “{name}”."

    else:
        logger.info(
            "管理員 user_id=%s 新增物品 item_id=%s name=%r quantity=%s",
            user["id"], item_id, name, number
        )
        return redirect_items("created")

    return render_items_page(
        request,
        user,
        form={"item_name": item_name, "item_name_en": item_name_en, "quantity": quantity},
        error=error,
        status_code=400
    )


@router.post("/{item_id}")
def update_item(
    request: Request,
    item_id: int,
    item_name: str = Form(""),
    item_name_en: str = Form(""),
    quantity: str = Form(""),
    csrf_token: str = Form(...),
    user: dict = Depends(require_admin_page)
):

    check_csrf(csrf_token)

    try:

        name, number = parse_item_form(item_name, quantity)
        name_en = parse_item_name_en(item_name_en)

        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE items SET item_name = %s, item_name_en = %s, quantity = %s WHERE id = %s RETURNING id",
                    (name, name_en, number, item_id)
                )
                if cur.fetchone() is None:
                    raise HTTPException(status_code=404, detail="找不到這個物品 / Equipment not found.")

    except ValueError as e:
        error = str(e)

    except psycopg.errors.UniqueViolation:
        error = f"已經有叫「{name}」的物品\nThere is already equipment named “{name}”."

    else:
        logger.info(
            "管理員 user_id=%s 修改物品 item_id=%s name=%r quantity=%s",
            user["id"], item_id, name, number
        )
        return redirect_items("updated")

    return render_items_page(
        request,
        user,
        edit_id=item_id,
        form={"item_name": item_name, "item_name_en": item_name_en, "quantity": quantity},
        error=error,
        status_code=400
    )


@router.post("/{item_id}/toggle")
def toggle_item(
    item_id: int,
    csrf_token: str = Form(...),
    user: dict = Depends(require_admin_page)
):
    """停用或重新啟用：停用的物品不會出現在借用表單，舊的借用紀錄照常顯示。"""

    check_csrf(csrf_token)

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """UPDATE items SET is_active = NOT is_active
                   WHERE id = %s
                   RETURNING item_name, is_active""",
                (item_id,)
            )
            item = cur.fetchone()

    if item is None:
        raise HTTPException(status_code=404, detail="找不到這個物品 / Equipment not found.")

    logger.info(
        "管理員 user_id=%s %s物品 item_id=%s name=%r",
        user["id"], "啟用" if item["is_active"] else "停用", item_id, item["item_name"]
    )

    return redirect_items("activated" if item["is_active"] else "deactivated")


@router.post("/{item_id}/delete")
def delete_item(
    request: Request,
    item_id: int,
    csrf_token: str = Form(...),
    user: dict = Depends(require_admin_page)
):
    """刪除物品：只有從來沒被借用過的物品可以刪除。"""

    check_csrf(csrf_token)

    try:

        with get_connection() as conn:
            with conn.cursor() as cur:

                # 鎖住這個物品，檢查和刪除之間不會有人剛好借用它
                cur.execute(
                    ITEM_SELECT + " WHERE i.id = %s FOR UPDATE OF i",
                    (item_id,)
                )
                item = cur.fetchone()

                if item is None:
                    raise HTTPException(status_code=404, detail="找不到這個物品 / Equipment not found.")

                if item["reservation_count"] > 0:
                    count = item["reservation_count"]
                    raise ValueError(
                        f"「{item['item_name']}」有 {count} 筆借用紀錄，"
                        "不能刪除；不再出借請改用「停用」\n"
                        f"“{item['item_name_en'] or item['item_name']}” has {count} "
                        f"{'reservation' if count == 1 else 'reservations'} and cannot be deleted. "
                        "Deactivate it instead."
                    )

                cur.execute("DELETE FROM items WHERE id = %s", (item_id,))

    except ValueError as e:
        error = str(e)

    except psycopg.errors.ForeignKeyViolation:
        error = (
            "這個物品已經有借用紀錄，不能刪除；不再出借請改用「停用」\n"
            "This equipment has reservations and cannot be deleted. Deactivate it instead."
        )

    else:
        logger.info(
            "管理員 user_id=%s 刪除物品 item_id=%s name=%r",
            user["id"], item_id, item["item_name"]
        )
        return redirect_items("deleted")

    return render_items_page(
        request,
        user,
        error=error,
        status_code=409
    )
