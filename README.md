# Attendance Management System

A full-stack web-based attendance and workforce management platform built with **React**, **Python (Flask)**, and **MySQL**. Designed for multi-shift operations, it combines face verification, automated working-hour and compensatory-off calculations, daily timesheet logging, and role-based administrative reporting.

---

## Key Features

- **Face-Verified Punch-In & Punch-Out:** Captures and verifies employee identity prior to shift check-in and after check-out to prevent proxy attendance.
- **Multi-Shift & Working Hour Tracking:** Supports day and night shift schedules with `DATETIME`-based duration calculations across midnight boundaries.
- **Automated Comp-Off Generation:** Automatically calculates and credits Sunday compensatory offs based on verified attendance logs.
- **Daily Work-Log Timesheets:** Enables employees to log daily tasks and shift activities alongside attendance records.
- **Role-Based Access Control (RBAC):** Dedicated dashboards and permissions for **Employees**, **Admins (Managers)**, **Super Admins**, and **External Admins (Vendor HR)**.
- **Excel Report Export:** One-click export of filtered attendance summaries, shift durations, and timesheets to `.xlsx` format for payroll and compliance audits.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React (Vite), HTML5, CSS3, JavaScript (ES6+) |
| **Backend** | Python 3, Flask, Flask-SQLAlchemy, Flask-CORS, Werkzeug |
| **Database** | MySQL (`PyMySQL`) |
| **Reporting & Auth** | Role-Based Session/Token Auth, Face Verification Module, Excel Export (`openpyxl` / `pandas`) |

---

## Project Structure

```text
Attendance-System-React/
├── Backend/                 # Flask REST API, database models, face verification & Excel export logic
│   ├── app.py               # Main application entry point
│   ├── requirements.txt     # Python dependencies
│   └── .env.example         # Sample backend environment variables
├── Frontend/                # React client application
│   ├── src/                 # Components, pages, role-based views, and API services
│   ├── package.json         # Node dependencies and scripts
│   └── .env.example         # Sample frontend environment variables
├── docs/                    # Screenshots and system architecture diagrams
├── .gitignore
└── README.md