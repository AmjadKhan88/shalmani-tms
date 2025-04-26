import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await api.auth.me();
        if (active) setUser(response.data.user);
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleExpired = () => setUser(null);
    window.addEventListener("tms:session-expired", handleExpired);
    return () => window.removeEventListener("tms:session-expired", handleExpired);
  }, []);

  const login = useCallback(async (email, password) => {
    const response = await api.auth.login(email, password);
    setUser(response.data.user);
    return response.data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.auth.logout();
    } catch {
      // Signing out locally still succeeds if the API session already expired.
    } finally {
      setUser(null);
    }
  }, []);

  const canWrite = user?.role === "admin" || user?.role === "accountant";

  const value = useMemo(
    () => ({ user, loading, canWrite, login, logout, setUser }),
    [user, loading, canWrite, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
