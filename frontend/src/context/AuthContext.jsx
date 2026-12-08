import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest, setCsrfToken } from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [pendingRegularizations, setPendingRegularizations] = useState(0);
  const [loading, setLoading] = useState(true);
  const [flash, setFlash] = useState(null);

  const showFlash = useCallback((message, type = "info") => {
    setFlash({ message, type, id: Date.now() });
  }, []);

  const clearFlash = useCallback(() => {
    setFlash(null);
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const data = await apiRequest("/auth/me");
      if (data.csrf_token) setCsrfToken(data.csrf_token);
      setUser(data.authenticated ? data.user : null);
      setPendingRegularizations(data.pending_regularizations || 0);
      return data.authenticated ? data.user : null;
    } catch {
      setUser(null);
      setPendingRegularizations(0);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const login = useCallback(async (identifier, password) => {
    const data = await apiRequest("/auth/login", {
      method: "POST",
      body: { identifier, password },
    });
    if (data.csrf_token) setCsrfToken(data.csrf_token);
    setUser(data.user);
    setPendingRegularizations(data.pending_regularizations || 0);
    showFlash(data.message || `Welcome back, ${data.user.name}!`, "success");
    return data.user;
  }, [showFlash]);

  const logout = useCallback(async (message = "You have been signed out successfully.") => {
    try {
      const data = await apiRequest("/auth/logout", { method: "POST" });
      if (data.csrf_token) setCsrfToken(data.csrf_token);
    } catch {
      // Clear local state regardless of server logout errors
    }
    setUser(null);
    setPendingRegularizations(0);
    if (message) showFlash(message, "info");
  }, [showFlash]);

  // 60-minute inactivity auto-logout strictly when authenticated
  useEffect(() => {
    if (!user) return undefined;
    let timerId;
    const resetTimer = () => {
      clearTimeout(timerId);
      timerId = setTimeout(() => {
        logout("Session timed out due to inactivity.");
      }, 60 * 60 * 1000);
    };
    const events = ["mousemove", "keypress", "click", "scroll"];
    events.forEach((evt) => window.addEventListener(evt, resetTimer, { passive: true }));
    resetTimer();
    return () => {
      clearTimeout(timerId);
      events.forEach((evt) => window.removeEventListener(evt, resetTimer));
    };
  }, [user, logout]);

  const role = user?.role || null;
  const value = {
    user,
    loading,
    isAuthenticated: Boolean(user),
    isAdmin: ["super_admin", "admin", "external_admin"].includes(role),
    isSuperAdmin: role === "super_admin",
    isManager: role === "admin",
    isExternalAdmin: role === "external_admin",
    pendingRegularizations,
    flash,
    showFlash,
    clearFlash,
    refreshAuth,
    login,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
