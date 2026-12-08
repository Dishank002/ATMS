import calendar
from datetime import date, datetime, timedelta
from ..models import Attendance, Holiday, Shift, User, WorkLog, db


def parse_valid_year_month(raw_year: int | None, raw_month: int | None) -> tuple[int, int]:
    """Return validated (year, month) integers or raise ValueError."""
    today = date.today()
    year = today.year if raw_year is None else raw_year
    month = today.month if raw_month is None else raw_month
    if not (1900 <= year <= 2100) or not (1 <= month <= 12):
        raise ValueError("Invalid calendar year or month.")
    return year, month


def mark_missed_shifts_for_users(users: list[User], current_time: datetime | None = None) -> None:
    """
    Batch-evaluate missed shifts with O(1) DB round trips:
    - Creates Absent rows for missed working days (skipping Sundays & Holidays).
    - Closes stale open 'Punch In' records past shift_end + 1h (including Sundays & Holidays).
    """
    if not users:
        return

    current_time = current_time or datetime.now()
    end_date = current_time.date() - timedelta(days=1)

    user_ranges: list[tuple[User, date]] = []
    for user in users:
        start_date = user.joining_date if user.joining_date else current_time.date()
        if start_date <= end_date:
            user_ranges.append((user, start_date))

    if not user_ranges:
        return

    min_start_date = min(start for _, start in user_ranges)
    user_ids = [user.id for user, _ in user_ranges]

    holiday_dates = {
        h.holiday_date
        for h in Holiday.query.filter(
            Holiday.holiday_date >= min_start_date,
            Holiday.holiday_date <= end_date,
        ).all()
    }

    shifts_map: dict[str, Shift] = {}
    for shift in Shift.available():
        shifts_map[shift.shift_name.upper()] = shift
        shifts_map[shift.display_name.upper()] = shift

    existing_records = Attendance.query.filter(
        Attendance.user_id.in_(user_ids),
        Attendance.date >= min_start_date,
        Attendance.date <= end_date,
    ).all()

    records_by_user_date: dict[tuple[int, date], list[Attendance]] = {}
    for rec in existing_records:
        records_by_user_date.setdefault((rec.user_id, rec.date), []).append(rec)

    dirty = False
    for user, start_date in user_ranges:
        shift_date = start_date
        while shift_date <= end_date:
            day_records = records_by_user_date.get((user.id, shift_date), [])
            is_non_working_day = shift_date.weekday() == 6 or shift_date in holiday_dates

            if not day_records:
                if not is_non_working_day:
                    db.session.add(
                        Attendance(
                            user_id=user.id,
                            employee_id=user.employee_id,
                            employee_name=user.name,
                            date=shift_date,
                            punch_in=None,
                            punch_out=None,
                            working_hours=0.0,
                            shift="Absent",
                            status="Absent",
                            notes="Automatically marked absent after shift end",
                        )
                    )
                    dirty = True
            else:
                for record in day_records:
                    if record.status == "Punch In" and record.punch_out is None:
                        shift_key = (record.shift or "").strip().upper()
                        shift_obj = shifts_map.get(shift_key)
                        if shift_obj:
                            shift_end = Attendance.compute_shift_end(
                                shift_obj, record.date, record.punch_in
                            )
                            if current_time <= shift_end + timedelta(hours=1):
                                continue
                        record.status = "Absent"
                        record.working_hours = 0.0
                        dirty = True

            shift_date += timedelta(days=1)

    if dirty:
        db.session.commit()


def mark_missed_shifts(user: User | None, current_time: datetime | None = None) -> None:
    if user:
        mark_missed_shifts_for_users([user], current_time=current_time)


def _pick_day_attendance(day_records: list[Attendance]) -> Attendance | None:
    """Select the representative attendance record for a day, prioritizing non-absent records."""
    if not day_records:
        return None
    present_records = [rec for rec in day_records if rec.status != "Absent"]
    candidates = present_records if present_records else day_records
    return max(candidates, key=lambda rec: (rec.punch_in or datetime.min, rec.id or 0))


def get_absent_dates(user_id: int, dates: list[date]) -> set[date]:
    """Return the subset of `dates` on which the user is marked Absent."""
    if not dates:
        return set()
    records = Attendance.query.filter(
        Attendance.user_id == user_id,
        Attendance.date.in_(dates),
    ).all()
    records_by_date: dict[date, list[Attendance]] = {}
    for rec in records:
        records_by_date.setdefault(rec.date, []).append(rec)

    absent_dates: set[date] = set()
    for target_date, day_records in records_by_date.items():
        representative = _pick_day_attendance(day_records)
        if representative is not None and representative.status == "Absent":
            absent_dates.add(target_date)
    return absent_dates


def get_month_rows(user_id: int, user: User | None, year: int, month: int) -> list[dict]:
    """Fetch combined daily attendance and worklog entries for a user and month."""
    today = date.today()
    joining_date = user.joining_date if user else None
    last_day = calendar.monthrange(year, month)[1]
    start_date = date(year, month, 1)
    if joining_date and joining_date.year == year and joining_date.month == month:
        start_date = joining_date
    end_date = today if (today.year == year and today.month == month) else date(year, month, last_day)

    if start_date > end_date:
        return []

    attendance_records = (
        Attendance.query.filter(
            Attendance.user_id == user_id,
            Attendance.date >= start_date,
            Attendance.date <= end_date,
        )
        .order_by(Attendance.punch_in.desc())
        .all()
    )
    records_by_date: dict[date, list[Attendance]] = {}
    for rec in attendance_records:
        records_by_date.setdefault(rec.date, []).append(rec)

    attendance_by_date: dict[date, Attendance] = {}
    for rec_date, day_records in records_by_date.items():
        picked = _pick_day_attendance(day_records)
        if picked is not None:
            attendance_by_date[rec_date] = picked

    worklog_records = WorkLog.query.filter(
        WorkLog.user_id == user_id,
        WorkLog.date >= start_date,
        WorkLog.date <= end_date,
    ).all()
    worklog_by_date = {wl.date: wl for wl in worklog_records}

    rows: list[dict] = []
    current = start_date
    while current <= end_date:
        att = attendance_by_date.get(current)
        rows.append({
            "date": current,
            "day": current.strftime("%A"),
            "attendance": att,
            "worklog": worklog_by_date.get(current),
            "is_absent": bool(att is not None and att.status == "Absent"),
        })
        current += timedelta(days=1)
    return rows
