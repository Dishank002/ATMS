import React, { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import DataTable from "../components/DataTable";

export default function AdminRegularizationsPage() {
  const { isExternalAdmin, refreshAuth, showFlash } = useAuth();
  const [requests, setRequests] = useState([]);
  const [comments, setComments] = useState({});

  const loadRequests = useCallback(async () => {
    try {
      const data = await apiRequest("/admin/regularizations");
      setRequests(data.requests || []);
    } catch (err) {
      showFlash(err.message || "Failed to load regularization requests.", "danger");
    }
  }, [showFlash]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const handleReview = async (requestId, decision) => {
    try {
      const res = await apiRequest(`/admin/regularizations/${requestId}/review`, {
        method: "POST",
        body: { decision, admin_comment: comments[requestId] || "" },
      });
      showFlash(res.message, "success");
      await loadRequests();
      await refreshAuth();
    } catch (err) {
      showFlash(err.message || "Unable to review regularization request.", "danger");
      await loadRequests();
    }
  };

  const columns = [
    {
      key: "employee",
      label: "Employee",
      render: (item) => (
        <>
          <strong>{item.employee_name}</strong>
          <br />
          <small>{item.employee_id}</small>
        </>
      ),
    },
    { key: "date", label: "Date", render: (item) => item.request_date_display },
    {
      key: "punches",
      label: "Requested Punches",
      render: (item) => (
        <>
          {item.requested_punches}
          <br />
          <small>{item.shift}</small>
        </>
      ),
    },
    { key: "reason", label: "Reason" },
    {
      key: "status",
      label: "Status",
      render: (item) => (
        <>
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
          {item.admin_comment && (
            <>
              <br />
              <small>{item.admin_comment}</small>
            </>
          )}
        </>
      ),
    },
    {
      key: "review",
      label: "Review",
      render: (item) =>
        item.status === "Pending" ? (
          isExternalAdmin ? (
            <span className="badge badge-warning">Awaiting Manager Review</span>
          ) : (
            <div>
              <input
                type="text"
                className="form-control"
                placeholder="Comment (optional)"
                style={{ marginBottom: ".4rem" }}
                value={comments[item.id] || ""}
                onChange={(e) => setComments((c) => ({ ...c, [item.id]: e.target.value }))}
              />
              <div style={{ display: "flex", gap: "0.4rem" }}>
                <button
                  type="button"
                  className="btn btn-success btn-sm"
                  onClick={() => handleReview(item.id, "approve")}
                >
                  Approve
                </button>
                <button
                  type="button"
                  className="btn btn-danger-outline btn-sm"
                  onClick={() => handleReview(item.id, "reject")}
                >
                  Reject
                </button>
              </div>
            </div>
          )
        ) : (
          <div style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
            <strong>{item.status}</strong>
            {item.reviewer_name && <div>by {item.reviewer_name}</div>}
            {item.reviewed_at && <small>{item.reviewed_at}</small>}
          </div>
        ),
    },
  ];

  return (
    <>
      <div className="page-header">
        <div>
          <span className="page-eyebrow">Approvals Queue</span>
          <h1 className="page-title">Regularization Requests</h1>
          <p className="page-subtitle">Review missed punch corrections submitted by employees.</p>
        </div>
      </div>

      <div className="table-card">
        <div className="table-card-header">
          <h3 className="table-card-title">Submitted Requests</h3>
          <span className="badge badge-secondary">{requests.length} total</span>
        </div>
        <DataTable
          columns={columns}
          data={requests}
          rowKey={(item) => item.id}
          emptyMessage="No regularization requests found."
          searchableText={(item) => `${item.employee_name} ${item.employee_id} ${item.reason} ${item.status}`}
        />
      </div>
    </>
  );
}
