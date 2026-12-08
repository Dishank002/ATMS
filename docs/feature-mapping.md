# Feature & File Mapping: Legacy App → React + Python 3.14

## 1. File Mapping (Old → New)

### Backend Files
| Original File | Migrated File(s) | Notes |
| :--- | :--- | :--- |
| `run.py` | `backend/run.py` | Python 3.14 target entry point |
| `app/__init__.py` | `backend/app/__init__.py` | REST API factory + CORS + security headers + `/api/health` |
| `app/config.py` | `backend/app/config.py` | Typed config with `CORS_ORIGINS`, `WTF_CSRF_ENABLED`, `REQUIRE_FACE_VERIFICATION` |
| `app/models.py` | `backend/app/models.py` | Pure ORM models + `utc_now()`; missed-shift logic extracted to service |
| `app/security.py` | `backend/app/security.py` | Added server-side `FaceNonceRegistry`, bounded `LoginRateLimiter`, `validate_csrf_request`, `sanitize_csv_cell` |
| `app/services/face_service.py` | `backend/app/services/face_service.py` | Thread-safe lazy InsightFace/DeepFace + JSON embedding encoding |
| `app/services/export_service.py` | `backend/app/services/export_service.py` | Shared Excel tasksheet + Master/Employee CSV builders |
| *Inline in `models.py` / `employee.py`* | `backend/app/services/attendance_service.py` | `mark_missed_shifts_for_users`, `get_month_rows`, `parse_valid_year_month` |
| `app/routes/auth.py` | `backend/app/api/auth.py` | JSON Auth API + RBAC decorators |
| `app/routes/employee.py` | `backend/app/api/employee.py` | JSON Employee API |
| `app/routes/admin.py` | `backend/app/api/admin.py` | JSON Admin API |
| `schema.sql`, `migrate_db.py`, `seed.py` | `backend/schema.sql`, `backend/migrate_db.py`, `backend/seed.py` | Backward-compatible schema & scripts |
| `tests/test_attendance.py` | `backend/tests/test_migration_api.py` | Automated REST API, security, and bug-fix test suite |

### Frontend Files
| Original File | Migrated React File(s) | Notes |
| :--- | :--- | :--- |
| `app/static/css/style.css` | `frontend/src/styles/style.css` | Visually identical styling + `.super_admin`/`.external_admin` role pill colors |
| `app/templates/base.html` + `main.js` | `frontend/src/components/Layout.jsx`, `FlashBanner.jsx`, `ChangePasswordModal.jsx`, `DataTable.jsx`, `context/AuthContext.jsx` | Navbar, user dropdown, password modal, flash alerts, inactivity timer, React DataTable |
| `app/templates/auth/login.html` | `frontend/src/pages/LoginPage.jsx` | Login form + role redirect |
| `app/templates/employee/dashboard.html` | `frontend/src/pages/EmployeeDashboardPage.jsx`, `components/LiveClock.jsx`, `components/FaceVerificationModal.jsx` | Calendar, live clock/timer, shift actions, webcam face verification |
| `app/templates/employee/history.html` | `frontend/src/pages/EmployeeHistoryPage.jsx`, `components/HolidayCalendarModal.jsx` | History filters, metrics, DataTable, read-only holiday calendar |
| `app/templates/employee/regularization.html` | `frontend/src/pages/EmployeeRegularizationPage.jsx` | Dual date-picker calendars, `Other` reason state, request table |
| `app/templates/employee/register_face.html` | `frontend/src/pages/RegisterFacePage.jsx` | 3-sample webcam capture with retry reset & stream cleanup |
| `app/templates/employee/my_work.html` | `frontend/src/pages/MyWorkPage.jsx` | Shared editable (employee) & read-only (admin) tasksheet |
| `app/templates/admin/dashboard.html` | `frontend/src/pages/AdminDashboardPage.jsx` | Role-scoped dashboard metrics, company card, live feed |
| `app/templates/admin/employees.html` + `admin.js` | `frontend/src/pages/AdminEmployeesPage.jsx`, `components/EmployeeFormModal.jsx`, `components/SearchableMultiSelect.jsx`, `components/EmployeeAttendanceCalendarModal.jsx` | Employee directory, Add/Edit modals, multi-manager select, employee calendar + CSV export |
| `app/templates/admin/attendance.html` | `frontend/src/pages/AdminAttendancePage.jsx`, `components/HolidayCalendarModal.jsx` | Master filters, CSV export modal, editable holiday calendar |
| `app/templates/admin/regularizations.html` | `frontend/src/pages/AdminRegularizationsPage.jsx` | Pending/reviewed queue + inline approve/reject |
| `app/templates/errors/403.html`, `404.html`, `500.html` | `frontend/src/pages/ErrorPage.jsx` | Unified `403`, `404`, `500` views |

---

## 2. Feature Parity Matrix

| Feature | Status | Bug Fixes Applied in Migrated Version |
| :--- | :--- | :--- |
| Email / Employee ID Login & 4-Role RBAC | **100% Parity** | Case-insensitive `employee_id`, preserves password spaces, bounded rate limiter |
| Session & Change Password | **100% Parity** | `401` on expired session, active-user check, inactivity timer gated to authenticated state |
| Employee Punch In / Punch Out | **100% Parity** | Server-side single-use `FaceNonceRegistry` (no cookie replay), DB row lock |
| Face Registration & Liveness Verification | **100% Parity** | JSON embeddings (no `pickle`), Retry button, sample reset on failure, stream cleanup on unmount |
| Automated Missed Shifts & Sunday Comp Off | **100% Parity** | Batch O(1) queries, closes open `Punch In` rows on Sundays/Holidays, Shift C overnight accuracy |
| Employee History & Holiday Calendar | **100% Parity** | React `<DataTable />` eliminates empty-table `colspan` crashes |
| Regularization Submit & Multi-Manager Review | **100% Parity** | Atomic `UPDATE ... WHERE status='Pending'`, `joining_date` null-safe, `Punch Out Date <= today`, UTC `reviewed_at` |
| Tasksheet (`My Work`) & Excel Export | **100% Parity** | Fixes `07:60` minute rounding, `response.ok` error handling, `WorkLog` length/enum validation |
| Admin Dashboard & Employee Directory | **100% Parity** | React `<DataTable />` works across all pages/responsive sizes; flash messages never lost; bulk queries |
| Master Attendance & CSV Exports | **100% Parity** | Honors `q`, `status`, and `comp_off=no` in CSV export; CSV formula injection neutralized |
| Super Admin Holiday CRUD | **100% Parity** | Conflict checking (`409`), inline error feedback, clears auto-absents on edited date |

**Missing Features:** None (0 missing features).
