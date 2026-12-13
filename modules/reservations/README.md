# 空間與物品預約借用系統

Campus Space & Equipment Reservation System — 國立暨南國際大學管理學院

版本：1.4（第二模組獨立展示版）｜最後更新：2026/12/11

## 一、專案介紹

本專案為軟體工程期末專案第二模組，提供空間及物品預約、管理員審核、領用與歸還，以及借用紀錄查詢。採用 FastAPI、Jinja2、PostgreSQL 與模組化 MVC 架構，與第一模組共用空間主檔 `public.spaces`。網頁沿用第一模組的校徽、深藍灰及青綠配色。

## 二、申請者功能

- 新增、編輯、刪除申請，儲存草稿及正式送出。
- 選擇空間、日期、時間區間及多項借用物品（鑰匙、投影筆、筆電、HDMI 線、折疊椅、簡報筆等）。物品由資料庫讀取。
- 填寫申請人身分、姓名、系所、Email、電話，以及活動名稱、主持人、參與對象、人數、內容摘述。申請人資訊獨立儲存，不改寫原帳戶。
- 個別教室借用週表及全部空間總表（星期一至星期日、上一週、本週、下一週），不公開申請人私人資訊。
- 查詢、搜尋、篩選借用紀錄，查看審核意見、審核時間、實際借出與歸還時間。
- 驗證日期、時間、人數、Email、欄位長度及空間借用資格。

- 申請者須登入才能存取借用頁面與 API；登入後使用資料庫中的帳戶 ID，自動帶入個人資料。
- 申請者僅能查詢、編輯、送出或刪除自己的私人借用紀錄；共用週表僅展示空間借用狀況。
- 提供申請者登出；登出後伺服器端撤銷該工作階段。

目前使用三組預先建立的本機測試帳戶，尚未支援自行註冊及帳號審核。

## 三、管理員功能

- 帳密登入及登出，未登入不可存取管理員頁面或執行管理操作。
- 瀏覽、搜尋與篩選申請，統計各狀態數量，查看完整申請內容及借用設備。
- 開始審核、審核通過或退件，可填寫最多 1000 字的審核意見並記錄審核時間。
- 實際交付鑰匙及物品時確認借出，收到歸還物品時確認歸還，記錄實際時間。
- 批次刪除：依借用日期、建立日期或審核日期篩選，預覽後確認刪除。

草稿不出現在管理員審核列表。批次刪除僅允許退件、審核通過及已歸還紀錄；仍在借出中的紀錄不可批次刪除。刪除屬永久操作，審核通過的紀錄可能包含未來預約，請謹慎操作。

## 四、借用狀態與時間衝突

| 狀態 | 說明 | 占用原預約時段 |
|---|---|---|
| 待申請 | 草稿 | 否 |
| 已申請 | 已正式送出 | 是 |
| 審核中 | 管理員審核中 | 是 |
| 審核通過 | 已核准，尚未確認借出 | 是 |
| 已借出 | 管理員已確認交付 | 是 |
| 已歸還 | 管理員已確認歸還 | 是（保留歷史時段） |
| 退件 | 未核准 | 否 |

```mermaid
flowchart TD
    A[待申請] --> B[已申請]
    B --> C[審核中]
    C --> D[審核通過]
    C --> E[退件]
    D -->|確認借出| F[已借出]
    F -->|確認歸還| G[已歸還]
```

待申請及已申請可編輯或刪除；進入審核後一般申請者僅能查看。借出、歸還不再依時間自動推定。PostgreSQL 使用 `btree_gist` 與排除限制（exclusion constraint）防止同一空間的有效預約時段重疊；相鄰時段與不同空間允許同時預約。此限制不等同設備庫存管理或實際逾時占用檢查。

## 五、技術與目錄

Python 3.13、FastAPI、APIRouter、Jinja2、HTML/CSS/JavaScript、PostgreSQL、psycopg、Adminer、Uvicorn、pytest、httpx、Git/GitHub、VS Code。

| 檔案或目錄 | 用途 |
|---|---|
| unified_app.py | 第二模組整合入口 |
| dev_app.py | 申請者開發入口 |
| controller.py / model.py / db.py | 申請者路由、資料驗證與資料庫操作 |
| admin_app.py | 審核、借出歸還及批次刪除 |
| admin_auth.py | 本機管理員帳密及工作階段驗證 |
| user_auth.py | 本機申請者登入、登出及身分驗證 |
| check_db.py | 資料庫檢查 |
| templates/ | 申請者、管理員、登入及週表模板 |
| static/ | CSS、JavaScript、校徽及 ncnu-theme.css |
| sql/ | 建表、種子資料、升級檔 |
| test_reservations.py / test_admin.py / test_unified.py | 原有功能測試 |
| test_stage2.py | 第二階段本機整合測試 |
| conftest.py / test_admin_auth.py / test_user_auth.py | 測試登入配置及權限測試 |

## 六、資料庫

| 資料表 | 用途 |
|---|---|
| public.spaces | 第一模組共用空間主檔 |
| public.users | 使用者帳戶 |
| public.items | 可借用物品 |
| public.reservations | 申請、審核、借出與歸還紀錄 |
| public.reservation_items | 預約及物品多對多關聯 |

```mermaid
erDiagram
    users ||--o{ reservations : submits
    spaces ||--o{ reservations : reserved
    reservations ||--o{ reservation_items : contains
    items ||--o{ reservation_items : includes
```

`reservations.space_id` 關聯 `spaces.space_id`，不再建立獨立 rooms 表。主要欄位：id、user_id、space_id、reserve_date、start_time、end_time、event_name、event_host、participants、participant_count、description、status、created_at、applicant_role、applicant_name、applicant_department、applicant_email、applicant_phone、review_comment、reviewed_at、borrowed_at、returned_at。

實際借出及歸還時間使用 TIMESTAMPTZ 儲存，畫面以 Asia/Taipei 顯示。資料庫檢查限制確保借出狀態有借出時間、歸還狀態有完整時間且歸還不早於借出。

## 七、安裝與執行

以下指令以 Windows PowerShell 為例，於專案根目錄執行。已有虛擬環境可沿用。

```powershell
python -m venv modules/reservations/.venv
Set-ExecutionPolicy -Scope Process -ExecutionPolicy RemoteSigned
.\modules\reservations\.venv\Scripts\Activate.ps1
python -m pip install -r modules/reservations/requirements.txt
```

### 新資料庫

建立空白 PostgreSQL 資料庫：

```sql
CREATE DATABASE campus_reservation_integration WITH TEMPLATE template0;
```

切換至新資料庫後，依序執行：

1. 第一模組相容版本的 `schema.sql`（先建置 spaces；前次整合驗證使用 5f2f4a3）。
2. `modules/reservations/sql/schema.sql`。
3. `modules/reservations/sql/seed.sql`。

最新版 schema 已含審核欄位、時段衝突限制及借出歸還欄位，不必再執行升級檔。需有安裝 `btree_gist` 的資料庫權限。

### 既有資料庫升級

先備份並確認目前資料庫版本，禁止重複執行已套用的升級。

- 已完成第一階段（Version 1.2）且尚未安裝衝突限制者：依序執行 `003_space_time_conflict.sql`、`004_borrow_return.sql`。
- 已安裝 003 者：僅執行 004。
- 若存在重疊預約或舊版實際儲存的「已借用」狀態，須先人工確認及處理；不可直接假定歷史紀錄已借出或已歸還。
- `002_admin_review.sql` 僅供相應舊版審核結構升級；舊 `reservation_dev` 的 rooms 資料需另行規劃遷移，不可直接套用上述流程。

### 設定連線及測試帳號

若尚未建立第二模組的 `.env`：

```powershell
Copy-Item modules/reservations/.env.example modules/reservations/.env
```

依本機 PostgreSQL 資訊修改 `.env`，本機整合使用 `DB_NAME=campus_reservation_integration`。第一模組使用 DATABASE_URL，兩者應指向同一資料庫。`.env` 不得提交 Git。

```powershell
python -m modules.reservations.check_db
python -m modules.reservations.admin_auth
```

管理員帳號為 `admin`，依提示設定並確認自己的密碼（一般設定至少 12 字元）。密碼以 PBKDF2-SHA256 加鹽雜湊儲存於第二模組私人 `.env` 的 `RESERVATION_ADMIN_PASSWORD_HASH`，不儲存明文。`--demo` 僅供本機展示設定測試密碼，勿用於正式部署。工作階段存於伺服器記憶體，有效期兩小時，重新啟動後須再登入；登入具有失敗頻率限制、HttpOnly Cookie 及表單驗證。

### 設定申請者密碼

```powershell
python -m modules.reservations.user_auth
```

依提示為三組帳戶分別設定密碼（12 至 256 字元）。本機展示也可使用 `python -m modules.reservations.user_auth --demo`，依提示設定三組帳戶的共用測試密碼。請勿將實際密碼寫入版本控制。

| 身分 | 測試 Email |
|---|---|
| 學生 | student@example.com |
| 教師 | teacher@example.com |
| 行政人員 | staff@example.com |

上述帳戶由 `sql/seed.sql` 建立，登入時從 `public.users` 取得實際 ID。密碼以加鹽 PBKDF2 雜湊存放於私人 `.env` 的 `RESERVATION_STUDENT_PASSWORD_HASH`、`RESERVATION_TEACHER_PASSWORD_HASH`、`RESERVATION_STAFF_PASSWORD_HASH`。申請者與管理員使用不同的本機工作階段及 Cookie，工作階段有效期兩小時，重啟後須重新登入。申請者表單具同源檢查，登出另有表單驗證。

### 啟動網站

```powershell
python -m uvicorn modules.reservations.unified_app:app --host 127.0.0.1 --port 8000 --reload
```

| 頁面 | 網址 |
|---|---|
| 系統入口 | http://127.0.0.1:8000/ |
| 申請者登入 | http://127.0.0.1:8000/reservations/login |
| 申請者首頁 | http://127.0.0.1:8000/reservations/ |
| 新增申請 | http://127.0.0.1:8000/reservations/new |
| 個別空間週表 | http://127.0.0.1:8000/reservations/schedule |
| 全部空間總表 | http://127.0.0.1:8000/reservations/schedule?space_id=0 |
| 管理員登入 | http://127.0.0.1:8000/admin/login |
| 管理員審核 | http://127.0.0.1:8000/admin/ |
| 批次刪除 | http://127.0.0.1:8000/admin/cleanup |

## 八、自動化測試與操作驗證

一般測試（預設略過 6 項需要真實資料庫的第二階段測試）：

```powershell
python -m pytest modules/reservations/ -q --tb=short
```

本機整合測試（僅使用指定 localhost 整合測試資料庫）：

```powershell
$env:RESERVATION_INTEGRATION_TESTS = "1"
python -m pytest modules/reservations/ -q --tb=short
Remove-Item Env:RESERVATION_INTEGRATION_TESTS
```

2026/12/11 測試結果：

| 分類 | 通過 |
|---|---:|
| 第一階段原有測試 | 48 |
| 第二階段資料庫與路由整合測試（含帳戶隔離） | 6 |
| 管理員登入及權限測試 | 5 |
| 申請者登入及權限測試 | 6 |
| 合計 | 65 |

```text
65 passed in 30.33s
```

另已執行 9 項真實資料庫時段衝突驗證，全部通過；本機操作驗證包括 19 筆空間共用、新增預約、衝突提示、審核、借出歸還時間儲存及管理員登入登出。最新測試另驗證申請者登入、登出、未登入阻擋、同源檢查、不同帳戶工作階段與真實資料庫的私人紀錄隔離。測試不等同完整瀏覽器自動化、安全稽核或正式部署驗收。整合測試回滾測試紀錄，但流水號可能跳號。

## 九、團隊整合及限制

- 第一階段：第一模組與第二模組本機共用資料庫驗證完成。全部 19 筆空間開放借用為本機測試設定，不代表學校正式借用資格；正式設定須經團隊確認。
- 第二階段：週表、總表、教室時段衝突、領用歸還、暨南大學風格美編及本機管理員登入已實作。
- 第二模組獨立展示版已加入一般申請者登入、登出及私人紀錄隔離，完整測試 65 項通過。
- 全組共用功能待整合：帳號註冊、帳號審核、統一登入與登出、共用帳號資訊及角色權限。上述為老師要求的全組功能，並非已完成項目。
- 整合時應協議 `public.users` 或統一帳號主檔、使用者 ID 與既有預約外鍵的對應、共用身分驗證及管理員權限。將 `user_auth.require_applicant` 與 `admin_auth.require_admin` 的本機驗證接到共用機制，並調整登入登出路由及頁面導覽；保留預約資料權限過濾，遷移後重新驗證資料隔離與完整借用流程。
- 全組共同 main.py 路由、靜態資源、正式資料庫及全系統驗收尚待整合。
- 尚未完整實作設備數量及時段衝突、逾期實際占用等功能。
- `unified_app.py` 為第二模組獨立展示入口，尚不是全組正式入口。管理員登入目前使用單一帳號，申請者登入限三組測試帳戶；兩者使用各自的本機工作階段，需與全組正式登入整合。本版本不可直接對外部署。整合前不可沿用展示密碼。
