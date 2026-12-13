import os
import pytest
from contextlib import contextmanager
from datetime import date, timedelta
from fastapi.testclient import TestClient
from psycopg.errors import ExclusionViolation

from main import app
from modules.reservations import model, admin_app
from modules.reservations.db import get_connection

# 實際連到資料庫的整合測試：設定 RESERVATION_INTEGRATION_TESTS=1 才會執行。
# 需要先執行 schema_users.sql（示範帳號）與第二模組的 sql/schema.sql、sql/seed.sql。
# 測試新增的借用資料最後會全部 rollback。
pytestmark = pytest.mark.skipif(
    os.getenv("RESERVATION_INTEGRATION_TESTS") != "1",
    reason="Local database integration tests"
)

# schema_users.sql 的示範帳號
STUDENT = ("student1", "student123")
TEACHER = ("wang", "teacher123")
ADMIN = ("admin", "admin123")


@pytest.fixture
def setup(monkeypatch, login):
    with get_connection() as conn:
        assert conn.info.host in ("localhost", "127.0.0.1", "::1")

        with conn.transaction(force_rollback=True):

            @contextmanager
            def connection():
                with conn.transaction():
                    yield conn

            monkeypatch.setattr(model, "get_connection", connection)
            monkeypatch.setattr(admin_app, "get_connection", connection)

            cur = conn.cursor()

            cur.execute("""
                SELECT space_id FROM public.spaces
                WHERE is_active IS TRUE
                AND is_bookable IS TRUE
                ORDER BY space_id LIMIT 1
            """)
            space = cur.fetchone()["space_id"]

            # 測試的借用申請都掛在學生帳號底下
            cur.execute(
                "SELECT id FROM public.users WHERE username = %s",
                (STUDENT[0],)
            )
            student_id = cur.fetchone()["id"]

            cur.execute("""
                SELECT MAX(reserve_date) AS last_date
                FROM public.reservations
            """)
            last = cur.fetchone()["last_date"]
            day = max(date.today(), last or date.today())
            day += timedelta(days=7)

            def add(status, start="10:17", end="11:23"):
                cur.execute("""
                    INSERT INTO public.reservations (
                        user_id, space_id, reserve_date,
                        start_time, end_time, event_name,
                        event_host, participants,
                        participant_count, status
                    )
                    VALUES (
                        %s, %s, %s, %s, %s,
                        'Stage 2 Test', 'Tester',
                        'Students', 10, %s
                    )
                    RETURNING id
                """, (student_id, space, day, start, end, status))
                return cur.fetchone()["id"]

            # 共用登入一個瀏覽器只會有一個登入者，所以學生和管理員各用一個 client
            with TestClient(app, base_url="http://127.0.0.1") as client, \
                    TestClient(app, base_url="http://127.0.0.1") as admin:
                login(client, *STUDENT)
                login(admin, *ADMIN)
                yield conn, cur, client, admin, space, day, add
                # 登出：刪除這次測試產生的登入紀錄
                client.post("/api/logout")
                admin.post("/api/logout")


def test_single_space_schedule(setup):
    conn, cur, client, admin, space, day, add = setup
    add("審核通過")
    response = client.get(
        f"/reservations/schedule?space_id={space}&week={day}"
    )
    assert response.status_code == 200
    assert "10:17" in response.text
    assert "11:23" in response.text
    assert "Stage 2 Test" not in response.text


def test_all_spaces_schedule(setup):
    conn, cur, client, admin, space, day, add = setup
    add("審核通過")
    response = client.get(
        f"/reservations/schedule?space_id=0&week={day}"
    )
    assert response.status_code == 200
    assert "10:17" in response.text
    assert "11:23" in response.text


def test_space_overlap(setup):
    conn, cur, client, admin, space, day, add = setup
    add("審核通過")

    with pytest.raises(ExclusionViolation):
        with conn.transaction():
            add("已申請", "10:30", "12:00")

    add("已申請", "11:23", "12:00")


def test_borrow_and_return(setup):
    conn, cur, client, admin, space, day, add = setup
    rid = add("審核通過")

    def action(value):
        return admin.post(
            f"/reservations/admin/{rid}/review",
            data={
                "action": value,
                "csrf_token": admin_app.CSRF_TOKEN
            },
            follow_redirects=False
        )

    assert action("return").status_code == 409
    assert action("borrow").status_code == 303
    assert action("borrow").status_code == 409

    cur.execute("""
        SELECT status, borrowed_at, returned_at
        FROM public.reservations WHERE id = %s
    """, (rid,))

    row = cur.fetchone()
    assert row["status"] == "已借出"
    assert row["borrowed_at"] is not None
    assert row["returned_at"] is None

    assert action("return").status_code == 303
    assert action("return").status_code == 409

    cur.execute("""
        SELECT status, borrowed_at, returned_at
        FROM public.reservations WHERE id = %s
    """, (rid,))

    row = cur.fetchone()
    assert row["status"] == "已歸還"
    assert row["returned_at"] >= row["borrowed_at"]

    response = client.get(f"/reservations/{rid}/detail")
    assert response.status_code == 200
    assert "已歸還" in response.text
    assert "實際歸還時間" in response.text


def test_borrow_before_approval(setup):
    conn, cur, client, admin, space, day, add = setup
    rid = add("已申請")

    response = admin.post(
        f"/reservations/admin/{rid}/review",
        data={
            "action": "borrow",
            "csrf_token": admin_app.CSRF_TOKEN
        },
        follow_redirects=False
    )
    assert response.status_code == 409


def test_student_cannot_review(setup):
    conn, cur, client, admin, space, day, add = setup
    rid = add("已申請")

    response = client.post(
        f"/reservations/admin/{rid}/review",
        data={
            "action": "start",
            "csrf_token": admin_app.CSRF_TOKEN
        },
        follow_redirects=False
    )
    assert response.status_code == 403

    cur.execute("SELECT status FROM public.reservations WHERE id = %s", (rid,))
    assert cur.fetchone()["status"] == "已申請"


def test_applicant_record_isolation(setup, login):
    conn, cur, student, admin, space, day, add = setup
    rid = add('待申請')
    with TestClient(app, base_url='http://127.0.0.1') as teacher:
        login(teacher, *TEACHER)
        assert teacher.get('/reservations/api/options').json()['user']['email'] == 'wang@example.com'
        records = teacher.get('/reservations/api/list').json()['reservations']
        assert all(r['id'] != rid for r in records)
        assert teacher.get(f'/reservations/{rid}/detail').status_code == 404
        assert teacher.get(f'/reservations/{rid}/edit').status_code == 404
        form = {'space_id':str(space), 'reserve_date':str(day), 'start_time':'10:17',
                'end_time':'11:23', 'event_name':'Other account edit', 'event_host':'Tester',
                'participants':'Students', 'participant_count':'1', 'action':'save'}
        assert teacher.post(f'/reservations/{rid}/edit', data=form, follow_redirects=False).status_code == 404
        r = teacher.post(f'/reservations/{rid}/submit', follow_redirects=False)
        assert r.status_code == 303 and 'submit_failed' in r.headers['location']
        r = teacher.post(f'/reservations/{rid}/delete', follow_redirects=False)
        assert r.status_code == 303 and 'delete_failed' in r.headers['location']
        cur.execute('SELECT status FROM public.reservations WHERE id = %s', (rid,))
        assert cur.fetchone()['status'] == '待申請'
        assert student.get(f'/reservations/{rid}/detail').status_code == 200
        teacher.post('/api/logout')
