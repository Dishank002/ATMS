import React, { useCallback, useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { apiRequest, buildApiUrl } from "../api/client";
import { useAuth } from "../context/AuthContext";

function formatHoursSpent(workingHours) {
  if (workingHours === null || workingHours === undefined) return "-";
  const totalMinutes = Math.round(workingHours * 60);
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

export default function MyWorkPage({ readonly = false }) {
  const { userId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showFlash } = useAuth();

  const [data, setData] = useState(null);
  const [rows, setRows] = useState([]);
  const [saveBanner, setSaveBanner] = useState(null);
  const [saving, setSaving] = useState(false);

  const yearParam = searchParams.get("year");
  const monthParam = searchParams.get("month");

  const loadWorklog = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (yearParam) qs.set("year", yearParam);
      if (monthParam) qs.set("month", monthParam);
      const query = qs.toString() ? `?${qs.toString()}` : "";
      const endpoint = readonly ? `/admin/employees/${userId}/worklog${query}` : `/employee/my-work${query}`;
      const res = await apiRequest(endpoint);
      setData(res);
      setRows(
        (res.rows || []).map((r) => ({
          date: r.date,
          date_display: r.date_display,
          day: r.day,
          attendance: r.attendance,
          is_absent: Boolean(r.is_absent || r.attendance?.status === "Absent"),
          shift: r.worklog?.shift || "",
          activity_category: r.worklog?.activity_category || "",
          activity_description: r.worklog?.activity_description || "",
          ticket_number: r.worklog?.ticket_number || "",
          work_location: r.worklog?.work_location || "",
          remarks: r.worklog?.remarks || "",
        }))
      );
    } catch (err) {
      showFlash(err.message || "Unable to load tasksheet.", "danger");
    }
  }, [readonly, userId, yearParam, monthParam, showFlash]);

  useEffect(() => {
    loadWorklog();
  }, [loadWorklog]);

  const updateRowField = (idx, field, value) => {
    setRows((prev) =>
      prev.map((r, i) => (i === idx && !r.is_absent ? { ...r, [field]: value } : r))
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await apiRequest("/employee/my-work/save", {
        method: "POST",
        body: {
          rows: rows
            .filter((r) => !r.is_absent)
            .map((r) => ({
              date: r.date,
              shift: r.shift,
              activity_category: r.activity_category,
              activity_description: r.activity_description,
              ticket_number: r.ticket_number,
              work_location: r.work_location,
              remarks: r.remarks,
            })),
        },
      });
      setSaveBanner({ text: res.message || "Tasksheet saved successfully.", isError: false });
      setTimeout(() => setSaveBanner(null), 2000);
    } catch (err) {
      setSaveBanner({ text: err.message || "Failed to save tasksheet.", isError: true });
    } finally {
      setSaving(false);
    }
  };

  if (!data) {
    return (
      <div className="loading-state">
        <div className="loading-spinner" />
        <span>Loading tasksheet...</span>
      </div>
    );
  }

  const exportUrl = readonly
    ? buildApiUrl(`/admin/employees/${userId}/worklog/export?year=${data.selected_year}&month=${data.selected_month}`)
    : buildApiUrl(`/employee/my-work/export-excel?year=${data.selected_year}&month=${data.selected_month}`);

  return (
    <div className="worklog-container">
      <div className="worklog-sticky-top">
        {saveBanner && (
          <div className={saveBanner.isError ? "alert alert-danger" : "worklog-success-msg"}>
            <span>{saveBanner.text}</span>
            <button type="button" className="worklog-close-btn" onClick={() => setSaveBanner(null)}>
              &times;
            </button>
          </div>
        )}

        <div className="page-header" style={{ marginBottom: "1rem" }}>
          <div>
            <span className="page-eyebrow">Monthly Worklog</span>
            <h1 className="page-title">
              Tasksheet {readonly && data.user ? `- ${data.user.name}` : ""}
            </h1>
            <p className="page-subtitle">Track assigned work, tasks, and daily activities.</p>
          </div>
          <div className="page-actions">
            {!readonly && (
              <button type="button" className="btn btn-success" disabled={saving} onClick={handleSave}>
                {saving ? "Saving..." : "Save Changes"}
              </button>
            )}
            <a className="btn btn-primary" href={exportUrl}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>Download Excel</span>
            </a>
          </div>
        </div>

        <div className="worklog-month-bar">
          <div>
            {data.can_go_previous && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setSearchParams({ year: String(data.prev_year), month: String(data.prev_month) })}
              >
                &larr; Previous
              </button>
            )}
          </div>
          <h3 className="worklog-month-title">{data.selected_month_label}</h3>
          <div>
            {data.can_go_next && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setSearchParams({ year: String(data.next_year), month: String(data.next_month) })}
              >
                Next &rarr;
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="worklog-card">
        <div className="worklog-table-wrapper">
          <table className="worklog-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Day</th>
                <th>Shift</th>
                <th>In Time</th>
                <th>Out Time</th>
                <th>Activity Category</th>
                <th>Activity Description</th>
                <th>Incident/Ticket No.</th>
                <th>Hours Spent</th>
                <th>WFH/Office</th>
                <th>Remarks</th>
              </tr>
            </thead>
            <tbody>
              {rows.length > 0 ? (
                rows.map((row, idx) =>
                  row.is_absent ? (
                    <tr key={row.date} className="worklog-absent-row" data-date={row.date}>
                      <td
                        colSpan={11}
                        className="worklog-absent-cell"
                        title={`${row.date_display} (${row.day}) - Absent`}
                      >
                        Absent
                      </td>
                    </tr>
                  ) : (
                    <tr key={row.date}>
                      <td>{row.date_display}</td>
                      <td>{row.day}</td>
                      <td>
                        <select
                          className="worklog-select"
                          disabled={readonly}
                          value={row.shift}
                          onChange={(e) => updateRowField(idx, "shift", e.target.value)}
                        >
                          <option value="">Select</option>
                          <option value="A">A</option>
                          <option value="B">B</option>
                          <option value="C">C</option>
                          <option value="General">General</option>
                        </select>
                      </td>
                      <td>
                        {row.attendance?.punch_in ? (
                          row.attendance.punch_in
                        ) : (
                          <div style={{ textAlign: "center" }}>-</div>
                        )}
                      </td>
                      <td>
                        {row.attendance?.punch_out ? (
                          row.attendance.punch_out
                        ) : (
                          <div style={{ textAlign: "center" }}>-</div>
                        )}
                      </td>
                      <td>
                        <input
                          type="text"
                          readOnly={readonly}
                          maxLength={100}
                          className="form-control worklog-input"
                          value={row.activity_category}
                          onChange={(e) => updateRowField(idx, "activity_category", e.target.value)}
                        />
                      </td>
                      <td>
                        <textarea
                          readOnly={readonly}
                          className="form-control worklog-input"
                          value={row.activity_description}
                          onChange={(e) => updateRowField(idx, "activity_description", e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          readOnly={readonly}
                          maxLength={100}
                          className="form-control worklog-input"
                          value={row.ticket_number}
                          onChange={(e) => updateRowField(idx, "ticket_number", e.target.value)}
                        />
                      </td>
                      <td>
                        {row.attendance?.working_hours !== null && row.attendance?.working_hours !== undefined ? (
                          formatHoursSpent(row.attendance.working_hours)
                        ) : (
                          <div style={{ textAlign: "center" }}>-</div>
                        )}
                      </td>
                      <td>
                        <select
                          className="worklog-select"
                          disabled={readonly}
                          value={row.work_location}
                          onChange={(e) => updateRowField(idx, "work_location", e.target.value)}
                        >
                          <option value="">Select</option>
                          <option value="WFH">WFH</option>
                          <option value="Office">Office</option>
                        </select>
                      </td>
                      <td>
                        <textarea
                          readOnly={readonly}
                          className="form-control worklog-input"
                          value={row.remarks}
                          onChange={(e) => updateRowField(idx, "remarks", e.target.value)}
                        />
                      </td>
                    </tr>
                  )
                )
              ) : (
                <tr>
                  <td colSpan={11} className="worklog-empty-row">
                    No records found
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
