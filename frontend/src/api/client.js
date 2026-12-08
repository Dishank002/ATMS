const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";

let csrfTokenCache = "";

export function setCsrfToken(token) {
  if (token) csrfTokenCache = token;
}

export function getCsrfToken() {
  return csrfTokenCache;
}

export async function ensureCsrfToken() {
  if (csrfTokenCache) return csrfTokenCache;
  const res = await fetch(`${API_BASE}/auth/csrf`, { credentials: "include" });
  if (res.ok) {
    const data = await res.json();
    if (data.csrf_token) csrfTokenCache = data.csrf_token;
  }
  return csrfTokenCache;
}

export async function apiRequest(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = { ...(options.headers || {}) };

  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const token = await ensureCsrfToken();
    if (token) headers["X-CSRFToken"] = token;
  }

  let body = options.body;
  if (body && typeof body === "object" && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    method,
    headers,
    body,
    credentials: "include",
  });

  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const data = await response.json();
    if (data && data.csrf_token) setCsrfToken(data.csrf_token);
    if (!response.ok) {
      const err = new Error(data.message || data.error || "Request failed.");
      err.status = response.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  if (!response.ok) {
    const err = new Error(`Request failed with status ${response.status}`);
    err.status = response.status;
    throw err;
  }

  return response;
}

export function buildApiUrl(path) {
  return `${API_BASE}${path}`;
}
