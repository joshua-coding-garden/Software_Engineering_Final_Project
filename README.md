# 管院空間查詢

以 FastAPI、PostgreSQL 建立的暨南大學管理學院空間查詢系統，分成三個模組，共用同一套帳號與資料庫：

| 模組 | 內容 | 網址 |
| --- | --- | --- |
| 1. 空間查詢 | 樓層平面圖、依樓層／類型／容量／關鍵字查詢空間、360° 全景、空間照片；管理員新增、修改、刪除空間資料 | `/`、`/admin` |
| 2. 空間與物品預約借用 | 申請借用教室與物品（鑰匙必借）、草稿與送出、管理員審核、借出與歸還、教室借用週表 | `/reservations/` |
| 3. 課程排課 | 老師申請開課、管理員審核與拖曳排課、衝堂檢查、學生選課、課表圖片下載 | `/courses` |

另外有帳號註冊與審核（`/register`、`/admin/users`）、Google 第三方登入，以及 React 手機版（`/m/`）。

- GitHub：https://github.com/joshua-coding-garden/Software_Engineering_Final_Project
- 資料庫：本機 PostgreSQL，不需要另外提供 `.env`（照「啟動方式」第 4 步從 `.env.example` 複製）。建表與示範資料的 SQL 檔見「SQL 檔」，各角色的測試帳號見「示範帳號」。

## 組員與分工

| 學號 | 姓名 | GitHub | 負責 |
| --- | --- | --- | --- |
| 112321081 | 傅詰閔 | [joshua-coding-garden](https://github.com/joshua-coding-garden) | 模組 3 課程排課（`courses.py`、`static/courses.*`）；帳號註冊與審核（`accounts.py`、`auth.py`、`static/users.*`、登入與註冊頁）；資料庫遷移與示範資料整合（`migrations/`、`seeds/`、`sql/`）；React 手機版（`mobile/`）；README 整合 |
| 113213004 | 郭佳瑜 | [alicekuo1016](https://github.com/alicekuo1016) | 模組 1 空間查詢：樓層平面圖、空間查詢、360° 全景、空間照片、空間管理頁（`main.py`、`static/index.html`、`static/admin.html`、`space_photos.py`） |
| 113213061 | 張庭綸 | [ztinglun](https://github.com/ztinglun) | 模組 2 空間與物品預約借用（`modules/reservations/`）；Google 第三方登入（`google_login.py`） |

全站中英雙語：介面文字是中文，下面附一行英文小字；錯誤與成功訊息也是中文一行、英文一行。課程、教室、物品、系所的名稱也有英文，填法見「英文名稱」。

## 查詢頁功能

- 預設顯示 B1、1F 至 5F 的全部平面圖。
- 選樓層後只顯示指定樓層；選空間類型、容納人數或關鍵字後，顯示符合條件的樓層圖。
- 左側約三分之一列出空間名稱、類型、樓層、容量、管理單位及可用的借用狀態。
- 點選左側空間會捲動到對應樓層，顯示該空間的紅色圖標及「查看教室360° 全景」按鈕。
- 各空間共用 George Peabody Library 主廳和 Gallery 兩個示範場景，可在全景畫面中切換。

## 專案檔案

- `main.py`：FastAPI 首頁與空間查詢 API。
- `static/index.html`：查詢頁前端。
- `static/admin.html`：管理員空間資料維護頁（新增、修改、刪除）。
- `static/maps/`：B1、1F 至 5F 六張平面圖。
- `static/panoramas/peabody/`：全景圖塊、播放器、場景設定和授權資訊。
- `static/ncnu-seal.png`：頁首右上角使用的暨南校徽。
- `alembic.ini`、`migrations/`：資料庫遷移（Alembic），三個模組的資料表都在這裡。
- `seeds/demo.sql`、`scripts/seed_demo.py`：全組共用的示範資料與匯入程式。
- `.env.example`：資料庫連線設定範本，複製成 `.env` 後填入密碼（`.env` 不上傳 GitHub）。
- `.env.google.example`：Google 登入設定範本，複製成 `.env.google.local` 後填入金鑰（見「Google 第三方登入設定」）。

## 啟動方式

在一台新電腦上從頭架設：

1. 安裝 **Python 3.10 以上**（安裝時勾選「Add Python to PATH」）和 **PostgreSQL**（含 pgAdmin）。安裝 PostgreSQL 時會要求設定 `postgres` 帳號的密碼，**記下來**，第 4 步會用到。
2. 下載專案：在 GitHub 專案首頁按 **Code** → **Download ZIP**，解壓縮。之後要在這台電腦 commit、push 的話，改用 `git clone`。
3. 在 pgAdmin 建一個資料庫：在 Databases 上按右鍵 → Create → Database，名稱填 `management_spaces`。
4. **建立 `.env`，填入資料庫密碼**：`.env` 存的是這台電腦的資料庫密碼，不上傳 GitHub，所以下載的專案裡沒有，要自己從範本複製一份。在專案資料夾開 PowerShell：

   ```powershell
   Copy-Item .env.example .env
   ```

   用記事本打開 `.env`，找到這一行：

   ```
   DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/management_spaces
   ```

   把 `YOUR_PASSWORD` 換成第 1 步安裝 PostgreSQL 時設定的密碼，存檔。沒換的話，第 6 步會出現 `password authentication failed`。`.env` 已經列在 `.gitignore`，不會被 commit，每台電腦各自保留一份。

   Google 登入要另外照「Google 第三方登入設定」建立 `.env.google.local`；沒有設定也沒關係，帳號密碼登入照常可以用。
5. 在專案資料夾開 PowerShell，安裝套件：

   ```powershell
   pip install -r requirements.txt
   pip install tzdata
   ```

   `tzdata` 是台灣時區資料，Windows 沒有內建，借用預約模組需要它。

6. 建立資料表、匯入示範資料，看到「示範資料匯入完成」就好了：

   ```powershell
   alembic upgrade head
   python scripts/seed_demo.py
   ```

   也可以不用 Alembic，直接執行 SQL 檔：在 pgAdmin 的 `management_spaces` 上開 Query Tool，依序開啟並執行 `sql/schema.sql`（建立資料表）、`seeds/demo.sql`（示範資料），結果和上面兩行一樣（見「SQL 檔」）。

7. 啟動伺服器，然後打開 `http://127.0.0.1:8001`：

   ```powershell
   uvicorn main:app --reload --port 8001
   ```

### 示範帳號

三個模組（空間查詢、借用預約、課程排課）共用同一套帳號：

| 帳號 | 密碼 | 身分 |
| --- | --- | --- |
| `admin` | `admin123` | 系辦管理員 |
| `wang`、`lee`、`lin` | `teacher123` | 老師（王大明、李小華、林志明） |
| `student1` | `student123` | 學生（陳同學，示範資料已選 7 門課） |

測試審核與停用用的帳號（密碼都是 `student123`，都不能登入）：

| 帳號 | 狀態 | 用途 |
| --- | --- | --- |
| `111213002` | 審核中 | 管理員在「帳號管理」的「等待審核的註冊」核准或退回 |
| `111213003` | 未通過 | 舊版留下的退回帳號（現在退回會直接刪除帳號） |
| `110213005` | 已停用 | 帳號存在但停用，登入時會被擋下 |

老師註冊用的邀請碼：`DEMO2026`（還沒用過，可以拿來註冊；`LIN2026A` 已經用過、`OLD2025X` 已經過期，用來看錯誤訊息）。

### 註冊與審核

- 學生用學校信箱 `s學號@mail1.ncnu.edu.tw` 註冊，帳號就是學號，註冊後等管理員核准才能登入。學號、學校信箱都只能註冊一次，重複時會說是學號還是信箱已經註冊過；姓名不限制，同名同姓的不同學生可以各自註冊。
- 老師輸入系辦給的邀請碼註冊，註冊後直接可以登入；帳號、信箱不能和別人重複。
- 管理員在「帳號管理」的「等待審核的註冊」核准或退回。退回會直接刪除帳號，對方可以用同一個學號、信箱重新註冊。編輯帳號時不能再改成「未通過」。
- 刪除帳號：在「編輯帳號」視窗按左下角的「刪除帳號」，確認視窗會列出一起刪掉的選課紀錄、Google 登入綁定，刪了不能復原（`DELETE /api/admin/users/{id}`，退回註冊也是用這個）。不能刪自己；有授課課程或借用預約紀錄的帳號不能刪，按鈕是灰的並寫出原因，請改成停用。用過的邀請碼會保留，「使用者」變成空白。

### 同時登入好幾個帳號

同一個瀏覽器可以開好幾個分頁，每個分頁各自登入不同帳號，例如管理員、老師、學生各開一個分頁，切換分頁就能對照三種身分看到的畫面。

- 在某個分頁按「登出」或「切換帳號」，只會影響那個分頁，其他分頁的帳號照常。
- 新開的分頁（點連結開新分頁、直接輸入網址）會沿用最後操作的那個分頁的帳號；要換成別的帳號，在新分頁按「切換帳號」。「複製分頁」會連帳號一起複製。已經開著、自己還沒登入的分頁維持沒登入，不會變成別的分頁的帳號。
- 一個瀏覽器最多同時登入 8 個帳號，再多時最早登入的那個會被登出。

做法：登入用的 token 仍然存在 HttpOnly cookie，JavaScript 讀不到。每個分頁只記住自己用的是哪一個登入（一個代號，拿到也不能登入），fetch 時用標頭告訴伺服器，換頁和送出表單前則先把代號寫進 cookie。詳細說明在 `auth.py` 和 `static/site-header.js` 的「每個分頁各自登入」。新增網頁時，要和其他頁一樣**先載入 `/static/site-header.js`**，再載入自己的程式，並用 `fetch` 呼叫 API，才會用到那個分頁的帳號。

### 常見錯誤

| 看到的錯誤 | 解決方法 |
| --- | --- |
| `uvicorn` 或 `alembic` 不是可辨識的命令 | 改用 `python -m uvicorn main:app --reload --port 8001`、`python -m alembic upgrade head` |
| `尚未在專案根目錄的 .env 設定 DATABASE_URL` | 還沒建立 `.env`，或 `.env` 不在專案資料夾最上層（第 4 步） |
| `password authentication failed` | `.env` 的密碼和這台電腦的 PostgreSQL 密碼不一樣，或還沒把 `YOUR_PASSWORD` 換掉（第 4 步） |
| `database "management_spaces" does not exist` | 還沒建資料庫（第 3 步） |
| `No time zone found with key Asia/Taipei` | 還沒安裝 `tzdata`（第 5 步） |

空間類型與查詢頁選項一致。圖釘位置依樓層平面圖上的房號標記設定，作為導覽示意。正式使用前請確認空間名稱、類型、容量與借用狀態。

## 手機版（React）

`mobile/` 是用 React（Vite）寫的手機版畫面，和桌面版共用同一個後端與帳號，網址是 `http://127.0.0.1:8001/m/`。

- 功能：空間查詢（平面圖圖釘、360° 全景）、學生選課與退選、老師看自己的課、管理員審核開課申請、借用申請（新增、存草稿、送出、刪除）。申請開課、拖曳排課、編輯借用申請、各種管理頁仍用桌面版，手機版的「我的」有連結。
- 第一次使用要先安裝 [Node.js](https://nodejs.org/)，然後 build 一次；`mobile/dist` 不上傳 GitHub，沒有 build 過時 `/m/` 不存在，其他頁面照常：

  ```powershell
  cd mobile
  npm install
  npm run build
  ```

  build 完重新啟動伺服器（`main.py` 啟動時才會掛上 `/m`）。改了 `mobile/src/` 之後要再 `npm run build`。
- 開發時可以改用 `npm run dev`（會把 API 轉給 8001 的後端），開它印出來的網址加上 `/m/`。
- 要用手機連：`ngrok http 8001`，用手機開它給的網址加上 `/m/`（不加 `/m/` 是桌面版）。要在 ngrok 網址也能用 Google 登入，見「Google 第三方登入設定」的「透過 ngrok 使用」。
- 資料庫連線很慢（每個請求要等幾秒）時，把 `.env` 裡的 `localhost` 改成 `127.0.0.1`。

## 資料庫遷移（Alembic）

資料表的每一次變更是 `migrations/versions/` 裡的一個檔案，依編號套用；資料庫裡的 `alembic_version` 表記錄目前套用到哪一版，`alembic upgrade head` 只會執行還沒套用的檔案。

| 指令 | 用途 |
| --- | --- |
| `alembic upgrade head` | 套用所有還沒套用的遷移 |
| `alembic current` | 查看資料庫目前在哪一版 |
| `alembic history` | 列出所有遷移 |
| `alembic downgrade -1` | 退回上一版 |

要改資料表時，不修改已經 commit 的遷移檔，而是新增下一個編號：`alembic revision -m "說明" --rev-id 0009`，再把 SQL 寫進新檔案的 `UPGRADE` 和 `DOWNGRADE`。

示範資料放在 `seeds/demo.sql`，和資料表結構分開；可以重複執行，已經有的資料不會重複新增。英文名稱只補還沒填的（欄位是空的才補），不會蓋掉自己改過的英文。

## SQL 檔

不用 Alembic 也可以只靠兩個 SQL 檔從零建庫。在空的資料庫（例如 `management_spaces`）依序執行：

| 順序 | 檔案 | 內容 |
| --- | --- | --- |
| 1 | `sql/schema.sql` | 建立全部資料表、索引、限制（三個模組，共 12 張資料表），並在 `alembic_version` 記下目前版本 `0010` |
| 2 | `seeds/demo.sql` | 示範資料：帳號、空間、系所中英對照、課程、選課、借用物品、借用申請、邀請碼 |

```powershell
psql -U postgres -d management_spaces -f sql/schema.sql
psql -U postgres -d management_spaces -f seeds/demo.sql
```

用 pgAdmin 的話：在資料庫上開 Query Tool，開啟 `sql/schema.sql` 執行，再開啟 `seeds/demo.sql` 執行。

- `sql/schema.sql` 是從 `migrations/versions/` 產生的，和 `alembic upgrade head` 建出來的資料表完全相同（用 `pg_dump --schema-only` 比對過）；建好後照樣可以用 `alembic upgrade head` 套用之後新增的遷移。
- 新增遷移後要重新產生 `sql/schema.sql`（不會連資料庫），再把檔案最上面的中文說明補回去：

  ```powershell
  $env:PYTHONUTF8 = "1"
  cmd /c "python -m alembic upgrade head --sql > sql\schema.sql"
  ```

## 英文名稱

資料的英文名稱顯示在中文名稱下面；沒有填英文的，畫面上只顯示中文，訊息的英文行改用中文名稱。

| 資料 | 在哪裡填 | 資料表欄位 |
| --- | --- | --- |
| 課程 | 課程排課頁（`/courses`）表單的「英文課名」 | `courses.course_name_en` |
| 教室 | 空間管理頁（`/admin`）的「英文名稱」 | `spaces.room_name_en` |
| 物品 | 物品管理頁（`/reservations/admin/items`）的「英文名稱」 | `items.item_name_en` |
| 系所 | 在 `departments` 表新增一列（用 pgAdmin，或加進 `seeds/demo.sql`） | `departments.name`、`departments.name_en` |

- 課程的開課系所、帳號的系所、借用申請的系所單位都還是自由填寫的中文；`departments` 只是中英對照表，中文名稱完全相同才查得到英文。
- 這幾個英文欄位由 `0006`～`0008` 三個遷移加入。從舊版更新的電腦，pull 之後要執行 `alembic upgrade head`，再執行一次 `python scripts/seed_demo.py`，示範資料的英文名稱才會出現。

## 課程排課模組

讓老師申請開課的時段與教室，由系上行政人員（管理員）審核、統一檢查與調整排課；學生從已開課的課程中選課。本模組只處理課程的排程與時段安排，不處理課程大綱、週次或參考書。

### 功能

| 身分 | 可以做的事 |
| --- | --- |
| 老師 | 申請開課（課號、課程名稱、英文課名、領域類別、開課系所、學分、星期與節次或「時間另訂」、教室），送系辦審核（和自己另一門課時間重疊的申請不能送出，會跳出衝堂視窗列出撞到的課）；在週課表的空白格按住往下拉選取時段，放開後跳到申請表單並帶入星期和節次；在週課表上拖曳自己的課換時間（和自己另一門課重疊會跳出衝堂視窗；移動後要重新審核，已開課的課移動前會先確認；退回的課不能拖，要用編輯）；修改、刪除自己的課程（已開課的課改到時間、教室等內容要重新審核，只改備註或英文課名不用）；被退回時在備註看得到原因；只看得到自己的課（週課表、查詢、課程清單都是） |
| 管理員（系辦） | 在課程清單審核開課申請（審核中、退回的課排在最上面；核准前檢查有沒有和已開課的課衝堂，有衝堂會跳出視窗；退回要寫原因，原因會寫進課程的備註）；編輯課程時可以用「審核狀態」下拉選單改成審核中、已開課或退回（改成已開課一樣要通過衝堂檢查，改成退回要在備註寫原因）；新增、修改、刪除所有課程並指派授課老師；衝堂清單（跟著查詢條件篩選）；在週課表上拖曳課程修改星期與節次 |
| 學生 | 找課（預設列出自己系所的已開課課程）、滑過預覽、加選與退選（衝堂或已選的課不能加）、學分合計；在週課表點空白時段（或按住往下拉選好幾節），找課只列出那個時段的課；只看得到自己的課表 |
| 所有人 | 查詢課程（名稱或課號、類別、系所、星期、老師、教室、審核狀態；老師沒有「老師」條件，學生沒有「審核狀態」）；點週課表上的課程方塊，跳到下方清單的那一列；把目前看到的課表下載成 PNG 圖片（中英雙語，和畫面一樣） |

- 課程是每週固定時段（星期＋節次，整學期每週相同）。週課表以學校節次 a～g（08:10～16:20，含中午 z 節）排列，有週末的課才顯示星期六、日；「時間另訂」的課列在「時間未定」。節次時間定義在 `static/courses.js` 的 `PERIODS`。
- 週課表的畫法（CSS grid）：一門課只畫一個長方塊，從第一節延伸到最後一節；同一天時間重疊的課左右並排，有並排的那一天欄位寬一點。方塊很窄時只顯示中文，點方塊跳到下方清單可以看完整的中英文。拖曳時看滑鼠抓在方塊的第幾節，放下後節數不變。
- 衝堂規則：同一個星期、時間重疊，而且「同教室」或「同老師」；審核中的課也算，退回的課不算。管理員比對全部課程，老師只比對自己的課；學生選課只看時間有沒有重疊。
- 衝堂的檢查：老師送出、重新送審或拖曳課程時，不能和自己另一門課（審核中或已開課）時間重疊；和別的老師同教室的衝堂，在管理員核准時檢查。管理員新增、修改、拖曳不受限制，排出衝堂會標成紅色。
- 課程清單：老師、管理員的清單把審核中（整列黃底）、退回（整列紅底）的課排在最上面；管理員在審核中的那一列直接核准或退回（原本上方的「開課審核」區已併進清單，頁首的「開課審核」連到 `/courses#courseListCard`）。
- 衝堂視窗：後端回報衝堂時，回應多帶 `X-Course-Conflict: 1` 標頭，前端看到就跳出視窗，寫出原因並列出撞到的課；從表單送出的，關掉後時間欄位會標紅框。
- 退回的課：課程清單那一列整列標紅，狀態欄寫出警示；退回原因直接寫進備註（取代原本的備註，原因和備註只有一份），編輯時顯示在表單上方；週課表上用灰紅斜線底、紅框標示，寫「⚠ 退回」，不算衝堂，也不能拖曳。
- 衝堂的顯示：週課表上是紅色方塊，和衝堂的課並排，方塊上列出跟哪些課衝堂和原因；課程清單的「狀態」欄也寫出來；下載的課表圖片下方有「衝堂」區列出每一組。管理員的衝堂清單跟著查詢條件篩選，兩門課只要有一門符合就列出，所以對方被篩掉也看得到是跟誰衝堂。
- 課程和借用預約共用教室資料：已開課的課程時段，那間教室不能再借。
- 權限檢查都在後端：老師只能查看、修改、拖曳自己的課程；審核與衝堂清單限管理員；選課限學生。

### 檔案

- `migrations/versions/`：`courses`（課程）與 `course_enrollments`（學生選課）資料表；`0003_course_review.py` 加上課號、領域類別與審核欄位；`0006_course_name_en.py` 加上英文課名（`0007`、`0008` 是教室、物品與系所的英文名稱，見「英文名稱」）；`0009_course_review_into_notes.py` 把退回原因併進備註，拿掉 `review_comment` 欄位。
- `courses.py`：課程排課 API（FastAPI `APIRouter`，由 `main.py` 載入）。
- `static/courses.html`、`static/courses.css`、`static/courses.js`：課程排課頁前端（含課表圖片下載）。

### 使用方式

1. 依上方「啟動方式」建立資料表、匯入示範資料並啟動伺服器。
2. 開啟 `http://127.0.0.1:8001/courses`，或點頁首的「課程排課」。帳號見上方「示範帳號」。
3. 示範資料有 23 門課：1 門審核中（國際行銷）、1 門被退回（區塊鏈應用）、1 門時間另訂（專題（一）），沒有排課衝堂（要看衝堂，可以用管理員帳號把課拖到同一位老師的另一門課上）。學生選課會遇到時間重疊、不能同時選的課，例如星期三的資料庫系統和統計學、星期五的投資學和國際企業管理。

### API 一覽

| 方法 | 路徑 | 說明 |
| --- | --- | --- |
| GET | `/api/me` | 目前登入的帳號 |
| GET | `/api/teachers` | 老師清單 |
| GET | `/api/courses` | 課程清單（學生只看已開課；老師只看自己的課；管理員看全部） |
| POST | `/api/courses` | 新增課程（老師送出後是審核中；管理員新增直接開課） |
| PUT | `/api/courses/{course_id}` | 修改課程（老師只能改自己的；管理員可以多送 `status` 改審核狀態） |
| DELETE | `/api/courses/{course_id}` | 刪除課程（老師只能刪自己的） |
| POST | `/api/courses/{course_id}/review` | 核准或退回開課申請（限管理員） |
| PATCH | `/api/courses/{course_id}/schedule` | 拖曳排課，只改星期與節次（管理員不影響審核狀態；老師只能拖自己的課，移動後要重新審核） |
| GET | `/api/courses/conflicts` | 衝堂清單（限管理員） |
| GET | `/api/enrollments` | 我選的課（限學生） |
| POST | `/api/enrollments` | 加選（限學生） |
| DELETE | `/api/enrollments/{course_id}` | 退選（限學生） |

## Google 第三方登入設定

本系統支援 Google OAuth 2.0 / OpenID Connect 登入，保留原有帳密登入、帳號審核及角色權限管理。

### 安裝與設定

1. 安裝依賴套件：`python -m pip install -r requirements.txt`
2. 複製 `.env.google.example` 為 `.env.google.local`（Windows：`Copy-Item .env.google.example .env.google.local`）。
3. 自行填寫 Google Client ID 及 Client Secret。
4. Google OAuth 重新導向 URI 設定為 `http://127.0.0.1:8001/auth/google/callback`。
5. 執行資料庫遷移：`python -m alembic upgrade head`
6. 啟動網站：`python -m uvicorn main:app --reload --port 8001`

### 使用方式

- 首次使用時，輸入已核准的學生或教師帳密，點選首次綁定 Google 帳號。
- 綁定成功後，即可直接使用 Google 帳號登入。
- 管理員維持原有帳密登入方式。
- 一般使用者不需要自行建立 Google Cloud 專案。
- 本機要用 `http://127.0.0.1:8001` 開，用 `localhost` 會被拒絕。

### 透過 ngrok 使用

預設只有本機能用 Google 登入。要讓手機透過 ngrok 也能用：

1. 在 `.env.google.local` 加一行，網域換成 ngrok 給的網址（只能是 https）：

   ```
   GOOGLE_PUBLIC_REDIRECT_URI=https://你的網域.ngrok-free.app/auth/google/callback
   ```

2. 在 Google Cloud Console 同一個 OAuth 用戶端的「已授權的重新導向 URI」加上同一個網址（原本的 `http://127.0.0.1:8001/...` 留著）。
3. 免費版 ngrok 每次重開網址都會變，變了就要重做第 1、2 步。可以在 ngrok 後台申請一個免費的固定網域，再用 `ngrok http --url=https://固定網域 8001` 啟動。
4. 從公開網址登入時，網址的網域要和設定的完全相同；手機版（`/m/`）登入後會回到手機版。

### 安全及費用注意事項

- 不得將 `.env`、`.env.google.local` 或真實金鑰提交至 GitHub。
- 設定範本不包含私人憑證。
- 使用標準 Google OAuth 登入，不需要啟用 Google Cloud 計費功能。
- 合併前請各組員先備份自己的 `.env`，因新版將不再追蹤此檔案。
