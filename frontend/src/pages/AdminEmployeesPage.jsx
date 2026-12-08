import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import DataTable from "../components/DataTable";
import EmployeeAttendanceCalendarModal from "../components/EmployeeAttendanceCalendarModal";
import EmployeeFormModal from "../components/EmployeeFormModal";

export default function AdminEmployeesPage() {
  const { isSuperAdmin, isExternalAdmin, showFlash } = useAuth();
  const [employees, setEmployees] = useState([]);
  const [availableManagers, setAvailableManagers] = useState([]);
  const [allCompanies, setAllCompanies] = useState([]);
  const [holidays, setHolidays] = useState([]);

  const [filters, setFilters] = useState({ q: "", role_filter: "", company: "", status: "" });
  const [formOpen, setFormOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [calendarData, setCalendarData] = useState(null);
  const [validationToast, setValidationToast] = useState("");

  const loadEmployees = useCallback(
    async (activeFilters) => {
      try {
        const params = new URLSearchParams();
        if (activeFilters.q) params.set("q", activeFilters.q);
        if (activeFilters.role_filter) params.set("role_filter", activeFilters.role_filter);
        if (activeFilters.company) params.set("company", activeFilters.company);
        if (activeFilters.status) params.set("status", activeFilters.status);
        const query = params.toString();
        const data = await apiRequest(`/admin/employees${query ? `?${query}` : ""}`);
        setEmployees(data.employees || []);
        setAvailableManagers(data.available_managers || []);
        setAllCompanies(data.all_companies || []);
        setHolidays(data.holiday_data || []);
      } catch (err) {
        showFlash(err.message || "Failed to load employees.", "danger");
      }
    },
    [showFlash]
  );

  useEffect(() => {
    loadEmployees({ q: "", role_filter: "", company: "", status: "" });
  }, [loadEmployees]);

  const handleOpenCalendar = async (emp) => {
    try {
      const data = await apiRequest(`/admin/employees/${emp.id}/attendance`);
      if (!data.joining_date) {
        setValidationToast(`Joining Date is not configured for ${data.employee}. Please update the employee profile.`);
        setTimeout(() => setValidationToast(""), 4000);
        return;
      }
      setCalendarData({ ...data, userId: emp.id });
    } catch (err) {
      showFlash(err.message || "Failed to load attendance calendar.", "danger");
    }
  };

  const columns = [
    {
      key: "employee",
      label: "Employee",
      render: (emp) => (
        <div className="cell-employee">
          <div className="cell-avatar">{(emp.name?.[0] || "E").toUpperCase()}</div>
          <div>
            <span style={{ fontWeight: 600 }}>{emp.name}</span>
            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>{emp.employee_id}</div>
          </div>
        </div>
      ),
    },
    ...(isSuperAdmin
      ? [
          {
            key: "role",
            label: "Role",
            render: (emp) => <span className={`role-pill ${emp.role}`}>{emp.role_display_name}</span>,
          },
        ]
      : []),
    { key: "email", label: "Email" },
    { key: "company", label: "Company", render: (emp) => <strong>{emp.company || "-"}</strong> },
    { key: "designation", label: "Designation", render: (emp) => emp.designation || "-" },
    {
      key: "reporting_managers",
      label: "Reporting Manager",
      render: (emp) =>
        emp.role === "employee" ? (
          emp.reporting_manager_names && emp.reporting_manager_names !== "-" ? (
            <span>{emp.reporting_manager_names}</span>
          ) : (
            <span className="badge badge-warning" title="No manager assigned - managed by Super Admin">
              Unassigned
            </span>
          )
        ) : (
          <span style={{ color: "var(--text-muted)" }}>-</span>
        ),
    },
    {
      key: "comp_offs",
      label: "Comp Offs",
      render: (emp) =>
        emp.total_comp_offs > 0 ? (
          <span>{emp.total_comp_offs}</span>
        ) : (
          <span style={{ color: "var(--text-muted)" }}>0</span>
        ),
    },
    {
      key: "status",
      label: "Status",
      render: (emp) =>
        emp.is_active ? (
          <span className="badge badge-success">Active</span>
        ) : (
          <span className="badge badge-danger">Inactive</span>
        ),
    },
    ...(!isExternalAdmin
      ? [
          {
            key: "action",
            label: "Action",
            thStyle: { textAlign: "right" },
            tdStyle: { textAlign: "right" },
            render: (emp) => (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setEditingEmployee(emp);
                  setFormOpen(true);
                }}
              >
                Edit
              </button>
            ),
          },
        ]
      : []),
    {
      key: "attendance",
      label: "Attendance",
      tdStyle: { textAlign: "center" },
      render: (emp) =>
        emp.role === "employee" ? (
          <button
            type="button"
            className="icon-action-btn"
            title={`View Attendance for ${emp.name}`}
            onClick={() => handleOpenCalendar(emp)}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          </button>
        ) : (
          <span style={{ color: "var(--text-muted)" }}>-</span>
        ),
    },
    {
      key: "tasksheet",
      label: "Tasksheet",
      tdStyle: { textAlign: "center" },
      render: (emp) =>
        emp.role === "employee" ? (
          <Link to={`/admin/employees/${emp.id}/worklog`} className="icon-action-btn" title="View Work Log">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
            </svg>
          </Link>
        ) : (
          <span style={{ color: "var(--text-muted)" }}>-</span>
        ),
    },
  ];

  return (
    <>
      {validationToast && <div className="validation-message">{validationToast}</div>}

      <div className="page-header">
        <div>
          <span className="page-eyebrow">Workforce Directory</span>
          <h1 className="page-title">Employee Directory</h1>
          <p className="page-subtitle">Add, update, and manage employee accounts, company assignments, and earned Comp Offs</p>
        </div>
        {!isExternalAdmin && (
          <div className="page-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setEditingEmployee(null);
                setFormOpen(true);
              }}
            >
              <span>+ Add New Employee</span>
            </button>
          </div>
        )}
      </div>

      <div className="filter-toolbar">
        <div className="filter-toolbar-title">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
          </svg>
          <span>Filter Directory</span>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadEmployees(filters);
          }}
          className="filter-form"
        >
          <div className="filter-item" style={{ flex: "2 1 240px" }}>
            <label className="form-label">Search</label>
            <input
              type="text"
              className="form-control"
              placeholder="Search by name, employee ID, or email..."
              value={filters.q}
              onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
            />
          </div>

          {isSuperAdmin && (
            <div className="filter-item">
              <label className="form-label">Role</label>
              <select
                className="form-select"
                value={filters.role_filter}
                onChange={(e) => setFilters((f) => ({ ...f, role_filter: e.target.value }))}
              >
                <option value="">All Roles</option>
                <option value="super_admin">Super Admin</option>
                <option value="admin">Admin (Manager)</option>
                <option value="external_admin">External Admin</option>
                <option value="employee">Employee</option>
              </select>
            </div>
          )}

          <div className="filter-item">
            <label className="form-label">Company</label>
            <select
              className="form-select"
              value={filters.company}
              onChange={(e) => setFilters((f) => ({ ...f, company: e.target.value }))}
            >
              <option value="">All Companies</option>
              {allCompanies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-item">
            <label className="form-label">Status</label>
            <select
              className="form-select"
              value={filters.status}
              onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
            >
              <option value="">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>

          <div className="filter-actions">
            <button type="submit" className="btn btn-primary">
              Filter
            </button>
            {(filters.q || filters.company || filters.status || filters.role_filter) && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  const empty = { q: "", role_filter: "", company: "", status: "" };
                  setFilters(empty);
                  loadEmployees(empty);
                }}
              >
                Reset
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="table-card">
        <div className="table-card-header">
          <h3 className="table-card-title">Staff Roster</h3>
          <span className="badge badge-secondary">{employees.length} listed</span>
        </div>
        <DataTable
          columns={columns}
          data={employees}
          rowKey={(emp) => emp.id}
          emptyMessage="No employees found matching your criteria."
          searchableText={(emp) => `${emp.name} ${emp.employee_id} ${emp.email} ${emp.company} ${emp.designation}`}
        />
      </div>

      <EmployeeFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        employee={editingEmployee}
        availableManagers={availableManagers}
        isSuperAdmin={isSuperAdmin}
        onSaved={(msg) => {
          showFlash(msg, "success");
          loadEmployees(filters);
        }}
      />

      <EmployeeAttendanceCalendarModal
        open={Boolean(calendarData)}
        onClose={() => setCalendarData(null)}
        data={calendarData}
        holidays={holidays}
      />
    </>
  );
}
