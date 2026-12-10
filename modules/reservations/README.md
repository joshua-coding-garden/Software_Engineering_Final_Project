# 空間與物品預約借用系統

Campus Space & Equipment Reservation System

## 一、專案介紹

本模組為軟體工程期末專案的第二模組，
提供校園空間、教室及物品的預約借用管理功能。

系統包含一般申請者及管理員兩套操作介面，
使用單一 FastAPI 伺服器及 PostgreSQL 資料庫，
統一管理借用申請、審核結果及歷史紀錄。

## 二、申請者功能

- 新增借用申請
- 編輯借用申請
- 刪除借用申請
- 儲存草稿
- 正式送出申請
- 教室及空間預約
- 多項借用物品複選
- 申請人資訊填寫及修改
- 活動資訊填寫
- 借用紀錄搜尋
- 申請狀態篩選
- 各項狀態數量統計
- 查看借用詳細資訊
- 查看管理員審核意見
- 查看審核完成時間
- 查看退件原因

### 借用物品

- 鑰匙
- 投影筆
- 筆電
- HDMI 線
- 折疊椅
- 簡報筆

物品清單由資料庫動態讀取，
目前使用開發測試設備清單。

### 申請人資訊

- 申請人身分
- 申請人姓名
- 申請人系所單位
- 申請人 Email
- 申請人電話
- 申請教室及地點
- 借用日期及時間

申請人資訊預設由測試帳戶自動帶入，
並可依實際需求修改。

每筆申請的申請人資訊獨立儲存，
不會直接修改原本的使用者帳戶資料。

### 活動資訊

- 活動名稱
- 活動主持人
- 活動參與對象
- 活動人數
- 內容摘述

## 三、管理員功能

- 查看已送出的借用申請
- 查看申請人及活動資訊
- 查看借用教室及設備
- 搜尋及篩選借用紀錄
- 各項申請狀態數量統計
- 開始審核
- 審核通過
- 退件
- 填寫審核意見
- 記錄審核完成時間
- 依日期範圍批次刪除紀錄

管理員採用可展開的列表式介面，
方便查看及管理大量借用紀錄。

審核意見最多可輸入 1000 個字元。

尚未正式送出的草稿不會出現在管理員審核列表。

## 四、申請狀態管理

| 狀態 | 說明 |
|---|---|
| 待申請 | 已儲存草稿，尚未正式送出 |
| 已申請 | 已正式送出申請 |
| 審核中 | 管理員正在審核 |
| 審核通過 | 管理員已核准申請 |
| 已借用 | 已核准且借用結束時間已過 |
| 退件 | 管理員未核准申請 |

### 申請流程

```mermaid
flowchart TD
    A[待申請] --> B[已申請]
    B --> C[審核中]
    C --> D[審核通過]
    C --> E[退件]
    D -->|借用結束時間已過| F[已借用]
```

待申請及已申請的紀錄可以編輯及刪除。

已進入審核中、審核通過、退件或已借用的紀錄，
一般申請者僅能查看。

已借用狀態依照借用結束時間自動判斷，
不代表實際領取或歸還物品。

## 五、批次刪除功能

管理員可依照指定日期範圍清除借用紀錄。

支援日期類型：

- 借用日期
- 建立日期
- 審核日期

支援刪除狀態：

- 退件
- 審核通過
- 已借用

操作流程：

1. 選擇日期類型。
2. 設定開始日期及結束日期。
3. 選擇申請狀態。
4. 預覽符合條件的紀錄。
5. 確認刪除內容。
6. 執行批次刪除。

後端會重新驗證日期、狀態及紀錄編號。

待申請、已申請及審核中的紀錄，
不允許使用批次刪除功能。

批次刪除為永久刪除操作。

刪除審核通過的紀錄時，
應注意可能包含未來或正在進行的預約。

## 六、其他功能

- 中英文雙語介面
- 響應式網頁設計
- 彩色設備圖標
- 彩色申請狀態標籤
- 即時搜尋
- 操作確認視窗
- 操作成功及失敗通知
- 借用日期及時間驗證
- 活動人數驗證
- Email 格式驗證
- 申請人資訊長度驗證
- 審核意見長度驗證
- 管理員表單 CSRF Token 驗證
- Logging 日誌紀錄

## 七、開發技術

| 分類 | 使用技術 |
|---|---|
| 系統架構 | MVC、模組化設計 |
| 程式語言 | Python 3.13 |
| 後端框架 | FastAPI |
| 路由整合 | APIRouter |
| 前端 | HTML、CSS、JavaScript |
| 模板引擎 | Jinja2 |
| 資料庫 | PostgreSQL |
| 資料庫管理 | Adminer |
| 資料庫連線 | psycopg |
| 網頁伺服器 | Uvicorn |
| 自動化測試 | pytest、httpx |
| 版本控制 | Git、GitHub |
| 開發工具 | VS Code |

## 八、系統架構

本模組採用單一 FastAPI 伺服器，
同時提供申請者及管理員操作介面。

```mermaid
flowchart TD
    A[unified_app.py Port 8000]
    A --> B[申請者網站]
    A --> C[管理員網站]
    B --> D[controller.py]
    D --> E[model.py]
    C --> F[admin_app.py]
    E --> G[db.py]
    F --> G
    G --> H[(PostgreSQL)]
```

### 主要檔案

| 檔案 | 功能 |
|---|---|
| unified_app.py | 單一伺服器整合入口 |
| dev_app.py | 申請者獨立開發入口 |
| admin_app.py | 管理員審核及批次刪除 |
| controller.py | 申請者路由及資料驗證 |
| model.py | 資料庫操作 |
| db.py | PostgreSQL 資料庫連線 |
| check_db.py | 資料庫連線檢查 |
| templates/ | HTML 網頁模板 |
| static/ | CSS 及 JavaScript |
| test_reservations.py | 申請者功能測試 |
| test_admin.py | 管理員功能測試 |
| test_unified.py | 單一伺服器整合測試 |

### 專案目錄

```text
modules/
└── reservations/
    ├── sql/
    │   ├── schema.sql
    │   ├── seed.sql
    │   └── 002_admin_review.sql
    ├── static/
    │   ├── css/
    │   │   ├── style.css
    │   │   └── components.css
    │   └── js/
    │       └── app.js
    ├── templates/
    │   ├── base.html
    │   ├── index.html
    │   ├── form.html
    │   ├── detail.html
    │   ├── admin_review.html
    │   └── admin_cleanup.html
    ├── __init__.py
    ├── .env.example
    ├── .gitignore
    ├── admin_app.py
    ├── check_db.py
    ├── controller.py
    ├── db.py
    ├── dev_app.py
    ├── model.py
    ├── unified_app.py
    ├── requirements.txt
    ├── test_admin.py
    ├── test_reservations.py
    ├── test_unified.py
    └── README.md
```

## 九、資料庫設計

| 資料表 | 用途 |
|---|---|
| users | 使用者帳戶 |
| spaces | 第一模組共用空間主檔 |
| items | 可借用物品 |
| reservations | 借用申請及審核紀錄 |
| reservation_items | 借用申請與物品關聯 |

### ER Diagram

```mermaid
erDiagram
    users ||--o{ reservations : submits
    spaces ||--o{ reservations : reserved
    reservations ||--o{ reservation_items : contains
    items ||--o{ reservation_items : includes
```

### reservations 主要欄位

| 欄位 | 用途 |
|---|---|
| id | 借用申請編號 |
| user_id | 使用者帳戶編號 |
| space_id | 共用空間識別碼（外鍵） |
| reserve_date | 借用日期 |
| start_time | 開始時間 |
| end_time | 結束時間 |
| event_name | 活動名稱 |
| event_host | 活動主持人 |
| participants | 活動參與對象 |
| participant_count | 活動人數 |
| description | 活動內容摘述 |
| status | 申請狀態 |
| created_at | 建立時間 |
| applicant_role | 申請人身分 |
| applicant_name | 申請人姓名 |
| applicant_department | 申請人系所 |
| applicant_email | 申請人 Email |
| applicant_phone | 申請人電話 |
| review_comment | 管理員審核意見 |
| reviewed_at | 審核完成時間 |

## 十、安裝及執行

以下指令以 Windows PowerShell 為例，
請在專案根目錄執行。

### 1. 建立虛擬環境

```powershell
python -m venv modules/reservations/.venv
```

### 2. 啟用虛擬環境

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy RemoteSigned

.\modules\reservations\.venv\Scripts\Activate.ps1
```

已有虛擬環境者可直接沿用。

### 3. 安裝套件

```powershell
python -m pip install -r modules/reservations/requirements.txt
```

### 4. 建立資料庫

建立新的 PostgreSQL 整合測試資料庫：

    CREATE DATABASE campus_reservation_integration WITH TEMPLATE template0;

切換至新資料庫後依序執行：

1. 第一模組最新版 schema.sql
2. modules/reservations/sql/schema.sql
3. modules/reservations/sql/seed.sql

第一模組必須先建立 spaces 資料表。
本次驗證使用第一模組版本 5f2f4a3。

第二模組透過 space_id 外鍵共用空間資料。

### 5. 舊版資料庫升級

保留原本的 reservation_dev 資料庫。
舊資料移轉前須先備份及確認空間對應關係。

最新版 schema.sql 已包含審核欄位，
不需要再次執行 002_admin_review.sql。

### 6. 設定資料庫連線

```powershell
Copy-Item modules/reservations/.env.example modules/reservations/.env
```

若已有 .env 則不需要重新複製。

修改 .env 內的 PostgreSQL 連線資訊。

本機整合測試使用 DB_NAME=campus_reservation_integration。

.env 包含私人設定，不可上傳至 GitHub。

### 7. 檢查資料庫

```powershell
python -m modules.reservations.check_db
```

### 8. 啟動整合網站

```powershell
python -m uvicorn modules.reservations.unified_app:app --host 127.0.0.1 --port 8000 --reload
```

僅需要啟動一個 FastAPI 伺服器。

不需要另外啟動管理員伺服器或 Port 8001。

### 9. 網站網址

| 頁面 | 網址 |
|---|---|
| 系統入口 | http://127.0.0.1:8000/ |
| 申請者首頁 | http://127.0.0.1:8000/reservations/ |
| 管理員首頁 | http://127.0.0.1:8000/admin/ |
| 批次刪除 | http://127.0.0.1:8000/admin/cleanup |

申請者與管理員可透過側邊導覽列切換。

## 十一、自動化測試

### 執行全部測試

```powershell
python -m pytest modules/reservations/ -v
```

### 單獨執行測試

```powershell
python -m pytest modules/reservations/test_reservations.py -v
```

```powershell
python -m pytest modules/reservations/test_admin.py -v
```

```powershell
python -m pytest modules/reservations/test_unified.py -v
```

### 最新測試結果

測試日期：2026/12/10

| 測試分類 | 測試數量 | 通過 | 失敗 |
|---|---:|---:|---:|
| 申請者功能 | 24 | 24 | 0 |
| 管理員審核 | 9 | 9 | 0 |
| 批次刪除 | 9 | 9 | 0 |
| 單一伺服器整合 | 6 | 6 | 0 |
| 合計 | 48 | 48 | 0 |

測試通過率：100%

執行時間：3.31 秒

```text
48 passed in 3.31s
```

自動化測試採用模擬 Model 及資料庫連線，
主要驗證路由、資料驗證、審核與刪除邏輯，
不包含完整的真實資料庫及瀏覽器自動化測試。

## 十二、實際操作驗證

已進行本機網站及資料庫操作驗證：

- PostgreSQL 資料庫連線
- 單一伺服器啟動
- 申請者與管理員頁面切換
- 新增借用申請
- 管理員開始審核
- 管理員審核通過
- 管理員退件
- 審核意見顯示
- 批次刪除功能

## 十三、團隊模組整合

### 第一階段：共用資料庫整合

- 第一模組負責 spaces 空間主檔。
- 第二模組透過 space_id 外鍵建立預約。
- 兩個模組成功讀取相同的 19 筆空間。
- 實際預約及管理員審核儲存成功。
- 48 項自動化測試全部通過。
- 第一模組使用 DATABASE_URL。
- 第二模組使用個別 DB 連線設定。
- 兩個模組必須連接同一個 PostgreSQL 資料庫。
- 下拉選單不顯示容量，但資料庫保留容量欄位。

目前全部 19 筆空間開放借用僅供本機測試，
正式借用資格須由團隊確認。

已有預約的空間建議採用停用方式，
避免破壞歷史預約關聯。

目前已完成本機資料庫及 API 整合驗證，
尚未完成全組網站與登入權限整合。

### 後續整合規劃

本模組主要程式集中於 modules/reservations/。

保留申請者路由及管理員功能，
並透過 unified_app.py 提供本模組的獨立展示入口。

網站內部跳轉使用相對網址，
避免依賴固定的管理員連接埠。

全組正式整合時，
應由共同的 main.py 統一管理各模組，
並協調下列項目：

- APIRouter 路由載入
- URL 路徑及命名
- 靜態資源掛載
- 資料庫連線設定
- 使用者帳戶及登入系統
- 管理員權限驗證

目前的 unified_app.py 為本模組展示入口，
不應直接作為其他模組的共用入口。

正式整合時應將可重用路由與啟動程式分離。

## 十四、使用限制

目前為本機開發及展示版本。

申請者使用固定測試帳戶。

管理員端目前不需要帳號密碼，
尚未實作正式管理員身分及權限驗證。

本機網址限制與 CSRF Token 驗證
不能取代正式的登入及授權機制。

目前尚未完整實作教室及設備時段衝突檢查。

本版本不可直接對外部署。

## 十五、開發版本

Version 1.2

空間與物品預約借用管理模組

軟體工程期末專案

最後更新日期：2026/12/10