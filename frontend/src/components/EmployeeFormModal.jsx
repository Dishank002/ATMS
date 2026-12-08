import React, { useEffect, useState } from "react";
import { apiRequest } from "../api/client";
import SearchableMultiSelect from "./SearchableMultiSelect";

export default function EmployeeFormModal({
  open,
  onClose,
  employee = null,
  availableManagers,
  isSuperAdmin,
  onSaved,
}) {
  const isEdit = Boolean(employee);
  const [form, setForm] = useState({
    employee_id: "",
    name: "",
    email: "",
    password: "",
    role: "employee",
    company: "",
    designation: "",
    phone: "",
    joining_date: "",
    reporting_managers: [],
    is_active: true,
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    if (employee) {
      setForm({
        employee_id: employee.employee_id || "",
        name: employee.name || "",
        email: employee.email || "",
        password: "",
        role: employee.role || "employee",
        company: employee.company || "",
        designation: employee.designation || "",
        phone: employee.phone || "",
        joining_date: employee.joining_date || "",
        reporting_managers: employee.reporting_manager_ids || [],
        is_active: Boolean(employee.is_active),
      });
    } else {
      setForm({
        employee_id: "",
        name: "",
        email: "",
        password: "",
        role: "employee",
        company: "",
        designation: "",
        phone: "",
        joining_date: "",
        reporting_managers: [],
        is_active: true,
      });
    }
  }, [open, employee]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const payload = {
        name: form.name,
        email: form.email,
        password: form.password,
        role: form.role,
        company: form.company,
        designation: form.designation,
        phone: form.phone,
        joining_date: form.joining_date,
        reporting_managers: form.role === "employee" ? form.reporting_managers : [],
        ...(isEdit ? { is_active: form.is_active } : {}),
      };
      const res = isEdit
        ? await apiRequest(`/admin/employees/${employee.id}`, { method: "PUT", body: payload })
        : await apiRequest("/admin/employees", { method: "POST", body: payload });
      onSaved(res.message);
      onClose();
    } catch (err) {
      setError(err.message || "Unable to save employee.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-overlay active"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-content">
        <div className="modal-header">
          <h3 className="modal-title">{isEdit ? "Edit Employee Information" : "Add New Employee"}</h3>
          <button type="button" className="modal-close-btn" onClick={onClose}>
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className={isEdit ? "form-row-3col" : "form-row-2col"}>
              {isEdit && (
                <div className="form-group">
                  <label className="form-label">Employee ID *</label>
                  <input
                    type="text"
                    className="form-control"
                    value={form.employee_id}
                    readOnly
                    style={{ backgroundColor: "var(--bg-alt)" }}
                    required
                  />
                </div>
              )}

              <div className="form-group">
                <label className="form-label">Role *</label>
                <select
                  className="form-select"
                  value={form.role}
                  onChange={(e) => {
                    const nextRole = e.target.value;
                    setForm((f) => ({
                      ...f,
                      role: nextRole,
                      joining_date: nextRole === "employee" ? f.joining_date : "",
                      reporting_managers: nextRole === "employee" ? f.reporting_managers : [],
                    }));
                  }}
                  required
                >
                  <option value="employee">Employee</option>
                  {isSuperAdmin && (
                    <>
                      <option value="admin">Admin (Manager)</option>
                      <option value="external_admin">External Admin (Vendor HR)</option>
                      <option value="super_admin">Super Admin</option>
                    </>
                  )}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Company</label>
                <input
                  type="text"
                  className="form-control"
                  value={form.company}
                  onChange={(e) => setForm((f) => ({ ...f, company: e.target.value }))}
                  placeholder="e.g. Mahindra Auto / Tech Corp"
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Full Name *</label>
              <input
                type="text"
                className="form-control"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Jane Doe"
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Email Address *</label>
              <input
                type="email"
                className="form-control"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="e.g. jane@company.com"
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">
                {isEdit ? "Change Password" : "Initial Password *"}
              </label>
              <input
                type="password"
                className="form-control"
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                placeholder={isEdit ? "Leave blank to keep existing password" : "Set temporary password"}
                required={!isEdit}
              />
              {isEdit && (
                <div className="form-hint">Only enter a new password if you wish to reset it.</div>
              )}
            </div>

            <div className="form-row-3col">
              <div className="form-group">
                <label className="form-label">Designation</label>
                <input
                  type="text"
                  className="form-control"
                  value={form.designation}
                  onChange={(e) => setForm((f) => ({ ...f, designation: e.target.value }))}
                  placeholder="e.g. Software Engineer"
                />
              </div>

              {form.role === "employee" && (
                <div className="form-group">
                  <label className="form-label">Joining Date</label>
                  <input
                    type="date"
                    className="form-control"
                    value={form.joining_date}
                    onChange={(e) => setForm((f) => ({ ...f, joining_date: e.target.value }))}
                  />
                </div>
              )}

              <div className="form-group">
                <label className="form-label">Contact Phone</label>
                <input
                  type="tel"
                  className="form-control"
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="e.g. +1 555-0199"
                />
              </div>
            </div>

            {form.role === "employee" && (
              <div className="form-group mb-3">
                <label className="form-label">Reporting Managers</label>
                <SearchableMultiSelect
                  options={availableManagers}
                  selectedIds={form.reporting_managers}
                  onChange={(ids) => setForm((f) => ({ ...f, reporting_managers: ids }))}
                />
              </div>
            )}

            {isEdit && (
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginTop: "1rem" }}>
                <input
                  type="checkbox"
                  id="edit_is_active"
                  checked={form.is_active}
                  onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                  style={{ width: "1.1rem", height: "1.1rem", accentColor: "var(--primary)" }}
                />
                <label htmlFor="edit_is_active" style={{ fontWeight: 600, fontSize: "0.9rem", cursor: "pointer" }}>
                  Account Active (Employee can log in)
                </label>
              </div>
            )}
          </div>

          <div className="modal-footer">
            {error && (
              <div style={{ color: "var(--danger)", fontSize: "0.85rem", marginRight: "auto", fontWeight: 600 }}>
                {error}
              </div>
            )}
            <button type="button" className="btn btn-outline" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? "Saving..." : isEdit ? "Save Changes" : "Create Account"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
