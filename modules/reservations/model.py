import psycopg

from .db import get_connection


class SpaceUnavailableError(ValueError):
    pass


def get_user(user_id):
    with get_connection() as conn:
        with conn.cursor() as cur:
            # 共用帳號表的角色存英文代碼，借用模組的畫面與申請表單使用中文
            # 只列出需要的欄位，不讀取密碼
            cur.execute(
                """
                SELECT
                    id,
                    username,
                    name,
                    CASE role
                        WHEN 'admin' THEN '行政人員'
                        WHEN 'teacher' THEN '教師'
                        ELSE '學生'
                    END AS role,
                    department,
                    email,
                    phone
                FROM public.users
                WHERE id = %s AND is_active
                """,
                (user_id,)
            )

            return cur.fetchone()


def get_login_user(email):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM public.users WHERE email = %s", (email,))
            return cur.fetchone()


def get_spaces():
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT
                    space_id,
                    room_code,
                    room_name,
                    space_type,
                    floor_code,
                    capacity,
                    management_unit,
                    is_active,
                    is_bookable,
                    source_url,
                    notes,
                    updated_at
                FROM public.spaces
                ORDER BY space_id
            """)

            return cur.fetchall()


def get_space(space_id):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT *
                FROM public.spaces
                WHERE space_id = %s
            """, (space_id,))

            return cur.fetchone()


def validate_bookable_space(cur, space_id):
    cur.execute("""
        SELECT space_id
        FROM public.spaces
        WHERE space_id = %s
            AND is_active IS TRUE
            AND is_bookable IS TRUE
        FOR SHARE
    """, (space_id,))

    if cur.fetchone() is None:
        raise SpaceUnavailableError(
            "該空間不存在、未啟用或尚未開放借用"
        )


def get_items():
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT *
                FROM public.items
                ORDER BY id
            """)

            return cur.fetchall()


def get_reservations(user_id):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT
                    r.*,
                    s.room_code,
                    s.room_name,
                    s.space_type,
                    s.floor_code,
                    s.floor_code AS location,
                    s.capacity,
                    s.management_unit,

                    r.status AS display_status,
                    r.borrowed_at AT TIME ZONE 'Asia/Taipei' AS borrowed_at_local,
                    r.returned_at AT TIME ZONE 'Asia/Taipei' AS returned_at_local

                FROM public.reservations AS r

                JOIN public.spaces AS s
                    ON r.space_id = s.space_id

                WHERE r.user_id = %s

                ORDER BY r.created_at DESC
            """, (user_id,))

            return cur.fetchall()


def get_reservation_items(reservation_id, user_id):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT
                    i.id,
                    i.item_name

                FROM public.reservation_items AS ri

                JOIN public.items AS i
                    ON ri.item_id = i.id

                JOIN public.reservations AS r
                    ON ri.reservation_id = r.id

                WHERE ri.reservation_id = %s
                    AND r.user_id = %s

                ORDER BY i.id
            """, (reservation_id, user_id))

            return cur.fetchall()


def get_reservation(reservation_id, user_id):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT
                    r.*,
                    s.room_code,
                    s.room_name,
                    s.space_type,
                    s.floor_code,
                    s.floor_code AS location,
                    s.capacity,
                    s.management_unit,
                    s.is_active,
                    s.is_bookable

                FROM public.reservations AS r

                JOIN public.spaces AS s
                    ON r.space_id = s.space_id

                WHERE r.id = %s
                    AND r.user_id = %s

            """, (reservation_id, user_id))

            return cur.fetchone()


def create_reservation(
    user_id,
    space_id,
    reserve_date,
    start_time,
    end_time,
    event_name,
    event_host,
    participants,
    participant_count,
    description,
    item_ids,
    status="待申請",
    *,
    applicant_role=None,
    applicant_name=None,
    applicant_department=None,
    applicant_email=None,
    applicant_phone=None
):
    if status not in ("待申請", "已申請"):
        raise ValueError("無效的申請狀態")

    with get_connection() as conn:
        with conn.cursor() as cur:

            validate_bookable_space(cur, space_id)

            cur.execute("""
                INSERT INTO public.reservations (
                    user_id,
                    space_id,
                    reserve_date,
                    start_time,
                    end_time,
                    event_name,
                    event_host,
                    participants,
                    participant_count,
                    description,
                    status,
                    applicant_role,
                    applicant_name,
                    applicant_department,
                    applicant_email,
                    applicant_phone
                )
                VALUES (
                    %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s,
                    %s
                )
                RETURNING id
            """, (
                user_id,
                space_id,
                reserve_date,
                start_time,
                end_time,
                event_name,
                event_host,
                participants,
                participant_count,
                description,
                status,
                applicant_role,
                applicant_name,
                applicant_department,
                applicant_email,
                applicant_phone
            ))

            reservation_id = cur.fetchone()["id"]

            for item_id in set(item_ids):
                cur.execute("""
                    INSERT INTO public.reservation_items (
                        reservation_id,
                        item_id
                    )
                    VALUES (%s, %s)
                """, (reservation_id, item_id))

            return reservation_id


def update_reservation(
    reservation_id,
    user_id,
    space_id,
    reserve_date,
    start_time,
    end_time,
    event_name,
    event_host,
    participants,
    participant_count,
    description,
    item_ids,
    *,
    applicant_role=None,
    applicant_name=None,
    applicant_department=None,
    applicant_email=None,
    applicant_phone=None
):
    with get_connection() as conn:
        with conn.cursor() as cur:

            validate_bookable_space(cur, space_id)

            cur.execute("""
                UPDATE public.reservations
                SET
                    space_id = %s,
                    reserve_date = %s,
                    start_time = %s,
                    end_time = %s,
                    event_name = %s,
                    event_host = %s,
                    participants = %s,
                    participant_count = %s,
                    description = %s,

                    applicant_role = COALESCE(
                        %s, applicant_role
                    ),

                    applicant_name = COALESCE(
                        %s, applicant_name
                    ),

                    applicant_department = COALESCE(
                        %s, applicant_department
                    ),

                    applicant_email = COALESCE(
                        %s, applicant_email
                    ),

                    applicant_phone = COALESCE(
                        %s, applicant_phone
                    )

                WHERE id = %s
                    AND user_id = %s
                    AND status IN ('待申請', '已申請')

            """, (
                space_id,
                reserve_date,
                start_time,
                end_time,
                event_name,
                event_host,
                participants,
                participant_count,
                description,
                applicant_role,
                applicant_name,
                applicant_department,
                applicant_email,
                applicant_phone,
                reservation_id,
                user_id
            ))

            if cur.rowcount == 0:
                return False

            cur.execute("""
                DELETE FROM public.reservation_items
                WHERE reservation_id = %s
            """, (reservation_id,))

            for item_id in set(item_ids):
                cur.execute("""
                    INSERT INTO public.reservation_items (
                        reservation_id,
                        item_id
                    )
                    VALUES (%s, %s)
                """, (reservation_id, item_id))

            return True


def delete_reservation(reservation_id, user_id):
    with get_connection() as conn:
        with conn.cursor() as cur:

            cur.execute("""
                DELETE FROM public.reservations

                WHERE id = %s
                    AND user_id = %s
                    AND status IN ('待申請', '已申請')

            """, (reservation_id, user_id))

            return cur.rowcount > 0


def submit_draft(reservation_id, user_id):
    with get_connection() as conn:
        with conn.cursor() as cur:

            cur.execute("""
                SELECT space_id
                FROM public.reservations
                WHERE id = %s
                    AND user_id = %s
                    AND status = '待申請'
            """, (reservation_id, user_id))

            reservation = cur.fetchone()

            if reservation is None:
                return False

            validate_bookable_space(
                cur,
                reservation["space_id"]
            )

            cur.execute("""
                UPDATE public.reservations

                SET status = '已申請'

                WHERE id = %s
                    AND user_id = %s
                    AND status = '待申請'
                    AND space_id = %s

            """, (
                reservation_id,
                user_id,
                reservation["space_id"]
            ))

            return cur.rowcount > 0


def get_weekly_reservations(space_id, week_start, week_end):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT
                    reserve_date,
                    start_time,
                    end_time,
                    status
                FROM public.reservations
                WHERE space_id = %s
                  AND reserve_date >= %s
                  AND reserve_date < %s
                  AND status IN (
                      '已申請',
                      '審核中',
                      '審核通過',
                      '已借出', '已歸還'
                  )
                ORDER BY reserve_date, start_time, end_time
            """, (space_id, week_start, week_end))

            return cur.fetchall()



def get_space_courses(space_id=None):
    """使用教室的課程（課程排課模組的 courses 表），每週固定時段；時間另訂的課不列入。
    只算已開課（status = 'approved'）的課；審核中、退回的課不占用教室。

    space_id 是 None 時，列出所有教室的課程（全部教室總表用）。
    """
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    SELECT
                        c.space_id,
                        c.course_name,
                        c.weekday,
                        c.start_time,
                        c.end_time,
                        u.name AS teacher_name
                    FROM public.courses c
                    LEFT JOIN public.users u
                        ON u.id = c.teacher_id
                    WHERE c.space_id IS NOT NULL
                      AND (%(space_id)s::bigint IS NULL OR c.space_id = %(space_id)s)
                      AND c.weekday IS NOT NULL
                      AND c.status = 'approved'
                    ORDER BY c.weekday, c.start_time
                """, {"space_id": space_id})

                return cur.fetchall()

    except psycopg.errors.UndefinedTable:
        # 資料庫還沒有 courses 表（還沒執行 alembic upgrade head）：週表只顯示借用紀錄
        return []


def get_course_conflict(space_id, reserve_date, start_time, end_time):
    """借用時段和這間教室每週固定的課程重疊時，回傳那門課；沒有重疊回傳 None。
    只算已開課（status = 'approved'）的課。
    """
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    SELECT course_name, start_time, end_time
                    FROM public.courses
                    WHERE space_id = %s
                      AND status = 'approved'
                      AND weekday = %s
                      AND start_time < %s
                      AND %s < end_time
                    ORDER BY start_time
                    LIMIT 1
                """, (space_id, reserve_date.isoweekday(), end_time, start_time))

                return cur.fetchone()

    except psycopg.errors.UndefinedTable:
        return None


def get_all_weekly_reservations(week_start, week_end):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT
                    r.space_id,
                    r.reserve_date,
                    r.start_time,
                    r.end_time,
                    r.status
                FROM public.reservations r
                JOIN public.spaces s
                    ON r.space_id = s.space_id
                WHERE s.is_active IS TRUE
                  AND r.reserve_date >= %s
                  AND r.reserve_date < %s
                  AND r.status IN (
                      '已申請',
                      '審核中',
                      '審核通過',
                      '已借出', '已歸還'
                  )
                ORDER BY r.space_id,
                         r.reserve_date,
                         r.start_time
            """, (week_start, week_end))

            return cur.fetchall()
