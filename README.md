# Attendance Management System

A full-stack web-based attendance and workforce management platform built with **React**, **Python (Flask)**, and **MySQL**. Designed for multi-shift operations, it combines face verification, automated working-hour and compensatory-off calculations, daily timesheet logging, regularization workflows, and role-based administrative reporting.

---

## Key Features

- **Face-Verified Punch-In & Punch-Out:** Captures and verifies employee identity prior to shift check-in and after check-out to prevent proxy attendance.
- **Multi-Shift & Working Hour Tracking:** Supports day and night shift schedules with `DATETIME`-based duration calculations across midnight boundaries.
- **Automated Comp-Off Generation:** Automatically calculates and credits Sunday compensatory offs based on verified attendance logs.
- **Daily Work-Log Timesheets:** Enables employees to log daily tasks and shift activities alongside attendance records.
- **Attendance Regularization:** Structured request and approval workflow for missed punches or shift corrections.
- **Role-Based Access Control (RBAC):** Dedicated dashboards and permissions for **Employees**, **Admins (Managers)**, **Super Admins**, and **External Admins (Vendor HR)**.
- **Excel Report Export:** One-click export of filtered attendance summaries, shift durations, and timesheets to `.xlsx` format for payroll and compliance audits.

---

## Application Screenshots

### Authentication & Face Verification
| Login Portal | Face Verification Punch-In / Out |
| :---: | :---: |
| ![Login Page](docs/images/login-page.png) | ![Face Verification](docs/images/Face-Verification.png) |

### Employee Portal & Timesheets
| Employee Dashboard | Daily Attendance | Work-Log Timesheet |
| :---: | :---: | :---: |
| ![Employee Dashboard](docs/images/Employee-Dashboard.png) | ![Attendance](docs/images/Attendance.png) | ![Timesheet](docs/images/Timesheet.png) |

### Administrative Reporting
| Super Admin Dashboard | Detailed Attendance Logs |
| :---: | :---: |
| ![SuperAdmin Dashboard](docs/images/SuperAdmin-Dashboard.png) | ![Attendance Details](docs/images/Attendance-Details.png) |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React (Vite), HTML5, CSS3, JavaScript (ES6+) |
| **Backend** | Python 3, Flask, Flask-SQLAlchemy, Flask-CORS, Werkzeug |
| **Database** | MySQL (`PyMySQL`) |
| **Reporting & Auth** | Role-Based Session/Token Auth, Face Verification Service, Excel Export (`openpyxl` / `pandas`) |

---

## Project Structure

```text
Attendance-System-React/
├── backend/                     # Flask REST API, models & services
│   ├── app/
│   │   ├── api/                 # Route blueprints (auth, employee, admin)
│   │   ├── services/            # Attendance, face verification & Excel export logic
│   │   ├── config.py            # Environment & app configuration
│   │   ├── models.py            # SQLAlchemy database models
│   │   └── security.py          # Password hashing & role guards
│   ├── tests/                   # API & migration tests
│   ├── run.py                   # Main Flask entry point
│   ├── schema.sql               # MySQL database schema
│   ├── seed.py                  # Initial seed data script
│   └── requirements.txt         # Python dependencies
├── frontend/                    # React (Vite) client application
│   ├── src/
│   │   ├── api/                 # Centralized HTTP client
│   │   ├── components/          # Modals (Face verification, Calendars, DataTable)
│   │   ├── context/             # Authentication & user role state
│   │   └── pages/               # Employee, Admin & Login views
│   ├── package.json             # Node dependencies and scripts
│   └── vite.config.js           # Vite build configuration
├── docs/                        # Documentation & UI screenshots
│   ├── images/                  # Application screenshots
│   ├── api-mapping.md           # REST API endpoint reference
│   ├── feature-mapping.md       # Role & workflow specifications
│   └── migration-report.md      # Architecture & migration notes
├── .gitignore
└── README.md