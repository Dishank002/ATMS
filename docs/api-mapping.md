# API Mapping: Legacy Flask Routes → Python 3.14 REST API

All migrated endpoints live under `/api/*`, accept/return `application/json` (except binary CSV/XLSX downloads), use session cookies (`credentials: "include"`), and enforce `X-CSRFToken` on state-changing requests.

## 1. Health & Auth Endpoints

| Legacy Route | Method | New REST Endpoint | Auth Guard | Changes / Improvements |
| :--- | :--- | :--- | :--- | :--- |
| `GET /health` | `GET` | `GET /api/health` (alias `/health`) | Public | Preserved DB `SELECT 1` healthcheck |
| *N/A* | `GET` | `GET /api/auth/csrf` | Public | Issues/returns per-session CSRF token for SPA |
| *N/A* | `GET` | `GET /api/auth/me` | Public | Returns `{authenticated, user, pending_regularizations, csrf_token}` |
| `GET, POST /login` | `POST` | `POST /api/auth/login` | Public | Case-insensitive `employee_id` & `email`, preserves password whitespace, bounded rate limiter |
| `GET /logout` | `POST` | `POST /api/auth/logout` | Public | Changed from `GET` to `POST` to prevent logout CSRF |
| `POST /change-password` | `POST` | `POST /api/auth/change-password` | `@login_required` | Returns JSON status instead of `Referer` redirect |

## 2. Employee Endpoints

| Legacy Route | Method | New REST Endpoint | Auth Guard | Changes / Improvements |
| :--- | :--- | :--- | :--- | :--- |
| `GET /employee/dashboard` | `GET` | `GET /api/employee/dashboard` | `@login_required` | Returns dashboard stats, shifts, active/recent records |
| `POST /employee/punch-in` | `POST` | `POST /api/employee/punch-in` | `@login_required` | Enforces single-use server-side `FaceNonceRegistry` + row lock |
| `POST /employee/punch-out` | `POST` | `POST /api/employee/punch-out` | `@login_required` | Enforces single-use `FaceNonceRegistry` + overnight Shift C expiry |
| `GET /employee/history` | `GET` | `GET /api/employee/history` | `@login_required` | Returns filtered records, summary, shifts, holidays |
| `GET /employee/api/calendar-data` | `GET` | `GET /api/employee/calendar-data` | `@login_required` | Aggregates multi-session days accurately |
| `GET, POST /employee/regularization` | `GET`, `POST` | `GET, POST /api/employee/regularizations` | `@login_required` | Split cleanly into JSON GET list/metadata and JSON POST creation |
| `GET /employee/api/status` | `GET` | `GET /api/employee/status` | `@login_required` | Preserved live active/today record status |
| `GET /employee/register-face` | *SPA* | React `/employee/register-face` | `@login_required` | Page route handled by React Router |
| `POST /employee/api/register-face` | `POST` | `POST /api/employee/face/register` | `@login_required` | Safe JSON float array encoding (no `pickle`) |
| `POST /employee/api/verify-face` | `POST` | `POST /api/employee/face/verify` | `@login_required` | Returns server-issued `face_verification_token` nonce |
| `GET /employee/my-work` | `GET` | `GET /api/employee/my-work` | `@login_required` | Handles `joining_date=None` safely with bounded pagination |
| `POST /employee/my-work/save` | `POST` | `POST /api/employee/my-work/save` | `@login_required` | Validates shift/location enums & max string lengths |
| `GET /employee/my-work/export-excel` | `GET` | `GET /api/employee/my-work/export-excel` | `@login_required` | Shared `export_service.build_worklog_workbook` |

## 3. Admin Endpoints

| Legacy Route | Method | New REST Endpoint | Auth Guard | Changes / Improvements |
| :--- | :--- | :--- | :--- | :--- |
| `GET /admin/dashboard` | `GET` | `GET /api/admin/dashboard` | `@admin_required` | Batch `mark_missed_shifts_for_users` + scoped JSON metrics |
| `GET /admin/employees` | `GET` | `GET /api/admin/employees` | `@admin_required` | Bulk comp-off & manager-name aggregation (eliminates `2N` queries) |
| `POST /admin/employees/add` | `POST` | `POST /api/admin/employees` | `@admin_required` | JSON response (`201`) instead of `302` redirect; validates manager IDs |
| `POST /admin/employees/edit/<id>` | `PUT` / `POST` | `PUT /api/admin/employees/<id>` | `@admin_required` | JSON response (`200`) instead of `302` redirect |
| `GET /admin/employees/<id>/attendance` | `GET` | `GET /api/admin/employees/<id>/attendance` | `@admin_required` | Preserved JSON contract for calendar modal |
| `GET /admin/employees/<id>/attendance/export` | `GET` | `GET /api/admin/employees/<id>/attendance/export` | `@admin_required` | Sanitized CSV formula cells |
| `GET /admin/employees/<id>/worklog` | `GET` | `GET /api/admin/employees/<id>/worklog` | `@admin_required` | Returns read-only tasksheet JSON for `MyWorkPage` |
| `GET /admin/employees/<id>/worklog/export` | `GET` | `GET /api/admin/employees/<id>/worklog/export` | `@admin_required` | Shared Excel generator |
| `GET /admin/attendance` | `GET` | `GET /api/admin/attendance` | `@admin_required` | `joinedload(Attendance.user)` + full filter summary |
| `GET /admin/attendance/export` | `GET` | `GET /api/admin/attendance/export` | `@admin_required` | Now honors `q`, `status`, and `comp_off=no` alongside other filters; CSV sanitized |
| `GET /admin/regularizations` | `GET` | `GET /api/admin/regularizations` | `@admin_required` | `joinedload` on `user` and `reviewer` |
| `POST /admin/regularizations/<id>/review` | `POST` | `POST /api/admin/regularizations/<id>/review` | `@admin_required` | Atomic `UPDATE ... WHERE status='Pending'` + UTC `reviewed_at` |
| *N/A* | `GET` | `GET /api/admin/holidays` | `@admin_required` | Lists holidays JSON |
| `POST /admin/holidays` | `POST` | `POST /api/admin/holidays` | `@super_admin_required` | Returns `201` JSON / `409` on duplicate |
| `POST /admin/holidays/<id>/edit` | `PUT` / `POST` | `PUT /api/admin/holidays/<id>` | `@super_admin_required` | Checks duplicate date (`409`) & clears auto-absents on new date |
| `POST /admin/holidays/<id>/delete` | `DELETE` | `DELETE /api/admin/holidays/<id>` | `@super_admin_required` | REST `DELETE` returning JSON |
