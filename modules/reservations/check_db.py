
from .db import get_connection


def main():

    try:

        with get_connection() as conn:

            with conn.cursor() as cursor:

                cursor.execute("SELECT current_database() AS database")

                result = cursor.fetchone()

                print("PostgreSQL 連線成功！")
                print("目前資料庫：", result["database"])

                cursor.execute("SELECT COUNT(*) AS total FROM users")
                print("使用者數量：", cursor.fetchone()["total"])

                cursor.execute("SELECT COUNT(*) AS total FROM rooms")
                print("教室數量：", cursor.fetchone()["total"])

                cursor.execute("SELECT COUNT(*) AS total FROM items")
                print("物品數量：", cursor.fetchone()["total"])

                cursor.execute("SELECT COUNT(*) AS total FROM reservations")
                print("借用紀錄數量：", cursor.fetchone()["total"])

                print("資料庫檢查完成！")

    except Exception as e:

        print("資料庫檢查失敗：", e)
        raise SystemExit(1)


if __name__ == "__main__":
    main()
