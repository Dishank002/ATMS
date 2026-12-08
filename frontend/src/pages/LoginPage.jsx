import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import FlashBanner from "../components/FlashBanner";

export default function LoginPage() {
  const { isAuthenticated, isAdmin, login, showFlash } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (isAuthenticated) {
      navigate(isAdmin ? "/admin/dashboard" : "/employee/dashboard", { replace: true });
    }
  }, [isAuthenticated, isAdmin, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      showFlash("Please provide both email/employee ID and password.", "danger");
      return;
    }
    setSubmitting(true);
    try {
      const loggedUser = await login(identifier.trim(), password);
      const from = location.state?.from;
      if (from && typeof from === "string" && from.startsWith("/") && !from.startsWith("//")) {
        navigate(from, { replace: true });
      } else {
        const adminPortal = ["super_admin", "admin", "external_admin"].includes(loggedUser.role);
        navigate(adminPortal ? "/admin/dashboard" : "/employee/dashboard", { replace: true });
      }
    } catch (err) {
      showFlash(err.message || "Invalid credentials. Please verify your ID/Email and password.", "danger");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-body">
      <section className="login-showcase">
        <div className="login-showcase-content">
          <div className="login-showcase-badge">
            <span>AttendTrack Enterprise</span>
          </div>
          <h2>Precision Workforce &amp; Attendance Intelligence</h2>
          <p className="lead">
            A unified executive platform for biometric shift check-ins, real-time workforce visibility, regularization workflows, and daily tasksheets.
          </p>

          <div className="login-features">
            <div className="login-feature-item">
              <div className="login-feature-icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M3 7V5a2 2 0 0 1 2-2h2" />
                  <path d="M17 3h2a2 2 0 0 1 2 2v2" />
                  <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
                  <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
                  <circle cx="12" cy="11" r="3" />
                </svg>
              </div>
              <div>
                <div className="login-feature-title">Biometric Face Verification</div>
                <div className="login-feature-desc">Instant webcam identity validation for secure Punch In &amp; Punch Out.</div>
              </div>
            </div>

            <div className="login-feature-item">
              <div className="login-feature-icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
              </div>
              <div>
                <div className="login-feature-title">Shift, Holiday &amp; Comp-Off Tracking</div>
                <div className="login-feature-desc">Automated working hours, Sunday shift credits, and interactive calendars.</div>
              </div>
            </div>

            <div className="login-feature-item">
              <div className="login-feature-icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" y1="13" x2="8" y2="13" />
                </svg>
              </div>
              <div>
                <div className="login-feature-title">Streamlined Approvals &amp; Tasksheets</div>
                <div className="login-feature-desc">Request punch regularizations and log daily operational deliverables.</div>
              </div>
            </div>
          </div>
        </div>

        <div className="login-showcase-footer">
          <span>&copy; 2026 AttendTrack System</span>
          <span>Mahindra &amp; Mahindra</span>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="login-card-header">
            <div className="login-brand-row">
              <div className="brand-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
              </div>
              <span style={{ fontWeight: 800, fontSize: "1.1rem", color: "var(--text-main)", letterSpacing: "-0.02em" }}>
                AttendTrack
              </span>
            </div>
            <h1>Welcome Back</h1>
            <p>Sign in with your corporate email or Employee ID</p>
          </div>

          <FlashBanner />

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label htmlFor="identifier" className="form-label">
                Email or Employee ID
              </label>
              <div className="input-icon-group">
                <span className="input-icon-left">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                </span>
                <input
                  type="text"
                  id="identifier"
                  className="form-control input-with-icon"
                  placeholder="e.g. admin@company.com"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  required
                  autoFocus
                />
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: "1.5rem" }}>
              <label htmlFor="password" className="form-label">
                Password
              </label>
              <div className="input-icon-group">
                <span className="input-icon-left">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                </span>
                <input
                  type={showPassword ? "text" : "password"}
                  id="password"
                  className="form-control input-with-icon"
                  style={{ paddingRight: "2.5rem" }}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: "100%", padding: "0.8rem 1rem", fontSize: "0.95rem" }}
              disabled={submitting}
            >
              {submitting ? "Signing In..." : "Sign In to Workspace"}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
