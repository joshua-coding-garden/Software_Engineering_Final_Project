from .db import get_connection


# 取得申請人資訊
def get_user(user_id):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM users WHERE id = %s",
                (user_id,)
            )
            return cur.fetchone()


# 取得所有教室
def get_rooms():
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM rooms ORDER BY id"
            )
            return cur.fetchall()


# 取得所有借用物品
def get_items():
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM items ORDER BY id"
            )
            return cur.fetchall()


# 取得指定使用者的借用紀錄
def get_reservations(user_id):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT
                    reservations.*,
                    rooms.room_name,
                    rooms.location,

                    CASE
                        WHEN reservations.status = '審核通過'
                        AND (
                            reservations.reserve_date
                            + reservations.end_time
                        ) <= (
                            CURRENT_TIMESTAMP
                            AT TIME ZONE 'Asia/Taipei'
                        )
                        THEN '已借用'

                        ELSE reservations.status

                    END AS display_status

                FROM reservations

                JOIN rooms
                    ON reservations.room_id = rooms.id

                WHERE reservations.user_id = %s

                ORDER BY reservations.created_at DESC
            """, (user_id,))

            return cur.fetchall()


# 取得指定借用申請的物品
def get_reservation_items(reservation_id, user_id):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT items.id, items.item_name
                FROM reservation_items

                JOIN items
                    ON reservation_items.item_id = items.id

                JOIN reservations
                    ON reservation_items.reservation_id = reservations.id

                WHERE reservation_items.reservation_id = %s
                    AND reservations.user_id = %s

                ORDER BY items.id
            """, (reservation_id, user_id))

            return cur.fetchall()


# 取得單筆借用申請
def get_reservation(reservation_id, user_id):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT *
                FROM reservations
                WHERE id = %s AND user_id = %s
            """, (reservation_id, user_id))

            return cur.fetchone()


# 新增借用申請
def create_reservation(
    user_id,
    room_id,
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

            cur.execute("""
                INSERT INTO reservations (
                    user_id,
                    room_id,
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
                room_id,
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
                    INSERT INTO reservation_items (
                        reservation_id,
                        item_id
                    )
                    VALUES (%s, %s)
                """, (reservation_id, item_id))

            return reservation_id


# 修改借用申請
def update_reservation(
    reservation_id,
    user_id,
    room_id,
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

            cur.execute("""
                UPDATE reservations
                SET
                    room_id = %s,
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
                room_id,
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
                DELETE FROM reservation_items
                WHERE reservation_id = %s
            """, (reservation_id,))

            for item_id in set(item_ids):
                cur.execute("""
                    INSERT INTO reservation_items (
                        reservation_id,
                        item_id
                    )
                    VALUES (%s, %s)
                """, (reservation_id, item_id))

            return True


# 刪除借用申請
def delete_reservation(reservation_id, user_id):
    with get_connection() as conn:
        with conn.cursor() as cur:

            cur.execute("""
                DELETE FROM reservations
                WHERE id = %s
                    AND user_id = %s
                    AND status IN ('待申請', '已申請')
            """, (reservation_id, user_id))

            return cur.rowcount > 0


# 將草稿正式送出
def submit_draft(reservation_id, user_id):
    with get_connection() as conn:
        with conn.cursor() as cur:

            cur.execute("""
                UPDATE reservations
                SET status = '已申請'
                WHERE id = %s
                    AND user_id = %s
                    AND status = '待申請'
            """, (reservation_id, user_id))

            return cur.rowcount > 0