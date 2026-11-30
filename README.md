# 管院空間查詢

## 專案內容

- static/index.html：樓層切換、平面圖、搜尋與篩選介面。
- static/maps：B1、1F 至 5F 的樓層圖。
- schema.sql：共用 PostgreSQL 空間主檔及少量預覽資料。
- main.py：FastAPI 查詢 API。
- .env.example：資料庫連線設定範本。

## 建立共用空間資料表

1. 在 PostgreSQL 建立全組共用的資料庫。
2. 使用 pgAdmin 連上該資料庫，開啟 Query Tool。
3. 執行 schema.sql。
4. 預約和排課模組以 spaces.space_id 作為外鍵，引用同一筆空間資料。

資料表只建立一次。若組員已建立相同用途的空間表，先統一欄位後再執行，避免重複建表。

## 執行查詢網站

在此資料夾開啟終端機：

    pip install -r requirements.txt

複製 .env.example 為 .env，將 DATABASE_URL 填成你自己的 PostgreSQL 連線字串。密碼只留在本機 .env，不要提交到 GitHub。

啟動：

    uvicorn main:app --reload

瀏覽 http://127.0.0.1:8000。

## 共用資料規則

- spaces 是教室、研討室、會議室、研究室、辦公室及系辦的共用主檔。
- 其他模組新增預約或課程時存 space_id，不要重複存一份教室名稱清單。
- is_bookable 表示空間原則上是否開放借用；指定日期和時間有沒有空，應由預約及排課資料判斷。
- 目前資料列是依樓層圖和公開資料建立的預覽樣本，並非完整、已核對的院方清冊。請確認名稱、類型、樓層及容納人數後再補齊。
