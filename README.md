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
- `static/maps/`：B1、1F 至 5F 六張平面圖。
- `static/NCNU_logo.jpg`：學校識別圖。
- `schema.sql`：空間資料表與示範資料。
- `.env.example`：資料庫連線範例。實際密碼請留在本機 `.env`，不要提交到 GitHub。

## 啟動方式

1. 在 PostgreSQL 建立資料庫，使用 pgAdmin 的 Query Tool 執行 `schema.sql`。
2. 複製 `.env.example` 為 `.env`，填入 PostgreSQL 連線字串。
3. 在此資料夾開啟終端機，安裝並啟動：

   ```powershell
   pip install -r requirements.txt
   uvicorn main:app --reload --port 8001
   ```

4. 開啟 `http://127.0.0.1:8001`。

圖釘位置依樓層平面圖上的房號標記設定，作為導覽示意。正式使用前請確認空間名稱、類型、容量與借用狀態。
