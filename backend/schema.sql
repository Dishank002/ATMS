-- ============================================================================
-- ATTENDANCE MANAGEMENT SYSTEM - MYSQL SCHEMA (BACKWARD COMPATIBLE)
-- ============================================================================

CREATE DATABASE IF NOT EXISTS attendance_db
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

USE attendance_db;

CREATE TABLE IF NOT EXISTS holidays (
    id INT AUTO_INCREMENT PRIMARY KEY,
    holiday_date DATE NOT NULL UNIQUE,
    event VARCHAR(150) NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_holidays_date (holiday_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS shifts (
    shift_name VARCHAR(20) PRIMARY KEY,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO shifts (shift_name, start_time, end_time) VALUES
    ('A', '06:30:00', '15:10:00'),
    ('B', '15:10:00', '23:50:00'),
    ('C', '23:50:00', '06:30:00')
ON DUPLICATE KEY UPDATE
    start_time = VALUES(start_time),
    end_time = VALUES(end_time);

CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    employee_id VARCHAR(30) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(120) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'employee',
    company VARCHAR(100) DEFAULT NULL,
    designation VARCHAR(100) DEFAULT NULL,
    phone VARCHAR(20) DEFAULT NULL,
    joining_date DATE DEFAULT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    reporting_manager_ids JSON DEFAULT NULL,
    face_registered BOOLEAN NOT NULL DEFAULT FALSE,
    face_encoding LONGBLOB DEFAULT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_user_employee_id (employee_id),
    INDEX idx_user_email (email),
    INDEX idx_user_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS attendance (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    employee_id VARCHAR(30) NOT NULL,
    employee_name VARCHAR(100) NOT NULL,
    date DATE NOT NULL,
    shift VARCHAR(20) NOT NULL DEFAULT 'Shift A',
    punch_in DATETIME DEFAULT NULL,
    punch_out DATETIME DEFAULT NULL,
    working_hours FLOAT DEFAULT NULL,
    is_comp_off BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(20) NOT NULL DEFAULT 'Punch In',
    notes TEXT DEFAULT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_attendance_user_id (user_id),
    INDEX idx_attendance_employee_id (employee_id),
    INDEX idx_attendance_date (date),
    INDEX idx_attendance_shift (shift),
    INDEX idx_attendance_is_comp_off (is_comp_off),
    INDEX idx_attendance_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS regularization_requests (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    attendance_id INT DEFAULT NULL,
    request_date DATE NOT NULL,
    punch_in DATETIME DEFAULT NULL,
    punch_out DATETIME DEFAULT NULL,
    shift VARCHAR(20) NOT NULL DEFAULT 'Shift A',
    reason TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'Pending',
    admin_comment TEXT DEFAULT NULL,
    reviewed_by INT DEFAULT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    reviewed_at DATETIME DEFAULT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (attendance_id) REFERENCES attendance(id) ON DELETE SET NULL,
    FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_regularization_user_id (user_id),
    INDEX idx_regularization_date (request_date),
    INDEX idx_regularization_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS work_logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    date DATE NOT NULL,
    shift VARCHAR(50) DEFAULT NULL,
    in_time TIME DEFAULT NULL,
    out_time TIME DEFAULT NULL,
    activity_category VARCHAR(100) DEFAULT NULL,
    activity_description TEXT DEFAULT NULL,
    ticket_number VARCHAR(100) DEFAULT NULL,
    hours_spent FLOAT DEFAULT NULL,
    work_location VARCHAR(50) DEFAULT NULL,
    remarks TEXT DEFAULT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_work_logs_user_id (user_id),
    INDEX idx_work_logs_date (date),
    INDEX ix_work_logs_user_date (user_id, date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
