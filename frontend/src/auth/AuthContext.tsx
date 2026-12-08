import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { auth, onExpired, refreshSession } from "../api";
import type { User } from "../types";

interface AuthState {
  user: User | null;
  ready: boolean; // false until the first silent refresh finishes
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Restore the session from the httpOnly refresh cookie after a page reload.
    refreshSession()
      .then((d) => setUser(d?.user ?? null))
      .finally(() => setReady(true));
    onExpired(() => setUser(null));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const d = await auth.login(email, password);
    setUser(d.user);
  }, []);

  const logout = useCallback(async () => {
    await auth.logout();
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, ready, login, logout }), [user, ready, login, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used inside <AuthProvider>");
  return v;
}
