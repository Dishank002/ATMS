import React, { useEffect, useState } from "react";
import { buildApiUrl } from "../api/client";

export default function EmployeeAttendanceCalendarModal({
  open,
  onClose,
  data,
  holidays,
}) {
  const [calendarDate, setCalendarDate] = useState(() => new Date());
  const [selectedDetails, setSelectedDetails] = useState(null);

  useEffect(() => {
    if (open) {
      setCalendarDate(new Date());
      setSelectedDetails(null);
    }
  }, [open, data]);

  if (!open || !data) return null;

  const year = calendarDate.getFullYear();
  const month = calendarDate.getMonth();
  const monthLabel = calendarDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const recordsByDate = new Map((data.records || []).map((r) => [r.date, r]));
  const holidaysByDate = new Map((holidays || []).map((h) => [h.date, h.event]));
  const joiningDateStr = data.joining_date || null;

  return (
    <div
      className="modal-overlay active"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-content" style={{ maxWidth: "780px" }}>
        <div className="modal-header">
          <div>
            <h3 className="modal-title">{data.employee} &mdash; Attendance</h3>
            <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: "2px" }}>
              Monthly calendar overview and daily punch details
            </p>
          </div>
          <div style={{ display: "flex", gap: "0.65rem", alignItems: "center" }}>
            <a
              className="btn btn-outline btn-sm"
              href={buildApiUrl(`/admin/employees/${data.userId}/attendance/export?year=${year}&month=${month + 1}`)}
            >
              Export CSV
            </a>
            <button type="button" className="modal-close-btn" onClick={onClose}>
              &times;
            </button>
          </div>
        </div>

        <div className="modal-body">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setCalendarDate(new Date(year, month - 1, 1))}
            >
              &larr; Prev
            </button>
            <strong style={{ fontSize: "1.02rem", color: "var(--text-main)" }}>{monthLabel}</strong>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setCalendarDate(new Date(year, month + 1, 1))}
            >
              Next &rarr;
            </button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: "0.4rem", textAlign: "center" }}>
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <strong key={d} style={{ fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "uppercase", paddingBottom: "0.25rem" }}>
                {d}
              </strong>
            ))}
            {Array.from({ length: firstDay }, (_, i) => (
              <span key={`empty-${i}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, idx) => {
              const day = idx + 1;
              const value = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
              const holiday = holidaysByDate.get(value);
              const record = recordsByDate.get(value);
              const isSunday = new Date(year, month, day).getDay() === 0;
              const isBeforeJoining = joiningDateStr && value < joiningDateStr;

              let bg = "#ffffff";
              let color = "var(--text-main)";
              let borderColor = "var(--border-color)";
              let fontWeight = 500;
              let title = "";
              if (holiday && record) {
                bg = "#d1fae5";
                color = "#065f46";
                borderColor = "#6ee7b7";
                fontWeight = 700;
                title = `Holiday • ${record.status}`;
              } else if (holiday) {
                bg = "#e0f2fe";
                color = "#0369a1";
                borderColor = "#7dd3fc";
                fontWeight = 700;
                title = holiday;
              } else if (record && record.status === "Absent") {
                bg = "#ffe4e6";
                color = "#be123c";
                borderColor = "#fda4af";
                fontWeight = 700;
                title = "Absent";
              } else if (record) {
                bg = "#dcfce7";
                color = "#166534";
                borderColor = "#86efac";
                fontWeight = 600;
                title = "Present";
              } else if (isSunday) {
                bg = "#fef3c7";
                color = "#92400e";
                borderColor = "#fde68a";
                title = "Sunday";
              }

              return (
                <button
                  key={value}
                  type="button"
                  disabled={Boolean(isBeforeJoining)}
                  className={isBeforeJoining ? "calendar-day-disabled" : ""}
                  title={isBeforeJoining ? "Before joining date" : title}
                  style={{
                    border: `1px solid ${selectedDetails?.value === value ? "var(--primary)" : borderColor}`,
                    boxShadow: selectedDetails?.value === value ? "0 0 0 2px var(--primary-ring)" : "none",
                    borderRadius: "8px",
                    padding: "0.6rem 0",
                    cursor: isBeforeJoining ? "not-allowed" : "pointer",
                    background: bg,
                    color,
                    fontWeight,
                    fontFamily: "inherit",
                  }}
                  onClick={() => setSelectedDetails({ value, holiday, record, isSunday })}
                >
                  {day}
                </button>
              );
            })}
          </div>

          <div
            style={{
              marginTop: "1.15rem",
              padding: "1rem 1.15rem",
              background: "var(--bg-alt)",
              border: "1px solid var(--border-color)",
              borderRadius: "var(--radius-md)",
              color: "var(--text-secondary)",
              fontSize: "0.875rem",
            }}
          >
            {!selectedDetails ? (
              <span style={{ color: "var(--text-muted)" }}>Select any date tile above to inspect punch timestamps and hours.</span>
            ) : selectedDetails.holiday ? (
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                <strong>{selectedDetails.value}</strong>
                <span className="badge badge-info">Holiday: {selectedDetails.holiday}</span>
              </div>
            ) : selectedDetails.record ? (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "0.75rem" }}>
                <div>
                  <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Date &amp; Shift</div>
                  <strong>{selectedDetails.value}</strong> &middot; {selectedDetails.record.shift}
                </div>
                <div>
                  <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Status</div>
                  <strong>{selectedDetails.record.status}</strong>
                </div>
                <div>
                  <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Punch In / Out</div>
                  <strong>{selectedDetails.record.punch_in || "NULL"}</strong> &rarr; <strong>{selectedDetails.record.punch_out || "NULL"}</strong>
                </div>
                <div>
                  <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Working Hours</div>
                  <strong className="hours-highlight">{selectedDetails.record.hours}</strong>
                </div>
              </div>
            ) : (
              <span>
                <strong>{selectedDetails.value}</strong>
                {selectedDetails.isSunday ? " — Sunday" : " — No attendance record"}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
