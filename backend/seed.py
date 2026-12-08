from datetime import date, datetime, timedelta
from app import create_app
from app.models import Attendance, User, db


def seed_database():
    """Populates database with sample super admin, employees, and historical attendance logs."""
    app = create_app()

    with app.app_context():
        db.create_all()

        admin = User.query.filter_by(email="admin@company.com").first()
        if not admin:
            admin = User(
                employee_id="ADM001",
                name="Admin User",
                email="admin@company.com",
                role="super_admin",
                company="Executive Operations",
                designation="Operations Director",
                phone="+1 (555) 010-0001",
                is_active=True,
            )
            admin.set_password("admin123")
            db.session.add(admin)

        default_joining = date.today() - timedelta(days=30)
        sample_employees = [
            {
                "employee_id": "EMP001",
                "name": "Alex Rivera",
                "email": "emp01@company.com",
                "role": "employee",
                "company": "Mahindra Tech",
                "designation": "Senior Full-Stack Developer",
                "phone": "+1 (555) 012-3456",
            },
            {
                "employee_id": "EMP002",
                "name": "Sarah Chen",
                "email": "emp02@company.com",
                "role": "employee",
                "company": "Mahindra Design Studio",
                "designation": "Lead UI/UX Designer",
                "phone": "+1 (555) 012-7890",
            },
            {
                "employee_id": "EMP003",
                "name": "Marcus Brody",
                "email": "emp03@company.com",
                "role": "employee",
                "company": "Global Logistics Corp",
                "designation": "Operations Specialist",
                "phone": "+1 (555) 012-4455",
            },
        ]

        for emp_data in sample_employees:
            if not User.query.filter_by(employee_id=emp_data["employee_id"]).first():
                user = User(
                    employee_id=emp_data["employee_id"],
                    name=emp_data["name"],
                    email=emp_data["email"],
                    role=emp_data["role"],
                    company=emp_data["company"],
                    designation=emp_data["designation"],
                    phone=emp_data["phone"],
                    joining_date=default_joining,
                    is_active=True,
                )
                user.set_password("emp123")
                db.session.add(user)

        db.session.commit()

        today = date.today()
        for emp in User.query.filter_by(role="employee").all():
            for days_back in range(1, 6):
                past_date = today - timedelta(days=days_back)
                if Attendance.query.filter_by(user_id=emp.id, date=past_date).first():
                    continue
                if past_date.weekday() == 6:
                    if emp.employee_id == "EMP001":
                        att = Attendance(
                            user_id=emp.id,
                            employee_id=emp.employee_id,
                            employee_name=emp.name,
                            date=past_date,
                            shift="Shift A",
                            punch_in=datetime.combine(past_date, datetime.min.time()).replace(hour=7),
                            punch_out=datetime.combine(past_date, datetime.min.time()).replace(hour=15, minute=10),
                        )
                        att.calculate_working_hours()
                        db.session.add(att)
                    continue
                if past_date.weekday() == 5:
                    continue

                att = Attendance(
                    user_id=emp.id,
                    employee_id=emp.employee_id,
                    employee_name=emp.name,
                    date=past_date,
                    shift="Shift A",
                    punch_in=datetime.combine(past_date, datetime.min.time()).replace(hour=6, minute=30, second=10),
                    punch_out=datetime.combine(past_date, datetime.min.time()).replace(hour=15, minute=10, second=45),
                )
                att.calculate_working_hours()
                db.session.add(att)

        db.session.commit()
        print("Database seeded successfully!")


if __name__ == "__main__":
    seed_database()
