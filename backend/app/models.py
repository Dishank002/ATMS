from datetime import date, datetime, timedelta, timezone
from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import check_password_hash, generate_password_hash

db = SQLAlchemy()


def utc_now() -> datetime:
    """Return timezone-aware UTC timestamp (Python 3.14 compliant)."""
    return datetime.now(timezone.utc)


class Holiday(db.Model):
    __tablename__ = "holidays"

    id = db.Column(db.Integer, primary_key=True)
    holiday_date = db.Column(db.Date, nullable=False, unique=True, index=True)
    event = db.Column(db.String(150), nullable=False)
    created_at = db.Column(db.DateTime, default=utc_now)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "date": self.holiday_date.isoformat(),
            "event": self.event,
        }


class Shift(db.Model):
    __tablename__ = "shifts"

    shift_name = db.Column(db.String(20), primary_key=True)
    start_time = db.Column(db.Time, nullable=False)
    end_time = db.Column(db.Time, nullable=False)

    @property
    def display_name(self) -> str:
        return self.shift_name if self.shift_name.startswith("Shift ") else f"Shift {self.shift_name}"

    @classmethod
    def available(cls) -> list["Shift"]:
        return cls.query.order_by(cls.shift_name.asc()).all()

    @classmethod
    def names(cls) -> list[str]:
        return [shift.display_name for shift in cls.available()]

    @classmethod
    def for_name(cls, value: str | None) -> "Shift | None":
        name = (value or "").strip()
        short_name = name.removeprefix("Shift ")
        return cls.query.filter(db.func.upper(cls.shift_name) == short_name.upper()).first()

    @classmethod
    def recommended(cls, current_time=None) -> str | None:
        current_time = current_time or datetime.now().time()
        for shift in cls.available():
            if shift.start_time <= shift.end_time:
                in_range = shift.start_time <= current_time < shift.end_time
            else:
                in_range = current_time >= shift.start_time or current_time < shift.end_time
            if in_range:
                return shift.display_name
        return None

    def to_dict(self) -> dict:
        return {
            "shift_name": self.shift_name,
            "display_name": self.display_name,
            "start_time": self.start_time.strftime("%H:%M"),
            "end_time": self.end_time.strftime("%H:%M"),
        }


class User(db.Model):
    """User/Employee account model preserving backward compatibility with attendance_db."""

    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    employee_id = db.Column(db.String(30), unique=True, nullable=False, index=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), nullable=False, default="employee")
    company = db.Column(db.String(100), nullable=True)
    designation = db.Column(db.String(100), nullable=True)
    phone = db.Column(db.String(20), nullable=True)
    joining_date = db.Column(db.Date, nullable=True)
    is_active = db.Column(db.Boolean, default=True, nullable=False)
    reporting_manager_ids = db.Column(db.JSON, nullable=True, default=list)
    face_registered = db.Column(db.Boolean, default=False, nullable=False)
    face_encoding = db.Column(db.LargeBinary, nullable=True)
    created_at = db.Column(db.DateTime, default=utc_now)
    updated_at = db.Column(db.DateTime, default=utc_now, onupdate=utc_now)

    attendances = db.relationship(
        "Attendance",
        backref="user",
        lazy="dynamic",
        cascade="all, delete-orphan",
        order_by="desc(Attendance.date), desc(Attendance.punch_in)",
    )

    def set_password(self, password: str) -> None:
        self.password_hash = generate_password_hash(password)

    def check_password(self, password: str) -> bool:
        return check_password_hash(self.password_hash, password)

    @property
    def reporting_managers(self) -> list["User"]:
        if not self.reporting_manager_ids:
            return []
        return User.query.filter(
            User.id.in_(self.reporting_manager_ids),
            User.is_active.is_(True),
            User.role.in_(["admin", "super_admin"]),
        ).all()

    @property
    def reporting_manager_names(self) -> str:
        managers = self.reporting_managers
        if not managers:
            return "-"
        return ", ".join(manager.name for manager in managers)

    @property
    def is_super_admin(self) -> bool:
        return self.role == "super_admin"

    @property
    def is_manager(self) -> bool:
        return self.role == "admin"

    @property
    def is_external_admin(self) -> bool:
        return self.role == "external_admin"

    @property
    def is_employee(self) -> bool:
        return self.role == "employee"

    @property
    def can_access_admin_portal(self) -> bool:
        return self.role in {"super_admin", "admin", "external_admin"}

    @property
    def is_admin(self) -> bool:
        return self.can_access_admin_portal

    @property
    def role_display_name(self) -> str:
        role_map = {
            "super_admin": "Super Admin",
            "admin": "Admin (Manager)",
            "external_admin": "External Admin",
            "employee": "Employee",
        }
        return role_map.get(self.role, self.role.title())

    @property
    def total_comp_offs(self) -> int:
        comp_off_records = self.attendances.filter_by(is_comp_off=True).all()
        return len({record.date for record in comp_off_records})

    def to_dict(self, include_aggregates: bool = False) -> dict:
        data = {
            "id": self.id,
            "employee_id": self.employee_id,
            "name": self.name,
            "email": self.email,
            "role": self.role,
            "role_display_name": self.role_display_name,
            "company": self.company or "",
            "designation": self.designation or "",
            "phone": self.phone or "",
            "joining_date": self.joining_date.isoformat() if self.joining_date else None,
            "reporting_manager_ids": self.reporting_manager_ids or [],
            "face_registered": bool(self.face_registered),
            "is_active": bool(self.is_active),
            "created_at": self.created_at.strftime("%Y-%m-%d %H:%M") if self.created_at else None,
        }
        if include_aggregates:
            data["reporting_manager_names"] = self.reporting_manager_names
            data["total_comp_offs"] = self.total_comp_offs
        return data

    def __repr__(self) -> str:
        return f"<User {self.employee_id} - {self.name} ({self.role})>"


class Attendance(db.Model):
    """Attendance record model storing punch times and calculated hours."""

    __tablename__ = "attendance"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    employee_id = db.Column(db.String(30), nullable=False, index=True)
    employee_name = db.Column(db.String(100), nullable=False)
    date = db.Column(db.Date, nullable=False, default=date.today, index=True)
    punch_in = db.Column(db.DateTime, nullable=True)
    punch_out = db.Column(db.DateTime, nullable=True)
    working_hours = db.Column(db.Float, nullable=True)
    shift = db.Column(db.String(20), default="Shift A", nullable=False)
    is_comp_off = db.Column(db.Boolean, default=False, nullable=False)
    status = db.Column(db.String(20), default="Punch In", nullable=False)
    notes = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, default=utc_now)
    updated_at = db.Column(db.DateTime, default=utc_now, onupdate=utc_now)

    @staticmethod
    def compute_shift_end(shift_obj: Shift, record_date: date, punch_in: datetime | None = None) -> datetime:
        if shift_obj.start_time > shift_obj.end_time:
            if punch_in is not None and punch_in.time() < shift_obj.end_time:
                return datetime.combine(record_date, shift_obj.end_time)
            return datetime.combine(record_date + timedelta(days=1), shift_obj.end_time)
        return datetime.combine(record_date, shift_obj.end_time)

    def calculate_working_hours(self) -> float:
        if self.punch_in and self.punch_out:
            delta = self.punch_out - self.punch_in
            total_seconds = max(0.0, delta.total_seconds())
            hours = round(total_seconds / 3600.0, 2)
            self.working_hours = hours
            self.status = "Punch Out"

            punch_time = self.punch_in.time()
            is_eligible_sunday = self.punch_in.weekday() == 6 and (
                punch_time.hour > 6 or (punch_time.hour == 6 and punch_time.minute >= 30)
            )
            existing_comp_off = (
                Attendance.query.filter_by(user_id=self.user_id, date=self.date, is_comp_off=True)
                .filter(Attendance.id != self.id)
                .first()
            )
            self.is_comp_off = bool(is_eligible_sunday and existing_comp_off is None)
            return hours
        return 0.0

    @property
    def formatted_working_hours(self) -> str:
        if self.working_hours is not None:
            if self.working_hours == 0:
                return "0:00"
            total_minutes = int(round(self.working_hours * 60))
            return f"{total_minutes // 60}h {total_minutes % 60:02d}m"
        if self.punch_in and not self.punch_out:
            return "In Progress"
        return "-"

    @property
    def is_active(self) -> bool:
        return self.punch_in is not None and self.punch_out is None and self.status == "Punch In"

    @property
    def is_regularized(self) -> bool:
        return bool(self.notes and "Approved regularization request" in self.notes)

    def to_dict(self, include_company: bool = False) -> dict:
        data = {
            "id": self.id,
            "user_id": self.user_id,
            "employee_id": self.employee_id,
            "employee_name": self.employee_name,
            "date": self.date.isoformat() if self.date else None,
            "punch_in": self.punch_in.strftime("%I:%M:%S %p") if self.punch_in else None,
            "punch_out": self.punch_out.strftime("%I:%M:%S %p") if self.punch_out else None,
            "punch_in_display": self.punch_in.strftime("%b %d, %Y %I:%M:%S %p") if self.punch_in else None,
            "punch_out_display": self.punch_out.strftime("%b %d, %Y %I:%M:%S %p") if self.punch_out else None,
            "punch_in_iso": self.punch_in.isoformat() if self.punch_in else None,
            "punch_out_iso": self.punch_out.isoformat() if self.punch_out else None,
            "working_hours": self.working_hours,
            "formatted_hours": self.formatted_working_hours,
            "shift": self.shift,
            "is_comp_off": bool(self.is_comp_off),
            "is_regularized": self.is_regularized,
            "status": self.status,
            "is_active": self.is_active,
            "notes": self.notes,
        }
        if include_company:
            data["company"] = self.user.company if self.user and self.user.company else "-"
        return data

    def __repr__(self) -> str:
        return f"<Attendance {self.employee_id} on {self.date}: In={self.punch_in} Out={self.punch_out}>"


class RegularizationRequest(db.Model):
    __tablename__ = "regularization_requests"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    attendance_id = db.Column(db.Integer, db.ForeignKey("attendance.id", ondelete="SET NULL"), nullable=True, index=True)
    request_date = db.Column(db.Date, nullable=False, index=True)
    punch_in = db.Column(db.DateTime, nullable=True)
    punch_out = db.Column(db.DateTime, nullable=True)
    shift = db.Column(db.String(20), nullable=False, default="Shift A")
    reason = db.Column(db.Text, nullable=False)
    status = db.Column(db.String(20), nullable=False, default="Pending", index=True)
    admin_comment = db.Column(db.Text, nullable=True)
    reviewed_by = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = db.Column(db.DateTime, default=utc_now)
    reviewed_at = db.Column(db.DateTime, nullable=True)

    user = db.relationship("User", foreign_keys=[user_id], backref="regularization_requests")
    attendance = db.relationship("Attendance", backref="regularization_request", uselist=False)
    reviewer = db.relationship("User", foreign_keys=[reviewed_by])

    @property
    def requested_punches(self) -> str:
        punches = []
        if self.punch_in:
            punches.append(f"In {self.punch_in.strftime('%I:%M %p')}")
        if self.punch_out:
            punches.append(f"Out {self.punch_out.strftime('%I:%M %p')}")
        return " / ".join(punches) or "No punch time"

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "user_id": self.user_id,
            "employee_name": self.user.name if self.user else "",
            "employee_id": self.user.employee_id if self.user else "",
            "attendance_id": self.attendance_id,
            "request_date": self.request_date.isoformat(),
            "request_date_display": self.request_date.strftime("%b %d, %Y"),
            "requested_punches": self.requested_punches,
            "shift": self.shift,
            "reason": self.reason,
            "status": self.status,
            "admin_comment": self.admin_comment,
            "reviewer_name": self.reviewer.name if self.reviewer else None,
            "reviewed_at": self.reviewed_at.strftime("%b %d, %Y %I:%M %p") if self.reviewed_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class WorkLog(db.Model):
    __tablename__ = "work_logs"
    __table_args__ = (
        db.Index("ix_work_logs_user_date", "user_id", "date"),
    )

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    date = db.Column(db.Date, nullable=False, index=True)
    shift = db.Column(db.String(50))
    in_time = db.Column(db.Time)
    out_time = db.Column(db.Time)
    activity_category = db.Column(db.String(100))
    activity_description = db.Column(db.Text)
    ticket_number = db.Column(db.String(100))
    hours_spent = db.Column(db.Float)
    work_location = db.Column(db.String(50))
    remarks = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=utc_now)
    user = db.relationship("User", backref="work_logs")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "date": self.date.isoformat(),
            "shift": self.shift or "",
            "activity_category": self.activity_category or "",
            "activity_description": self.activity_description or "",
            "ticket_number": self.ticket_number or "",
            "work_location": self.work_location or "",
            "remarks": self.remarks or "",
        }
