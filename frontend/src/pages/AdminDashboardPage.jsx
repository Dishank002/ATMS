import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";

export default function AdminDashboardPage() {
  const { isSuperAdmin, isManager, isExternalAdmin, showFlash } = useAuth();
  const [data, setData] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiRequest("/admin/dashboard");
        setData(res);
      } catch (err) {
        showFlash(err.message || "Failed to load admin dashboard.", "danger");
      }
    })();
  }, [showFlash]);

  if (!data) {
    return (
      <div className="loading-state">
        <div className="loading-spinner" />
        <span>Loading executive dashboard...</span>
      </div>
    );
  }

  const maxCompanyCount = data.companies.reduce((max, c) => Math.max(max, c.count), 1);

  return (
    <>
      <div className="page-header">
        <div>
          <span className="page-eyebrow">Management Console</span>
          <h1 className="page-title">
            {isSuperAdmin
              ? "Executive Dashboard"
              : isManager
              ? "Manager Dashboard (My Team)"
              : isExternalAdmin
              ? "Vendor HR Dashboard"
              : "Portal Dashboard"}
          </h1>
          <p className="page-subtitle">Real-time attendance overview, workforce statistics, and quick management actions</p>
        </div>

        <div className="page-actions">
          <Link to="/admin/employees" className="btn btn-outline">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
            <span>{isExternalAdmin ? "Vendor Staff" : isManager ? "My Team" : "Manage Employees"}</span>
          </Link>

          <Link to="/admin/attendance" className="btn btn-outline">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            <span>Attendance Records</span>
          </Link>

          {!isExternalAdmin && (
            <Link to="/admin/regularizations" className="btn btn-outline">
              <span>
                Regularizations{data.pending_regularizations ? ` (${data.pending_regularizations} pending)` : ""}
              </span>
            </Link>
          )}
        </div>
      </div>

      <div className="grid-stats">
        <div className="card card-stat">
          <div className="stat-header">
            <span className="stat-label">
              {isManager ? "My Team Employees" : isExternalAdmin ? "Vendor Staff" : "Total Employees"}
            </span>
            <div className="stat-icon-wrap indigo">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
              </svg>
            </div>
          </div>
          <div className="stat-value">{data.total_employees}</div>
          <div className="stat-footer">
            {data.active_employees} Active &bull; {data.total_employees - data.active_employees} Inactive
          </div>
        </div>

        {!isExternalAdmin && (
          <div className="card card-stat">
            <div className="stat-header">
              <span className="stat-label">Pending Regularizations</span>
              <div className="stat-icon-wrap amber">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
              </div>
            </div>
            <div className="stat-value">{data.pending_regularizations}</div>
            <div className="stat-footer">Awaiting your review</div>
          </div>
        )}

        <div className="card company-card">
          <div className="company-card-header">
            <h3 className="company-card-title">Company Distribution</h3>
            <span className="badge badge-secondary">{data.companies.length} orgs</span>
          </div>
          {data.companies.length > 0 ? (
            <div className="company-scroll">
              {data.companies.map((c) => {
                const pct = Math.round((c.count / maxCompanyCount) * 100);
                return (
                  <div key={c.company} className="company-item">
                    <div className="company-item-top">
                      <span className="company-name">{c.company}</span>
                      <span className="badge badge-info">{c.count} staff</span>
                    </div>
                    <div className="company-bar-track">
                      <div className="company-bar-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>No employees registered yet.</p>
          )}

          {!isExternalAdmin && (
            <div className="company-footer">
              <Link to="/admin/employees" className="btn btn-outline btn-sm" style={{ width: "100%" }}>
                + Add New Staff Member
              </Link>
            </div>
          )}
        </div>
      </div>

      <div className="table-card">
        <div className="table-card-header">
          <h3 className="table-card-title">Live Attendance Feed</h3>
          <Link to="/admin/attendance" className="table-card-link">
            View All Records &rarr;
          </Link>
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Shift</th>
                <th>Punch In</th>
                <th>Punch Out</th>
                <th>Duration</th>
                <th>Status</th>
                <th>Comp Off</th>
              </tr>
            </thead>
            <tbody>
              {data.recent_attendances.length > 0 ? (
                data.recent_attendances.map((rec) => (
                  <tr key={rec.id}>
                    <td>
                      <div className="cell-employee">
                        <div className="cell-avatar">{(rec.employee_name?.[0] || "E").toUpperCase()}</div>
                        <div>
                          <div style={{ fontWeight: 600 }}>{rec.employee_name}</div>
                          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
                            {rec.employee_id}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-secondary">{rec.shift}</span>
                    </td>
                    <td>{rec.punch_in_display || "-"}</td>
                    <td>{rec.punch_out_display || "-"}</td>
                    <td>
                      <span className="hours-highlight">{rec.formatted_hours}</span>
                    </td>
                    <td>
                      {rec.status === "Absent" ? (
                        <span className="badge badge-danger">Absent</span>
                      ) : rec.status === "Punch In" || rec.is_active ? (
                        <span className="badge badge-info">Punch In</span>
                      ) : (
                        <span className="badge badge-success">Punch Out</span>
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
                  <td colSpan={7} style={{ textAlign: "center", padding: "2.75rem", color: "var(--text-muted)" }}>
                    No attendance records found yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
