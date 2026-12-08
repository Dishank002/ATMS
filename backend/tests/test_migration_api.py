import csv
import io
import unittest
from datetime import date, datetime, time, timedelta
from unittest.mock import patch

import numpy as np
import openpyxl

from app import create_app
from app.models import Attendance, Holiday, RegularizationRequest, Shift, User, WorkLog, db
from app.services.attendance_service import mark_missed_shifts, mark_missed_shifts_for_users
from app.services.face_service import encode_embedding


class MigrationApiTestCase(unittest.TestCase):
    def setUp(self):
        self.app = create_app("testing")
        self.client = self.app.test_client()

        with self.app.app_context():
            db.create_all()
            if not Shift.query.first():
                db.session.add_all([
                    Shift(shift_name="A", start_time=time(6, 30), end_time=time(15, 10)),
                    Shift(shift_name="B", start_time=time(15, 10), end_time=time(23, 50)),
                    Shift(shift_name="C", start_time=time(23, 50), end_time=time(6, 30)),
                ])

            admin = User(
                employee_id="ADM999",
                name="Root Administrator",
                email="admin@test.com",
                role="super_admin",
                company="Executive Tech",
                is_active=True,
            )
            admin.set_password("adminpass")
            db.session.add(admin)

            emp = User(
                employee_id="EMP999",
                name="John Tester",
                email="john@test.com",
                role="employee",
                company="Mahindra Systems",
                designation="Automation Engineer",
                joining_date=date(2026, 9, 1),
                is_active=True,
            )
            emp.set_password("emppass")
            db.session.add(emp)
            db.session.commit()

    def tearDown(self):
        with self.app.app_context():
            db.session.remove()
            db.drop_all()

    def _login(self, identifier: str, password: str):
        return self.client.post("/api/auth/login", json={"identifier": identifier, "password": password})

    def test_health_and_production_secret_guard(self):
        res = self.client.get("/api/health")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.get_json()["status"], "ok")

        from app.config import DEFAULT_SECRET_KEY, ProductionConfig
        orig = ProductionConfig.SECRET_KEY
        ProductionConfig.SECRET_KEY = DEFAULT_SECRET_KEY
        try:
            with self.assertRaises(RuntimeError):
                create_app("production")
        finally:
            ProductionConfig.SECRET_KEY = orig

    def test_case_insensitive_employee_id_login_and_me_endpoint(self):
        res = self._login("emp999", "emppass")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertTrue(data["success"])
        self.assertEqual(data["user"]["employee_id"], "EMP999")

        me_res = self.client.get("/api/auth/me")
        self.assertEqual(me_res.status_code, 200)
        self.assertTrue(me_res.get_json()["authenticated"])

        out_res = self.client.post("/api/auth/logout")
        self.assertEqual(out_res.status_code, 200)
        self.assertFalse(self.client.get("/api/auth/me").get_json()["authenticated"])

    def test_csrf_and_expired_session_401_separation(self):
        self.app.config["WTF_CSRF_ENABLED"] = True

        # Protected API without session returns 401 (not 400 CSRF)
        unauth_res = self.client.post("/api/employee/punch-in", json={"shift": "Shift A"})
        self.assertEqual(unauth_res.status_code, 401)

        # Login without CSRF returns 400
        bad_login = self.client.post("/api/auth/login", json={"identifier": "EMP999", "password": "emppass"})
        self.assertEqual(bad_login.status_code, 400)

        # Login with CSRF succeeds
        token = self.client.get("/api/auth/csrf").get_json()["csrf_token"]
        ok_login = self.client.post(
            "/api/auth/login",
            json={"identifier": "EMP999", "password": "emppass"},
            headers={"X-CSRFToken": token},
        )
        self.assertEqual(ok_login.status_code, 200)

    def test_server_side_face_nonce_prevents_cookie_replay(self):
        with self.app.app_context():
            emp = User.query.filter_by(employee_id="EMP999").first()
            emp.face_registered = True
            emp.face_encoding = encode_embedding(np.ones(4, dtype=np.float32))
            db.session.commit()

        self._login("EMP999", "emppass")

        # Punch in without face verification fails
        res = self.client.post("/api/employee/punch-in", json={"shift": "Shift A"})
        self.assertEqual(res.status_code, 403)

        fake_face = type("FakeFace", (), {"embedding": np.ones(4, dtype=np.float32)})()
        fake_app = type("FakeFaceApp", (), {"get": lambda self, frame: [fake_face]})()
        with patch("app.api.employee.decode_base64_image", return_value=np.zeros((10, 10, 3), dtype=np.uint8)), \
             patch("app.api.employee.check_liveness", return_value=True), \
             patch("app.api.employee.get_face_app", return_value=fake_app):
            verify_res = self.client.post("/api/employee/face/verify", json={"image": "data:image/jpeg;base64,AAAA"})
            self.assertEqual(verify_res.status_code, 200)
            nonce = verify_res.get_json()["face_verification_token"]

        # First punch-in succeeds with nonce
        punch_res = self.client.post(
            "/api/employee/punch-in",
            json={"shift": "Shift A", "face_verification_token": nonce},
        )
        self.assertEqual(punch_res.status_code, 200)

        # Replaying the exact same nonce for punch-out is rejected
        replay_res = self.client.post(
            "/api/employee/punch-out",
            json={"face_verification_token": nonce},
        )
        self.assertEqual(replay_res.status_code, 403)

    def test_punch_in_out_and_sunday_comp_off(self):
        self._login("EMP999", "emppass")
        res_in = self.client.post("/api/employee/punch-in", json={"shift": "Shift A"})
        self.assertEqual(res_in.status_code, 200)
        res_out = self.client.post("/api/employee/punch-out", json={})
        self.assertEqual(res_out.status_code, 200)

        with self.app.app_context():
            emp = User.query.filter_by(employee_id="EMP999").first()
            past_sunday = date(2026, 9, 20)
            self.assertEqual(past_sunday.weekday(), 6)
            att = Attendance(
                user_id=emp.id,
                employee_id=emp.employee_id,
                employee_name=emp.name,
                date=past_sunday,
                shift="Shift A",
                punch_in=datetime.combine(past_sunday, time(7, 0)),
                punch_out=datetime.combine(past_sunday, time(15, 10)),
            )
            att.calculate_working_hours()
            db.session.add(att)
            db.session.commit()
            self.assertTrue(att.is_comp_off)
            self.assertEqual(emp.total_comp_offs, 1)

    def test_open_punch_on_sunday_is_closed_after_shift_end(self):
        with self.app.app_context():
            emp = User.query.filter_by(employee_id="EMP999").first()
            past_sunday = date(2026, 9, 20)
            att = Attendance(
                user_id=emp.id,
                employee_id=emp.employee_id,
                employee_name=emp.name,
                date=past_sunday,
                shift="Shift A",
                punch_in=datetime.combine(past_sunday, time(7, 0)),
                status="Punch In",
            )
            db.session.add(att)
            db.session.commit()

            mark_missed_shifts_for_users([emp], datetime(2026, 9, 21, 10, 0))
            db.session.refresh(att)
            self.assertEqual(att.status, "Absent")
            self.assertEqual(att.working_hours, 0.0)

    def test_overnight_shift_c_not_closed_early(self):
        with self.app.app_context():
            emp = User.query.filter_by(employee_id="EMP999").first()
            emp.joining_date = date(2026, 9, 16)
            att = Attendance(
                user_id=emp.id,
                employee_id=emp.employee_id,
                employee_name=emp.name,
                date=date(2026, 9, 16),
                shift="Shift C",
                punch_in=datetime(2026, 9, 16, 23, 55),
                status="Punch In",
            )
            db.session.add(att)
            db.session.commit()

            mark_missed_shifts(emp, datetime(2026, 9, 17, 1, 0))
            db.session.refresh(att)
            self.assertEqual(att.status, "Punch In")

            mark_missed_shifts(emp, datetime(2026, 9, 17, 8, 0))
            db.session.refresh(att)
            self.assertEqual(att.status, "Absent")

    def test_worklog_validation_and_excel_export(self):
        with self.app.app_context():
            emp = User.query.filter_by(employee_id="EMP999").first()
            emp.joining_date = None
            db.session.commit()

        self._login("EMP999", "emppass")
        res = self.client.get("/api/employee/my-work")
        self.assertEqual(res.status_code, 200)

        # Invalid work_location / shift rejected with 400
        bad_save = self.client.post(
            "/api/employee/my-work/save",
            json={"rows": [{"date": date.today().isoformat(), "work_location": "Mars"}]},
        )
        self.assertEqual(bad_save.status_code, 400)

        ok_save = self.client.post(
            "/api/employee/my-work/save",
            json={
                "rows": [{
                    "date": date.today().isoformat(),
                    "shift": "A",
                    "activity_category": "Development",
                    "activity_description": "Migrated to React",
                    "ticket_number": "INC-101",
                    "work_location": "Office",
                    "remarks": "Done",
                }]
            },
        )
        self.assertEqual(ok_save.status_code, 200)

        excel_res = self.client.get("/api/employee/my-work/export-excel")
        self.assertEqual(excel_res.status_code, 200)
        wb = openpyxl.load_workbook(io.BytesIO(excel_res.data))
        header = wb.active.cell(row=2, column=1)
        self.assertEqual(header.fill.start_color.rgb[-6:], "1E293B")
        self.assertEqual(header.font.color.rgb[-6:], "FFFFFF")

    def test_admin_scoping_regularizations_and_csv_filters(self):
        with self.app.app_context():
            m1 = User(employee_id="MGR1", name="Mgr 1", email="m1@test.com", role="admin", is_active=True)
            m1.set_password("pass1")
            m2 = User(employee_id="MGR2", name="Mgr 2", email="m2@test.com", role="admin", is_active=True)
            m2.set_password("pass2")
            db.session.add_all([m1, m2])
            db.session.flush()

            emp = User.query.filter_by(employee_id="EMP999").first()
            emp.reporting_manager_ids = [m1.id, m2.id]
            emp.name = "=CMD('calc')"

            att_regular = Attendance(
                user_id=emp.id,
                employee_id=emp.employee_id,
                employee_name=emp.name,
                date=date(2026, 9, 15),
                shift="Shift A",
                punch_in=datetime(2026, 9, 15, 7, 0),
                punch_out=datetime(2026, 9, 15, 15, 0),
            )
            att_regular.calculate_working_hours()

            att_sunday = Attendance(
                user_id=emp.id,
                employee_id=emp.employee_id,
                employee_name=emp.name,
                date=date(2026, 9, 20),
                shift="Shift A",
                punch_in=datetime(2026, 9, 20, 7, 0),
                punch_out=datetime(2026, 9, 20, 15, 0),
            )
            att_sunday.calculate_working_hours()

            req = RegularizationRequest(
                user_id=emp.id,
                request_date=date(2026, 9, 16),
                punch_in=datetime(2026, 9, 16, 8, 0),
                punch_out=datetime(2026, 9, 16, 16, 0),
                shift="Shift A",
                reason="Missed punch",
                status="Pending",
            )
            db.session.add_all([att_regular, att_sunday, req])
            db.session.commit()
            req_id = req.id

        # Manager 1 approves -> 200; Manager 2 tries -> 409 conflict
        self._login("m1@test.com", "pass1")
        r1 = self.client.post(f"/api/admin/regularizations/{req_id}/review", json={"decision": "approve"})
        self.assertEqual(r1.status_code, 200)
        self.client.post("/api/auth/logout")

        self._login("m2@test.com", "pass2")
        r2 = self.client.post(f"/api/admin/regularizations/{req_id}/review", json={"decision": "reject"})
        self.assertEqual(r2.status_code, 409)

        # CSV export honors comp_off=no and sanitizes formula cells
        csv_res = self.client.get(
            "/api/admin/attendance/export?start_date=2026-09-15&end_date=2026-09-20&comp_off=no"
        )
        self.assertEqual(csv_res.status_code, 200)
        rows = list(csv.reader(csv_res.data.decode("utf-8").splitlines()))
        # Only 2026-09-15 and 2026-09-16 (non-comp-off rows) should appear
        dates_exported = {r[0] for r in rows[1:]}
        self.assertEqual(dates_exported, {"2026-09-15", "2026-09-16"})
        self.assertTrue(rows[1][3].startswith("'=CMD"))

    def test_auto_generated_employee_id_sequence(self):
        self._login("ADM999", "adminpass")

        # 1st auto-generated employee should start at 100001 (ignoring non-numeric ADM999 / EMP999)
        res1 = self.client.post(
            "/api/admin/employees",
            json={
                "name": "Alice One",
                "email": "alice@test.com",
                "password": "secret",
                "role": "employee",
            },
        )
        self.assertEqual(res1.status_code, 201)
        self.assertEqual(res1.get_json()["employee"]["employee_id"], "100001")

        # 2nd auto-generated employee should be 100002
        res2 = self.client.post(
            "/api/admin/employees",
            json={
                "name": "Bob Two",
                "email": "bob@test.com",
                "password": "secret",
                "role": "employee",
            },
        )
        self.assertEqual(res2.status_code, 201)
        self.assertEqual(res2.get_json()["employee"]["employee_id"], "100002")

        # 3rd auto-generated employee (even with blank employee_id) should be 100003
        res3 = self.client.post(
            "/api/admin/employees",
            json={
                "employee_id": "   ",
                "name": "Carol Three",
                "email": "carol@test.com",
                "password": "secret",
                "role": "employee",
            },
        )
        self.assertEqual(res3.status_code, 201)
        self.assertEqual(res3.get_json()["employee"]["employee_id"], "100003")

        # Auto-generated employee can log in with the generated ID
        self.client.post("/api/auth/logout")
        login_res = self._login("100001", "secret")
        self.assertEqual(login_res.status_code, 200)
        self.assertEqual(login_res.get_json()["user"]["employee_id"], "100001")

    def test_worklog_absent_day_flagged_and_save_blocked_for_employee_and_admins(self):
        absent_day = date(2026, 9, 14)  # Monday
        present_day = date(2026, 9, 15)  # Tuesday
        mixed_day = date(2026, 9, 16)  # Wednesday (has both Absent and Punch Out)

        with self.app.app_context():
            emp = User.query.filter_by(employee_id="EMP999").first()
            mgr = User(
                employee_id="MGR999",
                name="Manager One",
                email="mgr999@test.com",
                role="admin",
                is_active=True,
            )
            mgr.set_password("mgrpass")
            db.session.add(mgr)
            db.session.flush()
            emp.reporting_manager_ids = [mgr.id]

            att_absent = Attendance(
                user_id=emp.id,
                employee_id=emp.employee_id,
                employee_name=emp.name,
                date=absent_day,
                shift="Absent",
                working_hours=0.0,
                status="Absent",
            )
            att_present = Attendance(
                user_id=emp.id,
                employee_id=emp.employee_id,
                employee_name=emp.name,
                date=present_day,
                shift="Shift A",
                punch_in=datetime(2026, 9, 15, 7, 0),
                punch_out=datetime(2026, 9, 15, 15, 0),
            )
            att_present.calculate_working_hours()

            att_mixed_absent = Attendance(
                user_id=emp.id,
                employee_id=emp.employee_id,
                employee_name=emp.name,
                date=mixed_day,
                shift="Absent",
                working_hours=0.0,
                status="Absent",
            )
            att_mixed_present = Attendance(
                user_id=emp.id,
                employee_id=emp.employee_id,
                employee_name=emp.name,
                date=mixed_day,
                shift="Shift A",
                punch_in=datetime(2026, 9, 16, 7, 0),
                punch_out=datetime(2026, 9, 16, 15, 0),
            )
            att_mixed_present.calculate_working_hours()

            db.session.add_all([att_absent, att_present, att_mixed_absent, att_mixed_present])
            db.session.commit()
            emp_id = emp.id

        # Employee view flags absent day and blocks saving on it
        self._login("EMP999", "emppass")
        emp_work = self.client.get("/api/employee/my-work?year=2026&month=9")
        self.assertEqual(emp_work.status_code, 200)
        emp_rows = {r["date"]: r for r in emp_work.get_json()["rows"]}
        self.assertTrue(emp_rows[absent_day.isoformat()]["is_absent"])
        self.assertFalse(emp_rows[present_day.isoformat()]["is_absent"])
        self.assertFalse(emp_rows[mixed_day.isoformat()]["is_absent"])

        blocked_save = self.client.post(
            "/api/employee/my-work/save",
            json={
                "rows": [
                    {
                        "date": absent_day.isoformat(),
                        "shift": "A",
                        "activity_category": "Dev",
                        "activity_description": "Should fail",
                        "work_location": "Office",
                    }
                ]
            },
        )
        self.assertEqual(blocked_save.status_code, 400)
        with self.app.app_context():
            self.assertIsNone(WorkLog.query.filter_by(user_id=emp_id, date=absent_day).first())

        ok_save = self.client.post(
            "/api/employee/my-work/save",
            json={
                "rows": [
                    {
                        "date": present_day.isoformat(),
                        "shift": "A",
                        "activity_category": "Dev",
                        "activity_description": "Allowed",
                        "work_location": "Office",
                    }
                ]
            },
        )
        self.assertEqual(ok_save.status_code, 200)
        self.client.post("/api/auth/logout")

        # Admin (Manager) and Super Admin views see the same is_absent flags
        for identifier, password in [("mgr999@test.com", "mgrpass"), ("ADM999", "adminpass")]:
            self._login(identifier, password)
            admin_work = self.client.get(f"/api/admin/employees/{emp_id}/worklog?year=2026&month=9")
            self.assertEqual(admin_work.status_code, 200)
            admin_rows = {r["date"]: r for r in admin_work.get_json()["rows"]}
            self.assertTrue(admin_rows[absent_day.isoformat()]["is_absent"])
            self.assertFalse(admin_rows[present_day.isoformat()]["is_absent"])
            self.assertFalse(admin_rows[mixed_day.isoformat()]["is_absent"])
            self.client.post("/api/auth/logout")


if __name__ == "__main__":
    unittest.main()
