import React, { useCallback, useEffect, useState } from "react";
import { apiRequest, buildApiUrl } from "../api/client";
import { useAuth } from "../context/AuthContext";
import DataTable from "../components/DataTable";
import HolidayCalendarModal from "../components/HolidayCalendarModal";

export default function AdminAttendancePage() {
  const { isSuperAdmin, showFlash } = useAuth();
  const [records, setRecords] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [holidays, setHolidays] = useState([]);

  const [filters, setFilters] = useState({
    q: "",
    employee_id: "",
    company: "",
    shift: "",
    comp_off: "",
    status: "",
    start_date: "",
    end_date: "",
  });

  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportDates, setExportDates] = useState({ start_date: "", end_date: "" });

  const loadAttendance = useCallback(
    async (activeFilters) => {
      try {
        const params = new URLSearchParams();
        Object.entries(activeFilters).forEach(([k, v]) => {
          if (v) params.set(k, v);
        });
        const query = params.toString();
        const data = await apiRequest(`/admin/attendance${query ? `?${query}` : ""}`);
        setRecords(data.records || []);
        setEmployees(data.employees || []);
        setCompanies(data.companies || []);
        setShifts(data.shifts || []);
        setHolidays(data.holiday_data || []);
      } catch (err) {
        showFlash(err.message || "Failed to load attendance records.", "danger");
      }
    },
    [showFlash]
  );

  useEffect(() => {
    loadAttendance({
      q: "",
      employee_id: "",
      company: "",
      shift: "",
      comp_off: "",
      status: "",
      start_date: "",
      end_date: "",
    });
  }, [loadAttendance]);

  const handleExportSubmit = (e) => {
    e.preventDefault();
    if (!exportDates.start_date || !exportDates.end_date) return;
    if (exportDates.start_date > exportDates.end_date) {
      showFlash("From date cannot be later than To date.", "warning");
      return;
    }
    const params = new URLSearchParams();
    params.set("start_date", exportDates.start_date);
    params.set("end_date", exportDates.end_date);
    if (filters.employee_id) params.set("employee_id", filters.employee_id);
    if (filters.company) params.set("company", filters.company);
    if (filters.shift) params.set("shift", filters.shift);
    if (filters.comp_off) params.set("comp_off", filters.comp_off);
    if (filters.status) params.set("status", filters.status);
    if (filters.q) params.set("q", filters.q);
    setExportOpen(false);
    window.location.href = buildApiUrl(`/admin/attendance/export?${params.toString()}`);
  };

  const columns = [
    {
      key: "id",
      label: "Record ID",
      render: (rec) => <span style={{ color: "var(--text-muted)", fontSize: "0.8rem" }}>#{rec.id}</span>,
    },
    {
      key: "employee",
      label: "Employee",
      render: (rec) => (
        <div className="cell-employee">
          <div className="cell-avatar">{(rec.employee_name?.[0] || "E").toUpperCase()}</div>
          <div>
            <div style={{ fontWeight: 600 }}>{rec.employee_name}</div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontFamily: "ui-monospace, monospace" }}>
              {rec.employee_id}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: "company",
      label: "Company",
      render: (rec) => <span style={{ fontSize: "0.85rem", fontWeight: 500 }}>{rec.company || "-"}</span>,
    },
    {
      key: "shift",
      label: "Shift",
      render: (rec) => <span className="badge badge-secondary">{rec.shift}</span>,
    },
    { key: "punch_in", label: "Punch In", render: (rec) => rec.punch_in_display || "-" },
    {
      key: "punch_out",
      label: "Punch Out",
      render: (rec) =>
        rec.punch_out_display ? (
          rec.punch_out_display
        ) : rec.status === "Absent" ? (
          <span className="badge">-</span>
        ) : (
          <span className="badge badge-warning">Active Shift</span>
        ),
    },
    {
      key: "working_hours",
      label: "Working Hours",
      render: (rec) => (
        <>
          <span className="hours-highlight">{rec.formatted_hours}</span>
          {rec.working_hours ? <small style={{ color: "var(--text-muted)" }}> ({rec.working_hours} hrs)</small> : null}
        </>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (rec) =>
        rec.status === "Absent" ? (
          <span className="badge badge-danger">Absent</span>
        ) : rec.status === "Punch In" || rec.is_active ? (
          <span className="badge badge-info">Punch In</span>
        ) : (
          <span className="badge badge-success">
            Punch Out{rec.is_regularized ? " (Regularized)" : ""}
          </span>
        ),
    },
    {
      key: "comp_off",
      label: "Comp Off",
      render: (rec) =>
        rec.is_comp_off ? (
          <span className="badge badge-success">&#10003; Earned</span>
        ) : (
          <span style={{ color: "var(--text-muted)" }}>-</span>
        ),
    },
  ];

  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <>
      <div className="page-header">
        <div>
          <span className="page-eyebrow">Organization Logs</span>
          <h1 className="page-title">Master Attendance Records</h1>
          <p className="page-subtitle">Complete organization-wide log of employee punches, working hours, shifts, and Comp Offs</p>
        </div>
        <div className="page-actions">
          {isSuperAdmin && (
            <button type="button" className="btn btn-outline" onClick={() => setHolidayModalOpen(true)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="4" width="18" height="18" rx="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
              <span>Holidays</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setExportDates({ start_date: filters.start_date, end_date: filters.end_date });
              setExportOpen(true);
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            <span>Export to CSV</span>
          </button>
        </div>
      </div>

      <div className="filter-toolbar">
        <div className="filter-toolbar-title">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
          </svg>
          <span>Filter Attendance Records</span>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadAttendance(filters);
          }}
          className="filter-form"
        >
          <div className="filter-item" style={{ flex: "2 1 180px" }}>
            <label className="form-label">Search</label>
            <input
              type="text"
              className="form-control"
              placeholder="Search employee name or ID..."
              value={filters.q}
              onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
            />
          </div>

          <div className="filter-item">
            <label className="form-label">Employee</label>
            <select
              className="form-select"
              value={filters.employee_id}
              onChange={(e) => setFilters((f) => ({ ...f, employee_id: e.target.value }))}
            >
              <option value="">All Employees</option>
              {employees.map((e) => (
                <option key={e.id} value={e.employee_id}>
                  {e.name} ({e.employee_id})
                </option>
              ))}
            </select>
          </div>

          <div className="filter-item">
            <label className="form-label">Company</label>
            <select
              className="form-select"
              value={filters.company}
              onChange={(e) => setFilters((f) => ({ ...f, company: e.target.value }))}
            >
              <option value="">All Companies</option>
              {companies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-item">
            <label className="form-label">Shift</label>
            <select
              className="form-select"
              value={filters.shift}
              onChange={(e) => setFilters((f) => ({ ...f, shift: e.target.value }))}
            >
              <option value="">All Shifts</option>
              {shifts.map((s) => (
                <option key={s.shift_name} value={s.display_name}>
                  {s.display_name} ({s.start_time} - {s.end_time})
                </option>
              ))}
            </select>
          </div>

          <div className="filter-item">
            <label className="form-label">Comp Off</label>
            <select
              className="form-select"
              value={filters.comp_off}
              onChange={(e) => setFilters((f) => ({ ...f, comp_off: e.target.value }))}
            >
              <option value="">All</option>
              <option value="yes">Earned Comp Off Only</option>
              <option value="no">Regular Shifts Only</option>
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
              <option value="Punch In">Punch In (Active)</option>
              <option value="Punch Out">Punch Out (Completed)</option>
              <option value="Absent">Absent</option>
            </select>
          </div>

          <div className="filter-item">
            <label className="form-label">From Date</label>
            <input
              type="date"
              className="form-control"
              value={filters.start_date}
              onChange={(e) => setFilters((f) => ({ ...f, start_date: e.target.value }))}
            />
          </div>

          <div className="filter-item">
            <label className="form-label">To Date</label>
            <input
              type="date"
              className="form-control"
              value={filters.end_date}
              onChange={(e) => setFilters((f) => ({ ...f, end_date: e.target.value }))}
            />
          </div>

          <div className="filter-actions">
            <button type="submit" className="btn btn-primary">
              Apply
            </button>
            {hasFilters && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  const empty = {
                    q: "",
                    employee_id: "",
                    company: "",
                    shift: "",
                    comp_off: "",
                    status: "",
                    start_date: "",
                    end_date: "",
                  };
                  setFilters(empty);
                  loadAttendance(empty);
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
          <h3 className="table-card-title">Attendance Ledger</h3>
          <span className="badge badge-secondary">{records.length} records</span>
        </div>
        <DataTable
          columns={columns}
          data={records}
          rowKey={(rec) => rec.id}
          emptyMessage="No attendance records found matching your filters."
          searchableText={(rec) => `${rec.employee_name} ${rec.employee_id} ${rec.company} ${rec.shift} ${rec.status}`}
        />
      </div>

      {exportOpen && (
        <div
          className="modal-overlay active"
          onClick={(e) => {
            if (e.target === e.currentTarget) setExportOpen(false);
          }}
        >
          <div className="modal-content" style={{ maxWidth: "420px" }}>
            <div className="modal-header">
              <h3 className="modal-title">Export Attendance</h3>
              <button type="button" className="modal-close-btn" onClick={() => setExportOpen(false)}>
                &times;
              </button>
            </div>
            <form onSubmit={handleExportSubmit}>
              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                <div className="filter-item">
                  <label className="form-label">From Date</label>
                  <input
                    type="date"
                    className="form-control"
                    value={exportDates.start_date}
                    onChange={(e) => setExportDates((d) => ({ ...d, start_date: e.target.value }))}
                    required
                  />
                </div>
                <div className="filter-item">
                  <label className="form-label">To Date</label>
                  <input
                    type="date"
                    className="form-control"
                    value={exportDates.end_date}
                    onChange={(e) => setExportDates((d) => ({ ...d, end_date: e.target.value }))}
                    required
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setExportOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Download CSV
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <HolidayCalendarModal
        open={holidayModalOpen}
        onClose={() => setHolidayModalOpen(false)}
        holidays={holidays}
        editable={isSuperAdmin}
        onChanged={() => loadAttendance(filters)}
      />
    </>
  );
}
