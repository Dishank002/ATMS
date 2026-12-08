import React from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import Layout from "./components/Layout";
import LoginPage from "./pages/LoginPage";
import EmployeeDashboardPage from "./pages/EmployeeDashboardPage";
import EmployeeHistoryPage from "./pages/EmployeeHistoryPage";
import EmployeeRegularizationPage from "./pages/EmployeeRegularizationPage";
import RegisterFacePage from "./pages/RegisterFacePage";
import MyWorkPage from "./pages/MyWorkPage";
import AdminDashboardPage from "./pages/AdminDashboardPage";
import AdminEmployeesPage from "./pages/AdminEmployeesPage";
import AdminAttendancePage from "./pages/AdminAttendancePage";
import AdminRegularizationsPage from "./pages/AdminRegularizationsPage";
import ErrorPage from "./pages/ErrorPage";

function PageLoader() {
  return (
    <div className="loading-state">
      <div className="loading-spinner" />
      <span>Loading workspace...</span>
    </div>
  );
}

function HomeRedirect() {
  const { loading, isAuthenticated, isAdmin } = useAuth();
  if (loading) return <PageLoader />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <Navigate to={isAdmin ? "/admin/dashboard" : "/employee/dashboard"} replace />;
}

function RequireAuth({ children, adminOnly = false }) {
  const { loading, isAuthenticated, isAdmin } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoader />;
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  if (adminOnly && !isAdmin) {
    return <ErrorPage code={403} />;
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<Layout />}>
            <Route path="/" element={<HomeRedirect />} />

            <Route
              path="/employee/dashboard"
              element={
                <RequireAuth>
                  <EmployeeDashboardPage />
                </RequireAuth>
              }
            />
            <Route
              path="/employee/history"
              element={
                <RequireAuth>
                  <EmployeeHistoryPage />
                </RequireAuth>
              }
            />
            <Route
              path="/employee/regularization"
              element={
                <RequireAuth>
                  <EmployeeRegularizationPage />
                </RequireAuth>
              }
            />
            <Route
              path="/employee/register-face"
              element={
                <RequireAuth>
                  <RegisterFacePage />
                </RequireAuth>
              }
            />
            <Route
              path="/employee/my-work"
              element={
                <RequireAuth>
                  <MyWorkPage readonly={false} />
                </RequireAuth>
              }
            />

            <Route
              path="/admin/dashboard"
              element={
                <RequireAuth adminOnly>
                  <AdminDashboardPage />
                </RequireAuth>
              }
            />
            <Route
              path="/admin/employees"
              element={
                <RequireAuth adminOnly>
                  <AdminEmployeesPage />
                </RequireAuth>
              }
            />
            <Route
              path="/admin/employees/:userId/worklog"
              element={
                <RequireAuth adminOnly>
                  <MyWorkPage readonly />
                </RequireAuth>
              }
            />
            <Route
              path="/admin/attendance"
              element={
                <RequireAuth adminOnly>
                  <AdminAttendancePage />
                </RequireAuth>
              }
            />
            <Route
              path="/admin/regularizations"
              element={
                <RequireAuth adminOnly>
                  <AdminRegularizationsPage />
                </RequireAuth>
              }
            />

            <Route path="/403" element={<ErrorPage code={403} />} />
            <Route path="/500" element={<ErrorPage code={500} />} />
            <Route path="*" element={<ErrorPage code={404} />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
