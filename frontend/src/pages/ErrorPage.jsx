import React from "react";
import { Link } from "react-router-dom";

export default function ErrorPage({ code = 404 }) {
  const details = {
    403: {
      title: "Access Denied",
      desc: "You do not have permission to view or access this administrative section.",
      cta: "Back to Safety",
    },
    404: {
      title: "Page Not Found",
      desc: "The requested resource could not be found or has been moved.",
      cta: "Return to Home",
    },
    500: {
      title: "Internal Server Error",
      desc: "An unexpected error occurred. Please try again later or contact the administrator.",
      cta: "Return to Dashboard",
    },
  }[code] || {
    title: "Error",
    desc: "Something went wrong.",
    cta: "Return to Home",
  };

  return (
    <div className="error-container">
      <div className="error-code">{code}</div>
      <h2 className="error-title">{details.title}</h2>
      <p className="error-desc">{details.desc}</p>
      <Link to="/" className="btn btn-primary">
        {details.cta}
      </Link>
    </div>
  );
}
