import calendar
from datetime import date, datetime, timedelta
import numpy as np
from flask import Blueprint, current_app, g, jsonify, request, send_file, session
from ..models import Attendance, Holiday, RegularizationRequest, Shift, WorkLog, db
from ..security import face_nonce_registry
from ..services.attendance_service import (
    get_absent_dates,
    get_month_rows,
    mark_missed_shifts,
    parse_valid_year_month,
)
from ..services.export_service import build_worklog_workbook
from ..services.face_service import (
    FaceServiceUnavailableError,
    FaceValidationError,
    check_liveness,
    cosine_similarity,
    decode_base64_image,
    decode_embedding,
    encode_embedding,
    extract_single_face_embedding,
    get_face_app,
)
from .auth import login_required

employee_bp = Blueprint("employee", __name__)

ALLOWED_WORKLOG_SHIFTS = {"", "A", "B", "C", "General"}
ALLOWED_WORKLOG_LOCATIONS = {"", "WFH", "Office"}


def _verify_punch_face_requirement(user, payload: dict) -> tuple[dict, int] | None:
    must_verify = bool(user.face_registered) or current_app.config.get("REQUIRE_FACE_VERIFICATION", True)
    if not must_verify:
        return None

    if not user.face_registered:
        return {
            "success": False,
            "code": "FACE_NOT_REGISTERED",
            "message": "Please register your face before punching in or out.",
        }, 403

    token = payload.get("face_verification_token") or session.pop("_face_verified_nonce", None)
    if not face_nonce_registry.consume(token, user.id):
        return {
            "success": False,
            "code": "FACE_VERIFICATION_REQUIRED",
            "message": "Face verification is required or expired. Please verify your face again.",
        }, 403
    return None


@employee_bp.route("/dashboard", methods=["GET"])
@login_required
def dashboard():
    user = g.current_user
    today = date.today()
    now = datetime.now()
    mark_missed_shifts(user, now)
    shifts = Shift.available()

    today_records = (
        Attendance.query.filter_by(user_id=user.id, date=today)
        .order_by(Attendance.punch_in.asc())
        .all()
    )

    active_record = (
        Attendance.query.filter_by(user_id=user.id)
        .filter(Attendance.punch_out.is_(None), Attendance.status == "Punch In")
        .order_by(Attendance.punch_in.desc())
        .first()
    )
    if active_record and active_record not in today_records:
        today_records.insert(0, active_record)
    latest_record = today_records[-1] if today_records else None

    first_of_month = today.replace(day=1)
    month_records = Attendance.query.filter(
        Attendance.user_id == user.id,
        Attendance.date >= first_of_month,
        Attendance.date <= today,
    ).all()

    distinct_dates = {r.date for r in month_records if r.punch_in is not None}
    days_present = len(distinct_dates)
    total_hours = sum(r.working_hours or 0.0 for r in month_records)
    avg_hours = round(total_hours / days_present, 2) if days_present > 0 else 0.0
    total_absent = len({r.date for r in month_records if r.status == "Absent"})

    today_total_hours = sum(r.working_hours or 0.0 for r in today_records)
    total_minutes = int(round(today_total_hours * 60))
    today_formatted_hours = f"{total_minutes // 60}h {total_minutes % 60:02d}m"

    recent_records = (
        Attendance.query.filter_by(user_id=user.id)
        .order_by(Attendance.date.desc(), Attendance.punch_in.desc())
        .limit(8)
        .all()
    )

    if active_record:
        status_code = "clocked_in"
    elif latest_record and latest_record.status == "Absent":
        status_code = "absent"
    elif today_records:
        status_code = "clocked_out"
    else:
        status_code = "not_punched"

    return jsonify({
        "user": user.to_dict(),
        "today": today.isoformat(),
        "today_display": today.strftime("%b %d, %Y"),
        "is_sunday": today.weekday() == 6,
        "today_record": latest_record.to_dict() if latest_record else None,
        "active_record": active_record.to_dict() if active_record else None,
        "today_records": [r.to_dict() for r in today_records],
        "today_total_hours": round(today_total_hours, 2),
        "today_formatted_hours": today_formatted_hours,
        "status_code": status_code,
        "days_present": days_present,
        "total_hours": round(total_hours, 2),
        "total_absent": total_absent,
        "avg_hours": avg_hours,
        "total_comp_offs": user.total_comp_offs,
        "recommended_shift": Shift.recommended(now.time()),
        "shifts": [s.to_dict() for s in shifts],
        "recent_records": [r.to_dict() for r in recent_records],
    })


@employee_bp.route("/punch-in", methods=["POST"])
@login_required
def punch_in():
    user = g.current_user
    today = date.today()
    now = datetime.now()
    payload = request.get_json(silent=True) or request.form or {}

    active_query = Attendance.query.filter_by(user_id=user.id).filter(
        Attendance.punch_out.is_(None),
        Attendance.status == "Punch In",
    )
    if db.engine.dialect.name != "sqlite":
        active_query = active_query.with_for_update()
    active_record = active_query.order_by(Attendance.punch_in.desc()).first()

    if active_record:
        return jsonify({
            "success": False,
            "message": (
                f"You are already punched in since {active_record.punch_in.strftime('%I:%M:%S %p')}. "
                "Please punch out before starting a new session."
            ),
        }), 400

    face_error = _verify_punch_face_requirement(user, payload)
    if face_error is not None:
        body, status = face_error
        return jsonify(body), status

    selected_shift = Shift.for_name(payload.get("shift"))
    shift = selected_shift.display_name if selected_shift else Shift.recommended(now.time())
    if not shift:
        return jsonify({"success": False, "message": "No shifts are configured."}), 400

    attendance = Attendance(
        user_id=user.id,
        employee_id=user.employee_id,
        employee_name=user.name,
        date=today,
        punch_in=now,
        shift=shift,
        status="Punch In",
    )
    db.session.add(attendance)
    db.session.commit()

    return jsonify({
        "success": True,
        "message": f"Punch In recorded at {now.strftime('%I:%M:%S %p')} for {shift}.",
        "punch_in": now.strftime("%I:%M:%S %p"),
        "shift": shift,
        "record": attendance.to_dict(),
    })


@employee_bp.route("/punch-out", methods=["POST"])
@login_required
def punch_out():
    user = g.current_user
    now = datetime.now()
    payload = request.get_json(silent=True) or request.form or {}

    record_query = Attendance.query.filter_by(user_id=user.id).filter(
        Attendance.punch_out.is_(None),
        Attendance.status == "Punch In",
    )
    if db.engine.dialect.name != "sqlite":
        record_query = record_query.with_for_update()
    record = record_query.order_by(Attendance.punch_in.desc()).first()

    if not record:
        return jsonify({
            "success": False,
            "message": "No active Punch In session found for today. Please punch in first.",
        }), 400

    face_error = _verify_punch_face_requirement(user, payload)
    if face_error is not None:
        body, status = face_error
        return jsonify(body), status

    shift_obj = Shift.for_name(record.shift)
    if shift_obj:
        shift_end = Attendance.compute_shift_end(shift_obj, record.date, record.punch_in)
        if now > shift_end + timedelta(hours=1):
            record.status = "Absent"
            record.working_hours = 0.0
            db.session.commit()
            return jsonify({
                "success": False,
                "status": record.status,
                "message": (
                    f"Punch out Time Expired. You can only Punch Out within 1 hour after the shift end "
                    f"({shift_end.strftime('%I:%M:%S %p')}). Please submit a regularization request."
                ),
            }), 400

    record.punch_out = now
    hours = record.calculate_working_hours()
    db.session.commit()

    comp_off_msg = " You earned 1 Comp Off for completing a Sunday shift!" if record.is_comp_off else ""
    return jsonify({
        "success": True,
        "message": (
            f"Punch Out recorded at {now.strftime('%I:%M:%S %p')}. "
            f"Working duration: {record.formatted_working_hours} ({hours} hrs).{comp_off_msg}"
        ),
        "punch_out": now.strftime("%I:%M:%S %p"),
        "working_hours": hours,
        "formatted_hours": record.formatted_working_hours,
        "is_comp_off": record.is_comp_off,
        "record": record.to_dict(),
    })


@employee_bp.route("/history", methods=["GET"])
@login_required
def history():
    user = g.current_user
    mark_missed_shifts(user)

    start_date_str = request.args.get("start_date", "").strip()
    end_date_str = request.args.get("end_date", "").strip()
    shift_filter = request.args.get("shift", "").strip()

    query = Attendance.query.filter_by(user_id=user.id)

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

    records = query.order_by(Attendance.date.desc(), Attendance.punch_in.desc()).all()
    shifts = Shift.available()
    holidays = Holiday.query.order_by(Holiday.holiday_date.asc()).all()

    total_records = len(records)
    total_hours = sum(r.working_hours or 0.0 for r in records)
    avg_hours = round(total_hours / total_records, 2) if total_records > 0 else 0.0
    comp_offs_earned = len({r.date for r in records if r.is_comp_off})
    total_absent = len({r.date for r in records if r.status == "Absent"})

    return jsonify({
        "records": [r.to_dict() for r in records],
        "summary": {
            "total_records": total_records,
            "total_hours": round(total_hours, 2),
            "total_absent": total_absent,
            "avg_hours": avg_hours,
            "comp_offs_earned": comp_offs_earned,
        },
        "filters": {
            "start_date": start_date_str,
            "end_date": end_date_str,
            "shift": shift_filter,
        },
        "shifts": [s.to_dict() for s in shifts],
        "holidays": [h.to_dict() for h in holidays],
    })


@employee_bp.route("/regularizations", methods=["GET", "POST"])
@login_required
def regularizations():
    user = g.current_user

    if request.method == "POST":
        data = request.get_json(silent=True)
        if data is None:
            data = request.form

        date_value = (data.get("date") or "").strip()
        punch_in_value = (data.get("punch_in") or "").strip()
        punch_out_value = (data.get("punch_out") or "").strip()
        punch_out_date_value = (data.get("punch_out_date") or "").strip() or date_value
        shift = (data.get("shift") or "").strip()
        reason = (data.get("reason") or "").strip()
        other_reason = (data.get("otherReason") or data.get("other_reason") or "").strip()

        if reason == "Other":
            if not other_reason:
                return jsonify({"success": False, "message": "Please enter a reason when selecting Other."}), 400
            reason = other_reason

        if not date_value or not punch_in_value or not punch_out_value or not shift:
            return jsonify({
                "success": False,
                "message": "Punch in date, punch in time, punch out time, and shift are required.",
            }), 400

        try:
            request_date = datetime.strptime(date_value, "%Y-%m-%d").date()
            punch_in = datetime.strptime(f"{date_value} {punch_in_value}", "%Y-%m-%d %H:%M")
            punch_out_date = datetime.strptime(punch_out_date_value, "%Y-%m-%d").date()
            punch_out = datetime.strptime(
                f"{punch_out_date.isoformat()} {punch_out_value}", "%Y-%m-%d %H:%M"
            )
        except ValueError:
            return jsonify({"success": False, "message": "Enter a valid date and punch time."}), 400

        if request_date > date.today() or not reason or not Shift.for_name(shift):
            return jsonify({
                "success": False,
                "message": "Choose a past or current date, shift, and reason.",
            }), 400
        if punch_out <= punch_in:
            return jsonify({"success": False, "message": "Punch out must be later than punch in."}), 400
        if punch_out.date() > date.today():
            return jsonify({"success": False, "message": "Punch out date cannot be in the future."}), 400

        open_record = (
            Attendance.query.filter_by(user_id=user.id, date=request_date)
            .filter(
                Attendance.punch_out.is_(None),
                Attendance.status.in_(["Absent", "Punch In"]),
            )
            .order_by(Attendance.punch_in.asc())
            .first()
        )

        existing_pending = RegularizationRequest.query.filter_by(
            user_id=user.id, request_date=request_date, status="Pending"
        ).first()
        if existing_pending:
            return jsonify({
                "success": False,
                "message": "A regularization request for that date is already pending.",
            }), 409

        regularization_request = RegularizationRequest(
            user_id=user.id,
            attendance_id=open_record.id if open_record else None,
            request_date=request_date,
            punch_in=punch_in,
            punch_out=punch_out,
            shift=shift,
            reason=reason,
        )
        db.session.add(regularization_request)
        db.session.commit()
        return jsonify({
            "success": True,
            "message": "Regularization request submitted for admin approval.",
            "request": regularization_request.to_dict(),
        }), 201

    mark_missed_shifts(user)
    items = (
        RegularizationRequest.query.filter_by(user_id=user.id)
        .order_by(RegularizationRequest.created_at.desc())
        .all()
    )
    absent_dates = [
        record.date.isoformat()
        for record in Attendance.query.filter_by(user_id=user.id, status="Absent").all()
    ]
    return jsonify({
        "requests": [item.to_dict() for item in items],
        "today": date.today().isoformat(),
        "joining_date": user.joining_date.isoformat() if user.joining_date else None,
        "absent_dates": absent_dates,
        "shifts": [s.to_dict() for s in Shift.available()],
    })


@employee_bp.route("/status", methods=["GET"])
@login_required
def api_status():
    user = g.current_user
    today = date.today()
    record = (
        Attendance.query.filter_by(user_id=user.id)
        .filter(Attendance.punch_out.is_(None), Attendance.status == "Punch In")
        .order_by(Attendance.punch_in.desc())
        .first()
    )
    if not record:
        record = (
            Attendance.query.filter_by(user_id=user.id, date=today)
            .order_by(Attendance.punch_in.desc())
            .first()
        )
    if not record:
        return jsonify({"status": "not_punched", "record": None})
    return jsonify({
        "status": "clocked_in" if record.is_active else "clocked_out",
        "record": record.to_dict(),
        "punch_in_iso": record.punch_in.isoformat() if record.punch_in else None,
    })


@employee_bp.route("/face/register", methods=["POST"])
@login_required
def register_face():
    user = g.current_user
    if user.face_registered:
        return jsonify({"success": False, "message": "Face already registered."}), 400

    data = request.get_json(silent=True) or {}
    images = data.get("images")
    if not isinstance(images, list) or len(images) != 3:
        return jsonify({"success": False, "message": "Exactly 3 face samples are required."}), 400

    embeddings = []
    try:
        for image_base64 in images:
            embeddings.append(extract_single_face_embedding(image_base64))
    except FaceValidationError as exc:
        return jsonify({"success": False, "message": str(exc)}), 400
    except FaceServiceUnavailableError as exc:
        current_app.logger.error(f"Face registration engine error: {exc}")
        return jsonify({"success": False, "message": "Face recognition service is currently unavailable."}), 503

    avg_embedding = np.mean(embeddings, axis=0)
    user.face_encoding = encode_embedding(avg_embedding)
    user.face_registered = True
    db.session.commit()
    return jsonify({"success": True, "message": "Face registered successfully."})


@employee_bp.route("/face/verify", methods=["POST"])
@login_required
def verify_face():
    user = g.current_user
    if not user.face_registered or not user.face_encoding:
        return jsonify({"success": False, "message": "Face not registered."}), 400

    data = request.get_json(silent=True) or {}
    image_data = data.get("image")
    if not image_data:
        return jsonify({"success": False, "message": "Image missing."}), 400

    try:
        frame = decode_base64_image(image_data)
        is_real = check_liveness(frame)
    except FaceValidationError as exc:
        return jsonify({"success": False, "message": str(exc)}), 400
    except FaceServiceUnavailableError as exc:
        current_app.logger.error(f"Face liveness service unavailable: {exc}")
        return jsonify({"success": False, "message": "Unable to perform liveness check."}), 503
    except Exception as exc:
        current_app.logger.warning(f"Anti-spoofing error for {user.employee_id}: {exc}")
        return jsonify({"success": False, "message": "Unable to perform liveness check."}), 400

    if not is_real:
        return jsonify({
            "success": False,
            "message": "Liveness check failed. Please use a real face.",
        }), 401

    try:
        faces = get_face_app().get(frame)
    except FaceServiceUnavailableError as exc:
        current_app.logger.error(f"Face verification service unavailable: {exc}")
        return jsonify({"success": False, "message": "Face recognition service is currently unavailable."}), 503

    if len(faces) != 1:
        return jsonify({"success": False, "message": "Exactly one face must be visible."}), 400

    current_embedding = np.asarray(faces[0].embedding, dtype=np.float32)
    try:
        registered_embedding = decode_embedding(user.face_encoding)
    except FaceValidationError as exc:
        return jsonify({"success": False, "message": str(exc)}), 400

    similarity = cosine_similarity(current_embedding, registered_embedding)
    current_app.logger.info(f"Face similarity {user.employee_id}: {similarity:.4f}")

    if similarity >= 0.70:
        nonce = face_nonce_registry.issue(user.id)
        session["_face_verified_nonce"] = nonce
        return jsonify({
            "success": True,
            "similarity": round(float(similarity), 4),
            "face_verification_token": nonce,
        })

    return jsonify({
        "success": False,
        "message": "Face verification failed.",
        "similarity": round(float(similarity), 4),
    }), 401


@employee_bp.route("/my-work", methods=["GET"])
@login_required
def my_work():
    user = g.current_user
    today = date.today()
    mark_missed_shifts(user)
    try:
        year, month = parse_valid_year_month(
            request.args.get("year", type=int),
            request.args.get("month", type=int),
        )
    except ValueError:
        return jsonify({"success": False, "message": "Invalid calendar month requested."}), 400

    joining_date = user.joining_date
    selected_month = date(year, month, 1)
    rows = get_month_rows(user_id=user.id, user=user, year=year, month=month)

    if joining_date:
        can_go_previous = selected_month > date(joining_date.year, joining_date.month, 1)
    else:
        can_go_previous = selected_month > date(today.year - 2, 1, 1)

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
        "user": user.to_dict(),
        "is_readonly": False,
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


@employee_bp.route("/my-work/save", methods=["POST"])
@login_required
def save_worklog():
    user = g.current_user
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not isinstance(data.get("rows"), list):
        return jsonify({"success": False, "message": "Invalid tasksheet payload."}), 400

    today = date.today()
    parsed_rows: list[tuple[date, dict]] = []
    for row in data["rows"]:
        if not isinstance(row, dict) or not row.get("date"):
            return jsonify({"success": False, "message": "Each row must include a valid date."}), 400
        try:
            work_date = datetime.strptime(str(row["date"]), "%Y-%m-%d").date()
        except ValueError:
            return jsonify({"success": False, "message": f"Invalid date format: {row.get('date')}"}), 400
        if work_date > today:
            return jsonify({"success": False, "message": "Cannot save tasksheet entries for future dates."}), 400
        if user.joining_date and work_date < user.joining_date:
            return jsonify({"success": False, "message": "Cannot save entries before joining date."}), 400

        shift_val = str(row.get("shift") or "").strip()
        loc_val = str(row.get("work_location") or "").strip()
        cat_val = str(row.get("activity_category") or "")
        ticket_val = str(row.get("ticket_number") or "")

        if shift_val not in ALLOWED_WORKLOG_SHIFTS or len(shift_val) > 50:
            return jsonify({"success": False, "message": f"Invalid shift value: {shift_val}"}), 400
        if loc_val not in ALLOWED_WORKLOG_LOCATIONS or len(loc_val) > 50:
            return jsonify({"success": False, "message": f"Invalid work location: {loc_val}"}), 400
        if len(cat_val) > 100:
            return jsonify({"success": False, "message": "Activity category cannot exceed 100 characters."}), 400
        if len(ticket_val) > 100:
            return jsonify({"success": False, "message": "Ticket number cannot exceed 100 characters."}), 400

        parsed_rows.append((work_date, {
            "shift": shift_val,
            "activity_category": cat_val,
            "activity_description": str(row.get("activity_description") or ""),
            "ticket_number": ticket_val,
            "work_location": loc_val,
            "remarks": str(row.get("remarks") or ""),
        }))

    if parsed_rows:
        mark_missed_shifts(user)
        dates = [d for d, _ in parsed_rows]
        absent_dates = get_absent_dates(user.id, dates)
        if absent_dates:
            return jsonify({
                "success": False,
                "message": "Cannot save tasksheet entries for absent dates.",
            }), 400

        existing_logs = WorkLog.query.filter(
            WorkLog.user_id == user.id,
            WorkLog.date.in_(dates),
        ).all()
        existing_by_date = {wl.date: wl for wl in existing_logs}

        for work_date, cleaned in parsed_rows:
            worklog = existing_by_date.get(work_date)
            if not worklog:
                worklog = WorkLog(user_id=user.id, date=work_date)
                db.session.add(worklog)
                existing_by_date[work_date] = worklog

            worklog.shift = cleaned["shift"]
            worklog.activity_category = cleaned["activity_category"]
            worklog.activity_description = cleaned["activity_description"]
            worklog.ticket_number = cleaned["ticket_number"]
            worklog.work_location = cleaned["work_location"]
            worklog.remarks = cleaned["remarks"]

        db.session.commit()

    return jsonify({"success": True, "message": "Tasksheet saved successfully."})


@employee_bp.route("/my-work/export-excel", methods=["GET"])
@login_required
def export_work_excel():
    user = g.current_user
    mark_missed_shifts(user)
    try:
        year, month = parse_valid_year_month(
            request.args.get("year", type=int),
            request.args.get("month", type=int),
        )
    except ValueError:
        return jsonify({"success": False, "message": "Invalid calendar month requested."}), 400

    rows = get_month_rows(user_id=user.id, user=user, year=year, month=month)
    output = build_worklog_workbook(user.name, rows, year, month)
    filename = f"Tasksheet_{datetime(year, month, 1).strftime('%b_%Y')}.xlsx"
    return send_file(
        output,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        as_attachment=True,
        download_name=filename,
    )


@employee_bp.route("/calendar-data", methods=["GET"])
@login_required
def get_calendar_data():
    user = g.current_user
    try:
        year, month = parse_valid_year_month(
            request.args.get("year", type=int),
            request.args.get("month", type=int),
        )
    except ValueError:
        return jsonify({"error": "Invalid year or month."}), 400

    start_date = date(year, month, 1)
    _, last_day = calendar.monthrange(year, month)
    end_date = date(year, month, last_day)

    records = (
        Attendance.query.filter(
            Attendance.user_id == user.id,
            Attendance.date >= start_date,
            Attendance.date <= end_date,
        )
        .order_by(Attendance.punch_in.asc())
        .all()
    )

    records_by_date: dict[str, list[Attendance]] = {}
    for rec in records:
        records_by_date.setdefault(rec.date.strftime("%Y-%m-%d"), []).append(rec)

    joining_date = user.joining_date
    holidays = {
        holiday.holiday_date.strftime("%Y-%m-%d"): holiday.event
        for holiday in Holiday.query.filter(
            Holiday.holiday_date >= start_date,
            Holiday.holiday_date <= end_date,
        ).all()
    }

    today = date.today()
    days_data: dict[int, dict] = {}

    for day in range(1, last_day + 1):
        cur_date = date(year, month, day)
        date_str = cur_date.strftime("%Y-%m-%d")
        day_recs = records_by_date.get(date_str, [])
        present_recs = [
            r for r in day_recs if r.punch_in or r.status in ["Present", "Punch In", "Punch Out"]
        ]
        is_sunday = cur_date.weekday() == 6
        is_holiday = date_str in holidays

        status = "Absent"
        color = "absent"
        in_time = "--:--"
        out_time = "--:--"
        hours = "00:00"

        if present_recs:
            first_rec = present_recs[0]
            last_rec = present_recs[-1]
            status = "Present"
            color = "present"
            in_time = first_rec.punch_in.strftime("%I:%M %p") if first_rec.punch_in else "--:--"
            if last_rec.punch_out:
                out_time = last_rec.punch_out.strftime("%I:%M %p")
            elif any(r.is_active for r in present_recs):
                out_time = "On Clock"
            total_hrs = sum(r.working_hours or 0.0 for r in present_recs)
            if total_hrs > 0:
                total_mins = int(round(total_hrs * 60))
                hours = f"{total_mins // 60}h {total_mins % 60:02d}m"
            else:
                hours = last_rec.formatted_working_hours
        elif joining_date and cur_date < joining_date:
            status = "Not Joined Yet"
            color = "future"
        elif is_holiday:
            status = f"Holiday ({holidays[date_str]})"
            color = "holiday"
        elif is_sunday:
            status = "Sunday"
            color = "sunday"
        elif cur_date > today:
            status = "Upcoming"
            color = "future"

        days_data[day] = {
            "date": date_str,
            "status": status,
            "color": color,
            "in_time": in_time,
            "out_time": out_time,
            "hours": hours,
        }

    return jsonify({
        "year": year,
        "month": month,
        "month_name": calendar.month_name[month],
        "days_in_month": last_day,
        "start_weekday": start_date.weekday(),
        "days": days_data,
    })
