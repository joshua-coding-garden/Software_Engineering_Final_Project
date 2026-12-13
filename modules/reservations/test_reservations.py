from datetime import datetime, timedelta, time
import re

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from main import app
from modules.reservations import model
from modules.reservations.controller import router, TAIPEI, get_current_user_id


@pytest.fixture
def client(monkeypatch):

    monkeypatch.setitem(app.dependency_overrides, get_current_user_id, lambda: 1)

    user = {
        "id": 1,
        "name": "測試學生",
        "role": "學生",
        "department": "資訊管理學系",
        "email": "student@example.com",
        "phone": "0900000000"
    }

    spaces = [
        {
            "space_id": 1,
            "room_code": "B15",
            "room_name": "Multimedia Classroom",
            "floor_code": "B1",
            "capacity": 40,
            "is_active": True,
            "is_bookable": True,
            "location": "B1"
        }
    ]

    # 鑰匙不計數量；筆電總共 4 台
    items = [
        {"id": 1, "item_name": "鑰匙", "quantity": None, "is_active": True},
        {"id": 2, "item_name": "筆電", "quantity": 4, "is_active": True}
    ]

    monkeypatch.setattr(
        model, "get_user",
        lambda user_id: user
    )

    monkeypatch.setattr(
        model, "get_spaces",
        lambda: spaces
    )

    monkeypatch.setattr(
        model, "get_items",
        lambda: items
    )

    monkeypatch.setattr(
        model, "get_reservations",
        lambda user_id: []
    )

    monkeypatch.setattr(
        model, "get_course_conflict",
        lambda *args: None
    )

    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def form_data():

    tomorrow = (
        datetime.now(TAIPEI).date()
        + timedelta(days=1)
    )

    return {
        "applicant_role": "學生",
        "applicant_name": "王小明",
        "applicant_department": "資訊管理學系",
        "applicant_email": "wang@example.com",
        "applicant_phone": "0912345678",
        "space_id": "1",
        "reserve_date": tomorrow.isoformat(),
        "start_time": "09:00",
        "end_time": "12:00",
        "event_name": "專題討論",
        "event_host": "測試學生",
        "participants": "資管系學生",
        "participant_count": "6",
        "description": "自動化功能測試",
        "item_ids": ["1", "2"],
        "action": "submit"
    }


@pytest.fixture
def reservation_record():

    tomorrow = (
        datetime.now(TAIPEI).date()
        + timedelta(days=1)
    )

    return {
        "id": 100,
        "user_id": 1,
        "space_id": 1,
        "room_code": "B15",
        "room_name": "Multimedia Classroom",
        "floor_code": "B1",
        "capacity": 40,
        "is_active": True,
        "is_bookable": True,
        "location": "B1",
        "reserve_date": tomorrow,
        "start_time": time(9, 0),
        "end_time": time(12, 0),
        "event_name": "專題討論",
        "event_host": "王小明",
        "participants": "資管系學生",
        "participant_count": 6,
        "description": "自動化功能測試",
        "status": "已申請",
        "display_status": "已申請",
        "created_at": datetime.now(TAIPEI),
        "applicant_role": "學生",
        "applicant_name": "王小明",
        "applicant_department": "資訊管理學系",
        "applicant_email": "wang@example.com",
        "applicant_phone": "0912345678"
    }


def test_dashboard(client):

    response = client.get("/reservations/")

    assert response.status_code == 200

    assert "帳戶借用管理" in response.text


def test_new_page(client):

    response = client.get("/reservations/new")

    assert response.status_code == 200

    assert "新增借用申請" in response.text

    assert "測試學生" in response.text

    assert 'name="applicant_role"' in response.text

    assert 'name="space_id"' in response.text

    assert "B15" in response.text

    assert 'name="applicant_name"' in response.text

    assert 'name="applicant_department"' in response.text

    assert 'name="applicant_email"' in response.text

    assert 'name="applicant_phone"' in response.text

    assert 'name="item_qty_2"' in response.text

    assert 'name="item_qty_1"' not in response.text

    assert 'data-availability-url="/reservations/api/items/availability"' in response.text

    assert "data-reservation-id" not in response.text


def test_item_availability(client, monkeypatch):

    calls = []

    def fake_availability(reserve_date, start_time, end_time, exclude_reservation_id=None):
        calls.append((reserve_date, start_time, end_time, exclude_reservation_id))
        return [{"id": 2, "total": 4, "available": 3}]

    monkeypatch.setattr(
        model, "get_item_availability", fake_availability
    )

    response = client.get(
        "/reservations/api/items/availability",
        params={
            "reserve_date": "2030-01-02",
            "start_time": "09:00",
            "end_time": "12:00"
        }
    )

    assert response.status_code == 200

    assert response.json() == {
        "items": [{"id": 2, "total": 4, "available": 3}]
    }

    assert calls == [(
        datetime(2030, 1, 2).date(), time(9, 0), time(12, 0), None
    )]


@pytest.mark.parametrize(
    "params",
    [
        {"reserve_date": "2030-01-02", "start_time": "09:00"},
        {"reserve_date": "2030-01-02", "start_time": "12:00", "end_time": "09:00"},
        {"reserve_date": "abc", "start_time": "09:00", "end_time": "12:00"}
    ]
)
def test_item_availability_incomplete(client, monkeypatch, params):

    def forbidden(*args, **kwargs):
        pytest.fail("Incomplete time must not query availability")

    monkeypatch.setattr(
        model, "get_item_availability", forbidden
    )

    response = client.get(
        "/reservations/api/items/availability",
        params=params
    )

    assert response.status_code == 200

    assert response.json() == {"items": []}


@pytest.mark.parametrize(
    "owner_record,expected_exclude",
    [
        ({"id": 100, "status": "已申請"}, 100),
        (None, None)
    ]
)
def test_item_availability_own_reservation(
    client, monkeypatch, owner_record, expected_exclude
):

    monkeypatch.setattr(
        model,
        "get_reservation",
        lambda reservation_id, user_id: owner_record
    )

    calls = []

    def fake_availability(reserve_date, start_time, end_time, exclude_reservation_id=None):
        calls.append(exclude_reservation_id)
        return []

    monkeypatch.setattr(
        model, "get_item_availability", fake_availability
    )

    response = client.get(
        "/reservations/api/items/availability",
        params={
            "reserve_date": "2030-01-02",
            "start_time": "09:00",
            "end_time": "12:00",
            "reservation_id": "100"
        }
    )

    assert response.status_code == 200

    assert calls == [expected_exclude]


def test_new_page_hides_inactive_item(client, monkeypatch):

    monkeypatch.setattr(
        model, "get_items",
        lambda: [
            {"id": 1, "item_name": "鑰匙", "quantity": None, "is_active": True},
            {"id": 2, "item_name": "筆電", "quantity": 4, "is_active": False}
        ]
    )

    response = client.get("/reservations/new")

    assert response.status_code == 200

    assert 'name="item_qty_2"' not in response.text

    assert "已停用，請取消勾選" not in response.text


def test_options(client):

    response = client.get(
        "/reservations/api/options"
    )

    assert response.status_code == 200

    data = response.json()

    assert len(data["spaces"]) == 1

    assert data["spaces"][0]["space_id"] == 1

    assert data["spaces"][0]["is_bookable"] is True

    assert len(data["items"]) == 2


def test_create(client, form_data, monkeypatch):

    saved = {}

    def fake_create(**kwargs):
        saved.update(kwargs)
        return 100

    monkeypatch.setattr(
        model,
        "create_reservation",
        fake_create
    )

    response = client.post(
        "/reservations/new",
        data=form_data,
        follow_redirects=False
    )

    assert response.status_code == 303

    assert saved["status"] == "已申請"

    assert saved["user_id"] == 1

    assert saved["space_id"] == 1

    assert saved["participant_count"] == 6

    assert saved["item_ids"] == [1, 2]

    assert saved["item_quantities"] == {1: 1, 2: 1}

    assert saved["applicant_role"] == "學生"

    assert saved["applicant_name"] == "王小明"

    assert saved["applicant_department"] == "資訊管理學系"

    assert saved["applicant_email"] == "wang@example.com"

    assert saved["applicant_phone"] == "0912345678"


def test_save_draft(
    client, form_data, monkeypatch
):

    saved = {}

    def fake_create(**kwargs):
        saved.update(kwargs)
        return 101

    monkeypatch.setattr(
        model,
        "create_reservation",
        fake_create
    )

    form_data["action"] = "draft"

    response = client.post(
        "/reservations/new",
        data=form_data,
        follow_redirects=False
    )

    assert response.status_code == 303

    assert saved["status"] == "待申請"

    assert saved["applicant_name"] == "王小明"


def test_item_quantity(client, form_data, monkeypatch):

    saved = {}

    def fake_create(**kwargs):
        saved.update(kwargs)
        return 102

    monkeypatch.setattr(
        model,
        "create_reservation",
        fake_create
    )

    form_data["item_qty_2"] = "3"

    response = client.post(
        "/reservations/new",
        data=form_data,
        follow_redirects=False
    )

    assert response.status_code == 303

    assert saved["item_quantities"] == {1: 1, 2: 3}


@pytest.mark.parametrize(
    "quantity,message",
    [
        ("5", "「筆電」總共只有 4 個"),
        ("0", "「筆電」至少要借 1 個"),
        ("abc", "「筆電」的借用數量請填整數")
    ]
)
def test_invalid_item_quantity(
    client, form_data, monkeypatch, quantity, message
):

    def forbidden_create(**kwargs):
        pytest.fail("Invalid quantity must not be reserved")

    monkeypatch.setattr(
        model, "create_reservation", forbidden_create
    )

    form_data["item_qty_2"] = quantity

    response = client.post(
        "/reservations/new",
        data=form_data
    )

    assert response.status_code == 400

    assert message in response.text


def test_inactive_item(client, form_data, monkeypatch):

    monkeypatch.setattr(
        model, "get_items",
        lambda: [
            {"id": 1, "item_name": "鑰匙", "quantity": None, "is_active": True},
            {"id": 2, "item_name": "筆電", "quantity": 4, "is_active": False}
        ]
    )

    def forbidden_create(**kwargs):
        pytest.fail("Inactive item must not be reserved")

    monkeypatch.setattr(
        model, "create_reservation", forbidden_create
    )

    response = client.post(
        "/reservations/new",
        data=form_data
    )

    assert response.status_code == 400

    assert "「筆電」已停用，請取消勾選" in response.text


def test_item_not_enough(client, form_data, monkeypatch):

    def fake_create(**kwargs):
        raise model.ItemUnavailableError(
            "「筆電」這個時段只剩 1 個可借，請調整數量"
        )

    monkeypatch.setattr(
        model, "create_reservation", fake_create
    )

    form_data["item_qty_2"] = "3"

    response = client.post(
        "/reservations/new",
        data=form_data
    )

    assert response.status_code == 400

    assert "「筆電」這個時段只剩 1 個可借，請調整數量" in response.text

    assert re.search(
        r'name="item_qty_2"[^>]*value="3"', response.text
    )


def test_invalid_time(client, form_data):

    form_data["start_time"] = "15:00"

    form_data["end_time"] = "09:00"

    response = client.post(
        "/reservations/new",
        data=form_data
    )

    assert response.status_code == 400

    assert "結束時間必須晚於開始時間" in response.text


def test_past_date(client, form_data):

    yesterday = (
        datetime.now(TAIPEI).date()
        - timedelta(days=1)
    )

    form_data["reserve_date"] = yesterday.isoformat()

    response = client.post(
        "/reservations/new",
        data=form_data
    )

    assert response.status_code == 400

    assert "借用開始時間必須晚於目前時間" in response.text


def test_invalid_count(client, form_data):

    form_data["participant_count"] = "9999999999"

    response = client.post(
        "/reservations/new",
        data=form_data
    )

    assert response.status_code == 400

    assert "活動人數必須介於 1 至 1000 人" in response.text


def test_update(
    client, form_data, monkeypatch
):

    saved = {}

    monkeypatch.setattr(
        model,
        "get_reservation",
        lambda reservation_id, user_id: {
            "id": reservation_id,
            "status": "已申請"
        }
    )

    def fake_update(**kwargs):
        saved.update(kwargs)
        return True

    monkeypatch.setattr(
        model,
        "update_reservation",
        fake_update
    )

    form_data["action"] = "save"

    form_data["event_name"] = "修改後的活動"

    form_data["applicant_name"] = "修改後的申請人"

    form_data["applicant_phone"] = "0987654321"

    response = client.post(
        "/reservations/100/edit",
        data=form_data,
        follow_redirects=False
    )

    assert response.status_code == 303

    assert saved["reservation_id"] == 100

    assert saved["user_id"] == 1

    assert saved["space_id"] == 1

    assert saved["event_name"] == "修改後的活動"

    assert saved["applicant_name"] == "修改後的申請人"

    assert saved["applicant_phone"] == "0987654321"


def test_delete(client, monkeypatch):

    deleted = []

    def fake_delete(reservation_id, user_id):
        deleted.append((reservation_id, user_id))
        return True

    monkeypatch.setattr(
        model,
        "delete_reservation",
        fake_delete
    )

    response = client.post(
        "/reservations/100/delete",
        follow_redirects=False
    )

    assert response.status_code == 303

    assert deleted == [(100, 1)]

    assert "notice=deleted" in response.headers["location"]


def test_submit_draft(client, monkeypatch):

    tomorrow = (
        datetime.now(TAIPEI).date()
        + timedelta(days=1)
    )

    monkeypatch.setattr(
        model,
        "get_reservation",
        lambda reservation_id, user_id: {
            "id": reservation_id,
            "space_id": 1,
            "status": "待申請",
            "reserve_date": tomorrow,
            "start_time": time(9, 0),
            "end_time": time(12, 0)
        }
    )

    monkeypatch.setattr(
        model,
        "submit_draft",
        lambda reservation_id, user_id: True
    )

    response = client.post(
        "/reservations/100/submit",
        follow_redirects=False
    )

    assert response.status_code == 303

    assert "notice=submitted" in response.headers["location"]


def test_submit_draft_item_unavailable(client, monkeypatch):

    tomorrow = (
        datetime.now(TAIPEI).date()
        + timedelta(days=1)
    )

    monkeypatch.setattr(
        model,
        "get_reservation",
        lambda reservation_id, user_id: {
            "id": reservation_id,
            "space_id": 1,
            "status": "待申請",
            "reserve_date": tomorrow,
            "start_time": time(9, 0),
            "end_time": time(12, 0)
        }
    )

    def fake_submit(reservation_id, user_id):
        raise model.ItemUnavailableError("「筆電」這個時段只剩 0 個可借")

    monkeypatch.setattr(
        model, "submit_draft", fake_submit
    )

    response = client.post(
        "/reservations/100/submit",
        follow_redirects=False
    )

    assert response.status_code == 303

    assert "notice=item_unavailable" in response.headers["location"]


def test_detail_not_found(client):

    response = client.get(
        "/reservations/999/detail"
    )

    assert response.status_code == 404


def test_unauthorized():

    test_app = FastAPI()

    test_app.include_router(router)

    with TestClient(test_app) as client:

        response = client.get(
            "/reservations/api/options"
        )

        assert response.status_code == 401


def test_invalid_applicant_email(
    client, form_data
):

    form_data["applicant_email"] = "invalid-email"

    response = client.post(
        "/reservations/new",
        data=form_data
    )

    assert response.status_code == 400

    assert "請輸入有效的電子郵件" in response.text


def test_missing_applicant_name(
    client, form_data
):

    form_data["applicant_name"] = ""

    response = client.post(
        "/reservations/new",
        data=form_data
    )

    assert response.status_code == 400

    assert "請填寫申請人姓名" in response.text


def test_invalid_applicant_role(
    client, form_data
):

    form_data["applicant_role"] = "無效身分"

    response = client.post(
        "/reservations/new",
        data=form_data
    )

    assert response.status_code == 400

    assert "請選擇有效的申請人身分" in response.text


def test_applicant_name_too_long(
    client, form_data
):

    form_data["applicant_name"] = "王" * 101

    response = client.post(
        "/reservations/new",
        data=form_data
    )

    assert response.status_code == 400

    assert "申請人姓名不可超過 100 個字元" in response.text


def test_edit_applicant_information(
    client, reservation_record, monkeypatch
):

    monkeypatch.setattr(
        model,
        "get_reservation",
        lambda reservation_id, user_id:
        reservation_record
    )

    monkeypatch.setattr(
        model,
        "get_reservation_items",
        lambda reservation_id, user_id: [
            {"id": 1, "item_name": "鑰匙", "total_quantity": None, "quantity": 1}
        ]
    )

    response = client.get(
        "/reservations/100/edit"
    )

    assert response.status_code == 200

    assert 'value="王小明"' in response.text

    assert 'value="wang@example.com"' in response.text

    assert 'value="0912345678"' in response.text

    assert 'data-reservation-id="100"' in response.text


def test_detail_applicant_information(
    client, reservation_record, monkeypatch
):

    monkeypatch.setattr(
        model,
        "get_reservations",
        lambda user_id: [reservation_record]
    )

    monkeypatch.setattr(
        model,
        "get_reservation_items",
        lambda reservation_id, user_id: [
            {"id": 1, "item_name": "鑰匙", "total_quantity": None, "quantity": 1}
        ]
    )

    response = client.get(
        "/reservations/100/detail"
    )

    assert response.status_code == 200

    assert "王小明" in response.text

    assert "wang@example.com" in response.text

    assert "0912345678" in response.text


def test_detail_item_quantity(
    client, reservation_record, monkeypatch
):

    monkeypatch.setattr(
        model,
        "get_reservations",
        lambda user_id: [reservation_record]
    )

    monkeypatch.setattr(
        model,
        "get_reservation_items",
        lambda reservation_id, user_id: [
            {"id": 1, "item_name": "鑰匙", "total_quantity": None, "quantity": 1},
            {"id": 2, "item_name": "筆電", "total_quantity": 4, "quantity": 3}
        ]
    )

    response = client.get(
        "/reservations/100/detail"
    )

    assert response.status_code == 200

    assert response.text.count('class="item-amount"') == 1

    assert "× 3" in response.text


def test_legacy_applicant_information(
    client, reservation_record, monkeypatch
):

    reservation_record.update({
        "applicant_role": None,
        "applicant_name": None,
        "applicant_department": None,
        "applicant_email": None,
        "applicant_phone": None
    })

    monkeypatch.setattr(
        model,
        "get_reservations",
        lambda user_id: [reservation_record]
    )

    monkeypatch.setattr(
        model,
        "get_reservation_items",
        lambda reservation_id, user_id: []
    )

    response = client.get(
        "/reservations/100/detail"
    )

    assert response.status_code == 200

    assert "測試學生" in response.text

    assert "student@example.com" in response.text

    assert "0900000000" in response.text


@pytest.mark.parametrize(
    "is_active,is_bookable",
    [
        (False, True),
        (True, False),
        (True, None)
    ]
)
def test_unavailable_space(
    client, form_data, monkeypatch,
    is_active, is_bookable
):
    space = dict(model.get_spaces()[0])
    space["is_active"] = is_active
    space["is_bookable"] = is_bookable

    monkeypatch.setattr(
        model, "get_spaces", lambda: [space]
    )

    def forbidden_create(**kwargs):
        pytest.fail("Unavailable space must not be reserved")

    monkeypatch.setattr(
        model, "create_reservation", forbidden_create
    )

    response = client.post(
        "/reservations/new", data=form_data
    )

    assert response.status_code == 400


def test_invalid_space(client, form_data, monkeypatch):
    form_data["space_id"] = "99999"

    def forbidden_create(**kwargs):
        pytest.fail("Invalid space must not be reserved")

    monkeypatch.setattr(
        model, "create_reservation", forbidden_create
    )

    response = client.post(
        "/reservations/new", data=form_data
    )

    assert response.status_code == 400
