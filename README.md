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
- `schema.sql`：空間資料表與示範資料。
- `.env.example`：資料庫連線範例。實際密碼請留在本機 `.env`，不要提交到 GitHub。

## 啟動方式

1. 在 PostgreSQL 建立資料庫，使用 pgAdmin 的 Query Tool 執行 `schema.sql`。
2. 複製 `.env.example` 為 `.env`，填入 PostgreSQL 連線字串。
   同時設定 `ADMIN_USERNAME` 與 `ADMIN_PASSWORD` 作為管理員登入帳密。
3. 在此資料夾開啟終端機，安裝並啟動：

   ```powershell
   pip install -r requirements.txt
   uvicorn main:app --reload --port 8001
   ```

4. 開啟 `http://127.0.0.1:8001`。
   管理員可由頁首「管理員」或 `http://127.0.0.1:8001/admin` 登入維護空間資料。

空間類型與查詢頁選項一致。`schema.sql` 可重複執行以建立或更新表格、轉換舊類別並整理示範資料。圖釘位置依樓層平面圖上的房號標記設定，作為導覽示意。正式使用前請確認空間名稱、類型、容量與借用狀態。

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

- `schema_courses.sql`：`users`（帳號，含角色 admin／teacher／student）與 `courses`（課程排程）資料表，以及示範資料。可重複執行。
- `courses.py`：課程排課 API（FastAPI `APIRouter`，由 `main.py` 載入）。
- `static/courses.html`、`static/courses.css`、`static/courses.js`：課程排課頁前端。

### 啟動方式

1. 先依上方步驟執行 `schema.sql`，再用 pgAdmin 的 Query Tool 執行 `schema_courses.sql`（`courses` 表參照 `spaces`，所以順序不能顛倒）。
2. 照上方方式啟動伺服器後，開啟 `http://127.0.0.1:8001/courses`，或點首頁頁首的「課程排課」。
3. 示範資料有 4 個帳號（1 位管理員、2 位老師、1 位學生）與 8 堂課，課程放在第一次執行 `schema_courses.sql` 的那一週，其中刻意安排 2 組衝堂。若要重新產生示範課程，可先執行 `TRUNCATE courses RESTART IDENTITY;` 再執行一次 `schema_courses.sql`。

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
