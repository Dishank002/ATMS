from calendar import monthrange
from datetime import date, datetime
from flask import Blueprint, Response, current_app, g, jsonify, request, send_file
from sqlalchemy import case
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import joinedload
from ..models import Attendance, Holiday, RegularizationRequest, Shift, User, db, utc_now
from ..services.attendance_service import get_month_rows, mark_missed_shifts, mark_missed_shifts_for_users, parse_valid_year_month
from ..services.export_service import (
    build_employee_month_csv,
    build_master_attendance_csv,
    build_worklog_workbook,
)
from .auth import admin_required, super_admin_required

admin_bp = Blueprint("admin", __name__)


def get_scoped_employee_ids(current_user: User | None) -> list[int]:
    if not current_user:
        return []
    if current_user.role == "super_admin":
        return [uid for (uid,) in db.session.query(User.id).filter(User.role == "employee").all()]
    if current_user.role == "admin":
        rows = db.session.query(User.id, User.reporting_manager_ids).filter(User.role == "employee").all()
        return [uid for uid, mgr_ids in rows if mgr_ids and current_user.id in mgr_ids]
    if current_user.role == "external_admin":
        if not current_user.company:
            return []
        return [
            uid
            for (uid,) in db.session.query(User.id)
            .filter(User.role == "employee", User.company == current_user.company)
            .all()
        ]
    return []


def _validate_manager_ids(raw_ids: list, exclude_user_id: int | None = None) -> list[int]:
    candidate_ids = [
        int(mid) for mid in raw_ids if str(mid).isdigit() and int(mid) != exclude_user_id
    ]
    if not candidate_ids:
        return []
    valid_rows = (
        db.session.query(User.id)
        .filter(
            User.id.in_(candidate_ids),
            User.is_active.is_(True),
            User.role.in_(["admin", "super_admin"]),
        )
        .all()
    )
    valid_set = {uid for (uid,) in valid_rows}
    return [uid for uid in candidate_ids if uid in valid_set]


def _apply_attendance_filters(query, current_user: User, scoped_ids: list[int]):
    selected_employee = request.args.get("employee_id", "").strip()
    company_filter = request.args.get("company", "").strip()
    start_date_str = request.args.get("start_date", "").strip()
    end_date_str = request.args.get("end_date", "").strip()
    shift_filter = request.args.get("shift", "").strip()
    status_filter = request.args.get("status", "").strip()
    comp_off_filter = request.args.get("comp_off", "").strip()
    search_query = request.args.get("q", "").strip()

    if current_user.role != "super_admin":
        if not scoped_ids:
            query = query.filter(db.false())
        else:
            query = query.filter(Attendance.user_id.in_(scoped_ids))

    if selected_employee:
        query = query.filter(Attendance.employee_id == selected_employee)

    if company_filter:
        query = query.join(User, Attendance.user_id == User.id).filter(User.company == company_filter)

    if search_query:
        query = query.filter(
            (Attendance.employee_name.ilike(f"%{search_query}%"))
            | (Attendance.employee_id.ilike(f"%{search_query}%"))
        )

    if start_date_str:
        try:
            start_date = datetime.strptime(start_date_str, "%Y-%m-%d").date()
            query = query.filter(Attendance.date >= start_date)
        except ValueError:
            start_date_str = ""

    if end_date_str:
        try:
            end_date = datetime.strptime(end_date_str, "%Y-%m-%d").date()
            query = query.filter(Attendance.date <= end_date)
        except ValueError:
            end_date_str = ""

    if Shift.for_name(shift_filter):
        query = query.filter(Attendance.shift == shift_filter)

    if comp_off_filter == "yes":
        query = query.filter(Attendance.is_comp_off.is_(True))
    elif comp_off_filter == "no":
        query = query.filter(Attendance.is_comp_off.is_(False))

    if status_filter == "Punch In":
        query = query.filter(Attendance.punch_out.is_(None), Attendance.status == "Punch In")
    elif status_filter == "Punch Out":
        query = query.filter(Attendance.punch_out.isnot(None))
    elif status_filter == "Absent":
        query = query.filter(Attendance.status == "Absent")

    return query, {
        "employee_id": selected_employee,
        "company": company_filter,
        "start_date": start_date_str,
        "end_date": end_date_str,
        "shift": shift_filter,
        "status": status_filter,
        "comp_off": comp_off_filter,
        "q": search_query,
    }


@admin_bp.route("/dashboard", methods=["GET"])
@admin_required
def dashboard():
    today = date.today()
    current_user = g.current_user
    scoped_ids = get_scoped_employee_ids(current_user)

    if current_user.role == "super_admin":
        active_emps = User.query.filter_by(role="employee", is_active=True).all()
        mark_missed_shifts_for_users(active_emps)

        total_employees = User.query.filter_by(role="employee").count()
        active_employees = len(active_emps)
        today_records = Attendance.query.filter_by(date=today).all()
        total_comp_offs = len(
            db.session.query(Attendance.user_id, Attendance.date)
            .filter(Attendance.is_comp_off.is_(True))
            .distinct()
            .all()
        )
        pending_regularizations = RegularizationRequest.query.filter_by(status="Pending").count()
        recent_attendances = (
            Attendance.query.order_by(Attendance.created_at.desc(), Attendance.punch_in.desc())
            .limit(10)
            .all()
        )
        companies = (
            db.session.query(User.company, db.func.count(User.id))
            .filter(User.role == "employee")
            .group_by(User.company)
            .all()
        )
    elif scoped_ids:
        active_emps = User.query.filter(User.id.in_(scoped_ids), User.is_active.is_(True)).all()
        mark_missed_shifts_for_users(active_emps)

        total_employees = len(scoped_ids)
        active_employees = len(active_emps)
        today_records = Attendance.query.filter(
            Attendance.user_id.in_(scoped_ids), Attendance.date == today
        ).all()
        total_comp_offs = len(
            db.session.query(Attendance.user_id, Attendance.date)
            .filter(Attendance.user_id.in_(scoped_ids), Attendance.is_comp_off.is_(True))
            .distinct()
            .all()
        )
        pending_regularizations = (
            RegularizationRequest.query.filter(
                RegularizationRequest.status == "Pending",
                RegularizationRequest.user_id.in_(scoped_ids),
            ).count()
            if current_user.role == "admin"
            else 0
        )
        recent_attendances = (
            Attendance.query.filter(Attendance.user_id.in_(scoped_ids))
            .order_by(Attendance.created_at.desc(), Attendance.punch_in.desc())
            .limit(10)
            .all()
        )
        companies = (
            db.session.query(User.company, db.func.count(User.id))
            .filter(User.id.in_(scoped_ids))
            .group_by(User.company)
            .all()
        )
    else:
        total_employees = 0
        active_employees = 0
        today_records = []
        total_comp_offs = 0
        pending_regularizations = 0
        recent_attendances = []
        companies = []

    return jsonify({
        "today": today.isoformat(),
        "total_employees": total_employees,
        "active_employees": active_employees,
        "today_present": len(today_records),
        "currently_clocked_in": len([r for r in today_records if r.is_active]),
        "completed_punches": len([r for r in today_records if not r.is_active]),
        "total_comp_offs": total_comp_offs,
        "pending_regularizations": pending_regularizations,
        "companies": [{"company": comp or "Unassigned", "count": count} for comp, count in companies],
        "recent_attendances": [r.to_dict() for r in recent_attendances],
    })


@admin_bp.route("/regularizations", methods=["GET"])
@admin_required
def regularizations():
    current_user = g.current_user
    scoped_ids = get_scoped_employee_ids(current_user)

    query = RegularizationRequest.query.options(
        joinedload(RegularizationRequest.user),
        joinedload(RegularizationRequest.reviewer),
    )
    if current_user.role != "super_admin":
        if scoped_ids:
            query = query.filter(RegularizationRequest.user_id.in_(scoped_ids))
        else:
            query = query.filter(db.false())

    items = query.order_by(
        case(
            (RegularizationRequest.status == "Pending", 0),
            (RegularizationRequest.status == "Approved", 1),
            (RegularizationRequest.status == "Rejected", 2),
            else_=3,
        ),
        RegularizationRequest.created_at.desc(),
    ).all()
    return jsonify({"requests": [item.to_dict() for item in items]})


@admin_bp.route("/regularizations/<int:request_id>/review", methods=["POST"])
@admin_required
def review_regularization(request_id: int):
    current_user = g.current_user
    if current_user.role == "external_admin":
        return jsonify({
            "success": False,
            "message": "External administrators cannot approve or reject regularization requests.",
        }), 403

    req_query = RegularizationRequest.query.filter_by(id=request_id)
    if db.engine.dialect.name != "sqlite":
        req_query = req_query.with_for_update()
    regularization_request = req_query.first()
    if not regularization_request:
        return jsonify({"success": False, "message": "Regularization request not found."}), 404

    if regularization_request.status != "Pending":
        return jsonify({
            "success": False,
            "message": "This request has already been reviewed by another manager.",
        }), 409

    if current_user.role == "admin":
        emp = regularization_request.user
        if not emp.reporting_manager_ids or current_user.id not in emp.reporting_manager_ids:
            return jsonify({
                "success": False,
                "message": "You are not authorized to review requests for this employee.",
            }), 403

    data = request.get_json(silent=True)
    if data is None:
        data = request.form
    decision = (data.get("decision") or "").strip().lower()
    comment = (data.get("admin_comment") or "").strip()
    if decision not in {"approve", "reject"}:
        return jsonify({"success": False, "message": "Choose approve or reject."}), 400

    new_status = "Approved" if decision == "approve" else "Rejected"
    now_utc = utc_now()

    # Atomic conditional status claim prevents concurrent double-approval races
    updated = (
        db.session.query(RegularizationRequest)
        .filter(
            RegularizationRequest.id == request_id,
            RegularizationRequest.status == "Pending",
        )
        .update(
            {
                "status": new_status,
                "admin_comment": comment or None,
                "reviewed_by": current_user.id,
                "reviewed_at": now_utc,
            },
            synchronize_session=False,
        )
    )
    if updated == 0:
        db.session.rollback()
        return jsonify({
            "success": False,
            "message": "This request has already been reviewed by another manager.",
        }), 409

    if decision == "approve":
        if regularization_request.attendance_id:
            record = db.session.get(Attendance, regularization_request.attendance_id)
            if not record or record.punch_out:
                db.session.rollback()
                return jsonify({
                    "success": False,
                    "message": "The linked attendance record is no longer open.",
                }), 400
            duplicate_rows = Attendance.query.filter(
                Attendance.user_id == record.user_id,
                Attendance.date == regularization_request.request_date,
                Attendance.punch_out == regularization_request.punch_out,
                Attendance.status == "Punch Out",
                Attendance.id != record.id,
            ).all()
            for duplicate in duplicate_rows:
                db.session.delete(duplicate)
            record.punch_in = regularization_request.punch_in or record.punch_in
            record.punch_out = regularization_request.punch_out
            record.shift = regularization_request.shift
            record.calculate_working_hours()
            record.notes = f"Approved regularization request #{regularization_request.id}"
        else:
            user = regularization_request.user
            record = (
                Attendance.query.filter(
                    Attendance.user_id == user.id,
                    Attendance.date == regularization_request.request_date,
                    Attendance.status.in_(["Absent", "Punch In"]),
                    Attendance.punch_out.is_(None),
                )
                .order_by(Attendance.punch_in.asc())
                .first()
            )
            if record:
                duplicate_rows = Attendance.query.filter(
                    Attendance.user_id == user.id,
                    Attendance.date == regularization_request.request_date,
                    Attendance.punch_out == regularization_request.punch_out,
                    Attendance.status == "Punch Out",
                    Attendance.id != record.id,
                ).all()
                for duplicate in duplicate_rows:
                    db.session.delete(duplicate)

                record.punch_in = regularization_request.punch_in
                record.punch_out = regularization_request.punch_out
                record.shift = regularization_request.shift
                record.calculate_working_hours()
                record.notes = f"Approved regularization request #{regularization_request.id}"
                regularization_request.attendance_id = record.id
            else:
                if not regularization_request.punch_in:
                    db.session.rollback()
                    return jsonify({
                        "success": False,
                        "message": "A new attendance record requires punch in time.",
                    }), 400
                record = Attendance(
                    user_id=user.id,
                    employee_id=user.employee_id,
                    employee_name=user.name,
                    date=regularization_request.request_date,
                    punch_in=regularization_request.punch_in,
                    punch_out=regularization_request.punch_out,
                    shift=regularization_request.shift,
                    status="Punch In",
                    notes=f"Approved regularization request #{regularization_request.id}",
                )
                if record.punch_out:
                    record.calculate_working_hours()
                db.session.add(record)
                db.session.flush()
                regularization_request.attendance_id = record.id

        msg = "Regularization approved and attendance updated."
    else:
        msg = "Regularization request rejected."

    db.session.commit()
    db.session.expire(regularization_request)
    return jsonify({
        "success": True,
        "message": msg,
        "request": regularization_request.to_dict(),
    })


@admin_bp.route("/employees", methods=["GET"])
@admin_required
def employees():
    current_user = g.current_user
    scoped_ids = get_scoped_employee_ids(current_user)

    search_query = request.args.get("q", "").strip()
    company_filter = request.args.get("company", "").strip()
    status_filter = request.args.get("status", "").strip()
    role_filter = request.args.get("role_filter", "").strip()

    if current_user.role == "super_admin":
        query = User.query
        if role_filter:
            query = query.filter(User.role == role_filter)
    elif scoped_ids:
        query = User.query.filter(User.id.in_(scoped_ids))
    else:
        query = User.query.filter(db.false())

    if search_query:
        query = query.filter(
            (User.name.ilike(f"%{search_query}%"))
            | (User.employee_id.ilike(f"%{search_query}%"))
            | (User.email.ilike(f"%{search_query}%"))
        )

    if company_filter:
        query = query.filter(User.company == company_filter)

    if status_filter == "active":
        query = query.filter(User.is_active.is_(True))
    elif status_filter == "inactive":
        query = query.filter(User.is_active.is_(False))

    employee_list = query.order_by(User.role.asc(), User.employee_id.asc()).all()
    available_managers = User.query.filter(
        User.is_active.is_(True),
        User.role.in_(["admin", "super_admin"]),
    ).order_by(User.name.asc()).all()

    manager_name_by_id = {mgr.id: mgr.name for mgr in available_managers}
    emp_ids = [emp.id for emp in employee_list]
    comp_off_counts = {emp_id: 0 for emp_id in emp_ids}
    if emp_ids:
        comp_rows = (
            db.session.query(Attendance.user_id, db.func.count(db.distinct(Attendance.date)))
            .filter(Attendance.user_id.in_(emp_ids), Attendance.is_comp_off.is_(True))
            .group_by(Attendance.user_id)
            .all()
        )
        for uid, cnt in comp_rows:
            comp_off_counts[uid] = cnt

    serialized_employees = []
    for emp in employee_list:
        item = emp.to_dict()
        if emp.role == "employee" and emp.reporting_manager_ids:
            names = [manager_name_by_id[mid] for mid in emp.reporting_manager_ids if mid in manager_name_by_id]
            item["reporting_manager_names"] = ", ".join(names) if names else "-"
        else:
            item["reporting_manager_names"] = "-"
        item["total_comp_offs"] = comp_off_counts.get(emp.id, 0)
        serialized_employees.append(item)

    if current_user.role == "super_admin":
        all_companies = [
            c[0]
            for c in db.session.query(User.company).distinct().filter(User.company.isnot(None)).all()
            if c[0]
        ]
    elif current_user.role == "admin":
        all_companies = (
            [
                c[0]
                for c in db.session.query(User.company)
                .distinct()
                .filter(User.id.in_(scoped_ids), User.company.isnot(None))
                .all()
                if c[0]
            ]
            if scoped_ids
            else []
        )
    else:
        all_companies = [current_user.company] if current_user.company else []

    holiday_data = [
        h.to_dict() for h in Holiday.query.order_by(Holiday.holiday_date.asc()).all()
    ]
    return jsonify({
        "employees": serialized_employees,
        "available_managers": [
            {"id": m.id, "name": m.name, "employee_id": m.employee_id}
            for m in available_managers
        ],
        "all_companies": all_companies,
        "holiday_data": holiday_data,
    })


def _generate_next_employee_id() -> str:
    """Return the next sequential numeric Employee ID starting from 100001."""
    rows = db.session.query(User.employee_id).all()
    max_num = max(
        (int(eid) for (eid,) in rows if eid and eid.isdigit() and int(eid) >= 100000),
        default=100000,
    )
    return str(max_num + 1)


@admin_bp.route("/employees", methods=["POST"])
@admin_required
def add_employee():
    current_user = g.current_user
    if current_user.role == "external_admin":
        return jsonify({
            "success": False,
            "message": "External administrators do not have permission to add employees.",
        }), 403

    data = request.get_json(silent=True)
    if data is None:
        data = request.form

    provided_employee_id = (data.get("employee_id") or "").strip().upper()
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    requested_role = (data.get("role") or "employee").strip()
    company = (data.get("company") or "").strip()
    designation = (data.get("designation") or "").strip()
    phone = (data.get("phone") or "").strip()
    joining_date_value = (data.get("joining_date") or "").strip()

    if hasattr(data, "getlist"):
        raw_manager_ids = data.getlist("reporting_managers")
    else:
        raw_manager_ids = data.get("reporting_managers") or []
    manager_ids = _validate_manager_ids(raw_manager_ids)

    if current_user.role == "admin":
        role = "employee"
        if current_user.id not in manager_ids:
            manager_ids.append(current_user.id)
    else:
        role = requested_role if requested_role in {"super_admin", "admin", "external_admin", "employee"} else "employee"

    try:
        joining_date = (
            datetime.strptime(joining_date_value, "%Y-%m-%d").date() if joining_date_value else None
        )
    except ValueError:
        return jsonify({"success": False, "message": "Enter a valid joining date."}), 400

    if not name or not email or not password:
        return jsonify({
            "success": False,
            "message": "Name, Email, and Password are required fields.",
        }), 400

    if not current_app.config.get("TESTING", False) and len(password) < 6:
        return jsonify({
            "success": False,
            "message": "Password must be at least 6 characters long.",
        }), 400

    if provided_employee_id and User.query.filter_by(employee_id=provided_employee_id).first():
        return jsonify({
            "success": False,
            "message": f"An account with Employee ID '{provided_employee_id}' already exists.",
        }), 400

    if User.query.filter_by(email=email).first():
        return jsonify({
            "success": False,
            "message": f"An account with Email '{email}' already exists.",
        }), 400
    
    if User.query.filter_by(phone=phone).first():
            return jsonify({
                "success": False,
                "message": f"An account with Mobile Number '{phone}' already exists.",
            }), 400

    auto_generate = not provided_employee_id
    user = None
    for attempt in range(5):
        employee_id = _generate_next_employee_id() if auto_generate else provided_employee_id
        user = User(
            employee_id=employee_id,
            name=name,
            email=email,
            role=role,
            company=company or None,
            designation=designation or None,
            phone=phone or None,
            joining_date=joining_date,
            reporting_manager_ids=manager_ids if role == "employee" else [],
            is_active=True,
        )
        user.set_password(password)
        db.session.add(user)
        try:
            db.session.commit()
            break
        except IntegrityError:
            db.session.rollback()
            if not auto_generate or User.query.filter_by(email=email).first():
                return jsonify({
                    "success": False,
                    "message": "An account with this email or employee ID already exists.",
                }), 400
            if attempt == 4:
                return jsonify({
                    "success": False,
                    "message": "Unable to allocate a unique Employee ID. Please try again.",
                }), 409

    return jsonify({
        "success": True,
        "message": f"User {user.name} ({user.employee_id}) added successfully as {user.role_display_name}!",
        "employee": user.to_dict(include_aggregates=True),
    }), 201


@admin_bp.route("/employees/<int:user_id>", methods=["PUT", "POST"])
@admin_required
def edit_employee(user_id: int):
    current_user = g.current_user
    if current_user.role == "external_admin":
        return jsonify({
            "success": False,
            "message": "External administrators do not have permission to edit employees.",
        }), 403

    user = db.session.get(User, user_id)
    if not user:
        return jsonify({"success": False, "message": "Employee not found."}), 404

    scoped_ids = get_scoped_employee_ids(current_user)
    if current_user.role == "admin" and user.id not in scoped_ids:
        return jsonify({
            "success": False,
            "message": "You are not authorized to edit this employee.",
        }), 403

    data = request.get_json(silent=True)
    if data is None:
        data = request.form

    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    requested_role = (data.get("role") or user.role).strip()
    company = (data.get("company") or "").strip()
    designation = (data.get("designation") or "").strip()
    phone = (data.get("phone") or "").strip()
    joining_date_value = (data.get("joining_date") or "").strip()
    password = data.get("password") or ""
    raw_active = data.get("is_active")
    is_active = raw_active is True or raw_active == "on" or str(raw_active).lower() == "true"

    if hasattr(data, "getlist"):
        raw_manager_ids = data.getlist("reporting_managers")
    else:
        raw_manager_ids = data.get("reporting_managers") or []
    manager_ids = _validate_manager_ids(raw_manager_ids, exclude_user_id=user.id)

    try:
        joining_date = (
            datetime.strptime(joining_date_value, "%Y-%m-%d").date() if joining_date_value else None
        )
    except ValueError:
        return jsonify({"success": False, "message": "Enter a valid joining date."}), 400

    if current_user.role == "admin":
        role = "employee"
        if current_user.id not in manager_ids:
            manager_ids.append(current_user.id)
    else:
        if user.id == current_user.id:
            role = "super_admin"
            is_active = True
        elif requested_role in {"super_admin", "admin", "external_admin", "employee"}:
            role = requested_role
        else:
            role = user.role

    if not name or not email:
        return jsonify({"success": False, "message": "Name and Email are required fields."}), 400

    if password and not current_app.config.get("TESTING", False) and len(password) < 6:
        return jsonify({
            "success": False,
            "message": "New password must be at least 6 characters long.",
        }), 400

    email_conflict = User.query.filter(User.email == email, User.id != user.id).first()
    if email_conflict:
        return jsonify({
            "success": False,
            "message": f"The email '{email}' is already in use by another account.",
        }), 400

    user.name = name
    user.email = email
    user.role = role
    user.company = company or None
    user.designation = designation or None
    user.phone = phone or None
    user.joining_date = joining_date
    user.reporting_manager_ids = manager_ids if role == "employee" else []
    user.is_active = is_active
    if password:
        user.set_password(password)

    db.session.commit()
    return jsonify({
        "success": True,
        "message": f"Details for {user.name} updated successfully.",
        "employee": user.to_dict(include_aggregates=True),
    })


@admin_bp.route("/employees/<int:user_id>/attendance", methods=["GET"])
@admin_required
def employee_attendance_calendar(user_id: int):
    current_user = g.current_user
    scoped_ids = get_scoped_employee_ids(current_user)
    if current_user.role != "super_admin" and user_id not in scoped_ids:
        return jsonify({"error": "Unauthorized"}), 403

    employee = db.session.get(User, user_id)
    if not employee:
        return jsonify({"error": "Employee not found."}), 404

    mark_missed_shifts(employee)

    records = Attendance.query.filter_by(user_id=user_id).order_by(Attendance.punch_in.asc()).all()
    return jsonify({
        "employee": employee.name,
        "joining_date": employee.joining_date.strftime("%Y-%m-%d") if employee.joining_date else None,
        "records": [
            {
                "date": record.date.isoformat(),
                "shift": record.shift,
                "punch_in": record.punch_in.strftime("%Y-%m-%d %H:%M:%S") if record.punch_in else None,
                "punch_out": record.punch_out.strftime("%Y-%m-%d %H:%M:%S") if record.punch_out else None,
                "hours": record.formatted_working_hours,
                "status": record.status,
            }
            for record in records
        ],
    })


@admin_bp.route("/employees/<int:user_id>/attendance/export", methods=["GET"])
@admin_required
def export_employee_attendance_month(user_id: int):
    current_user = g.current_user
    scoped_ids = get_scoped_employee_ids(current_user)
    if current_user.role != "super_admin" and user_id not in scoped_ids:
        return jsonify({"success": False, "message": "Unauthorized."}), 403

    employee = db.session.get(User, user_id)
    if not employee:
        return jsonify({"success": False, "message": "Employee not found."}), 404

    try:
        year = int(request.args.get("year", date.today().year))
        month = int(request.args.get("month", date.today().month))
        year, month = parse_valid_year_month(year, month)
        start_date = date(year, month, 1)
        end_date = date(year, month, monthrange(year, month)[1])
    except (TypeError, ValueError):
        return jsonify({"success": False, "message": "Invalid calendar month."}), 400

    records = (
        Attendance.query.filter(
            Attendance.user_id == user_id,
            Attendance.date >= start_date,
            Attendance.date <= end_date,
        )
        .order_by(Attendance.date.asc(), Attendance.punch_in.asc())
        .all()
    )
    holidays = Holiday.query.filter(
        Holiday.holiday_date >= start_date,
        Holiday.holiday_date <= end_date,
    ).all()
    holiday_map = {h.holiday_date: h.event for h in holidays}
    csv_data = build_employee_month_csv(employee.name, records, holiday_map, year, month)

    return Response(
        csv_data,
        mimetype="text/csv",
        headers={
            "Content-Disposition": (
                f"attachment; filename=attendance_{employee.employee_id}_{year}_{month:02d}.csv"
            )
        },
    )


@admin_bp.route("/attendance", methods=["GET"])
@admin_required
def attendance():
    current_user = g.current_user
    scoped_ids = get_scoped_employee_ids(current_user)

    if current_user.role == "super_admin":
        active_emps = User.query.filter_by(role="employee", is_active=True).all()
        mark_missed_shifts_for_users(active_emps)
    elif scoped_ids:
        active_emps = User.query.filter(User.id.in_(scoped_ids), User.is_active.is_(True)).all()
        mark_missed_shifts_for_users(active_emps)

    base_query = Attendance.query.options(joinedload(Attendance.user))
    filtered_query, filters = _apply_attendance_filters(base_query, current_user, scoped_ids)
    records = filtered_query.order_by(Attendance.date.desc(), Attendance.punch_in.desc()).all()
    shifts = Shift.available()

    if current_user.role == "super_admin":
        companies = [
            company
            for (company,) in db.session.query(User.company)
            .filter(User.company.isnot(None))
            .distinct()
            .order_by(User.company.asc())
            .all()
            if company
        ]
        employees = User.query.filter(User.role == "employee").order_by(User.name.asc()).all()
    elif scoped_ids:
        companies = [
            company
            for (company,) in db.session.query(User.company)
            .filter(User.id.in_(scoped_ids), User.company.isnot(None))
            .distinct()
            .order_by(User.company.asc())
            .all()
            if company
        ]
        employees = User.query.filter(User.id.in_(scoped_ids)).order_by(User.name.asc()).all()
    else:
        companies = []
        employees = []

    total_records = len(records)
    total_hours = sum(r.working_hours or 0.0 for r in records)
    avg_hours = round(total_hours / total_records, 2) if total_records > 0 else 0.0
    comp_offs_count = len({(r.user_id, r.date) for r in records if r.is_comp_off})
    holiday_data = [h.to_dict() for h in Holiday.query.order_by(Holiday.holiday_date.asc()).all()]

    return jsonify({
        "records": [r.to_dict(include_company=True) for r in records],
        "employees": [{"id": e.id, "employee_id": e.employee_id, "name": e.name} for e in employees],
        "companies": companies,
        "shifts": [s.to_dict() for s in shifts],
        "holiday_data": holiday_data,
        "filters": filters,
        "summary": {
            "total_records": total_records,
            "total_hours": round(total_hours, 2),
            "avg_hours": avg_hours,
            "comp_offs_count": comp_offs_count,
        },
    })


@admin_bp.route("/attendance/export", methods=["GET"])
@admin_required
def export_attendance_csv():
    current_user = g.current_user
    scoped_ids = get_scoped_employee_ids(current_user)

    start_date_str = request.args.get("start_date", "").strip()
    end_date_str = request.args.get("end_date", "").strip()
    try:
        start_date = datetime.strptime(start_date_str, "%Y-%m-%d").date()
        end_date = datetime.strptime(end_date_str, "%Y-%m-%d").date()
    except ValueError:
        return jsonify({
            "success": False,
            "message": "Choose both From and To dates before exporting attendance.",
        }), 400

    if start_date > end_date:
        return jsonify({"success": False, "message": "From date cannot be later than To date."}), 400

    base_query = Attendance.query.options(joinedload(Attendance.user))
    filtered_query, _ = _apply_attendance_filters(base_query, current_user, scoped_ids)
    records = filtered_query.order_by(Attendance.date.desc(), Attendance.punch_in.desc()).all()

    holidays = Holiday.query.filter(
        Holiday.holiday_date >= start_date,
        Holiday.holiday_date <= end_date,
    ).all()
    holiday_map = {h.holiday_date: h.event for h in holidays}
    csv_data = build_master_attendance_csv(records, holiday_map)
    filename = f"attendance_export_{date.today().strftime('%Y%m%d')}.csv"

    return Response(
        csv_data,
        mimetype="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@admin_bp.route("/holidays", methods=["GET", "POST"])
@admin_required
def holidays():
    if request.method == "GET":
        items = Holiday.query.order_by(Holiday.holiday_date.asc()).all()
        return jsonify({"holidays": [h.to_dict() for h in items]})

    if not g.current_user.is_super_admin:
        return jsonify({"success": False, "message": "Super Admin privileges required."}), 403

    data = request.get_json(silent=True)
    if data is None:
        data = request.form

    date_value = (data.get("holiday_date") or "").strip()
    event = (data.get("event") or "").strip()
    try:
        holiday_date = datetime.strptime(date_value, "%Y-%m-%d").date()
    except ValueError:
        return jsonify({"success": False, "message": "Enter a valid holiday date."}), 400
    if not event:
        return jsonify({"success": False, "message": "Holiday event is required."}), 400
    if Holiday.query.filter_by(holiday_date=holiday_date).first():
        return jsonify({"success": False, "message": "A holiday already exists for that date."}), 409

    holiday = Holiday(holiday_date=holiday_date, event=event)
    db.session.add(holiday)
    Attendance.query.filter(
        Attendance.date == holiday_date,
        Attendance.status == "Absent",
        Attendance.notes == "Automatically marked absent after shift end",
    ).delete(synchronize_session=False)
    db.session.commit()
    return jsonify({
        "success": True,
        "message": "Holiday added successfully.",
        "holiday": holiday.to_dict(),
    }), 201


@admin_bp.route("/holidays/<int:holiday_id>", methods=["PUT", "POST"])
@super_admin_required
def edit_holiday(holiday_id: int):
    holiday = db.session.get(Holiday, holiday_id)
    if not holiday:
        return jsonify({"success": False, "message": "Holiday not found."}), 404

    data = request.get_json(silent=True)
    if data is None:
        data = request.form

    try:
        new_date = datetime.strptime((data.get("holiday_date") or "").strip(), "%Y-%m-%d").date()
    except ValueError:
        return jsonify({"success": False, "message": "Invalid holiday date."}), 400
    event = (data.get("event") or "").strip()
    if not event:
        return jsonify({"success": False, "message": "Holiday event is required."}), 400

    conflict = Holiday.query.filter(Holiday.holiday_date == new_date, Holiday.id != holiday_id).first()
    if conflict:
        return jsonify({"success": False, "message": "Another holiday already exists on that date."}), 409

    holiday.holiday_date = new_date
    holiday.event = event
    Attendance.query.filter(
        Attendance.date == new_date,
        Attendance.status == "Absent",
        Attendance.notes == "Automatically marked absent after shift end",
    ).delete(synchronize_session=False)
    db.session.commit()
    return jsonify({"success": True, "message": "Holiday updated.", "holiday": holiday.to_dict()})


@admin_bp.route("/holidays/<int:holiday_id>", methods=["DELETE"])
@super_admin_required
def delete_holiday(holiday_id: int):
    holiday = db.session.get(Holiday, holiday_id)
    if not holiday:
        return jsonify({"success": False, "message": "Holiday not found."}), 404
    db.session.delete(holiday)
    db.session.commit()
    return jsonify({"success": True, "message": "Holiday deleted."})


@admin_bp.route("/employees/<int:user_id>/worklog", methods=["GET"])
@admin_required
def employee_worklog(user_id: int):
    current_user = g.current_user
    scoped_ids = get_scoped_employee_ids(current_user)
    if current_user.role != "super_admin" and user_id not in scoped_ids:
        return jsonify({
            "success": False,
            "message": "You are not authorized to view this employee's tasksheet.",
        }), 403

    employee = db.session.get(User, user_id)
    if not employee:
        return jsonify({"success": False, "message": "Employee not found."}), 404

    if not employee.joining_date:
        return jsonify({
            "success": False,
            "message": f"Joining Date is not configured for {employee.name}.",
        }), 400

    today = date.today()
    mark_missed_shifts(employee)
    try:
        year, month = parse_valid_year_month(
            request.args.get("year", type=int),
            request.args.get("month", type=int),
        )
    except ValueError:
        return jsonify({"success": False, "message": "Invalid calendar month requested."}), 400

    joining_date = employee.joining_date
    selected_month = date(year, month, 1)
    rows = get_month_rows(user_id=user_id, user=employee, year=year, month=month)

    can_go_previous = selected_month > date(joining_date.year, joining_date.month, 1)
    can_go_next = selected_month < date(today.year, today.month, 1)
    prev_month, prev_year = (12, year - 1) if month == 1 else (month - 1, year)
    next_month, next_year = (1, year + 1) if month == 12 else (month + 1, year)

    serialized_rows = [
        {
            "date": r["date"].isoformat(),
            "date_display": r["date"].strftime("%d-%b-%Y"),
            "day": r["day"],
            "attendance": r["attendance"].to_dict() if r["attendance"] else None,
            "worklog": r["worklog"].to_dict() if r["worklog"] else None,
            "is_absent": r["is_absent"],
        }
        for r in rows
    ]

    return jsonify({
        "user": employee.to_dict(),
        "is_readonly": True,
        "rows": serialized_rows,
        "selected_year": year,
        "selected_month": month,
        "selected_month_label": selected_month.strftime("%B %Y"),
        "can_go_previous": can_go_previous,
        "can_go_next": can_go_next,
        "prev_month": prev_month,
        "prev_year": prev_year,
        "next_month": next_month,
        "next_year": next_year,
    })


@admin_bp.route("/employees/<int:user_id>/worklog/export", methods=["GET"])
@admin_required
def export_employee_work_excel(user_id: int):
    current_user = g.current_user
    scoped_ids = get_scoped_employee_ids(current_user)
    if current_user.role != "super_admin" and user_id not in scoped_ids:
        return jsonify({
            "success": False,
            "message": "You are not authorized to export this employee's tasksheet.",
        }), 403

    employee = db.session.get(User, user_id)
    if not employee:
        return jsonify({"success": False, "message": "Employee not found."}), 404

    if not employee.joining_date:
        return jsonify({
            "success": False,
            "message": f"Joining Date is not configured for {employee.name}.",
        }), 400

    try:
        year, month = parse_valid_year_month(
            request.args.get("year", type=int),
            request.args.get("month", type=int),
        )
    except ValueError:
        return jsonify({"success": False, "message": "Invalid calendar month requested."}), 400

    mark_missed_shifts(employee)
    rows = get_month_rows(user_id=user_id, user=employee, year=year, month=month)
    output = build_worklog_workbook(employee.name, rows, year, month)
    filename = f"{employee.employee_id}_Tasksheet_{datetime(year, month, 1).strftime('%b_%Y')}.xlsx"
    return send_file(
        output,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        as_attachment=True,
        download_name=filename,
    )
