# 管院空間查詢

以 FastAPI、PostgreSQL 建立的管理學院空間查詢系統。

## 查詢頁功能

- 預設顯示 B1、1F 至 5F 的全部平面圖。
- 選樓層後只顯示指定樓層；選空間類型、容納人數或關鍵字後，顯示符合條件的樓層圖及圖釘。
- 左側約三分之一列出空間名稱、類型、樓層、容量、管理單位及可用的借用狀態。
- 點選左側空間會捲動到對應樓層；點選右側圖釘會反向選取左側空間。

## 專案檔案

- `main.py`：FastAPI 首頁與空間查詢 API。
- `static/index.html`：查詢頁前端。
- `static/admin.html`：管理員空間資料維護頁（新增、修改、刪除）。
- `static/maps/`：B1、1F 至 5F 六張平面圖。
- `static/ncnu-seal.png`：頁首右上角使用的暨南校徽。
- `alembic.ini`、`migrations/`：資料庫遷移（Alembic），三個模組的資料表都在這裡。
- `seeds/demo.sql`、`scripts/seed_demo.py`：全組共用的示範資料與匯入程式。
- `.env.example`：資料庫連線範例。

## 啟動方式

1. 在 pgAdmin 建立空白資料庫 `management_spaces`，`.env` 的 `DATABASE_URL` 指向它。
2. 在此資料夾開啟終端機，安裝套件、建立資料表、匯入示範資料：

   ```powershell
   pip install -r requirements.txt
   alembic upgrade head
   python scripts/seed_demo.py
   ```

3. 啟動並開啟 `http://127.0.0.1:8001`：

   ```powershell
   uvicorn main:app --reload --port 8001
   ```

空間類型與查詢頁選項一致。圖釘位置依樓層平面圖上的房號標記設定，作為導覽示意。正式使用前請確認空間名稱、類型、容量與借用狀態。

## 資料庫遷移（Alembic）

資料表的每一次變更是 `migrations/versions/` 裡的一個檔案，依編號套用；資料庫裡的 `alembic_version` 表記錄目前套用到哪一版，`alembic upgrade head` 只會執行還沒套用的檔案。

| 指令 | 用途 |
| --- | --- |
| `alembic upgrade head` | 套用所有還沒套用的遷移 |
| `alembic current` | 查看資料庫目前在哪一版 |
| `alembic history` | 列出所有遷移 |
| `alembic downgrade -1` | 退回上一版 |

要改資料表時，不修改已經 commit 的遷移檔，而是新增下一個編號：`alembic revision -m "說明" --rev-id 0005`，再把 SQL 寫進新檔案的 `UPGRADE` 和 `DOWNGRADE`。

示範資料放在 `seeds/demo.sql`，和資料表結構分開；可以重複執行，已經有的資料不會重複新增。

## 課程排課模組

讓老師登記想上課的時段與教室，並由系上行政人員（管理員）統一檢查與調整排課。本模組只處理課程的排程與時段安排，不處理課程大綱、週次或參考書。

### 功能

| 身分 | 可以做的事 |
| --- | --- |
| 老師 | 登記課程（課程名稱、日期、節次、教室），新增、修改、刪除自己的課程；在清單中檢視自己的課程；在週曆檢視全部課程的排課狀況 |
| 管理員（系辦） | 新增、修改、刪除所有老師的課程，並指派授課老師；在週曆檢視全部排課；列出所有課程與衝堂清單；在週曆上拖曳課程修改日期與節次 |
| 學生 | 只能檢視週曆與課程清單 |

- 週曆以學校節次 a～g（08:10～16:20，含中午 z 節）排列，可切換上一週、本週、下一週，並依教室或授課老師篩選。節次時間定義在 `static/courses.js` 的 `PERIODS`。
- 衝堂規則：同一天、時間重疊，而且「同教室」或「同老師」。衝堂的課程在週曆上以紅色標示。
- 權限檢查都在後端：老師只能修改自己建立的課程，拖曳排課與衝堂清單限管理員使用。

### 檔案

- `migrations/versions/`：`courses`（課程排程）與 `course_enrollments`（學生選課）資料表。
- `courses.py`：課程排課 API（FastAPI `APIRouter`，由 `main.py` 載入）。
- `static/courses.html`、`static/courses.css`、`static/courses.js`：課程排課頁前端。

### 啟動方式

1. 依上方「啟動方式」建立資料表、匯入示範資料並啟動伺服器。
2. 開啟 `http://127.0.0.1:8001/courses`，或點頁首的「課程排課」。
3. 示範資料有 4 個帳號（1 位管理員、2 位老師、1 位學生）與 19 門課，其中刻意安排 2 組衝堂。

> 目前尚未接上正式登入：頁首的「切換身分」選單會在每個請求加上 `X-User-Id` header，供開發與測試使用。之後改成正式登入時，只需要替換 `courses.py` 的 `get_current_user()`，並移除 `/api/dev/users`。

### API 一覽

| 方法 | 路徑 | 說明 |
| --- | --- | --- |
| GET | `/api/me` | 目前身分 |
| GET | `/api/teachers` | 老師清單 |
| GET | `/api/courses` | 課程清單；`mine=true` 只列自己的課，`start`／`end` 指定日期範圍 |
| POST | `/api/courses` | 新增課程（老師、管理員） |
| PUT | `/api/courses/{course_id}` | 修改課程（老師只能改自己的） |
| DELETE | `/api/courses/{course_id}` | 刪除課程（老師只能刪自己的） |
| GET | `/api/courses/conflicts` | 衝堂清單（限管理員） |
| PATCH | `/api/courses/{course_id}/schedule` | 拖曳排課，只改日期與時間（限管理員） |
| GET | `/api/dev/users` | 切換身分用的帳號清單（暫時，正式登入後移除） |
