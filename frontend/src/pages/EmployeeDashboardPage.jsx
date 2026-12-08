import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import FaceVerificationModal from "../components/FaceVerificationModal";
import { ElapsedTimer, LiveClock } from "../components/LiveClock";

export default function EmployeeDashboardPage() {
  const { showFlash } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [selectedShift, setSelectedShift] = useState("");
  const [calendarDate, setCalendarDate] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });
  const [calendarData, setCalendarData] = useState(null);
  const [verifyAction, setVerifyAction] = useState(null); // "punch_in" | "punch_out" | null
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    try {
      const data = await apiRequest("/employee/dashboard");
      setDashboard(data);
      setSelectedShift((prev) => prev || data.recommended_shift || data.shifts?.[0]?.display_name || "");
    } catch (err) {
      showFlash(err.message || "Failed to load dashboard.", "danger");
    } finally {
      setLoading(false);
    }
  }, [showFlash]);

  const loadCalendar = useCallback(async (year, month) => {
    try {
      const data = await apiRequest(`/employee/calendar-data?year=${year}&month=${month}`);
      setCalendarData(data);
    } catch {
      // Calendar remains silent if unavailable
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    loadCalendar(calendarDate.year, calendarDate.month);
  }, [calendarDate, loadCalendar]);

  const handleVerifiedPunch = useCallback(
    async (faceVerificationToken) => {
      const action = verifyAction;
      setVerifyAction(null);
      try {
        const res =
          action === "punch_in"
            ? await apiRequest("/employee/punch-in", {
                method: "POST",
                body: { shift: selectedShift, face_verification_token: faceVerificationToken },
              })
            : await apiRequest("/employee/punch-out", {
                method: "POST",
                body: { face_verification_token: faceVerificationToken },
              });
        showFlash(res.message, "success");
        await loadDashboard();
        await loadCalendar(calendarDate.year, calendarDate.month);
      } catch (err) {
        showFlash(err.message || "Unable to complete punch action.", "danger");
        await loadDashboard();
      }
    },
    [verifyAction, selectedShift, showFlash, loadDashboard, loadCalendar, calendarDate]
  );

  if (loading || !dashboard) {
    return (
      <div className="loading-state">
        <div className="loading-spinner" />
        <span>Loading punch portal...</span>
      </div>
    );
  }

  const { user, today_record: todayRecord, today_records: todayRecords, status_code: statusCode, shifts } = dashboard;

  return (
    <>
      <div className="page-header">
        <div>
          <span className="page-eyebrow">Employee Workspace</span>
          <h1 className="page-title">Welcome, {user.name}</h1>
          <p className="page-subtitle">
            ID: <strong>{user.employee_id}</strong> &bull; {user.designation || "Team Member"} &bull; Company:{" "}
            <strong>{user.company || "General"}</strong>
          </p>
          {!user.face_registered && (
            <div style={{ marginTop: "0.75rem" }}>
              <Link to="/employee/register-face" className="badge badge-warning" style={{ textDecoration: "none" }}>
                &#9888; Face Not Registered &mdash; Enroll Now &rarr;
              </Link>
            </div>
          )}
        </div>
        <div className="page-actions">
          <Link to="/employee/history" className="btn btn-outline">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 8v4l3 3" />
              <circle cx="12" cy="12" r="9" />
            </svg>
            <span>View Full History</span>
          </Link>
        </div>
      </div>

      {/* Live Punch In / Punch Out Hero Bento Widget */}
      <div className="punch-hero-card">
        <div className="punch-grid">
          <div className="calendar-card">
            <div>
              <div className="calendar-header">
                <button
                  type="button"
                  className="cal-btn"
                  aria-label="Previous month"
                  onClick={() =>
                    setCalendarDate((c) =>
                      c.month === 1 ? { year: c.year - 1, month: 12 } : { year: c.year, month: c.month - 1 }
                    )
                  }
                >
                  &lt;
                </button>
                <h4>{calendarData ? `${calendarData.month_name} ${calendarData.year}` : "Loading..."}</h4>
                <button
                  type="button"
                  className="cal-btn"
                  aria-label="Next month"
                  onClick={() =>
                    setCalendarDate((c) =>
                      c.month === 12 ? { year: c.year + 1, month: 1 } : { year: c.year, month: c.month + 1 }
                    )
                  }
                >
                  &gt;
                </button>
              </div>

              <div className="calendar-grid weekdays">
                <div>Mon</div>
                <div>Tue</div>
                <div>Wed</div>
                <div>Thu</div>
                <div>Fri</div>
                <div>Sat</div>
                <div>Sun</div>
              </div>

              <div className="calendar-grid days">
                {calendarData && (
                  <>
                    {Array.from({ length: calendarData.start_weekday }, (_, i) => (
                      <div key={`empty-${i}`} className="calendar-day empty" />
                    ))}
                    {Array.from({ length: calendarData.days_in_month }, (_, idx) => {
                      const day = idx + 1;
                      const dayData = calendarData.days[String(day)];
                      return (
                        <div key={day} className={`calendar-day bg-${dayData.color}`}>
                          {day}
                          <div className="tooltip">
                            <strong>Date:</strong> {dayData.date}
                            <br />
                            <strong>Time:</strong> {dayData.in_time} to {dayData.out_time}
                            <br />
                            <strong>Hours:</strong> {dayData.hours}
                            <br />
                            <strong>Status:</strong> {dayData.status}
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            </div>

            <div className="calendar-legend">
              <span>
                <i className="dot bg-present" /> Present
              </span>
              <span>
                <i className="dot bg-absent" /> Absent
              </span>
              <span>
                <i className="dot bg-sunday" /> Sunday
              </span>
              <span>
                <i className="dot bg-holiday" /> Holiday
              </span>
            </div>
          </div>

          <div className="clock-panel">
            <LiveClock />

            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
              {statusCode === "clocked_in" ? (
                <div className="status-indicator clocked-in">
                  <span className="pulse-dot" />
                  <span>Status: Punch In ({todayRecord?.shift})</span>
                </div>
              ) : statusCode === "absent" ? (
                <div className="status-indicator absent">
                  <span className="pulse-dot" />
                  <span>Status: Absent ({todayRecord?.shift})</span>
                </div>
              ) : statusCode === "clocked_out" ? (
                <>
                  <div className="status-indicator clocked-out">
                    <span className="pulse-dot" />
                    <span>Status: Punch Out ({todayRecord?.shift})</span>
                  </div>
                  {todayRecord?.is_comp_off && (
                    <span className="badge badge-success">Comp Off Earned</span>
                  )}
                </>
              ) : (
                <div className="status-indicator not-punched">
                  <span className="pulse-dot" />
                  <span>Not Punched In Today</span>
                </div>
              )}
            </div>

            {statusCode === "clocked_in" && todayRecord?.punch_in_iso && (
              <div className="elapsed-pill">
                <span>Time on Clock</span>
                <ElapsedTimer punchInIso={todayRecord.punch_in_iso} />
              </div>
            )}

            {dashboard.is_sunday && (
              <div className="sunday-banner">
                <span>Sunday Shift Active</span>
              </div>
            )}
          </div>

          <div className="punch-actions-panel">
            <div>
              <div className="actions-title">
                <span>Shift Command</span>
                <span className="actions-date-tag">{dashboard.today_display}</span>
              </div>

              {statusCode !== "clocked_in" && (
                <div style={{ marginBottom: "1rem" }}>
                  <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 600, color: "#cbd5e1", marginBottom: "0.4rem" }}>
                    Select Shift
                  </label>
                  <select
                    className="hero-select"
                    value={selectedShift}
                    onChange={(e) => setSelectedShift(e.target.value)}
                  >
                    {shifts.map((s) => (
                      <option key={s.shift_name} value={s.display_name}>
                        {s.display_name} ({s.start_time} - {s.end_time})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="btn-punch-group">
                <button
                  type="button"
                  className="btn-punch btn-punch-in"
                  disabled={statusCode === "clocked_in"}
                  title={statusCode === "clocked_in" ? "You are currently clocked in" : undefined}
                  onClick={() => setVerifyAction("punch_in")}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="5 3 19 12 5 21 5 3" />
                  </svg>
                  <span>Punch In</span>
                  <span className="sub">{statusCode === "clocked_out" ? "Resume / New Session" : "Record Shift Start"}</span>
                </button>

                <button
                  type="button"
                  className="btn-punch btn-punch-out"
                  disabled={statusCode !== "clocked_in"}
                  title={statusCode !== "clocked_in" ? "You must punch in first" : undefined}
                  onClick={() => setVerifyAction("punch_out")}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="4" y="4" width="16" height="16" rx="2" />
                  </svg>
                  <span>Punch Out</span>
                  <span className="sub">Complete Shift</span>
                </button>
              </div>
            </div>

            <div className="punch-details-row">
              <div className="punch-detail-tile">
                <div>{todayRecords.length > 1 ? "Latest Punch In" : "Punched In"}</div>
                <strong>{todayRecord?.punch_in || "--:--"}</strong>
              </div>
              <div className="punch-detail-tile">
                <div>{todayRecords.length > 1 ? "Latest Punch Out" : "Punched Out"}</div>
                <strong>
                  {todayRecord?.punch_out
                    ? todayRecord.punch_out
                    : todayRecord?.status === "Absent"
                    ? "NULL"
                    : todayRecord?.is_active
                    ? "On Clock"
                    : "--:--"}
                </strong>
              </div>
              <div className="punch-detail-tile">
                <div>Today Total</div>
                <strong style={{ color: "#38bdf8" }}>{dashboard.today_formatted_hours}</strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Monthly Metrics Cards */}
      <div className="grid-stats">
        <div className="card card-stat">
          <div className="stat-header">
            <span className="stat-label">Month Attendance</span>
            <div className="stat-icon-wrap indigo">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
            </div>
          </div>
          <div className="stat-value">
            {dashboard.days_present} <span className="stat-unit">Days</span>
          </div>
          <div className="stat-footer">Recorded for current calendar month</div>
        </div>

        <div className="card card-stat accent-rose">
          <div className="stat-header">
            <span className="stat-label">Total Absent</span>
            <div className="stat-icon-wrap rose">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="15" y1="9" x2="9" y2="15" />
                <line x1="9" y1="9" x2="15" y2="15" />
              </svg>
            </div>
          </div>
          <div className="stat-value">
            {dashboard.total_absent} <span className="stat-unit">Days</span>
          </div>
          <div className="stat-footer">Absent days this month</div>
        </div>

        <div className="card card-stat accent-emerald">
          <div className="stat-header">
            <span className="stat-label">Comp Offs Earned</span>
            <div className="stat-icon-wrap emerald">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
              </svg>
            </div>
          </div>
          <div className="stat-value">
            {dashboard.total_comp_offs} <span className="stat-unit">Days</span>
          </div>
          <div className="stat-footer">Sunday shifts credited</div>
        </div>
      </div>

      {/* Recent Logs Table */}
      <div className="table-card">
        <div className="table-card-header">
          <h3 className="table-card-title">Recent Attendance Activity</h3>
          <Link to="/employee/history" className="table-card-link">
            View All &rarr;
          </Link>
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Shift</th>
                <th>Punch In</th>
                <th>Punch Out</th>
                <th>Working Hours</th>
                <th>Status</th>
                <th>Comp Off</th>
              </tr>
            </thead>
            <tbody>
              {dashboard.recent_records.length > 0 ? (
                dashboard.recent_records.map((rec) => (
                  <tr key={rec.id}>
                    <td>
                      <span className="badge badge-secondary">{rec.shift}</span>
                    </td>
                    <td>{rec.punch_in_display || "-"}</td>
                    <td>
                      {rec.punch_out_display ? (
                        rec.punch_out_display
                      ) : rec.status === "Absent" ? (
                        <span>NULL</span>
                      ) : (
                        <span className="badge badge-warning">Active Shift</span>
                      )}
                    </td>
                    <td>
                      <span className="hours-highlight">{rec.formatted_hours}</span>
                      {rec.working_hours ? <small style={{ color: "var(--text-muted)" }}> ({rec.working_hours}h)</small> : null}
                    </td>
                    <td>
                      {rec.status === "Absent" ? (
                        <span className="badge badge-danger">Absent</span>
                      ) : rec.status === "Punch In" || rec.is_active ? (
                        <span className="badge badge-info">Punch In</span>
                      ) : (
                        <span className="badge badge-success">
                          Punch Out{rec.is_regularized ? " (Regularized)" : ""}
                        </span>
                      )}
                    </td>
                    <td>
                      {rec.is_comp_off ? (
                        <span className="badge badge-success">&#10003; Earned</span>
                      ) : (
                        <span style={{ color: "var(--text-muted)" }}>-</span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: "2.75rem", color: "var(--text-muted)" }}>
                    No attendance history found yet. Punch In above to create your first session!
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <FaceVerificationModal
        open={Boolean(verifyAction)}
        onClose={() => setVerifyAction(null)}
        onVerified={handleVerifiedPunch}
      />
    </>
  );
}
