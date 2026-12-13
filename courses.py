import os
from datetime import date, time
from typing import Optional

import psycopg
from fastapi import APIRouter, Depends, Header, HTTPException
from psycopg.rows import dict_row
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api", tags=["課程排課"])


COURSE_SELECT = """
    SELECT c.course_id, c.course_name, c.course_date, c.start_time, c.end_time,
           c.teacher_id, u.display_name AS teacher_name,
           c.space_id, s.room_code, s.room_name, c.notes
    FROM courses c
    LEFT JOIN users u ON u.user_id = c.teacher_id
    LEFT JOIN spaces s ON s.space_id = c.space_id
"""


class CourseInput(BaseModel):
    course_name: str = Field(min_length=1, max_length=120)
    course_date: date
    start_time: time
    end_time: time
    space_id: Optional[int] = None
    teacher_id: Optional[int] = None  # 只有管理員填的才有效；老師一律是自己
    notes: Optional[str] = Field(default=None, max_length=500)


class ScheduleInput(BaseModel):
    """拖曳課程時只會改日期和時間"""
    course_date: date
    start_time: time
    end_time: time



def db_connection():
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(status_code=503, detail="尚未設定 DATABASE_URL")
    try:
        return psycopg.connect(database_url, row_factory=dict_row)
    except psycopg.OperationalError as error:
        raise HTTPException(status_code=503, detail="資料庫連線失敗") from error


def fetch_course(cursor, course_id: int):
    cursor.execute(COURSE_SELECT + " WHERE c.course_id = %s", (course_id,))
    course = cursor.fetchone()
    if course is None:
        raise HTTPException(status_code=404, detail="找不到這堂課程")
    return course


def check_course_input(cursor, course: CourseInput, user: dict):
    if course.end_time <= course.start_time:
        raise HTTPException(status_code=422, detail="結束時間必須晚於開始時間")
    if course.space_id is not None:
        cursor.execute("SELECT 1 FROM spaces WHERE space_id = %s", (course.space_id,))
        if cursor.fetchone() is None:
            raise HTTPException(status_code=422, detail="找不到這間教室")
    if user["role"] == "teacher":
        return user["user_id"]
    # 管理員：可以指派老師，也可以先不指派（None）
    if course.teacher_id is not None:
        cursor.execute("SELECT role FROM users WHERE user_id = %s", (course.teacher_id,))
        row = cursor.fetchone()
        if row is None or row["role"] != "teacher":
            raise HTTPException(status_code=422, detail="指派的對象不是老師")
    return course.teacher_id


def check_can_edit(course: dict, user: dict):
    if user["role"] == "teacher" and course["teacher_id"] != user["user_id"]:
        raise HTTPException(status_code=403, detail="老師只能調整自己的課程")




def get_current_user(x_user_id: Optional[int] = Header(default=None)):
    if x_user_id is None:
        raise HTTPException(status_code=401, detail="請先選擇身分")
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute(
            "SELECT user_id, username, display_name, role FROM users "
            "WHERE user_id = %s AND is_active",
            (x_user_id,),
        )
        user = cursor.fetchone()
    if user is None:
        raise HTTPException(status_code=401, detail="找不到這個使用者")
    return user


def require_teacher_or_admin(user: dict = Depends(get_current_user)):
    if user["role"] not in ("teacher", "admin"):
        raise HTTPException(status_code=403, detail="只有老師或管理員可以編輯課程")
    return user


def require_admin_user(user: dict = Depends(get_current_user)):
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="只有管理員可以使用這個功能")
    return user



@router.get("/dev/users")
def list_users_for_switcher():
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute(
            "SELECT user_id, display_name, role FROM users WHERE is_active ORDER BY user_id"
        )
        return cursor.fetchall()


@router.get("/me")
def read_me(user: dict = Depends(get_current_user)):
    return user


@router.get("/teachers")
def list_teachers(_: dict = Depends(get_current_user)):
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute(
            "SELECT user_id, display_name FROM users "
            "WHERE role = 'teacher' AND is_active ORDER BY user_id"
        )
        return cursor.fetchall()


@router.get("/courses")
def list_courses(mine: bool = False,
                 start: Optional[date] = None,
                 end: Optional[date] = None,
                 user: dict = Depends(get_current_user)):
    """列出課程。
    mine=true：只列出自己的課程（老師的「我的課程」清單）
    start、end：只列出這段日期內的課程（週曆用）
    """
    conditions = []
    params = []
    if mine:
        conditions.append("c.teacher_id = %s")
        params.append(user["user_id"])
    if start:
        conditions.append("c.course_date >= %s")
        params.append(start)
    if end:
        conditions.append("c.course_date <= %s")
        params.append(end)

    sql = COURSE_SELECT
    if conditions:
        sql += " WHERE " + " AND ".join(conditions)
    sql += " ORDER BY c.course_date, c.start_time"
    with db_connection() as connection, connection.cursor() as cursor:
        cursor.execute(sql, params)
        return cursor.fetchall()


@router.get("/courses/conflicts")
def list_conflicts(_: dict = Depends(require_admin_user)):
    """列出所有衝堂的課程組合（限管理員）。
    衝堂 = 同一天、時間重疊，而且是同一間教室或同一位老師。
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
                AND a.course_date = b.course_date
                AND a.start_time < b.end_time
                AND b.start_time < a.end_time
               WHERE a.space_id = b.space_id OR a.teacher_id = b.teacher_id
               ORDER BY a.course_date, a.start_time"""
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
    with db_connection() as connection, connection.cursor() as cursor:
        teacher_id = check_course_input(cursor, course, user)
        cursor.execute(
            """INSERT INTO courses (course_name, teacher_id, course_date, start_time,
                                    end_time, space_id, notes)
               VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING course_id""",
            (course.course_name, teacher_id, course.course_date, course.start_time,
             course.end_time, course.space_id, course.notes),
        )
        return fetch_course(cursor, cursor.fetchone()["course_id"])


@router.put("/courses/{course_id}")
def update_course(course_id: int, course: CourseInput,
                  user: dict = Depends(require_teacher_or_admin)):
    with db_connection() as connection, connection.cursor() as cursor:
        check_can_edit(fetch_course(cursor, course_id), user)
        teacher_id = check_course_input(cursor, course, user)
        cursor.execute(
            """UPDATE courses SET course_name = %s, teacher_id = %s, course_date = %s,
                      start_time = %s, end_time = %s, space_id = %s, notes = %s,
                      updated_at = NOW()
               WHERE course_id = %s""",
            (course.course_name, teacher_id, course.course_date, course.start_time,
             course.end_time, course.space_id, course.notes, course_id),
        )
        return fetch_course(cursor, course_id)


@router.patch("/courses/{course_id}/schedule")
def move_course(course_id: int, schedule: ScheduleInput,
                _: dict = Depends(require_admin_user)):
    """拖曳課程：只修改日期和時間（限管理員）。"""
    if schedule.end_time <= schedule.start_time:
        raise HTTPException(status_code=422, detail="結束時間必須晚於開始時間")
    with db_connection() as connection, connection.cursor() as cursor:
        fetch_course(cursor, course_id)  # 確認課程存在，不存在會回 404
        cursor.execute(
            """UPDATE courses SET course_date = %s, start_time = %s, end_time = %s,
                      updated_at = NOW()
               WHERE course_id = %s""",
            (schedule.course_date, schedule.start_time, schedule.end_time, course_id),
        )
        return fetch_course(cursor, course_id)


@router.delete("/courses/{course_id}", status_code=204)
def delete_course(course_id: int, user: dict = Depends(require_teacher_or_admin)):
    with db_connection() as connection, connection.cursor() as cursor:
        check_can_edit(fetch_course(cursor, course_id), user)
        cursor.execute("DELETE FROM courses WHERE course_id = %s", (course_id,))