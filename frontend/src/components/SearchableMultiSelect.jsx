import React, { useEffect, useRef, useState } from "react";

export default function SearchableMultiSelect({ options, selectedIds, onChange }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("click", handleOutside);
    return () => document.removeEventListener("click", handleOutside);
  }, []);

  const selectedSet = new Set((selectedIds || []).map(Number));
  const filtered = options.filter((opt) =>
    `${opt.name} (${opt.employee_id})`.toLowerCase().includes(query.toLowerCase().trim())
  );

  const toggleValue = (id) => {
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((item) => Number(item) !== id));
    } else {
      onChange([...selectedIds, id]);
    }
    setQuery("");
  };

  return (
    <div className={`multi-select-container ${open ? "open" : ""}`} ref={containerRef}>
      <div className="multi-select-box" onClick={() => setOpen((prev) => !prev)}>
        {options
          .filter((o) => selectedSet.has(o.id))
          .map((o) => (
            <span key={o.id} className="multi-select-tag">
              {o.name}
              <span
                className="multi-select-tag-remove"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleValue(o.id);
                }}
              >
                &times;
              </span>
            </span>
          ))}
        <input
          type="text"
          className="multi-select-input"
          placeholder="Search manager..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
        />
      </div>

      <div className={`multi-select-dropdown ${open ? "show" : ""}`}>
        {filtered.map((opt) => (
          <div
            key={opt.id}
            className={`multi-select-option ${selectedSet.has(opt.id) ? "selected" : ""}`}
            onClick={(e) => {
              e.stopPropagation();
              toggleValue(opt.id);
            }}
          >
            <span>
              {opt.name} <small className="text-muted">({opt.employee_id})</small>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
