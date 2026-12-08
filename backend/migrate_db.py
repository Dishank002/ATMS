import os
import sqlite3
from pathlib import Path
from dotenv import load_dotenv
import pymysql

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


def migrate_mysql():
    if os.getenv("DB_TYPE", "sqlite").lower() != "mysql":
        print("Skipping MySQL migration (DB_TYPE != mysql).")
        return

    try:
        conn = pymysql.connect(
            host=os.getenv("DB_HOST", "localhost"),
            port=int(os.getenv("DB_PORT", "3306")),
            user=os.getenv("DB_USER", "root"),
            password=os.getenv("DB_PASSWORD", ""),
            db=os.getenv("DB_NAME", "attendance_db"),
            charset="utf8mb4",
        )
        cur = conn.cursor()
        print("Connected to MySQL...")

        cur.execute("""
            CREATE TABLE IF NOT EXISTS holidays (
                id INT AUTO_INCREMENT PRIMARY KEY,
                holiday_date DATE NOT NULL UNIQUE,
                event VARCHAR(150) NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_holidays_date (holiday_date)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        """)

        cur.execute("""
            CREATE TABLE IF NOT EXISTS shifts (
                shift_name VARCHAR(20) PRIMARY KEY,
                start_time TIME NOT NULL,
                end_time TIME NOT NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        """)
        cur.executemany(
            """
            INSERT INTO shifts (shift_name, start_time, end_time)
            VALUES (%s, %s, %s)
            ON DUPLICATE KEY UPDATE start_time = VALUES(start_time), end_time = VALUES(end_time);
            """,
            [("A", "06:30:00", "15:10:00"), ("B", "15:10:00", "23:50:00"), ("C", "23:50:00", "06:30:00")],
        )

        for col_name, ddl in [
            ("company", "ALTER TABLE users ADD COLUMN company VARCHAR(100) DEFAULT NULL;"),
            ("joining_date", "ALTER TABLE users ADD COLUMN joining_date DATE DEFAULT NULL;"),
            ("reporting_manager_ids", "ALTER TABLE users ADD COLUMN reporting_manager_ids JSON DEFAULT NULL;"),
            ("face_registered", "ALTER TABLE users ADD COLUMN face_registered BOOLEAN NOT NULL DEFAULT FALSE;"),
            ("face_encoding", "ALTER TABLE users ADD COLUMN face_encoding LONGBLOB DEFAULT NULL;"),
        ]:
            cur.execute(f"SHOW COLUMNS FROM users LIKE '{col_name}';")
            if not cur.fetchone():
                cur.execute(ddl)

        cur.execute("ALTER TABLE attendance MODIFY COLUMN punch_in DATETIME NULL;")
        cur.execute("""
            CREATE TABLE IF NOT EXISTS work_logs (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NOT NULL,
                date DATE NOT NULL,
                shift VARCHAR(50) DEFAULT NULL,
                in_time TIME DEFAULT NULL,
                out_time TIME DEFAULT NULL,
                activity_category VARCHAR(100) DEFAULT NULL,
                activity_description TEXT DEFAULT NULL,
                ticket_number VARCHAR(100) DEFAULT NULL,
                hours_spent FLOAT DEFAULT NULL,
                work_location VARCHAR(50) DEFAULT NULL,
                remarks TEXT DEFAULT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                INDEX idx_work_logs_user_id (user_id),
                INDEX idx_work_logs_date (date),
                INDEX ix_work_logs_user_date (user_id, date)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        """)

        conn.commit()
        conn.close()
        print("MySQL migration completed successfully!")
    except Exception as exc:
        print("MySQL migration notice:", exc)


def migrate_sqlite(db_path: Path = BASE_DIR / "attendance.db"):
    if not db_path.exists():
        return
    try:
        conn = sqlite3.connect(db_path)
        conn.execute("PRAGMA foreign_keys = OFF;")
        cur = conn.cursor()

        cur.execute("""
            CREATE TABLE IF NOT EXISTS work_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                date DATE NOT NULL,
                shift VARCHAR(50),
                in_time TIME,
                out_time TIME,
                activity_category VARCHAR(100),
                activity_description TEXT,
                ticket_number VARCHAR(100),
                hours_spent FLOAT,
                work_location VARCHAR(50),
                remarks TEXT,
                created_at DATETIME,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS ix_work_logs_user_date ON work_logs (user_id, date);")
        conn.commit()
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.close()
        print("SQLite migration completed successfully!")
    except Exception as exc:
        print("SQLite migration notice:", exc)


if __name__ == "__main__":
    migrate_mysql()
    migrate_sqlite()
