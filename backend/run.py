import os
from app import create_app

app = create_app(os.getenv("FLASK_ENV", "development"))

if __name__ == "__main__":
    port = int(os.getenv("PORT", 5000))
    host = os.getenv("HOST", "127.0.0.1")
    db_uri = app.config.get("SQLALCHEMY_DATABASE_URI", "")
    db_display = "MySQL" if "mysql" in db_uri else "SQLite (attendance.db)"
    print("==================================================")
    print(" AttendTrack API Server (Python 3.14)")
    print(f" Server URL:        http://{host}:{port}")
    print(f" Database Engine:   {db_display}")
    print(f" Debug Mode:        {app.config.get('DEBUG', False)}")
    print("==================================================")
    app.run(host=host, port=port, debug=app.config.get("DEBUG", False))
