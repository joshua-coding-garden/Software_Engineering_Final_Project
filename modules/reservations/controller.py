from pathlib import Path
from datetime import date, time, datetime, timedelta
from zoneinfo import ZoneInfo
import logging
import re

import psycopg

from fastapi import (
    APIRouter, Depends, HTTPException,
    Request, Form
)

from fastapi.templating import Jinja2Templates
from fastapi.responses import RedirectResponse

from auth import require_login_page
from . import model


router = APIRouter(
    prefix="/reservations",
    tags=["預約借用管理"]
)

BASE_DIR = Path(__file__).resolve().parent

templates = Jinja2Templates(
    directory=str(BASE_DIR / "templates")
)

logger = logging.getLogger(__name__)

TAIPEI = ZoneInfo("Asia/Taipei")

STATUSES = [
    "待申請",
    "已申請",
    "審核中",
    "審核通過",
    "已借出",
    "已歸還",
    "退件"
]

# 教室週表的節次：a–g 和課程排課模組相同；h–l 是晚上的節次，照同樣的規則每節 50 分鐘
PERIODS = [
    ("a", time(8, 10), time(9, 0)),
    ("b", time(9, 10), time(10, 0)),
    ("c", time(10, 10), time(11, 0)),
    ("d", time(11, 10), time(12, 0)),
    ("z", time(12, 10), time(13, 0)),
    ("e", time(13, 30), time(14, 20)),
    ("f", time(14, 30), time(15, 20)),
    ("g", time(15, 30), time(16, 20)),
    ("h", time(16, 30), time(17, 20)),
    ("i", time(17, 30), time(18, 20)),
    ("j", time(18, 30), time(19, 20)),
    ("k", time(19, 30), time(20, 20)),
    ("l", time(20, 30), time(21, 20)),
]

# 週表上顯示「已被借用」的狀態；其他（已申請、審核中）顯示「審核中」
BOOKED_STATUSES = ("審核通過", "已借出", "已歸還")

# 欄位：(帳號資料的欄位, 中文名稱, 英文名稱, 最多幾個字)
APPLICANT_FIELDS = {
    "applicant_role": ("role", "申請人身分", "applicant role", 30),
    "applicant_name": ("name", "申請人姓名", "applicant name", 100),
    "applicant_department": ("department", "系所單位", "department", 100),
    "applicant_email": ("email", "電子郵件", "email", 150),
    "applicant_phone": ("phone", "聯絡電話", "phone number", 30)
}

APPLICANT_ROLES = (
    "學生",
    "教師",
    "行政人員"
)

# 訊息格式是「中文\nEnglish」：模板顯示時第一行是中文，下面一行小字英文
SUCCESS_MESSAGES = {
    "created": "新增借用申請成功\nReservation created.",
    "draft": "草稿儲存成功\nDraft saved.",
    "updated": "借用申請修改成功\nReservation updated.",
    "deleted": "借用申請刪除成功\nReservation deleted.",
    "submitted": "借用申請送出成功\nReservation submitted."
}

ERROR_MESSAGES = {
    "expired": "借用時間已經過去，請重新選擇時間。\nThe reservation time has passed. Please choose a new time.",
    "delete_failed": "此申請無法刪除，請確認申請狀態。\nThis reservation cannot be deleted. Please check its status.",
    "submit_failed": "此草稿無法送出，請確認申請狀態。\nThis draft cannot be submitted. Please check its status.",
    "space_unavailable": "此空間目前未開放借用，請重新選擇。\nThis space is not open for booking. Please choose another one.",
    "time_conflict": "此教室在該時段已有其他預約，請選擇其他時間。\nThis room is already reserved at that time. Please choose another time.",
    "course_conflict": "此教室在該時段有課程，請修改借用時間後再送出。\nThis room has a class at that time. Please change the time before submitting.",
    "item_unavailable": "草稿裡有已停用的物品，或這個時段物品數量不夠，請編輯草稿調整借用物品。\nThe draft has disabled equipment, or not enough is left at that time. Please edit the draft.",
    "db_failed": "資料庫操作失敗，請稍後再試。\nA database error occurred. Please try again later."
}


def get_applicant_values(user, values=None):

    values = values or {}

    return {
        field: (
            values[field]
            if values.get(field) is not None
            else user.get(account_field) or ""
        )
        for field, (account_field, _, _, _) in APPLICANT_FIELDS.items()
    }


def redirect_home(notice=""):

    url = "/reservations/"

    if notice:
        url += f"?notice={notice}"

    return RedirectResponse(
        url=url,
        status_code=303
    )


def get_current_user_id(user: dict = Depends(require_login_page)):
    """目前登入者的帳號編號（全組共用登入）；沒登入會轉到登入頁。"""
    return user["id"]


def require_user(user_id):

    user = model.get_user(user_id)

    if user is None:
        raise HTTPException(
            status_code=404,
            detail="找不到使用者 / User not found."
        )

    return user


@router.get("/api/options")
def get_options(
    user_id: int = Depends(get_current_user_id)
):

    return {
        "user": require_user(user_id),
        "spaces": model.get_spaces(),
        "items": model.get_items()
    }


@router.get("/api/items/availability")
def item_availability(
    reserve_date: str = "",
    start_time: str = "",
    end_time: str = "",
    reservation_id: int | None = None,
    user_id: int = Depends(get_current_user_id)
):
    """借用表單用：這個時段每個有數量的物品還剩幾個可借。

    日期或時間還沒填完整時回傳空清單；編輯自己的申請時帶 reservation_id，
    算剩餘數量時不扣自己原本借的。
    """

    try:
        booking_date = date.fromisoformat(reserve_date)
        booking_start = time.fromisoformat(start_time)
        booking_end = time.fromisoformat(end_time)
    except ValueError:
        return {"items": []}

    if booking_end <= booking_start:
        return {"items": []}

    # 只有自己的申請可以扣掉，別人的申請編號直接忽略
    if (
        reservation_id is not None
        and model.get_reservation(reservation_id, user_id) is None
    ):
        reservation_id = None

    try:
        items = model.get_item_availability(
            booking_date,
            booking_start,
            booking_end,
            exclude_reservation_id=reservation_id
        )
    except psycopg.Error:
        logger.exception("Failed to load item availability")
        raise HTTPException(
            status_code=503,
            detail="暫時無法查詢物品可借數量 / Equipment availability is temporarily unavailable."
        )

    return {"items": items}


@router.get("/api/list")
def reservation_list(
    user_id: int = Depends(get_current_user_id)
):

    return {
        "reservations": model.get_reservations(user_id)
    }


@router.get("/")
def dashboard(
    request: Request,
    status: str = "全部",
    notice: str = "",
    user_id: int = Depends(get_current_user_id)
):

    user = require_user(user_id)

    records = model.get_reservations(user_id)

    counts = {
        s: sum(
            1 for r in records
            if r["display_status"] == s
        )
        for s in STATUSES
    }

    total = len(records)

    if status not in ["全部"] + STATUSES:
        status = "全部"

    if status != "全部":
        records = [
            r for r in records
            if r["display_status"] == status
        ]

    return templates.TemplateResponse(
        request=request,
        name="index.html",
        context={
            "user": user,
            "records": records,
            "counts": counts,
            "total": total,
            "statuses": STATUSES,
            "current_status": status,
            "success": SUCCESS_MESSAGES.get(notice),
            "error": ERROR_MESSAGES.get(notice)
        }
    )


def is_borrowable(item):
    """物品可以出借：使用中，而且總數量不是 0（NULL 代表不計數量）"""
    return item["is_active"] and item["quantity"] != 0


# 借教室一定要借的物品（用物品名稱判斷）：表單預設勾選、不能取消，存檔時沒有勾也會自動加上；
# 物品停用或數量是 0 時就不強制
REQUIRED_ITEM_NAMES = ("鑰匙",)


def required_item_ids(items):
    return [
        item["id"] for item in items
        if item["item_name"] in REQUIRED_ITEM_NAMES and is_borrowable(item)
    ]


def render_form(
    request,
    user,
    values=None,
    selected_items=None,
    error=None,
    reservation_id=None,
    selected_quantities=None
):

    is_edit = reservation_id is not None

    values = dict(values or {})

    all_items = model.get_items()

    # 必借的物品（鑰匙）一律勾選
    required_items = [
        str(item_id) for item_id in required_item_ids(all_items)
    ]

    selected_items = [
        str(item_id) for item_id in (selected_items or [])
    ]

    selected_items += [
        item_id for item_id in required_items
        if item_id not in selected_items
    ]

    # 表單只列出可以借的物品；編輯時原本選的物品如果已停用，也列出來讓使用者取消勾選
    items = [
        item for item in all_items
        if is_borrowable(item) or str(item["id"]) in selected_items
    ]

    values.update(
        get_applicant_values(user, values)
    )

    if is_edit:
        form_action = f"/reservations/{reservation_id}/edit"
    else:
        form_action = "/reservations/new"

    return templates.TemplateResponse(
        request=request,
        name="form.html",
        context={
            "user": user,
            "spaces": model.get_spaces(),
            "items": items,
            "values": values,
            "applicant_roles": APPLICANT_ROLES,
            "selected_items": selected_items,
            "required_items": required_items,
            "selected_quantities": selected_quantities or {},
            "error": error,
            "is_edit": is_edit,
            "reservation_id": reservation_id,
            "form_action": form_action,
            "page_title": (
                "編輯借用申請"
                if is_edit
                else "新增借用申請"
            )
        },
        status_code=400 if error else 200
    )


async def read_form(
    request: Request,
    space_id: str = Form(...),
    reserve_date: str = Form(...),
    start_time: str = Form(...),
    end_time: str = Form(...),

    event_name: str = Form(...),
    event_host: str = Form(...),
    participants: str = Form(...),
    participant_count: str = Form(...),

    description: str = Form(""),
    item_ids: list[str] = Form(default=[]),

    applicant_role: str = Form(""),
    applicant_name: str = Form(""),
    applicant_department: str = Form(""),
    applicant_email: str = Form(""),
    applicant_phone: str = Form(""),

    action: str = Form("submit")
):

    # 有數量的物品，數量欄位叫 item_qty_<物品編號>；欄位名稱不固定，所以直接讀整份表單
    form = await request.form()

    item_quantities = {
        key.removeprefix("item_qty_"): value
        for key, value in form.items()
        if key.startswith("item_qty_") and isinstance(value, str)
    }

    return {
        "space_id": space_id,
        "reserve_date": reserve_date,
        "start_time": start_time,
        "end_time": end_time,
        "event_name": event_name,
        "event_host": event_host,
        "participants": participants,
        "participant_count": participant_count,
        "description": description,
        "item_ids": item_ids,
        "item_quantities": item_quantities,

        "applicant_role": applicant_role,
        "applicant_name": applicant_name,
        "applicant_department": applicant_department,
        "applicant_email": applicant_email,
        "applicant_phone": applicant_phone,

        "action": action
    }


def validate_booking_time(
    booking_date,
    booking_start,
    booking_end
):

    if (
        booking_start.tzinfo is not None
        or booking_end.tzinfo is not None
    ):
        raise ValueError(
            "請輸入有效的借用時間\nPlease enter a valid reservation time."
        )

    if booking_end <= booking_start:
        raise ValueError(
            "結束時間必須晚於開始時間\nThe end time must be later than the start time."
        )

    now = datetime.now(TAIPEI)

    start_datetime = datetime.combine(
        booking_date,
        booking_start,
        tzinfo=TAIPEI
    )

    if start_datetime <= now:
        raise ValueError(
            "借用開始時間必須晚於目前時間\nThe start time must be later than now."
        )


WEEKDAYS_EN = (
    "Monday", "Tuesday", "Wednesday", "Thursday",
    "Friday", "Saturday", "Sunday"
)


def course_conflict_message(course, booking_date):
    weekday = "一二三四五六日"[booking_date.weekday()]
    weekday_en = WEEKDAYS_EN[booking_date.weekday()]
    hours = (
        f"{course['start_time'].strftime('%H:%M')}"
        f"–{course['end_time'].strftime('%H:%M')}"
    )
    # 英文行用英文課名；沒有英文課名（或測試資料沒有這個欄位）就用中文課名
    course_en = course.get("course_name_en") or course["course_name"]
    return (
        f"這個時段是「{course['course_name']}」的上課時間"
        f"（每週{weekday} {hours}），請選擇其他時間\n"
        f"This time overlaps the class “{course_en}”"
        f" (every {weekday_en} {hours}). Please choose another time."
    )


def validate_applicant(data):

    applicant = {}

    for field, (_, label, label_en, max_length) in APPLICANT_FIELDS.items():

        value = data.get(field, "").strip()

        if not value:
            raise ValueError(
                f"請填寫{label}\nPlease fill in the {label_en}."
            )

        if len(value) > max_length:
            raise ValueError(
                f"{label}不可超過 {max_length} 個字元\n"
                f"The {label_en} cannot be longer than {max_length} characters."
            )

        applicant[field] = value

    if applicant["applicant_role"] not in APPLICANT_ROLES:

        raise ValueError(
            "請選擇有效的申請人身分\nPlease select a valid applicant role."
        )

    if not re.fullmatch(
        r"[^@\s]+@[^@\s]+\.[^@\s]+",
        applicant["applicant_email"]
    ):

        raise ValueError(
            "請輸入有效的電子郵件\nPlease enter a valid email address."
        )

    return applicant


def validate_item_quantities(item_ids, raw_quantities, items):
    """回傳 {物品編號: 借用數量}。

    不計數量的物品（總數量 NULL）借 1 個；有數量的物品要借 1 個到總數量之間。
    這裡只檢查總數量，這個時段還剩幾個由 model 在存檔時檢查。
    """

    quantities = {}

    for item_id in dict.fromkeys(item_ids):

        item = items[item_id]
        name = item["item_name"]
        # 英文訊息用英文名稱；沒有英文名稱（或測試資料沒有這個欄位）就用中文名稱
        name_en = item.get("item_name_en") or name

        if not item["is_active"]:
            raise ValueError(
                f"「{name}」已停用，請取消勾選\n"
                f"“{name_en}” has been disabled. Please uncheck it."
            )

        if item["quantity"] is None:
            quantities[item_id] = 1
            continue

        raw = (raw_quantities.get(str(item_id)) or "1").strip()

        try:
            quantity = int(raw)
        except ValueError:
            raise ValueError(
                f"「{name}」的借用數量請填整數\n"
                f"Please enter a whole number for “{name_en}”."
            )

        if quantity < 1:
            raise ValueError(
                f"「{name}」至少要借 1 個\n"
                f"Please borrow at least 1 “{name_en}”."
            )

        if quantity > item["quantity"]:
            raise ValueError(
                f"「{name}」總共只有 {item['quantity']} 個\n"
                f"There are only {item['quantity']} “{name_en}” in total."
            )

        quantities[item_id] = quantity

    return quantities


def validate_form(data):

    try:

        space_id = int(data["space_id"])

        item_ids = list(
            map(int, data["item_ids"])
        )

        count = int(
            data["participant_count"]
        )

        booking_date = date.fromisoformat(
            data["reserve_date"]
        )

        booking_start = time.fromisoformat(
            data["start_time"]
        )

        booking_end = time.fromisoformat(
            data["end_time"]
        )

    except ValueError:

        raise ValueError(
            "請輸入正確的日期、時間及數字\nPlease enter a valid date, time and numbers."
        )

    spaces = model.get_spaces()

    selected_space = next(
        (
            space for space in spaces
            if space["space_id"] == space_id
        ),
        None
    )

    if selected_space is None:

        raise ValueError(
            "請選擇有效的教室或空間\nPlease select a valid room or space."
        )

    if selected_space["is_active"] is not True:

        raise ValueError(
            "此空間目前未啟用\nThis space is currently inactive."
        )

    if selected_space["is_bookable"] is not True:

        raise ValueError(
            "此空間尚未開放借用或借用資格尚未確認\n"
            "This space is not open for booking, or its booking status is not confirmed."
        )

    items = {
        item["id"]: item
        for item in model.get_items()
    }

    if not set(item_ids).issubset(items):

        raise ValueError(
            "包含無效的借用物品\nSome of the selected equipment is invalid."
        )

    # 借教室一定要借鑰匙：沒有勾也自動加上
    item_ids += [
        item_id for item_id in required_item_ids(items.values())
        if item_id not in item_ids
    ]

    item_quantities = validate_item_quantities(
        item_ids,
        data.get("item_quantities") or {},
        items
    )

    validate_booking_time(
        booking_date,
        booking_start,
        booking_end
    )

    # 課程排課和借用共用同一份教室資料：上課時間不能再借
    course = model.get_course_conflict(
        space_id,
        booking_date,
        booking_start,
        booking_end
    )

    if course is not None:

        raise ValueError(
            course_conflict_message(course, booking_date)
        )

    if count < 1 or count > 1000:

        raise ValueError(
            "活動人數必須介於 1 至 1000 人\n"
            "The number of participants must be between 1 and 1000."
        )

    event_name = data["event_name"].strip()

    event_host = data["event_host"].strip()

    participants = data["participants"].strip()

    if not all([
        event_name,
        event_host,
        participants
    ]):

        raise ValueError(
            "請完整填寫活動資訊\nPlease complete the event information."
        )

    if (
        len(event_name) > 150
        or len(event_host) > 100
        or len(participants) > 150
    ):

        raise ValueError(
            "活動資訊超過欄位長度限制\nThe event information is too long."
        )

    return {
        "space_id": space_id,
        "reserve_date": booking_date,
        "start_time": booking_start,
        "end_time": booking_end,
        "event_name": event_name,
        "event_host": event_host,
        "participants": participants,
        "participant_count": count,
        "description": data["description"].strip(),
        "item_ids": item_ids,
        "item_quantities": item_quantities,

        **validate_applicant(data)
    }


@router.get("/new")
def new_reservation(
    request: Request,
    space_id: str = "",
    reserve_date: str = "",
    start_time: str = "",
    end_time: str = "",
    user_id: int = Depends(get_current_user_id)
):

    # 從教室週表按「可借用」進來時，網址會帶教室、日期和時段，先幫使用者填好
    prefill = {
        "space_id": space_id,
        "reserve_date": reserve_date,
        "start_time": start_time,
        "end_time": end_time
    }

    return render_form(
        request,
        require_user(user_id),
        values={k: v for k, v in prefill.items() if v}
    )


@router.post("/new")
def submit_reservation(
    request: Request,
    data: dict = Depends(read_form),
    user_id: int = Depends(get_current_user_id)
):

    user = require_user(user_id)

    try:

        values = validate_form(data)

        action = data["action"]

        if action not in ("draft", "submit"):

            raise ValueError(
                "無效的申請操作\nInvalid action."
            )

        status = (
            "待申請"
            if action == "draft"
            else "已申請"
        )

        reservation_id = model.create_reservation(
            user_id=user_id,
            status=status,
            **values
        )

        logger.info(
            "Reservation created: id=%s user_id=%s",
            reservation_id,
            user_id
        )

        if action == "draft":

            return redirect_home("draft")

        return redirect_home("created")

    except ValueError as e:

        error = str(e)

    except psycopg.errors.ExclusionViolation:

        error = ERROR_MESSAGES["time_conflict"]

    except psycopg.Error:

        logger.exception(
            "Failed to create reservation"
        )

        error = "資料儲存失敗，請稍後再試。\nCould not save the reservation. Please try again later."

    return render_form(
        request,
        user,
        values=data,
        selected_items=data["item_ids"],
        error=error,
        selected_quantities=data["item_quantities"]
    )


def require_editable_reservation(
    reservation_id,
    user_id
):

    record = model.get_reservation(
        reservation_id,
        user_id
    )

    if record is None:

        raise HTTPException(
            status_code=404,
            detail="找不到申請紀錄 / Reservation not found."
        )

    if record["status"] not in (
        "待申請",
        "已申請"
    ):

        raise HTTPException(
            status_code=403,
            detail="此申請目前不可編輯 / This reservation cannot be edited now."
        )

    return record


@router.get("/{reservation_id}/edit")
def edit_reservation(
    reservation_id: int,
    request: Request,
    user_id: int = Depends(get_current_user_id)
):

    user = require_user(user_id)

    record = require_editable_reservation(
        reservation_id,
        user_id
    )

    selected_items = model.get_reservation_items(
        reservation_id,
        user_id
    )

    values = dict(record)

    values["start_time"] = record[
        "start_time"
    ].strftime("%H:%M")

    values["end_time"] = record[
        "end_time"
    ].strftime("%H:%M")

    return render_form(
        request,
        user,
        values=values,
        selected_items=[
            str(item["id"])
            for item in selected_items
        ],
        reservation_id=reservation_id,
        selected_quantities={
            str(item["id"]): item["quantity"]
            for item in selected_items
        }
    )


@router.post("/{reservation_id}/edit")
def save_edit(
    reservation_id: int,
    request: Request,
    data: dict = Depends(read_form),
    user_id: int = Depends(get_current_user_id)
):

    user = require_user(user_id)

    require_editable_reservation(
        reservation_id,
        user_id
    )

    try:

        values = validate_form(data)

        if data["action"] != "save":

            raise ValueError(
                "無效的編輯操作\nInvalid edit action."
            )

        updated = model.update_reservation(
            reservation_id=reservation_id,
            user_id=user_id,
            **values
        )

        if not updated:

            raise HTTPException(
                status_code=409,
                detail="此申請已變更或不可編輯 / This reservation has changed or cannot be edited."
            )

        logger.info(
            "Reservation updated: id=%s user_id=%s",
            reservation_id,
            user_id
        )

        return redirect_home("updated")

    except ValueError as e:

        error = str(e)

    except psycopg.errors.ExclusionViolation:

        error = ERROR_MESSAGES["time_conflict"]

    except psycopg.Error:

        logger.exception(
            "Failed to update reservation"
        )

        error = "資料修改失敗，請稍後再試。\nCould not update the reservation. Please try again later."

    return render_form(
        request,
        user,
        values=data,
        selected_items=data["item_ids"],
        error=error,
        reservation_id=reservation_id,
        selected_quantities=data["item_quantities"]
    )


@router.post("/{reservation_id}/delete")
def delete_reservation(
    reservation_id: int,
    user_id: int = Depends(get_current_user_id)
):

    try:

        deleted = model.delete_reservation(
            reservation_id,
            user_id
        )

        if not deleted:

            return redirect_home(
                "delete_failed"
            )

        logger.info(
            "Reservation deleted: id=%s user_id=%s",
            reservation_id,
            user_id
        )

        return redirect_home("deleted")

    except psycopg.Error:

        logger.exception(
            "Failed to delete reservation"
        )

        return redirect_home("db_failed")


@router.post("/{reservation_id}/submit")
def submit_draft(
    reservation_id: int,
    user_id: int = Depends(get_current_user_id)
):

    try:

        record = model.get_reservation(
            reservation_id,
            user_id
        )

        if record is None:

            return redirect_home(
                "submit_failed"
            )

        if record["status"] != "待申請":

            return redirect_home(
                "submit_failed"
            )

        try:

            validate_booking_time(
                record["reserve_date"],
                record["start_time"],
                record["end_time"]
            )

        except ValueError:

            return redirect_home("expired")

        # 草稿存好之後，這個時段可能被排了課
        if model.get_course_conflict(
            record["space_id"],
            record["reserve_date"],
            record["start_time"],
            record["end_time"]
        ) is not None:

            return redirect_home("course_conflict")

        submitted = model.submit_draft(
            reservation_id,
            user_id
        )

        if not submitted:

            return redirect_home(
                "submit_failed"
            )

        logger.info(
            "Draft submitted: id=%s user_id=%s",
            reservation_id,
            user_id
        )

        return redirect_home("submitted")

    except model.SpaceUnavailableError:

        return redirect_home(
            "space_unavailable"
        )

    except model.ItemUnavailableError:

        return redirect_home("item_unavailable")

    except psycopg.errors.ExclusionViolation:

        return redirect_home("time_conflict")

    except psycopg.Error:

        logger.exception(
            "Failed to submit draft"
        )

        return redirect_home("db_failed")


@router.get("/{reservation_id}/detail")
def reservation_detail(
    reservation_id: int,
    request: Request,
    user_id: int = Depends(get_current_user_id)
):

    user = require_user(user_id)

    records = model.get_reservations(user_id)

    record = next(
        (
            r for r in records
            if r["id"] == reservation_id
        ),
        None
    )

    if record is None:

        raise HTTPException(
            status_code=404,
            detail="找不到申請紀錄 / Reservation not found."
        )

    items = model.get_reservation_items(
        reservation_id,
        user_id
    )

    return templates.TemplateResponse(
        request=request,
        name="detail.html",
        context={
            "user": user,
            "record": record,
            "applicant": get_applicant_values(
                user,
                record
            ),
            "items": items
        }
    )


def overlaps_period(record, period_start, period_end):
    return record["start_time"] < period_end and period_start < record["end_time"]


def build_slot_rows(space, days, courses):
    """個別教室週表：每一列是一個節次，每一格是那天那一節的狀況。

    格子裡有課程（每週固定）和借用紀錄就顯示出來；都沒有時：
    教室不開放借用 → closed，時段已經過了 → past，其他 → free（可借用）。
    """
    now = datetime.now(TAIPEI)
    rows = []

    for code, period_start, period_end in PERIODS:
        cells = []

        for day in days:
            cell_courses = [
                c for c in courses
                if c["weekday"] == day["date"].isoweekday()
                and overlaps_period(c, period_start, period_end)
            ]

            cell_records = [
                {
                    **r,
                    "booked": r["status"] in BOOKED_STATUSES
                }
                for r in day["records"]
                if overlaps_period(r, period_start, period_end)
            ]

            if cell_courses or cell_records:
                state = "busy"
            elif space["is_bookable"] is not True:
                state = "closed"
            elif datetime.combine(
                day["date"], period_start, tzinfo=TAIPEI
            ) <= now:
                state = "past"
            else:
                state = "free"

            cells.append({
                "date": day["date"],
                "state": state,
                "courses": cell_courses,
                "records": cell_records
            })

        rows.append({
            "code": code,
            "start": period_start,
            "end": period_end,
            "cells": cells
        })

    return rows


@router.get("/schedule")
def weekly_schedule(
    request: Request,
    space_id: int | None = None,
    week: date | None = None,
    user_id: int = Depends(get_current_user_id)
):
    user = require_user(user_id)

    spaces = [
        s for s in model.get_spaces()
        if s["is_active"] is True
    ]

    if space_id is None and spaces:
        default_space = next(
            (s for s in spaces if s["is_bookable"] is True),
            spaces[0]
        )
        space_id = default_space["space_id"]

    if space_id not in (None, 0) and not any(
        s["space_id"] == space_id for s in spaces
    ):
        raise HTTPException(
            status_code=404,
            detail="找不到指定空間 / Space not found."
        )

    selected_date = week or datetime.now(TAIPEI).date()

    try:
        week_start = selected_date - timedelta(
            days=selected_date.weekday()
        )
        week_end = week_start + timedelta(days=7)
        previous_week = week_start - timedelta(days=7)
    except OverflowError:
        raise HTTPException(
            status_code=422,
            detail="無效的週次 / Invalid week."
        )

    if space_id == 0:
        records = model.get_all_weekly_reservations(
            week_start, week_end
        )
    elif space_id is not None:
        records = model.get_weekly_reservations(
            space_id, week_start, week_end
        )
    else:
        records = []


    weekdays = ["一", "二", "三", "四", "五", "六", "日"]
    days = []

    for i in range(7):
        current = week_start + timedelta(days=i)

        days.append({
            "date": current,
            "weekday": weekdays[i],
            "records": [
                r for r in records
                if r["reserve_date"] == current
            ]
        })

    overview = []
    selected_space = None
    slot_rows = []
    courses = []
    other_records = []

    if space_id not in (None, 0):
        selected_space = next(
            s for s in spaces if s["space_id"] == space_id
        )
        courses = model.get_space_courses(space_id)
        slot_rows = build_slot_rows(selected_space, days, courses)

        # 不在任何節次內的借用（例如清晨或深夜），列在週表下方，避免看不到
        other_records = [
            {
                **r,
                "booked": r["status"] in BOOKED_STATUSES
            }
            for r in records
            if not any(
                overlaps_period(r, start, end)
                for _, start, end in PERIODS
            )
        ]

    if space_id == 0:
        courses = model.get_space_courses()

        for space in spaces:
            cells = []

            # 每一格：那間教室那天的課程（每週固定）和借用紀錄
            for day in days:
                cells.append({
                    "courses": [
                        c for c in courses
                        if c["space_id"] == space["space_id"]
                        and c["weekday"] == day["date"].isoweekday()
                    ],
                    "records": [
                        r for r in records
                        if r["space_id"] == space["space_id"]
                        and r["reserve_date"] == day["date"]
                    ]
                })

            overview.append({
                "space": space,
                "cells": cells
            })

    return templates.TemplateResponse(
        request=request,
        name="schedule.html",
        context={
            "user": user,
            "spaces": spaces,
            "space_id": space_id,
            "days": days,
            "overview": overview,
            "selected_space": selected_space,
            "slot_rows": slot_rows,
            "course_count": len(courses),
            "other_records": other_records,
            "today": datetime.now(TAIPEI).date(),
            "week_start": week_start,
            "week_last": week_end - timedelta(days=1),
            "previous_week": previous_week,
            "next_week": week_end,
            "total": len(records)
        }
    )
