import React, { useMemo, useState } from "react";

export default function DataTable({
  columns,
  data,
  rowKey,
  emptyMessage = "No records found.",
  searchPlaceholder = "Search records...",
  searchableText,
}) {
  const [search, setSearch] = useState("");
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data;
    return data.filter((row) => {
      if (searchableText) return searchableText(row).toLowerCase().includes(q);
      return JSON.stringify(row).toLowerCase().includes(q);
    });
  }, [data, search, searchableText]);

  const effectiveSize = pageSize === -1 ? Math.max(1, filtered.length) : pageSize;
  const totalPages = Math.max(1, Math.ceil(filtered.length / effectiveSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * effectiveSize;
  const pagedRows = pageSize === -1 ? filtered : filtered.slice(startIdx, startIdx + effectiveSize);

  const startEntry = filtered.length === 0 ? 0 : startIdx + 1;
  const endEntry = Math.min(startIdx + pagedRows.length, filtered.length);

  return (
    <div className="dataTables_wrapper">
      <div className="dt-top-bar">
        <div className="dt-search-wrap">
          <svg
            className="dt-search-icon"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="search"
            className="dt-search-input"
            placeholder={searchPlaceholder}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="dataTables_info" style={{ fontSize: "0.8rem" }}>
          {filtered.length} {filtered.length === 1 ? "record" : "records"}
        </div>
      </div>

      <div className="table-responsive">
        <table className="data-table">
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.key} style={col.thStyle}>
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pagedRows.length > 0 ? (
              pagedRows.map((row, index) => (
                <tr key={rowKey ? rowKey(row, index) : index}>
                  {columns.map((col) => (
                    <td key={col.key} style={col.tdStyle}>
                      {col.render ? col.render(row) : row[col.key]}
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td
                  colSpan={columns.length}
                  style={{ textAlign: "center", padding: "3.25rem 1.5rem", color: "var(--text-muted)" }}
                >
                  {emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="dt-bottom-wrapper">
        <div className="dataTables_length">
          <label>
            Show{" "}
            <select
              className="dt-length-select"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={-1}>All</option>
            </select>{" "}
            entries
          </label>
        </div>

        <div className="dataTables_info">
          Showing {startEntry} to {endEntry} of {filtered.length} entries
        </div>

        <div className="dataTables_paginate">
          <button
            type="button"
            className={`paginate_button ${safePage <= 1 ? "disabled" : ""}`}
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            aria-label="Previous page"
          >
            &larr;
          </button>
          {Array.from({ length: totalPages }, (_, i) => i + 1)
            .filter((p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1)
            .map((p) => (
              <button
                key={p}
                type="button"
                className={`paginate_button ${p === safePage ? "current" : ""}`}
                onClick={() => setPage(p)}
              >
                {p}
              </button>
            ))}
          <button
            type="button"
            className={`paginate_button ${safePage >= totalPages ? "disabled" : ""}`}
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            aria-label="Next page"
          >
            &rarr;
          </button>
        </div>
      </div>
    </div>
  );
}
