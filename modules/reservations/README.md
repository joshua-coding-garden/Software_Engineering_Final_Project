
# 空間與物品預約借用系統

Campus Space & Equipment Reservation System

## 第一階段

本模組為軟體工程期末專案的第二模組，
第一階段主要實作物品借用、帳戶借用管理、
申請資訊填寫及申請狀態篩選功能。

## 一、功能介紹

### 1. 物品借用（可複選）

- 鑰匙
- 投影筆
- 筆電
- HDMI 線
- 折疊椅
- 簡報筆

物品清單由資料庫動態讀取，
支援多項物品複選、選取數量統計及清除選取。

目前使用開發測試設備清單。

### 2. 帳戶借用管理

- 新增借用申請
- 編輯借用申請
- 刪除借用申請
- 儲存草稿
- 正式送出申請
- 查看借用詳細資訊
- 查詢及搜尋借用紀錄

### 3. 申請確認資訊

- 申請人身分
- 申請人姓名
- 申請人系所單位
- 申請人 Email
- 申請人電話
- 申請教室地點
- 申請教室日期及時間

申請人資訊由測試帳戶資料自動帶入。

### 4. 申請填寫資訊

- 活動名稱
- 活動主持人
- 活動參與對象
- 活動人數
- 內容摘述

### 5. 狀態列表與篩選機制

| 狀態 | 說明 |
|---|---|
| 待申請 | 已儲存草稿，尚未正式送出 |
| 已申請 | 已正式送出申請 |
| 審核中 | 申請正在審核 |
| 審核通過 | 申請已核准 |
| 已借用 | 已核准且借用結束時間已過 |

支援各項狀態分類、篩選及數量統計。

第一階段以資料庫模擬審核狀態，
已借用狀態依照借用時間自動判斷，
不代表實際領取或歸還。

### 6. 其他功能

- 中英文雙語介面
- 彩色設備圖標
- 響應式網頁設計
- 即時搜尋借用紀錄
- 客製化操作確認視窗
- 操作成功及失敗通知
- 借用時間合理性驗證
- 禁止申請過去時間
- 活動人數限制
- Logging 日誌紀錄

## 二、開發技術

| 分類 | 使用技術 |
|---|---|
| 系統架構 | MVC |
| 程式語言 | Python 3.13 |
| 後端框架 | FastAPI |
| 前端 | HTML、CSS、JavaScript |
| 模板引擎 | Jinja2 |
| 資料庫 | PostgreSQL |
| 資料庫管理 | Adminer |
| 資料庫連線 | psycopg |
| 網頁伺服器 | Uvicorn |
| 自動化測試 | pytest、httpx |
| 版本控制 | Git、GitHub |
| 開發工具 | VS Code |

## 三、MVC 架構

| 檔案 | 功能 |
|---|---|
| model.py | 資料庫查詢及新增、修改、刪除 |
| controller.py | 路由管理、請求處理及資料驗證 |
| templates/ | HTML 網頁介面 |
| static/ | CSS 樣式及 JavaScript 互動 |
| db.py | PostgreSQL 資料庫連線 |
| dev_app.py | 獨立開發及測試入口 |

## 四、資料庫設計

| 資料表 | 用途 |
|---|---|
| users | 使用者帳戶資訊 |
| rooms | 教室及地點資訊 |
| items | 可借用物品 |
| reservations | 借用申請紀錄 |
| reservation_items | 借用申請與物品關聯 |

## 五、安裝及執行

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

### 3. 安裝套件

```powershell
python -m pip install -r modules/reservations/requirements.txt
```

### 4. 建立資料庫

建立全新的 PostgreSQL 開發資料庫：

```sql
CREATE DATABASE reservation_dev;
```

切換至 reservation_dev 資料庫後，依序執行：

1. modules/reservations/sql/schema.sql
2. modules/reservations/sql/seed.sql

請勿在已有相同資料表的資料庫重複執行。

### 5. 設定資料庫連線

將 .env.example 複製為 .env。

```powershell
Copy-Item modules/reservations/.env.example modules/reservations/.env
```

如果已經有 .env，則不需要重新複製。

修改 .env 內的 PostgreSQL 連線資訊及密碼。

.env 為私人設定檔，不可上傳至 GitHub。

### 6. 啟動網站

```powershell
python -m uvicorn modules.reservations.dev_app:app --host 127.0.0.1 --port 8000 --reload
```

網站網址：

http://127.0.0.1:8000/

本版本使用固定測試帳戶，
僅供本機開發及展示，不可直接對外部署。

## 六、自動化測試

執行測試：

```powershell
python -m pytest modules/reservations/test_reservations.py -v
```

先前測試結果：

- 測試項目：13 項
- 測試通過：13 項
- 測試失敗：0 項
- 測試日期：2026/11/26

測試主要驗證 Controller 功能，
採用模擬 Model 的方式執行，
不包含完整的資料庫及瀏覽器測試。

## 七、開發版本

第一階段 - Version 1.0

空間與物品預約借用管理模組

軟體工程期末專案
