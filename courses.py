import re
from datetime import time
from typing import Literal, Optional

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from auth import db_connection, get_current_user, require_admin

router = APIRouter(prefix="/api", tags=["課程排課"])


# 每門課是「每週固定時段」：weekday 1 = 星期一 … 7 = 星期日；
# 時間另訂的課 weekday、start_time、end_time 都是 None
COURSE_SELECT = """
    SELECT c.course_id, c.course_code, c.course_name, c.category, c.department, c.credits,
           c.weekday, c.start_time, c.end_time,
           c.teacher_id, u.name AS teacher_name,
           c.space_id, s.room_code, s.room_name, c.notes
    FROM courses c
    LEFT JOIN users u ON u.id = c.teacher_id
    LEFT JOIN spaces s ON s.space_id = c.space_id
"""
# 依星期、時間排序，時間另訂的課排在最後
COURSE_ORDER = " ORDER BY c.weekday NULLS LAST, c.start_time, c.course_name"

# 課號：英文字母、數字和「-」，一律存成大寫，例如 IM3011
COURSE_CODE = re.compile(r"[A-Z0-9-]{2,20}")


class CourseInput(BaseModel):
    course_code: Optional[str] = Field(default=None, max_length=20)  # 選填；有填就不能和別門課重複
    course_name: str = Field(min_length=1, max_length=120)
    category: Literal["必修", "選修", "通識", "體育"] = "選修"
    department: str = Field(min_length=1, max_length=60)
    credits: int = Field(ge=0, le=12)
    weekday: Optional[int] = Field(default=None, ge=1, le=7)  # None = 時間另訂
    start_time: Optional[time] = None
    end_time: Optional[time] = None
    space_id: Optional[int] = None
    teacher_id: Optional[int] = None  # 只有管理員填的才有效；老師一律是自己
    notes: Optional[str] = Field(default=None, max_length=500)


class ScheduleInput(BaseModel):
    """拖曳課程時只會改星期和時間"""
    weekday: int = Field(ge=1, le=7)
    start_time: time
    end_time: time


class EnrollmentInput(BaseModel):
    course_id: int



def fetch_course(cursor, course_id: int):
    cursor.execute(COURSE_SELECT + " WHERE c.course_id = %s", (course_id,))
    course = cursor.fetchone()
    if course is None:
        raise HTTPException(status_code=404, detail="找不到這堂課程")
    return course


def check_schedule(weekday, start_time, end_time):
    """固定時段：星期、開始、結束三個都要有；時間另訂：三個都不填"""
    values = (weekday, start_time, end_time)
    if all(value is None for value in values):
        return
    if any(value is None for value in values):
        raise HTTPException(status_code=422,
                            detail="星期、開始時間、結束時間要一起填；時間另訂就三個都不填")
    if end_time <= start_time:
        raise HTTPException(status_code=422, detail="結束時間必須晚於開始時間")


def normalize_code(code: Optional[str]) -> Optional[str]:
    code = (code or "").strip().upper()
    if not code:
        return None
    if not COURSE_CODE.fullmatch(code):
        raise HTTPException(status_code=422,
                            detail="課號只能用英文字母、數字和「-」，長度 2 到 20 個字")
    return code


def prepare_course(cursor, course: CourseInput, user: dict) -> dict:
    """檢查表單內容，回傳要寫進資料庫的欄位"""
    check_schedule(course.weekday, course.start_time, course.end_time)
    if course.space_id is not None:
        cursor.execute("SELECT 1 FROM spaces WHERE space_id = %s", (course.space_id,))
        if cursor.fetchone() is None:
            raise HTTPException(status_code=422, detail="找不到這間教室")

    if user["role"] == "teacher":
        teacher_id = user["id"]
    else:
        # 管理員：可以指派老師，也可以先不指派（None）
        teacher_id = course.teacher_id
        if teacher_id is not None:
            cursor.execute("SELECT role FROM users WHERE id = %s", (teacher_id,))
            row = cursor.fetchone()
            if row is None or row["role"] != "teacher":
                raise HTTPException(status_code=422, detail="指派的對象不是老師")

    return {
        "course_code": normalize_code(course.course_code),
        "course_name": course.course_name,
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
        return HTTPException(status_code=409, detail="這個課號已經有其他課程使用")
    return HTTPException(status_code=409, detail="資料重複，請檢查後再送出")


def check_can_edit(course: dict, user: dict):
    if user["role"] == "teacher" and course["teacher_id"] != user["id"]:
        raise HTTPException(status_code=403, detail="老師只能調整自己的課程")




def require_teacher_or_admin(user: dict = Depends(get_current_user)):
    if user["role"] not in ("teacher", "admin"):
        raise HTTPException(status_code=403, detail="只有老師或管理員可以編輯課程")
    return user


def require_student(user: dict = Depends(get_current_user)):
    if user["role"] != "student":
        raise HTTPException(status_code=403, detail="只有學生可以選課")
    return user


@router.get("/teachers")
def list_teachers(_: dict = Depends(get_current_user)):
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute(
            "SELECT id, name FROM users "
            "WHERE role = 'teacher' AND is_active ORDER BY id"
        )
        return cursor.fetchall()


@router.get("/courses")
def list_courses(mine: bool = False, user: dict = Depends(get_current_user)):
    """列出課程。mine=true：只列出自己教的課（老師的「我的課程」清單）"""
    sql = COURSE_SELECT
    params = []
    if mine:
        sql += " WHERE c.teacher_id = %s"
        params.append(user["id"])
    sql += COURSE_ORDER
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute(sql, params)
        return cursor.fetchall()


@router.get("/courses/conflicts")
def list_conflicts(_: dict = Depends(require_admin)):
    """列出所有衝堂的課程組合（限管理員）。
    衝堂 = 同一個星期幾、時間重疊，而且是同一間教室或同一位老師。
    時間另訂的課（weekday 是 NULL）不會被算進來。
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
               WHERE a.space_id = b.space_id OR a.teacher_id = b.teacher_id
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
    try:
        with db_connection() as connection, connection.cursor() as cursor:
            values = prepare_course(cursor, course, user)
            cursor.execute(
                """INSERT INTO courses (course_code, course_name, category, department, credits,
                                        teacher_id, weekday, start_time, end_time, space_id,
                                        notes)
                   VALUES (%(course_code)s, %(course_name)s, %(category)s, %(department)s,
                           %(credits)s, %(teacher_id)s, %(weekday)s, %(start_time)s,
                           %(end_time)s, %(space_id)s, %(notes)s)
                   RETURNING course_id""",
                values,
            )
            created = fetch_course(cursor, cursor.fetchone()["course_id"])
    except psycopg.errors.UniqueViolation as error:
        raise unique_error(error) from error

    return created


@router.put("/courses/{course_id}")
def update_course(course_id: int, course: CourseInput,
                  user: dict = Depends(require_teacher_or_admin)):
    try:
        with db_connection() as connection, connection.cursor() as cursor:
            check_can_edit(fetch_course(cursor, course_id), user)
            values = prepare_course(cursor, course, user)
            cursor.execute(
                """UPDATE courses
                   SET course_code = %(course_code)s, course_name = %(course_name)s,
                       category = %(category)s, department = %(department)s,
                       credits = %(credits)s, teacher_id = %(teacher_id)s,
                       weekday = %(weekday)s, start_time = %(start_time)s,
                       end_time = %(end_time)s, space_id = %(space_id)s, notes = %(notes)s,
                       updated_at = NOW()
                   WHERE course_id = %(course_id)s""",
                {**values, "course_id": course_id},
            )
            updated = fetch_course(cursor, course_id)
    except psycopg.errors.UniqueViolation as error:
        raise unique_error(error) from error

    return updated


@router.patch("/courses/{course_id}/schedule")
def move_course(course_id: int, schedule: ScheduleInput,
                _: dict = Depends(require_admin)):
    """拖曳課程：只修改星期和時間（限管理員）。"""
    check_schedule(schedule.weekday, schedule.start_time, schedule.end_time)
    with db_connection() as connection, connection.cursor() as cursor:
        fetch_course(cursor, course_id)  # 確認課程存在，不存在會回 404
        cursor.execute(
            """UPDATE courses SET weekday = %s, start_time = %s, end_time = %s,
                      updated_at = NOW()
               WHERE course_id = %s""",
            (schedule.weekday, schedule.start_time, schedule.end_time, course_id),
        )
        return fetch_course(cursor, course_id)


@router.delete("/courses/{course_id}", status_code=204)
def delete_course(course_id: int, user: dict = Depends(require_teacher_or_admin)):
    with db_connection() as connection, connection.cursor() as cursor:
        check_can_edit(fetch_course(cursor, course_id), user)
        cursor.execute("DELETE FROM courses WHERE course_id = %s", (course_id,))




# ===== 學生選課（我的課表）=====

ENROLLED_SELECT = COURSE_SELECT + """
    JOIN course_enrollments e ON e.course_id = c.course_id
    WHERE e.user_id = %s
"""


@router.get("/enrollments")
def list_enrollments(user: dict = Depends(require_student)):
    """我的課表：列出自己選的課"""
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute(ENROLLED_SELECT + COURSE_ORDER, (user["id"],))
        return cursor.fetchall()


@router.post("/enrollments", status_code=201)
def enroll_course(data: EnrollmentInput, user: dict = Depends(require_student)):
    """把一門課加入自己的課表；已經選過、或和已選的課同時段，都不能加"""
    with db_connection() as connection, connection.cursor() as cursor:
        course = fetch_course(cursor, data.course_id)

        cursor.execute(
            "SELECT 1 FROM course_enrollments WHERE user_id = %s AND course_id = %s",
            (user["id"], data.course_id),
        )
        if cursor.fetchone() is not None:
            raise HTTPException(status_code=409, detail="這門課已經在你的課表裡")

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
                                    detail=f"和已選的「{clash['course_name']}」衝堂")

        cursor.execute(
            """INSERT INTO course_enrollments (user_id, course_id) VALUES (%s, %s)
               ON CONFLICT DO NOTHING""",
            (user["id"], data.course_id),
        )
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
            raise HTTPException(status_code=404, detail="你的課表裡沒有這門課")
