import React, { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import ChangePasswordModal from "./ChangePasswordModal";
import FlashBanner from "./FlashBanner";

const ICONS = {
  dashboard: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </svg>
  ),
  employees: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  ),
  attendance: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  ),
  regularizations: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </svg>
  ),
  history: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 15 14" />
    </svg>
  ),
  face: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7V5a2 2 0 0 1 2-2h2" />
      <path d="M17 3h2a2 2 0 0 1 2 2v2" />
      <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
      <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
      <circle cx="12" cy="11" r="3" />
      <path d="M7.5 17a4.5 4.5 0 0 1 9 0" />
    </svg>
  ),
  work: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </svg>
  ),
};

function getPageLabel(pathname) {
  if (pathname.startsWith("/admin/dashboard")) return "Executive Overview";
  if (pathname.startsWith("/admin/employees") && pathname.includes("/worklog")) return "Employee Tasksheet";
  if (pathname.startsWith("/admin/employees")) return "Workforce Directory";
  if (pathname.startsWith("/admin/attendance")) return "Master Attendance";
  if (pathname.startsWith("/admin/regularizations")) return "Regularization Approvals";
  if (pathname.startsWith("/employee/dashboard")) return "Punch Portal";
  if (pathname.startsWith("/employee/history")) return "Attendance History";
  if (pathname.startsWith("/employee/regularization")) return "Regularization";
  if (pathname.startsWith("/employee/register-face")) return "Biometric Enrollment";
  if (pathname.startsWith("/employee/my-work")) return "My Tasksheet";
  return "AttendTrack Workspace";
}

export default function Layout() {
  const {
    user,
    isAuthenticated,
    isSuperAdmin,
    isManager,
    isExternalAdmin,
    pendingRegularizations,
    logout,
  } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const menuRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, []);

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate("/login");
  };

  const todayDisplay = new Date().toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  const navItems = isExternalAdmin
    ? [
        { to: "/admin/dashboard", label: "Dashboard", icon: ICONS.dashboard },
        { to: "/admin/employees", label: "Vendor Staff", icon: ICONS.employees },
        { to: "/admin/attendance", label: "Attendance Records", icon: ICONS.attendance },
      ]
    : isManager
    ? [
        { to: "/admin/dashboard", label: "Dashboard", icon: ICONS.dashboard },
        { to: "/admin/employees", label: "My Team", icon: ICONS.employees },
        { to: "/admin/attendance", label: "Attendance Records", icon: ICONS.attendance },
        { to: "/admin/regularizations", label: "Regularizations", icon: ICONS.regularizations, badge: pendingRegularizations },
      ]
    : isSuperAdmin
    ? [
        { to: "/admin/dashboard", label: "Dashboard", icon: ICONS.dashboard },
        { to: "/admin/employees", label: "Employees", icon: ICONS.employees },
        { to: "/admin/attendance", label: "Attendance Records", icon: ICONS.attendance },
        { to: "/admin/regularizations", label: "Regularizations", icon: ICONS.regularizations, badge: pendingRegularizations },
      ]
    : [
        { to: "/employee/dashboard", label: "Punch Portal", icon: ICONS.dashboard },
        { to: "/employee/history", label: "My History", icon: ICONS.history },
        { to: "/employee/regularization", label: "Regularization", icon: ICONS.regularizations },
        ...(!user?.face_registered
          ? [{ to: "/employee/register-face", label: "Register Face", icon: ICONS.face }]
          : []),
        { to: "/employee/my-work", label: "My Work", icon: ICONS.work },
      ];

  return (
    <div className={`app-shell ${!isAuthenticated ? "guest-shell" : ""} ${sidebarCollapsed ? "sidebar-is-collapsed" : ""}`}>
      {isAuthenticated && (
        <>
          <div
            className={`sidebar-backdrop ${mobileNavOpen ? "active" : ""}`}
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className={`sidebar ${sidebarCollapsed ? "collapsed" : ""} ${mobileNavOpen ? "mobile-open" : ""}`}>
            <div className="sidebar-header">
              <Link to="/" className="nav-brand">
                <div className="brand-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                </div>
                <div className="brand-text">
                  <span className="brand-name">AttendTrack</span>
                  <span className="brand-tag">Workforce Suite</span>
                </div>
              </Link>

              <button
                type="button"
                className="sidebar-collapse-btn"
                title="Collapse sidebar"
                onClick={() => setSidebarCollapsed(true)}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
            </div>

            <nav className="sidebar-nav">
              <ul className="nav-links">
                {navItems.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
                    >
                      {item.icon}
                      <span className="nav-link-text">{item.label}</span>
                      {item.badge > 0 && <span className="nav-badge">{item.badge}</span>}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="sidebar-footer">
              <div className="sidebar-user-card">
                <div className="user-avatar">{(user?.name?.[0] || "U").toUpperCase()}</div>
                <div className="sidebar-user-meta">
                  <span className="sidebar-user-name">{user?.name}</span>
                  <span className="sidebar-user-role">{user?.role_display_name}</span>
                </div>
              </div>
            </div>
          </aside>
        </>
      )}

      <div className="workspace-area">
        <header className="topbar">
          <div className="topbar-left">
            {isAuthenticated ? (
              <>
                <button
                  type="button"
                  className="mobile-menu-btn"
                  aria-label="Open menu"
                  onClick={() => setMobileNavOpen((prev) => !prev)}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                    <line x1="3" y1="6" x2="21" y2="6" />
                    <line x1="3" y1="12" x2="21" y2="12" />
                    <line x1="3" y1="18" x2="21" y2="18" />
                  </svg>
                </button>
                {sidebarCollapsed && (
                  <button
                    type="button"
                    className="desktop-expand-btn"
                    title="Expand sidebar"
                    onClick={() => setSidebarCollapsed(false)}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </button>
                )}
                <div className="topbar-context">
                  <div className="topbar-crumb">
                    <span className="topbar-crumb-dot" />
                    <span>{getPageLabel(location.pathname)}</span>
                  </div>
                </div>
              </>
            ) : (
              <Link to="/" className="nav-brand" style={{ color: "var(--text-main)" }}>
                <div className="brand-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                </div>
                <span className="brand-name" style={{ color: "var(--text-main)" }}>AttendTrack</span>
              </Link>
            )}
          </div>

          <div className="topbar-right">
            {isAuthenticated && user?.role_display_name && (
              <span className="topbar-role-chip">{user.role_display_name}</span>
            )}
            <div className="topbar-date-pill">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="4" width="18" height="18" rx="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
              <span>{todayDisplay}</span>
            </div>

            {isAuthenticated ? (
              <div className="user-menu" ref={menuRef}>
                <button
                  type="button"
                  className="user-menu-trigger"
                  onClick={() => setMenuOpen((prev) => !prev)}
                >
                  <div className="user-trigger-avatar">{(user?.name?.[0] || "U").toUpperCase()}</div>
                  <span className="user-trigger-name">{user?.name}</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>

                <div className={`user-dropdown ${menuOpen ? "show" : ""}`}>
                  <div className="user-badge">
                    <div className="user-avatar">{(user?.name?.[0] || "U").toUpperCase()}</div>
                    <div className="user-info">
                      <span className="user-name">{user?.name}</span>
                      <span className={`role-pill ${user?.role}`}>{user?.role_display_name}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="user-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setPasswordModalOpen(true);
                    }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                    <span>Change Password</span>
                  </button>

                  <button
                    type="button"
                    className="user-menu-item logout-item"
                    onClick={handleLogout}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                      <polyline points="16 17 21 12 16 7" />
                      <line x1="21" y1="12" x2="9" y2="12" />
                    </svg>
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            ) : (
              <Link to="/login" className="btn btn-primary btn-sm">
                Sign In
              </Link>
            )}
          </div>
        </header>

        <main className="main-wrapper">
          <FlashBanner />
          <Outlet />
        </main>

        <ChangePasswordModal open={passwordModalOpen} onClose={() => setPasswordModalOpen(false)} />

        <footer className="footer">
          <span>&copy; 2026 AttendTrack System &bull; Mahindra &amp; Mahindra</span>
          <span>Enterprise Workforce Portal</span>
        </footer>
      </div>
    </div>
  );
}
