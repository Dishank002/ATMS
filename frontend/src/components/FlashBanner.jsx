import React, { useEffect } from "react";
import { useAuth } from "../context/AuthContext";

export default function FlashBanner() {
  const { flash, clearFlash } = useAuth();

  useEffect(() => {
    if (!flash) return undefined;
    const timer = setTimeout(() => {
      clearFlash();
    }, 5000);
    return () => clearTimeout(timer);
  }, [flash, clearFlash]);

  if (!flash) return null;

  const type = flash.type || "info";

  return (
    <div className="flash-container">
      <div className={`alert alert-${type}`}>
        <div className="alert-content">
          {type === "success" ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
          ) : type === "danger" ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="15" y1="9" x2="9" y2="15" />
              <line x1="9" y1="9" x2="15" y2="15" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
          )}
          <span>{flash.message}</span>
        </div>
        <button type="button" className="alert-close" onClick={clearFlash} aria-label="Dismiss notification">
          &times;
        </button>
      </div>
    </div>
  );
}
