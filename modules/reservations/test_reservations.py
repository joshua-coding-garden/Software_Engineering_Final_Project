
from datetime import datetime, timedelta, time

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from modules.reservations.dev_app import app
from modules.reservations import model
from modules.reservations.controller import router, TAIPEI


# ==========================================
# 建立測試環境
# ==========================================

@pytest.fixture
def client(monkeypatch):

    # 模擬使用者
    user = {
        "id": 1,
        "name": "測試學生",
        "role": "學生",
        "department": "資訊管理學系",
        "email": "student@example.com",
        "phone": "0900000000"
    }

    # 模擬教室
    rooms = [
        {
            "id": 1,
            "room_name": "B101",
            "location": "管理學院一樓"
        }
    ]

    # 模擬借用物品
    items = [
        {"id": 1, "item_name": "鑰匙"},
        {"id": 2, "item_name": "筆電"}
    ]

    monkeypatch.setattr(
        model, "get_user",
        lambda user_id: user
    )

    monkeypatch.setattr(
        model, "get_rooms",
        lambda: rooms
    )

    monkeypatch.setattr(
        model, "get_items",
        lambda: items
    )

    monkeypatch.setattr(
        model, "get_reservations",
        lambda user_id: []
    )

    with TestClient(app) as test_client:
        yield test_client


# ==========================================
# 建立測試表單資料
# ==========================================

@pytest.fixture
def form_data():

    tomorrow = (
        datetime.now(TAIPEI).date()
        + timedelta(days=1)
    )

    return {
        "room_id": "1",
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


# ==========================================
# 測試 1：首頁
# ==========================================

def test_dashboard(client):

    response = client.get("/reservations/")

    assert response.status_code == 200

    assert "帳戶借用管理" in response.text


# ==========================================
# 測試 2：新增申請頁面
# ==========================================

def test_new_page(client):

    response = client.get("/reservations/new")

    assert response.status_code == 200

    assert "新增借用申請" in response.text

    assert "測試學生" in response.text


# ==========================================
# 測試 3：取得借用選項
# ==========================================

def test_options(client):

    response = client.get(
        "/reservations/api/options"
    )

    assert response.status_code == 200

    data = response.json()

    assert len(data["rooms"]) == 1

    assert len(data["items"]) == 2


# ==========================================
# 測試 4：新增借用申請
# ==========================================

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

    assert saved["participant_count"] == 6

    assert saved["item_ids"] == [1, 2]


# ==========================================
# 測試 5：儲存草稿
# ==========================================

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


# ==========================================
# 測試 6：結束時間錯誤
# ==========================================

def test_invalid_time(client, form_data):

    form_data["start_time"] = "15:00"

    form_data["end_time"] = "09:00"

    response = client.post(
        "/reservations/new",
        data=form_data
    )

    assert response.status_code == 400

    assert "結束時間必須晚於開始時間" in response.text


# ==========================================
# 測試 7：禁止過去日期
# ==========================================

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


# ==========================================
# 測試 8：活動人數超過限制
# ==========================================

def test_invalid_count(client, form_data):

    form_data["participant_count"] = "9999999999"

    response = client.post(
        "/reservations/new",
        data=form_data
    )

    assert response.status_code == 400

    assert "活動人數必須介於 1 至 1000 人" in response.text


# ==========================================
# 測試 9：編輯借用申請
# ==========================================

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

    response = client.post(
        "/reservations/100/edit",
        data=form_data,
        follow_redirects=False
    )

    assert response.status_code == 303

    assert saved["reservation_id"] == 100

    assert saved["event_name"] == "修改後的活動"


# ==========================================
# 測試 10：刪除借用申請
# ==========================================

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


# ==========================================
# 測試 11：草稿正式送出
# ==========================================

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


# ==========================================
# 測試 12：找不到借用紀錄
# ==========================================

def test_detail_not_found(client):

    response = client.get(
        "/reservations/999/detail"
    )

    assert response.status_code == 404


# ==========================================
# 測試 13：未登入時拒絕存取
# ==========================================

def test_unauthorized():

    test_app = FastAPI()

    test_app.include_router(router)

    with TestClient(test_app) as client:

        response = client.get(
            "/reservations/api/options"
        )

        assert response.status_code == 401
