import logging
import re
from datetime import datetime, time, timezone
from typing import Literal, Optional

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from auth import db_connection, get_current_user, require_admin

router = APIRouter(prefix="/api", tags=["課程排課"])
logger = logging.getLogger(__name__)


# 每門課是「每週固定時段」：weekday 1 = 星期一 … 7 = 星期日；
# 時間另訂的課 weekday、start_time、end_time 都是 None
COURSE_SELECT = """
    SELECT c.course_id, c.course_code, c.course_name, c.course_name_en,
           c.category, c.department, d.name_en AS department_en, c.credits,
           c.weekday, c.start_time, c.end_time,
           c.teacher_id, u.name AS teacher_name,
           c.space_id, s.room_code, s.room_name, s.room_name_en, c.notes,
           c.status, c.reviewed_at
    FROM courses c
    LEFT JOIN users u ON u.id = c.teacher_id
    LEFT JOIN spaces s ON s.space_id = c.space_id
    LEFT JOIN departments d ON d.name = c.department
"""
# 依星期、時間排序，時間另訂的課排在最後
COURSE_ORDER = " ORDER BY c.weekday NULLS LAST, c.start_time, c.course_name"

# 課號：英文字母、數字和「-」，一律存成大寫，例如 IM3011
COURSE_CODE = re.compile(r"[A-Z0-9-]{2,20}")

# 開課審核：pending = 審核中、approved = 已開課、rejected = 退回。
# 只有 approved 的課會占用教室、讓學生選。
# 老師改了這些欄位就要重新審核；只改備註或英文課名不用。
REVIEW_FIELDS = ("course_code", "course_name", "category", "department", "credits",
                 "teacher_id", "weekday", "start_time", "end_time", "space_id")
NO_REVIEW_FIELDS = ("course_name_en", "notes")


class CourseInput(BaseModel):
    course_code: Optional[str] = Field(default=None, max_length=20)  # 選填；有填就不能和別門課重複
    course_name: str = Field(min_length=1, max_length=120)
    course_name_en: Optional[str] = Field(default=None, max_length=200)  # 選填；空白就只顯示中文
    category: Literal["必修", "選修", "通識", "體育"] = "選修"
    department: str = Field(min_length=1, max_length=60)
    credits: int = Field(ge=0, le=12)
    weekday: Optional[int] = Field(default=None, ge=1, le=7)  # None = 時間另訂
    start_time: Optional[time] = None
    end_time: Optional[time] = None
    space_id: Optional[int] = None
    teacher_id: Optional[int] = None  # 只有管理員填的才有效；老師一律是自己
    notes: Optional[str] = Field(default=None, max_length=500)
    # 審核狀態：只有管理員在編輯表單改狀態時有效；老師送的會被忽略，新增課程也不看
    status: Optional[Literal["pending", "approved", "rejected"]] = None


class ScheduleInput(BaseModel):
    """拖曳課程時只會改星期和時間"""
    weekday: int = Field(ge=1, le=7)
    start_time: time
    end_time: time


class ReviewInput(BaseModel):
    decision: Literal["approved", "rejected"]
    # 退回時必填；會寫進課程的備註（取代原本的備註），老師修改時在備註欄看得到、也可以改。核准時不用填
    comment: Optional[str] = Field(default=None, max_length=500)


class EnrollmentInput(BaseModel):
    course_id: int



def fetch_course(cursor, course_id: int, lock: bool = False):
    # lock=True：鎖住這一筆，避免兩個人同時修改或審核
    sql = COURSE_SELECT + " WHERE c.course_id = %s" + (" FOR UPDATE OF c" if lock else "")
    cursor.execute(sql, (course_id,))
    course = cursor.fetchone()
    if course is None:
        raise HTTPException(status_code=404, detail="找不到這堂課程\nCourse not found.")
    return course


def check_schedule(weekday, start_time, end_time):
    """固定時段：星期、開始、結束三個都要有；時間另訂：三個都不填"""
    values = (weekday, start_time, end_time)
    if all(value is None for value in values):
        return
    if any(value is None for value in values):
        raise HTTPException(status_code=422,
                            detail="星期、開始時間、結束時間要一起填；時間另訂就三個都不填\n"
                                   "Fill in the day, start time and end time together, or leave all three blank if the time is TBA.")
    if end_time <= start_time:
        raise HTTPException(status_code=422, detail="結束時間必須晚於開始時間\nThe end time must be later than the start time.")


def normalize_code(code: Optional[str]) -> Optional[str]:
    code = (code or "").strip().upper()
    if not code:
        return None
    if not COURSE_CODE.fullmatch(code):
        raise HTTPException(status_code=422,
                            detail="課號只能用英文字母、數字和「-」，長度 2 到 20 個字\n"
                                   "Course numbers may only use letters, digits and \"-\", 2 to 20 characters long.")
    return code


def prepare_course(cursor, course: CourseInput, user: dict) -> dict:
    """檢查表單內容，回傳要寫進資料庫的欄位"""
    check_schedule(course.weekday, course.start_time, course.end_time)
    if course.space_id is not None:
        cursor.execute("SELECT 1 FROM spaces WHERE space_id = %s", (course.space_id,))
        if cursor.fetchone() is None:
            raise HTTPException(status_code=422, detail="找不到這間教室\nRoom not found.")

    if user["role"] == "teacher":
        teacher_id = user["id"]
    else:
        # 管理員：可以指派老師，也可以先不指派（None）
        teacher_id = course.teacher_id
        if teacher_id is not None:
            cursor.execute("SELECT role FROM users WHERE id = %s", (teacher_id,))
            row = cursor.fetchone()
            if row is None or row["role"] != "teacher":
                raise HTTPException(status_code=422, detail="指派的對象不是老師\nThe assigned person is not a teacher.")

    return {
        "course_code": normalize_code(course.course_code),
        "course_name": course.course_name,
        "course_name_en": (course.course_name_en or "").strip() or None,
        "category": course.category,
        "department": course.department,
        "credits": course.credits,
        "teacher_id": teacher_id,
        "weekday": course.weekday,
        "start_time": course.start_time,
        "end_time": course.end_time,
        "space_id": course.space_id,
        "notes": course.notes,
    }


def unique_error(error: psycopg.errors.UniqueViolation) -> HTTPException:
    if error.diag.constraint_name == "courses_course_code_key":
        return HTTPException(status_code=409, detail="這個課號已經有其他課程使用\nThis course number is already used by another course.")
    return HTTPException(status_code=409, detail="資料重複，請檢查後再送出\nThis duplicates existing data. Please check and try again.")


def check_can_edit(course: dict, user: dict):
    if user["role"] == "teacher" and course["teacher_id"] != user["id"]:
        raise HTTPException(status_code=403, detail="老師只能調整自己的課程\nTeachers can only change their own courses.")


# 衝堂的錯誤（409）多帶這個標頭：前端看到就跳出「衝堂」視窗，不只在頁面上方顯示訊息
CONFLICT_HEADERS = {"X-Course-Conflict": "1"}


def conflict_error(detail: str) -> HTTPException:
    return HTTPException(status_code=409, detail=detail, headers=CONFLICT_HEADERS)


def find_approved_conflict(cursor, course: dict):
    """和這門課同時段、而且同教室或同老師的「已開課」課程；沒有就回傳 None"""
    if course["weekday"] is None:
        return None
    cursor.execute(
        """SELECT course_name, course_name_en, COALESCE(space_id = %(space_id)s, FALSE) AS same_room
           FROM courses
           WHERE course_id <> %(course_id)s
             AND status = 'approved'
             AND weekday = %(weekday)s
             AND start_time < %(end_time)s
             AND %(start_time)s < end_time
             AND (space_id = %(space_id)s OR teacher_id = %(teacher_id)s)
           ORDER BY start_time
           LIMIT 1""",
        course,
    )
    return cursor.fetchone()


def check_approved_conflict(cursor, course: dict):
    """核准（改成已開課）前的檢查：和已開課的課衝堂就不能核准"""
    clash = find_approved_conflict(cursor, course)
    if clash is None:
        return
    reason, reason_en = ("同教室", "same room") if clash["same_room"] else ("同老師", "same teacher")
    raise conflict_error(
        f"和已開課的「{clash['course_name']}」衝堂（{reason}），請先調整時間或教室再核准\n"
        f"Conflicts with the open course \"{clash['course_name_en'] or clash['course_name']}\" ({reason_en}). "
        "Please change the time or room before approving."
    )


def admin_status_change(cursor, status: str, values: dict, course_id: int) -> dict:
    """管理員在編輯表單改審核狀態：改成已開課前一樣檢查衝堂；改成退回要寫原因（退回原因就寫在備註）。
    回傳要寫進資料庫的 status、reviewed_at（改回審核中就沒有審核時間）。
    """
    if status == "approved":
        check_approved_conflict(cursor, {**values, "course_id": course_id})
    if status == "rejected" and not (values["notes"] or "").strip():
        raise HTTPException(status_code=422,
                            detail="改成退回時請在備註寫退回原因，老師才知道要怎麼修改\n"
                                   "Please write the reason in the notes so the teacher knows what to change.")
    return {"status": status, "reviewed_at": None if status == "pending" else datetime.now(timezone.utc)}


def check_teacher_overlap(cursor, values: dict, course_id: Optional[int] = None):
    """老師送出申請時，不能和自己另一門課（審核中或已開課；退回的不算）時間重疊。
    和別的老師同教室的衝堂不在這裡擋，留給管理員核准時檢查。
    course_id：修改時是這門課自己的編號（不和自己比）；新增時是 None。
    """
    if values["weekday"] is None or values["teacher_id"] is None:
        return
    cursor.execute(
        """SELECT course_name, course_name_en
           FROM courses
           WHERE course_id IS DISTINCT FROM %(course_id)s
             AND status <> 'rejected'
             AND teacher_id = %(teacher_id)s
             AND weekday = %(weekday)s
             AND start_time < %(end_time)s
             AND %(start_time)s < end_time
           ORDER BY start_time
           LIMIT 1""",
        {**values, "course_id": course_id},
    )
    clash = cursor.fetchone()
    if clash is not None:
        raise conflict_error(
            f"和你的另一門課「{clash['course_name']}」時間重疊，請換一個時間\n"
            f"This overlaps your other course \"{clash['course_name_en'] or clash['course_name']}\". "
            "Please choose another time."
        )


def require_teacher_or_admin(user: dict = Depends(get_current_user)):
    if user["role"] not in ("teacher", "admin"):
        raise HTTPException(status_code=403, detail="只有老師或管理員可以編輯課程\nOnly teachers and administrators can edit courses.")
    return user


def require_student(user: dict = Depends(get_current_user)):
    if user["role"] != "student":
        raise HTTPException(status_code=403, detail="只有學生可以選課\nOnly students can enroll in courses.")
    return user


@router.get("/teachers")
def list_teachers(_: dict = Depends(get_current_user)):
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute(
            "SELECT id, name FROM users "
            "WHERE role = 'teacher' AND is_active AND status = 'approved' ORDER BY id"
        )
        return cursor.fetchall()


@router.get("/courses")
def list_courses(mine: bool = False, user: dict = Depends(get_current_user)):
    """列出課程。
    學生只看得到已開課的課；老師只看得到自己教的課（已開課、審核中、退回），看不到別的老師的課；
    管理員看得到全部。mine=true：只列出自己教的課。
    """
    conditions = []
    params = []
    if user["role"] == "student":
        conditions.append("c.status = 'approved'")
    elif user["role"] == "teacher":
        conditions.append("c.teacher_id = %s")
        params.append(user["id"])
    if mine:
        conditions.append("c.teacher_id = %s")
        params.append(user["id"])

    sql = COURSE_SELECT
    if conditions:
        sql += " WHERE " + " AND ".join(conditions)
    sql += COURSE_ORDER
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute(sql, params)
        return cursor.fetchall()


@router.get("/courses/conflicts")
def list_conflicts(_: dict = Depends(require_admin)):
    """列出所有衝堂的課程組合（限管理員）。
    衝堂 = 同一個星期幾、時間重疊，而且是同一間教室或同一位老師。
    已開課和審核中的課都會比對；退回的課、時間另訂的課（weekday 是 NULL）不算。
    """
    with db_connection() as connection, connection.cursor() as cursor:
        # 課程表自己跟自己比對；a.course_id < b.course_id 讓每一組只出現一次
        cursor.execute(
            """SELECT a.course_id AS first_id, b.course_id AS second_id,
                      COALESCE(a.space_id = b.space_id, FALSE) AS same_room,
                      COALESCE(a.teacher_id = b.teacher_id, FALSE) AS same_teacher
               FROM courses a
               JOIN courses b
                 ON a.course_id < b.course_id
                AND a.weekday = b.weekday
                AND a.start_time < b.end_time
                AND b.start_time < a.end_time
               WHERE (a.space_id = b.space_id OR a.teacher_id = b.teacher_id)
                 AND a.status <> 'rejected'
                 AND b.status <> 'rejected'
               ORDER BY a.weekday, a.start_time"""
        )
        pairs = cursor.fetchall()
        if not pairs:
            return []

        # 一次查出所有相關課程的完整資料（老師名稱、教室）
        ids = list({p["first_id"] for p in pairs} | {p["second_id"] for p in pairs})
        cursor.execute(COURSE_SELECT + " WHERE c.course_id = ANY(%s)", (ids,))
        courses = {c["course_id"]: c for c in cursor.fetchall()}

    return [
        {
            "first": courses[p["first_id"]],
            "second": courses[p["second_id"]],
            "same_room": p["same_room"],
            "same_teacher": p["same_teacher"],
        }
        for p in pairs
    ]


@router.post("/courses", status_code=201)
def create_course(course: CourseInput, user: dict = Depends(require_teacher_or_admin)):
    """新增課程。老師新增的是「開課申請」，要等管理員審核；管理員新增的課直接開課。
    老師的申請不能和自己另一門課時間重疊（管理員不受限制）。
    """
    status = "approved" if user["role"] == "admin" else "pending"
    try:
        with db_connection() as connection, connection.cursor() as cursor:
            values = prepare_course(cursor, course, user)
            if user["role"] == "teacher":
                check_teacher_overlap(cursor, values)
            cursor.execute(
                """INSERT INTO courses (course_code, course_name, course_name_en, category,
                                        department, credits,
                                        teacher_id, weekday, start_time, end_time, space_id,
                                        notes, status, reviewed_at)
                   VALUES (%(course_code)s, %(course_name)s, %(course_name_en)s, %(category)s,
                           %(department)s, %(credits)s, %(teacher_id)s, %(weekday)s, %(start_time)s,
                           %(end_time)s, %(space_id)s, %(notes)s, %(status)s,
                           CASE WHEN %(reviewed)s THEN NOW() END)
                   RETURNING course_id""",
                {**values, "status": status, "reviewed": status == "approved"},
            )
            created = fetch_course(cursor, cursor.fetchone()["course_id"])
    except psycopg.errors.UniqueViolation as error:
        raise unique_error(error) from error

    logger.info("user_id=%s（%s）新增課程 course_id=%s code=%s name=%r status=%s",
                user["id"], user["role"], created["course_id"], created["course_code"],
                created["course_name"], status)
    return created


@router.put("/courses/{course_id}")
def update_course(course_id: int, course: CourseInput,
                  user: dict = Depends(require_teacher_or_admin)):
    """修改課程。老師修改後要重新審核（已開課的課只改備註或英文課名不用）；管理員修改不影響審核狀態。
    老師重新送審時，一樣不能和自己另一門課時間重疊。
    管理員可以用表單的「審核狀態」改成審核中、已開課或退回：改成已開課一樣要先通過衝堂檢查，
    改成退回要在備註寫原因。
    """
    try:
        with db_connection() as connection, connection.cursor() as cursor:
            current = fetch_course(cursor, course_id, lock=True)
            check_can_edit(current, user)
            values = prepare_course(cursor, course, user)
            changed = [field for field in (*REVIEW_FIELDS, *NO_REVIEW_FIELDS)
                       if values[field] != current[field]]
            needs_review = any(field in REVIEW_FIELDS for field in changed)

            resubmit = user["role"] == "teacher" and (current["status"] != "approved" or needs_review)
            set_status = (user["role"] == "admin" and course.status is not None
                          and course.status != current["status"])
            if resubmit:
                check_teacher_overlap(cursor, values, course_id)
                review = {"status": "pending", "reviewed_at": None}
            elif set_status:
                review = admin_status_change(cursor, course.status, values, course_id)
            else:
                review = {key: current[key] for key in ("status", "reviewed_at")}

            cursor.execute(
                """UPDATE courses
                   SET course_code = %(course_code)s, course_name = %(course_name)s,
                       course_name_en = %(course_name_en)s, category = %(category)s, department = %(department)s,
                       credits = %(credits)s, teacher_id = %(teacher_id)s,
                       weekday = %(weekday)s, start_time = %(start_time)s,
                       end_time = %(end_time)s, space_id = %(space_id)s, notes = %(notes)s,
                       status = %(status)s, reviewed_at = %(reviewed_at)s, updated_at = NOW()
                   WHERE course_id = %(course_id)s""",
                {**values, **review, "course_id": course_id},
            )
            updated = fetch_course(cursor, course_id)
    except psycopg.errors.UniqueViolation as error:
        raise unique_error(error) from error

    logger.info("user_id=%s（%s）修改課程 course_id=%s 欄位=%s 狀態 %s → %s",
                user["id"], user["role"], course_id, ",".join(changed) or "沒有變更",
                current["status"], updated["status"])
    return updated


@router.post("/courses/{course_id}/review")
def review_course(course_id: int, review: ReviewInput, admin: dict = Depends(require_admin)):
    """審核開課申請（限管理員）：核准就開課，退回要寫原因。
    退回原因直接寫進課程的備註（取代原本的備註），原因和備註是同一個欄位，畫面上只有一份。
    核准前會檢查有沒有和已開課的課衝堂（同時段而且同教室或同老師）。
    """
    comment = (review.comment or "").strip() or None
    if review.decision == "rejected" and comment is None:
        raise HTTPException(status_code=422, detail="退回時請寫原因，老師才知道要怎麼修改\n"
                                                    "Please give a reason so the teacher knows what to change.")

    with db_connection() as connection, connection.cursor() as cursor:
        course = fetch_course(cursor, course_id, lock=True)
        if course["status"] != "pending":
            raise HTTPException(status_code=409, detail="這門課不是審核中，不能審核\nThis course is not pending review, so it cannot be reviewed.")
        if review.decision == "approved":
            check_approved_conflict(cursor, course)
        if review.decision == "rejected":
            cursor.execute(
                """UPDATE courses
                   SET status = 'rejected', notes = %s, reviewed_at = NOW(), updated_at = NOW()
                   WHERE course_id = %s""",
                (comment, course_id),
            )
        else:
            cursor.execute(
                """UPDATE courses
                   SET status = 'approved', reviewed_at = NOW(), updated_at = NOW()
                   WHERE course_id = %s""",
                (course_id,),
            )
        reviewed = fetch_course(cursor, course_id)

    logger.info("管理員 user_id=%s 審核課程 course_id=%s name=%r 結果=%s",
                admin["id"], course_id, course["course_name"], review.decision)
    return reviewed


@router.patch("/courses/{course_id}/schedule")
def move_course(course_id: int, schedule: ScheduleInput,
                user: dict = Depends(require_teacher_or_admin)):
    """拖曳課程：只修改星期和時間。
    管理員：不影響審核狀態。
    老師：和用表單修改時間一樣，只能拖自己的課、不能和自己另一門課時間重疊，移動後要重新審核（改成審核中）；
    退回的課不能拖，要用「編輯」修改後重新送審。
    """
    check_schedule(schedule.weekday, schedule.start_time, schedule.end_time)
    new_time = schedule.model_dump()
    with db_connection() as connection, connection.cursor() as cursor:
        current = fetch_course(cursor, course_id, lock=True)  # 不存在會回 404
        check_can_edit(current, user)
        if all(current[key] == value for key, value in new_time.items()):
            return current  # 放回原位：什麼都不改，老師的課也不用重新審核

        review = {key: current[key] for key in ("status", "reviewed_at")}
        if user["role"] == "teacher":
            if current["status"] == "rejected":
                raise HTTPException(status_code=409,
                                    detail="退回的課不能拖曳，請用「編輯」修改後重新送審\n"
                                           "Rejected courses cannot be dragged. Please edit the course and submit it again.")
            check_teacher_overlap(cursor, {**current, **new_time}, course_id)
            review = {"status": "pending", "reviewed_at": None}

        cursor.execute(
            """UPDATE courses SET weekday = %(weekday)s, start_time = %(start_time)s, end_time = %(end_time)s,
                      status = %(status)s, reviewed_at = %(reviewed_at)s, updated_at = NOW()
               WHERE course_id = %(course_id)s""",
            {**new_time, **review, "course_id": course_id},
        )
        moved = fetch_course(cursor, course_id)

    logger.info("user_id=%s（%s）拖曳課程 course_id=%s 到星期%s %s–%s 狀態 %s → %s",
                user["id"], user["role"], course_id, schedule.weekday,
                schedule.start_time.strftime("%H:%M"), schedule.end_time.strftime("%H:%M"),
                current["status"], moved["status"])
    return moved


@router.delete("/courses/{course_id}", status_code=204)
def delete_course(course_id: int, user: dict = Depends(require_teacher_or_admin)):
    with db_connection() as connection, connection.cursor() as cursor:
        course = fetch_course(cursor, course_id)
        check_can_edit(course, user)
        cursor.execute("DELETE FROM courses WHERE course_id = %s", (course_id,))

    logger.info("user_id=%s（%s）刪除課程 course_id=%s name=%r",
                user["id"], user["role"], course_id, course["course_name"])




# ===== 學生選課（我的課表）=====

ENROLLED_SELECT = COURSE_SELECT + """
    JOIN course_enrollments e ON e.course_id = c.course_id
    WHERE e.user_id = %s
"""


@router.get("/enrollments")
def list_enrollments(user: dict = Depends(require_student)):
    """我的課表：列出自己選的課。
    選課後老師修改了課程、正在重新審核的課也會列出來（status 不是 approved），讓學生知道有異動。
    """
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute(ENROLLED_SELECT + COURSE_ORDER, (user["id"],))
        return cursor.fetchall()


@router.post("/enrollments", status_code=201)
def enroll_course(data: EnrollmentInput, user: dict = Depends(require_student)):
    """把一門課加入自己的課表；還沒開課、已經選過、或和已選的課同時段，都不能加"""
    with db_connection() as connection, connection.cursor() as cursor:
        course = fetch_course(cursor, data.course_id)
        if course["status"] != "approved":
            raise HTTPException(status_code=409, detail="這門課還沒通過開課審核，不能選\nThis course has not been approved yet, so you cannot enroll in it.")

        cursor.execute(
            "SELECT 1 FROM course_enrollments WHERE user_id = %s AND course_id = %s",
            (user["id"], data.course_id),
        )
        if cursor.fetchone() is not None:
            raise HTTPException(status_code=409, detail="這門課已經在你的課表裡\nThis course is already in your timetable.")

        # 時間另訂的課不會和其他課衝堂
        if course["weekday"] is not None:
            cursor.execute(
                ENROLLED_SELECT + """
                  AND c.weekday = %s AND c.start_time < %s AND %s < c.end_time
                LIMIT 1""",
                (user["id"], course["weekday"], course["end_time"], course["start_time"]),
            )
            clash = cursor.fetchone()
            if clash is not None:
                raise HTTPException(status_code=409,
                                    detail=f"和已選的「{clash['course_name']}」衝堂\n"
                                           f"Conflicts with \"{clash['course_name_en'] or clash['course_name']}\", which you already enrolled in.")

        cursor.execute(
            """INSERT INTO course_enrollments (user_id, course_id) VALUES (%s, %s)
               ON CONFLICT DO NOTHING""",
            (user["id"], data.course_id),
        )

    logger.info("學生 user_id=%s 選課 course_id=%s name=%r",
                user["id"], data.course_id, course["course_name"])
    return course


@router.delete("/enrollments/{course_id}", status_code=204)
def drop_course(course_id: int, user: dict = Depends(require_student)):
    """把一門課從自己的課表移除"""
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute(
            "DELETE FROM course_enrollments WHERE user_id = %s AND course_id = %s",
            (user["id"], course_id),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="你的課表裡沒有這門課\nThis course is not in your timetable.")

    logger.info("學生 user_id=%s 退選 course_id=%s", user["id"], course_id)
