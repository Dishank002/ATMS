# Migration Report: AttendTrack → React 19 + Python 3.14

## 1. Executive Summary
This report documents the complete, feature-for-feature migration of the original server-rendered Flask (`Jinja2` + vanilla JS + jQuery DataTables) Attendance Management System into a decoupled SPA architecture:
- **Backend (`backend/`)**: Python 3.14-targeted REST JSON API built on Flask 3.1+, SQLAlchemy 2.0+, Flask-CORS, OpenPyXL, InsightFace, and DeepFace.
- **Frontend (`frontend/`)**: React 19 + React Router v7 + Vite SPA preserving the original visual design (`style.css`) while replacing all Jinja templates, inline `<script>` blocks, DOM manipulation, and jQuery DataTables with reusable React components and state hooks.
- **Original Project**: Completely untouched and unmodified.

---

## 2. Step 1 Inventories (Reference System)

### 2.1 Feature Inventory
1. **Authentication & Session Security**: Login via email or employee ID, logout, change password modal, 60-minute sliding session lifetime, 4-role RBAC (`super_admin`, `admin`, `external_admin`, `employee`).
2. **Employee Punch Portal**: Live digital clock, live elapsed shift timer, shift selector (`A`/`B`/`C`), recommended shift calculation, Punch In / Punch Out with webcam face recognition + anti-spoofing liveness check, multiple sessions per day, 1-hour post-shift punch-out grace window, Sunday Comp Off earning rule (punch-in >= 06:30 AM), monthly attendance calendar with hover tooltips, monthly stats, recent activity feed.
3. **Face Registration**: 3-sample webcam capture, InsightFace `buffalo_l` averaged embedding storage.
4. **Attendance History & Holiday Viewer**: Filter by date range and shift, filtered metrics (`Records Found`, `Total Absent`, `Comp Offs Earned`, `Average Shift`), DataTables search/pagination, read-only holiday calendar dialog.
5. **Attendance Regularization**: Employee submission with Punch In/Out date/time calendars, `Other` custom reason toggle, auto-linking open `Absent`/`Punch In` records; Manager / Super Admin review queue with approve/reject & atomic conflict prevention.
6. **Employee Tasksheet (`My Work`) & Excel Export**: Monthly daily rows combining attendance timestamps + `WorkLog` task details, month navigation (`Previous`/`Next`), inline save, styled `.xlsx` download, and Admin read-only tasksheet view + Excel export.
7. **Admin Portal**:
   - Role-scoped Dashboard (workforce counts, pending regularization count, company distribution, live feed).
   - Employee Directory (`Add`/`Edit` modals, multi-manager searchable selector, active/inactive toggle, per-employee attendance calendar modal & monthly CSV export).
   - Master Attendance Records (8-criteria filter toolbar, CSV export dialog, Super Admin Holiday CRUD).
   - Regularization Review Queue.
8. **Automated Missed-Shift Tracking**: Evaluates past non-Sunday, non-holiday missed days and closes expired open `Punch In` records as `Absent`.

### 2.2 API / Route Inventory (Original)
- Root & Health: `GET /`, `GET /health`
- Auth: `GET/POST /login`, `GET /logout`, `POST /change-password`
- Employee: `GET /employee/dashboard`, `POST /employee/punch-in`, `POST /employee/punch-out`, `GET /employee/history`, `GET/POST /employee/regularization`, `GET /employee/api/status`, `GET /employee/register-face`, `POST /employee/api/register-face`, `POST /employee/api/verify-face`, `GET /employee/my-work`, `GET /employee/my-work/export-excel`, `POST /employee/my-work/save`, `GET /employee/api/calendar-data`
- Admin: `GET /admin/dashboard`, `GET /admin/regularizations`, `POST /admin/regularizations/<id>/review`, `GET /admin/employees`, `POST /admin/employees/add`, `POST /admin/employees/edit/<id>`, `GET /admin/employees/<id>/attendance`, `GET /admin/employees/<id>/attendance/export`, `GET /admin/employees/<id>/worklog`, `GET /admin/employees/<id>/worklog/export`, `GET /admin/attendance`, `GET /admin/attendance/export`, `POST /admin/holidays`, `POST /admin/holidays/<id>/edit`, `POST /admin/holidays/<id>/delete`

### 2.3 Page Inventory (Original Templates)
- `base.html`, `auth/login.html`
- `employee/dashboard.html`, `employee/history.html`, `employee/regularization.html`, `employee/register_face.html`, `employee/my_work.html`
- `admin/dashboard.html`, `admin/employees.html`, `admin/attendance.html`, `admin/regularizations.html`
- `errors/403.html`, `errors/404.html`, `errors/500.html`

### 2.4 Database Inventory (Backward-Compatible Schema)
| Table | Purpose | Key Columns / Indexes |
| :--- | :--- | :--- |
| `users` | Accounts & profiles | `id`, `employee_id` (unique), `email` (unique), `role`, `joining_date`, `reporting_manager_ids` (JSON), `face_registered`, `face_encoding` (BLOB), `is_active` |
| `shifts` | Shift definitions | `shift_name` (PK: `A`, `B`, `C`), `start_time`, `end_time` |
| `holidays` | Organization holidays | `id`, `holiday_date` (unique), `event` |
| `attendance` | Punch sessions & absents | `id`, `user_id` (FK -> `users.id`), `date`, `shift`, `punch_in` (nullable), `punch_out`, `working_hours`, `is_comp_off`, `status`, `notes` |
| `regularization_requests` | Punch correction requests | `id`, `user_id` (FK), `attendance_id` (FK), `request_date`, `punch_in`, `punch_out`, `shift`, `status`, `reviewed_by` (FK) |
| `work_logs` | Daily employee tasksheet | `id`, `user_id` (FK), `date`, `shift`, `activity_category`, `activity_description`, `ticket_number`, `work_location`, `remarks`, `ix_work_logs_user_date` |

### 2.5 Dependency Inventory
- **Backend**: Flask 3.1, Flask-SQLAlchemy 3.1, Flask-CORS 6.0, SQLAlchemy 2.0, PyMySQL, cryptography, python-dotenv, Werkzeug, gunicorn, openpyxl, numpy, opencv-python, insightface, deepface, onnxruntime.
- **Frontend (Original → Migrated)**: jQuery 3.7 CDN + DataTables 1.13 CDN + inline vanilla JS → React 19, React Router DOM 7, Vite 6 (zero jQuery / zero CDN runtime JS dependencies).

---

## 3. Pre-Migration Codebase Scan (Issues Found & Fixed Only in Migrated Project)

1. **Security & Concurrency Issues**:
   - **Cookie-replay bypass on face verification**: Original single-use marker lived only inside Flask's client-side signed cookie (`session.pop`), allowing concurrent replay of the same cookie within 120s. **Fixed in new backend** with server-side `FaceNonceRegistry` (`app/security.py`).
   - **Missing atomic locks on `punch_in` & `review_regularization`**: Concurrent requests could create duplicate active sessions or double-review pending requests. **Fixed in new backend** using `with_for_update()` (on MySQL) and an atomic conditional `UPDATE ... WHERE status = 'Pending'` claim.
   - **Unbounded in-memory `LoginRateLimiter`**: Original key map had no max-size eviction or global per-IP cap. **Fixed in new backend** with bounded `OrderedDict` eviction + per-IP limit.
   - **Expired-session `POST` masked as `400 CSRF`**: `before_request` returned `400 CSRF` on unauthenticated protected `POST`s. **Fixed in new backend** to return `401 Authentication required` on protected endpoints when no session exists.
   - **Case-sensitive `employee_id` login & `.strip()` on passwords**: **Fixed in new backend** using `func.upper(User.employee_id)` and preserving password whitespace.
   - **Zero `pickle` & zero `innerHTML`**: Migrated backend uses UTF-8 JSON float arrays for face embeddings; React JSX eliminates `innerHTML` XSS sinks.

2. **Functional Bugs & Missing Validations**:
   - **Sunday/Holiday open `Punch In` rows stuck forever**: `mark_missed_shifts` skipped Sundays/Holidays before checking open `Punch In` rows. **Fixed in `attendance_service.py`**: non-working days skip *creating Absent rows* when empty, but **always** close forgotten open `Punch In` rows past `shift_end + 1h`.
   - **`07:60` minute-rounding bug in `my_work`**: `((hours - int) * 60)|round` produced `07:60`. **Fixed in `MyWorkPage.jsx`** using total rounded minutes.
   - **Unguarded `WorkLog` column lengths & `response.json()`**: Could cause MySQL `DataError 1406` (`500`) or silent JS crashes. **Fixed in `employee.py` (`400` validation)** and `MyWorkPage.jsx`.
   - **Admin CSV export missing `q`, `status`, `comp_off=no` filters**: **Fixed in `api/admin.py` (`_apply_attendance_filters`) & `AdminAttendancePage.jsx`**.
   - **DataTables detached DOM & responsive child-row listener loss + lost flash messages on `fetch()` redirect**: **Fixed** by native React `<DataTable />` and pure JSON responses rendered via `<FlashBanner />`.
   - **Regularization `Punch Out Date` allowing `today + 1` when `Punch In Date == today`**, and `joining_date=None` `← Previous` infinite loop in `my_work`: **Fixed** in `EmployeeRegularizationPage.jsx` and `api/employee.py`.
   - **Timezone mismatch in `reviewed_at` (`datetime.now()` vs UTC `created_at`)**: **Fixed** using `utc_now()`.

3. **Dead Code & Deprecated Libraries**:
   - Removed jQuery `3.7.0` and DataTables `1.13.4` CDN scripts.
   - Kept `WorkLog.in_time`, `out_time`, `hours_spent` columns in DB schema solely for backward compatibility, while documenting them as unused technical debt.

---

## 4. Documented Architectural Differences & Rationale

| Area | Original Implementation | New Implementation | Reason |
| :--- | :--- | :--- | :--- |
| **API & Rendering** | Server-side Jinja2 HTML templates + mixed HTML/JSON routes | Pure REST JSON API (`/api/*`) + React 19 SPA | Decouples UI state from server rendering; eliminates mixed redirect/JSON hacks and lost flash banners |
| **CSRF Token Delivery** | Hidden form inputs + `<meta>` tag | `/api/auth/csrf` + response payloads → `X-CSRFToken` header | Standard SPA session-cookie CSRF pattern |
| **Tables & Modals** | jQuery DataTables + imperative DOM modals | Reusable `<DataTable />` and declarative React modal components | Eliminates empty-table `colspan` crashes, detached event listeners, and `innerHTML` XSS |
| **Python Target** | Python 3.11 | Python 3.14 (`pyproject.toml` `>=3.14,<3.15`, `utc_now()`, `X \| Y` unions, no deprecated stdlib) | Upgraded runtime and dependencies to Python 3.14.5 |
| **Service Layer** | Business logic embedded in `models.py` and route handlers | Dedicated `attendance_service.py`, `export_service.py`, `face_service.py` | Clean separation of concerns and unit testability |

---

## 5. Technical Debt & Remaining Manual Work
1. **Python 3.14 Verification (Completed)**: Converted `backend/.venv` to Python `3.14.5` and verified all `backend/requirements.txt` packages (`Flask`, `Flask-SQLAlchemy`, `flask-cors`, `SQLAlchemy`, `PyMySQL`, `cryptography`, `gunicorn`, `openpyxl`, `numpy`, `opencv-python`, `insightface`, `deepface`, `onnxruntime`) and the backend test suite on Python `3.14.5`.
2. **Frontend `npm install` & Production Build**: Run `npm install && npm run build` inside `frontend/` in a networked environment to install React 19 / React Router v7 / Vite and emit `frontend/dist/`.
3. **Legacy Pickled Face Encodings**: Any existing users whose `users.face_encoding` was saved with `pickle` in the old app must re-register their face once (by clearing `face_registered = 0, face_encoding = NULL`) since `pickle.loads` was intentionally removed for security.
4. **Multi-Worker Gunicorn State**: `FaceNonceRegistry` and `LoginRateLimiter` are in-process; run Gunicorn with `--workers 1 --threads 4` (recommended anyway to avoid duplicating InsightFace/DeepFace model memory) or back them with Redis when scaling horizontally.
