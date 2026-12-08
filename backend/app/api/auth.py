from functools import wraps
from flask import Blueprint, current_app, g, jsonify, request, session
from sqlalchemy import func
from ..models import RegularizationRequest, User, db
from ..security import generate_csrf_token, login_rate_limiter

auth_bp = Blueprint("auth", __name__)


def _get_active_session_user() -> User | None:
    user_id = session.get("user_id")
    if not user_id:
        return None
    user = db.session.get(User, user_id)
    if not user or not user.is_active:
        session.clear()
        return None
    if session.get("role") != user.role:
        session["role"] = user.role
    g.current_user = user
    return user


def _compute_pending_regularizations(user: User | None) -> int:
    if not user or not user.can_access_admin_portal:
        return 0
    if user.role == "super_admin":
        return RegularizationRequest.query.filter_by(status="Pending").count()
    if user.role == "admin":
        emp_rows = (
            db.session.query(User.id, User.reporting_manager_ids)
            .filter(User.role == "employee")
            .all()
        )
        my_emp_ids = [
            emp_id for emp_id, mgr_ids in emp_rows if mgr_ids and user.id in mgr_ids
        ]
        if my_emp_ids:
            return RegularizationRequest.query.filter(
                RegularizationRequest.status == "Pending",
                RegularizationRequest.user_id.in_(my_emp_ids),
            ).count()
    return 0


def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        user = _get_active_session_user()
        if not user:
            return jsonify({"success": False, "message": "Authentication required."}), 401
        return f(*args, **kwargs)
    return decorated


def admin_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        user = _get_active_session_user()
        if not user:
            return jsonify({"success": False, "message": "Administrator authentication required."}), 401
        if not user.can_access_admin_portal:
            return jsonify({"success": False, "message": "Administrator privileges required."}), 403
        return f(*args, **kwargs)
    return decorated


def super_admin_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        user = _get_active_session_user()
        if not user:
            return jsonify({"success": False, "message": "Super Admin authentication required."}), 401
        if not user.is_super_admin:
            return jsonify({"success": False, "message": "Super Admin privileges required."}), 403
        return f(*args, **kwargs)
    return decorated


@auth_bp.route("/csrf", methods=["GET"])
def get_csrf():
    return jsonify({"csrf_token": generate_csrf_token()})


@auth_bp.route("/me", methods=["GET"])
def me():
    user = _get_active_session_user()
    if not user:
        return jsonify({
            "authenticated": False,
            "user": None,
            "pending_regularizations": 0,
            "csrf_token": generate_csrf_token(),
        })
    return jsonify({
        "authenticated": True,
        "user": user.to_dict(),
        "pending_regularizations": _compute_pending_regularizations(user),
        "csrf_token": generate_csrf_token(),
    })


@auth_bp.route("/login", methods=["POST"])
def login():
    data = request.get_json(silent=True)
    if data is None:
        data = request.form
    identifier = (data.get("identifier") or "").strip()
    password = data.get("password") or ""

    if not identifier or not password:
        return jsonify({
            "success": False,
            "message": "Please provide both email/employee ID and password.",
        }), 400

    client_ip = request.remote_addr or "unknown"
    if not current_app.config.get("TESTING", False) and login_rate_limiter.is_blocked(client_ip, identifier):
        return jsonify({
            "success": False,
            "message": "Too many failed login attempts. Please wait a few minutes and try again.",
        }), 429

    user = User.query.filter(
        (User.email.ilike(identifier)) | (func.upper(User.employee_id) == identifier.upper())
    ).first()

    if not user or not user.check_password(password):
        if not current_app.config.get("TESTING", False):
            login_rate_limiter.record_failure(client_ip, identifier)
        return jsonify({
            "success": False,
            "message": "Invalid credentials. Please verify your ID/Email and password.",
        }), 401

    if not user.is_active:
        return jsonify({
            "success": False,
            "message": "This account is currently deactivated. Please contact your Administrator.",
        }), 403

    login_rate_limiter.reset(client_ip, identifier)
    session.clear()
    session["user_id"] = user.id
    session["employee_id"] = user.employee_id
    session["name"] = user.name
    session["role"] = user.role
    session.permanent = True

    return jsonify({
        "success": True,
        "message": f"Welcome back, {user.name}!",
        "user": user.to_dict(),
        "pending_regularizations": _compute_pending_regularizations(user),
        "csrf_token": generate_csrf_token(),
    })


@auth_bp.route("/logout", methods=["POST"])
def logout():
    was_logged_in = "user_id" in session
    session.clear()
    return jsonify({
        "success": True,
        "message": "You have been signed out successfully." if was_logged_in else "Signed out.",
        "csrf_token": generate_csrf_token(),
    })


@auth_bp.route("/change-password", methods=["POST"])
@login_required
def change_password():
    data = request.get_json(silent=True)
    if data is None:
        data = request.form

    current_password = data.get("current_password") or ""
    new_password = data.get("new_password") or ""
    confirm_password = data.get("confirm_password") or ""

    if not current_password or not new_password or not confirm_password:
        return jsonify({
            "success": False,
            "message": "All fields are required to update your password.",
        }), 400

    if new_password != confirm_password:
        return jsonify({
            "success": False,
            "message": "New password and confirm password do not match.",
        }), 400

    if len(new_password) < 6:
        return jsonify({
            "success": False,
            "message": "New password must be at least 6 characters long.",
        }), 400

    user = g.current_user
    if not user.check_password(current_password):
        return jsonify({
            "success": False,
            "message": "Incorrect current password. Please try again.",
        }), 400

    user.set_password(new_password)
    db.session.commit()
    return jsonify({"success": True, "message": "Password updated successfully!"})
