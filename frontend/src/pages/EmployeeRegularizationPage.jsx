import React, { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import DataTable from "../components/DataTable";

function isoDate(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export default function EmployeeRegularizationPage() {
  const { showFlash } = useAuth();
  const [requests, setRequests] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [absentDates, setAbsentDates] = useState(new Set());
  const [todayIso, setTodayIso] = useState(() => new Date().toISOString().split("T")[0]);
  const [joiningDate, setJoiningDate] = useState(null);

  const [punchInDate, setPunchInDate] = useState("");
  const [punchInTime, setPunchInTime] = useState("");
  const [punchOutDate, setPunchOutDate] = useState("");
  const [punchOutTime, setPunchOutTime] = useState("");
  const [shift, setShift] = useState("");
  const [reason, setReason] = useState("");
  const [otherReason, setOtherReason] = useState("");
  const [validationMsg, setValidationMsg] = useState("");

  const [inCalOpen, setInCalOpen] = useState(false);
  const [outCalOpen, setOutCalOpen] = useState(false);
  const [inCalDate, setInCalDate] = useState(() => new Date());
  const [outCalDate, setOutCalDate] = useState(() => new Date());

  const inWrapperRef = useRef(null);
  const outWrapperRef = useRef(null);

  const loadData = useCallback(async () => {
    try {
      const data = await apiRequest("/employee/regularizations");
      setRequests(data.requests || []);
      setShifts(data.shifts || []);
      setShift((prev) => prev || data.shifts?.[0]?.display_name || "");
      setAbsentDates(new Set(data.absent_dates || []));
      if (data.today) setTodayIso(data.today);
      setJoiningDate(data.joining_date || null);
    } catch (err) {
      showFlash(err.message || "Failed to load regularization requests.", "danger");
    }
  }, [showFlash]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const handleDocClick = (e) => {
      if (inWrapperRef.current && !inWrapperRef.current.contains(e.target)) setInCalOpen(false);
      if (outWrapperRef.current && !outWrapperRef.current.contains(e.target)) setOutCalOpen(false);
    };
    document.addEventListener("click", handleDocClick);
    return () => document.removeEventListener("click", handleDocClick);
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!punchInDate || !punchOutDate) {
      showFlash("Please select both Punch In Date and Punch Out Date.", "danger");
      return;
    }
    try {
      const res = await apiRequest("/employee/regularizations", {
        method: "POST",
        body: {
          date: punchInDate,
          punch_in: punchInTime,
          punch_out_date: punchOutDate,
          punch_out: punchOutTime,
          shift,
          reason,
          otherReason,
        },
      });
      showFlash(res.message, "success");
      setPunchInDate("");
      setPunchInTime("");
      setPunchOutDate("");
      setPunchOutTime("");
      setReason("");
      setOtherReason("");
      await loadData();
    } catch (err) {
      showFlash(err.message || "Unable to submit regularization request.", "danger");
    }
  };

  let nextAllowedOutDate = null;
  if (punchInDate) {
    const [y, m, d] = punchInDate.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + 1);
    nextAllowedOutDate = isoDate(dt.getFullYear(), dt.getMonth(), dt.getDate());
  }

  const columns = [
    { key: "date", label: "Date", render: (item) => <strong>{item.request_date_display}</strong> },
    { key: "requested_punches", label: "Requested Punches", render: (item) => item.requested_punches },
    { key: "reason", label: "Reason" },
    {
      key: "status",
      label: "Status",
      render: (item) => (
        <span
          className={`badge ${
            item.status === "Approved"
              ? "badge-success"
              : item.status === "Rejected"
              ? "badge-danger"
              : "badge-warning"
          }`}
        >
          {item.status}
        </span>
      ),
    },
    { key: "admin_comment", label: "Admin Comment", render: (item) => item.admin_comment || "-" },
  ];

  const renderInCalendar = () => {
    const year = inCalDate.getFullYear();
    const month = inCalDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    return (
      <div className="popover-calendar">
        <div className="popover-cal-header">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setInCalDate(new Date(year, month - 1, 1))}>
            &larr;
          </button>
          <strong style={{ fontSize: "0.9rem" }}>
            {inCalDate.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
          </strong>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setInCalDate(new Date(year, month + 1, 1))}>
            &rarr;
          </button>
        </div>
        <div className="popover-cal-grid">
          {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
            <strong key={i} style={{ color: "var(--text-muted)", fontSize: "0.72rem", paddingBottom: "0.2rem" }}>
              {d}
            </strong>
          ))}
          {Array.from({ length: firstDay }, (_, i) => (
            <span key={`e-${i}`} />
          ))}
          {Array.from({ length: daysInMonth }, (_, idx) => {
            const day = idx + 1;
            const value = isoDate(year, month, day);
            const beforeJoining = Boolean(joiningDate && value < joiningDate);
            const future = value > todayIso;
            const disabled = beforeJoining || future;
            const isAbsent = absentDates.has(value);
            return (
              <button
                key={value}
                type="button"
                disabled={disabled}
                className={`popover-cal-day ${isAbsent ? "is-absent" : ""} ${value === punchInDate ? "is-selected" : ""}`}
                title={beforeJoining ? "Before joining date" : isAbsent ? "Absent attendance" : undefined}
                style={{
                  opacity: disabled ? 0.4 : 1,
                  cursor: disabled ? "not-allowed" : "pointer",
                }}
                onClick={() => {
                  if (disabled) return;
                  setValidationMsg("");
                  setPunchInDate(value);
                  setPunchOutDate(value);
                  setInCalOpen(false);
                }}
              >
                {day}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const renderOutCalendar = () => {
    const year = outCalDate.getFullYear();
    const month = outCalDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    return (
      <div className="popover-calendar">
        <div className="popover-cal-header">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setOutCalDate(new Date(year, month - 1, 1))}>
            &larr;
          </button>
          <strong style={{ fontSize: "0.9rem" }}>
            {outCalDate.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
          </strong>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setOutCalDate(new Date(year, month + 1, 1))}>
            &rarr;
          </button>
        </div>
        <div className="popover-cal-grid">
          {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
            <strong key={i} style={{ color: "var(--text-muted)", fontSize: "0.72rem", paddingBottom: "0.2rem" }}>
              {d}
            </strong>
          ))}
          {Array.from({ length: firstDay }, (_, i) => (
            <span key={`eo-${i}`} />
          ))}
          {Array.from({ length: daysInMonth }, (_, idx) => {
            const day = idx + 1;
            const value = isoDate(year, month, day);
            const invalidRange = Boolean(
              (punchInDate && value !== punchInDate && value !== nextAllowedOutDate) || value > todayIso
            );
            return (
              <button
                key={value}
                type="button"
                disabled={invalidRange}
                className={`popover-cal-day ${invalidRange ? "calendar-day-disabled" : ""} ${value === punchOutDate ? "is-selected" : ""}`}
                title={invalidRange ? "Only Punch In date or next day (up to today) allowed" : undefined}
                onClick={() => {
                  if (invalidRange) return;
                  setPunchOutDate(value);
                  setOutCalOpen(false);
                }}
              >
                {day}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="page-header">
        <div>
          <span className="page-eyebrow">Correction Workflow</span>
          <h1 className="page-title">Attendance Regularization</h1>
          <p className="page-subtitle">Request correction for a missed punch. An administrator must approve it.</p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: "1.75rem" }}>
        <div className="card-section-header">
          <div className="card-section-title">
            <span className="card-section-icon">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
              </svg>
            </span>
            <span>Submit Regularization Request</span>
          </div>
          <span className="badge badge-info">Requires Manager Approval</span>
        </div>
        <form onSubmit={handleSubmit} className="filter-form">
          <div className="filter-item" style={{ position: "relative" }} ref={inWrapperRef}>
            <label className="form-label">Punch In Date</label>
            <div style={{ display: "flex", gap: "0.35rem" }}>
              <input type="text" className="form-control" value={punchInDate} placeholder="YYYY-MM-DD" readOnly />
              <button
                type="button"
                className="btn btn-outline"
                title="Open calendar"
                onClick={() => {
                  setOutCalOpen(false);
                  setInCalOpen((prev) => !prev);
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
              </button>
            </div>
            {inCalOpen && renderInCalendar()}
          </div>

          <div className="filter-item">
            <label className="form-label">Punch In</label>
            <input type="time" className="form-control" value={punchInTime} onChange={(e) => setPunchInTime(e.target.value)} required />
          </div>

          <div className="filter-item" style={{ position: "relative" }} ref={outWrapperRef}>
            <label className="form-label">Punch Out Date</label>
            <div style={{ display: "flex", gap: "0.35rem" }}>
              <input type="text" className="form-control" value={punchOutDate} placeholder="YYYY-MM-DD" readOnly />
              <button
                type="button"
                className="btn btn-outline"
                title="Open calendar"
                onClick={() => {
                  if (!punchInDate) {
                    setValidationMsg("Please select Punch In Date first.");
                    return;
                  }
                  setValidationMsg("");
                  setInCalOpen(false);
                  const [y, m, d] = punchInDate.split("-").map(Number);
                  setOutCalDate(new Date(y, m - 1, d));
                  setOutCalOpen((prev) => !prev);
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
              </button>
            </div>
            {validationMsg && (
              <div style={{ position: "absolute", top: "100%", left: 0, marginTop: "4px", color: "#dc2626", fontSize: "0.85rem", zIndex: 20 }}>
                {validationMsg}
              </div>
            )}
            {outCalOpen && renderOutCalendar()}
          </div>

          <div className="filter-item">
            <label className="form-label">Punch Out</label>
            <input type="time" className="form-control" value={punchOutTime} onChange={(e) => setPunchOutTime(e.target.value)} required />
          </div>

          <div className="filter-item">
            <label className="form-label">Shift</label>
            <select className="form-select" value={shift} onChange={(e) => setShift(e.target.value)} required>
              {shifts.map((s) => (
                <option key={s.shift_name} value={s.display_name}>
                  {s.display_name} ({s.start_time} - {s.end_time})
                </option>
              ))}
            </select>
          </div>

          <div className="filter-item" style={{ flex: "2 1 260px" }}>
            <label className="form-label">Reason</label>
            <select
              className="form-control"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (e.target.value !== "Other") setOtherReason("");
              }}
              required
            >
              <option value="">-- Select Reason --</option>
              <option value="Forgot to punch in">Forgot to punch in</option>
              <option value="Forgot to punch out">Forgot to punch out</option>
              <option value="System issue">Non Production Day</option>
              <option value="Other">Other</option>
            </select>
            {reason === "Other" && (
              <input
                type="text"
                id="otherReason"
                className="form-control"
                maxLength={500}
                placeholder="Enter custom reason"
                value={otherReason}
                onChange={(e) => setOtherReason(e.target.value)}
                required
              />
            )}
          </div>

          <div className="filter-actions">
            <button type="submit" className="btn btn-primary">
              Submit Request
            </button>
          </div>
        </form>
      </div>

      <div className="table-card">
        <div className="table-card-header">
          <h3 className="table-card-title">My Regularization History</h3>
          <span className="badge badge-secondary">{requests.length} total</span>
        </div>
        <DataTable
          columns={columns}
          data={requests}
          rowKey={(item) => item.id}
          emptyMessage="No regularization requests yet."
          searchableText={(item) => `${item.request_date_display} ${item.reason} ${item.status}`}
        />
      </div>
    </>
  );
}
