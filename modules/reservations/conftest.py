"""第二模組測試的共用設定。

登入已改用全組共用登入（專案根目錄的 auth.py），不再模擬模組自己的帳密與工作階段：
- 不連資料庫的測試：用 app.dependency_overrides 直接指定登入者（見 test_admin.py、test_reservations.py）
- 連資料庫的整合測試：用下面的 login fixture 呼叫真正的 /api/login（見 test_stage2.py）

注意：測試檔請用絕對匯入（from modules.reservations import ...），
才會和 main.py 使用同一份模組，monkeypatch 才會生效。
"""
import pytest


@pytest.fixture
def login():
    """用 schema_users.sql 的示範帳號實際登入，回傳登入者資料。"""

    def do_login(client, username, password):
        response = client.post(
            "/api/login",
            json={"username": username, "password": password}
        )
        assert response.status_code == 200, response.text
        return response.json()

    return do_login
