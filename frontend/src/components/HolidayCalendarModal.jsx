import React, { useEffect, useState } from "react";
import { apiRequest } from "../api/client";

export default function HolidayCalendarModal({
  open,
  onClose,
  holidays,
  editable = false,
  onChanged,
}) {
  const [calendarDate, setCalendarDate] = useState(() => new Date());
  const [selectedHoliday, setSelectedHoliday] = useState(null);
  const [selectedDateStr, setSelectedDateStr] = useState("");
  const [eventInput, setEventInput] = useState("");
  const [message, setMessage] = useState({ text: "", isError: false });

  useEffect(() => {
    if (open) {
      setCalendarDate(new Date());
      setSelectedHoliday(null);
      setSelectedDateStr("");
      setEventInput("");
      setMessage({ text: "", isError: false });
    }
  }, [open]);

  if (!open) return null;

  const year = calendarDate.getFullYear();
  const month = calendarDate.getMonth();
  const monthLabel = calendarDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const handleSave = async (e) => {
    e.preventDefault();
    setMessage({ text: "", isError: false });
    if (!selectedDateStr) {
      setMessage({ text: "Select a date on the calendar first.", isError: true });
      return;
    }
    try {
      if (selectedHoliday) {
        await apiRequest(`/admin/holidays/${selectedHoliday.id}`, {
          method: "PUT",
          body: { holiday_date: selectedDateStr, event: eventInput },
        });
        setMessage({ text: "Holiday updated.", isError: false });
      } else {
        await apiRequest("/admin/holidays", {
          method: "POST",
          body: { holiday_date: selectedDateStr, event: eventInput },
        });
        setMessage({ text: "Holiday added.", isError: false });
      }
      if (onChanged) await onChanged();
    } catch (err) {
      setMessage({ text: err.message || "Unable to save holiday.", isError: true });
    }
  };

  const handleDelete = async () => {
    if (!selectedHoliday || !window.confirm(`Delete ${selectedHoliday.event}?`)) return;
    try {
      await apiRequest(`/admin/holidays/${selectedHoliday.id}`, { method: "DELETE" });
      setSelectedHoliday(null);
      setEventInput("");
      setMessage({ text: "Holiday deleted.", isError: false });
      if (onChanged) await onChanged();
    } catch (err) {
      setMessage({ text: err.message || "Unable to delete holiday.", isError: true });
    }
  };

  return (
    <div
      className="modal-overlay active"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-content" style={{ maxWidth: "740px" }}>
        <div className="modal-header">
          <div>
            <h3 className="modal-title">Organization Holiday Calendar</h3>
            <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: "2px" }}>
              {editable ? "Select any date to add, rename, or remove a holiday" : "View declared company holidays"}
            </p>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose}>
            &times;
          </button>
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
            <strong style={{ fontSize: "1.02rem" }}>{monthLabel}</strong>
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
              const holiday = holidays.find((h) => h.date === value);
              const isSelected = selectedDateStr === value;
              return (
                <button
                  key={value}
                  type="button"
                  title={holiday ? holiday.event : editable ? "Add holiday" : "No holiday"}
                  className={isSelected ? "selected-holiday-date" : ""}
                  style={{
                    border: `1px solid ${holiday ? "#6ee7b7" : "var(--border-color)"}`,
                    borderRadius: "8px",
                    padding: "0.6rem 0",
                    cursor: "pointer",
                    background: holiday ? "#dcfce7" : "#ffffff",
                    color: holiday ? "#166534" : "var(--text-main)",
                    fontWeight: holiday ? 700 : 500,
                    fontFamily: "inherit",
                  }}
                  onClick={() => {
                    setSelectedDateStr(value);
                    setSelectedHoliday(holiday || null);
                    setEventInput(holiday ? holiday.event : "");
                    setMessage({ text: "", isError: false });
                  }}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {editable ? (
            <form onSubmit={handleSave} style={{ marginTop: "1.25rem", borderTop: "1px solid var(--border-color)", paddingTop: "1.1rem" }}>
              <label className="form-label" htmlFor="holidayEventInput">
                Event {selectedDateStr ? `(${selectedDateStr})` : "(select a date above)"}
              </label>
              <input
                id="holidayEventInput"
                className="form-control"
                placeholder="Holiday name"
                value={eventInput}
                onChange={(e) => setEventInput(e.target.value)}
                required
              />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.6rem", marginTop: "0.85rem" }}>
                {selectedHoliday && (
                  <button type="button" className="btn btn-danger-outline" onClick={handleDelete}>
                    Delete
                  </button>
                )}
                <button type="submit" className="btn btn-primary">
                  Save Holiday
                </button>
              </div>
              {message.text && (
                <div className={`alert ${message.isError ? "alert-danger" : "alert-success"}`} style={{ marginTop: "0.85rem", marginBottom: 0 }}>
                  <span>{message.text}</span>
                </div>
              )}
            </form>
          ) : (
            <div
              style={{
                marginTop: "1.15rem",
                padding: "0.95rem 1.1rem",
                background: "var(--bg-alt)",
                border: "1px solid var(--border-color)",
                borderRadius: "var(--radius-md)",
                fontSize: "0.875rem",
              }}
            >
              {selectedDateStr ? (
                <>
                  <strong>{selectedDateStr}</strong> &mdash;{" "}
                  {selectedHoliday ? (
                    <span className="badge badge-success">Event: {selectedHoliday.event}</span>
                  ) : (
                    <span style={{ color: "var(--text-muted)" }}>No holiday on this date.</span>
                  )}
                </>
              ) : (
                <span style={{ color: "var(--text-muted)" }}>Select a holiday date above to view event details.</span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
