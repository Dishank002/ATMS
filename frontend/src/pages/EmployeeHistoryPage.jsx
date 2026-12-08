import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import DataTable from "../components/DataTable";
import HolidayCalendarModal from "../components/HolidayCalendarModal";

export default function EmployeeHistoryPage() {
  const { showFlash } = useAuth();
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState({ total_records: 0, total_absent: 0, comp_offs_earned: 0, avg_hours: 0 });
  const [shifts, setShifts] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [filters, setFilters] = useState({ start_date: "", end_date: "", shift: "" });
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);

  const loadHistory = useCallback(
    async (activeFilters) => {
      try {
        const params = new URLSearchParams();
        if (activeFilters.start_date) params.set("start_date", activeFilters.start_date);
        if (activeFilters.end_date) params.set("end_date", activeFilters.end_date);
        if (activeFilters.shift) params.set("shift", activeFilters.shift);
        const query = params.toString();
        const data = await apiRequest(`/employee/history${query ? `?${query}` : ""}`);
        setRecords(data.records || []);
        setSummary(data.summary || { total_records: 0, total_absent: 0, comp_offs_earned: 0, avg_hours: 0 });
        setShifts(data.shifts || []);
        setHolidays(data.holidays || []);
      } catch (err) {
        showFlash(err.message || "Failed to load history.", "danger");
      }
    },
    [showFlash]
  );

  useEffect(() => {
    loadHistory({ start_date: "", end_date: "", shift: "" });
  }, [loadHistory]);

  const handleFilterSubmit = (e) => {
    e.preventDefault();
    loadHistory(filters);
  };

  const handleClear = () => {
    const empty = { start_date: "", end_date: "", shift: "" };
    setFilters(empty);
    loadHistory(empty);
  };

  const columns = [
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
          <span>NULL</span>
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
          <span className="badge badge-success" title="Earned on Sunday shift after 6:30 AM">
            &#10003; Earned
          </span>
        ) : (
          <span style={{ color: "var(--text-muted)" }}>-</span>
        ),
    },
  ];

  return (
    <>
      <div className="page-header">
        <div>
          <span className="page-eyebrow">Attendance Logs</span>
          <h1 className="page-title">My Attendance History</h1>
          <p className="page-subtitle">Track your shift records, punch times, working hours, and earned Comp Offs</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-outline" onClick={() => setHolidayModalOpen(true)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            <span>Holidays</span>
          </button>
          <Link to="/employee/dashboard" className="btn btn-outline">
            &larr; Back to Punch Portal
          </Link>
        </div>
      </div>

      <div className="filter-toolbar">
        <div className="filter-toolbar-title">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
          </svg>
          <span>Filter Records</span>
        </div>
        <form onSubmit={handleFilterSubmit} className="filter-form">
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
          <div className="filter-actions">
            <button type="submit" className="btn btn-primary">
              Filter Records
            </button>
            {(filters.start_date || filters.end_date || filters.shift) && (
              <button type="button" className="btn btn-outline" onClick={handleClear}>
                Clear
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="grid-stats" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", marginBottom: "1.5rem" }}>
        <div className="card card-stat">
          <span className="stat-label">Records Found</span>
          <div className="stat-value" style={{ fontSize: "1.65rem", marginTop: "0.35rem" }}>
            {summary.total_records}
          </div>
        </div>
        <div className="card card-stat accent-rose">
          <span className="stat-label">Total Absent</span>
          <div className="stat-value" style={{ fontSize: "1.65rem", marginTop: "0.35rem" }}>
            {summary.total_absent} <span className="stat-unit">Days</span>
          </div>
        </div>
        <div className="card card-stat accent-emerald">
          <span className="stat-label">Comp Offs Earned</span>
          <div className="stat-value" style={{ fontSize: "1.65rem", marginTop: "0.35rem", color: "var(--success)" }}>
            {summary.comp_offs_earned} <span className="stat-unit">Days</span>
          </div>
        </div>
        <div className="card card-stat accent-amber">
          <span className="stat-label">Average Shift</span>
          <div className="stat-value" style={{ fontSize: "1.65rem", marginTop: "0.35rem" }}>
            {summary.avg_hours} <span className="stat-unit">hrs</span>
          </div>
        </div>
      </div>

      <div className="table-card">
        <DataTable
          columns={columns}
          data={records}
          rowKey={(rec) => rec.id}
          emptyMessage="No attendance records match your filter criteria."
          searchableText={(rec) => `${rec.shift} ${rec.date || ""} ${rec.status} ${rec.punch_in_display || ""}`}
        />
      </div>

      <HolidayCalendarModal
        open={holidayModalOpen}
        onClose={() => setHolidayModalOpen(false)}
        holidays={holidays}
        editable={false}
      />
    </>
  );
}
