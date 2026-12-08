import os
from datetime import time
from flask import Flask, jsonify, session
from flask_cors import CORS
from werkzeug.middleware.proxy_fix import ProxyFix
from .config import DEFAULT_SECRET_KEY, config
from .models import Shift, db
from .security import validate_csrf_request


def create_app(config_name: str | None = None) -> Flask:
    """Application factory for the AttendTrack Python 3.14 REST API."""
    if config_name is None:
        config_name = os.getenv("FLASK_ENV", "default")

    app = Flask(__name__)
    app.config.from_object(config.get(config_name, config["default"]))

    if (
        not app.config.get("DEBUG")
        and not app.config.get("TESTING")
        and app.config.get("SECRET_KEY") == DEFAULT_SECRET_KEY
    ):
        raise RuntimeError(
            "Production startup refused: set a strong SECRET_KEY environment variable."
        )

    if app.config.get("PROXY_FIX"):
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1, x_prefix=1)

    CORS(
        app,
        resources={r"/api/*": {"origins": app.config.get("CORS_ORIGINS", ["*"])}},
        supports_credentials=True,
    )

    @app.before_request
    def before_request_security():
        if "user_id" in session:
            session.modified = True
        return validate_csrf_request()

    @app.after_request
    def add_security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response

    db.init_app(app)

    from .api.auth import auth_bp
    from .api.employee import employee_bp
    from .api.admin import admin_bp

    app.register_blueprint(auth_bp, url_prefix="/api/auth")
    app.register_blueprint(employee_bp, url_prefix="/api/employee")
    app.register_blueprint(admin_bp, url_prefix="/api/admin")

    @app.route("/api/health")
    @app.route("/health")
    def health():
        try:
            db.session.execute(db.text("SELECT 1"))
            return jsonify({"status": "ok"}), 200
        except Exception as exc:
            app.logger.error(f"Healthcheck failed: {exc}")
            return jsonify({"status": "error"}), 503

    @app.errorhandler(404)
    def not_found(_):
        return jsonify({"success": False, "message": "Resource not found."}), 404

    @app.errorhandler(405)
    def method_not_allowed(_):
        return jsonify({"success": False, "message": "Method not allowed."}), 405

    @app.errorhandler(500)
    def internal_error(_):
        return jsonify({"success": False, "message": "Internal server error."}), 500

    with app.app_context():
        try:
            db.create_all()
            if not Shift.query.first():
                db.session.add_all([
                    Shift(shift_name="A", start_time=time(6, 30), end_time=time(15, 10)),
                    Shift(shift_name="B", start_time=time(15, 10), end_time=time(23, 50)),
                    Shift(shift_name="C", start_time=time(23, 50), end_time=time(6, 30)),
                ])
                db.session.commit()
        except Exception as exc:
            app.logger.warning(f"Database auto-table creation notice: {exc}")

    return app
