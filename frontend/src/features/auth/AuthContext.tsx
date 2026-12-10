import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { auth, onExpired, onLogoutInAnotherTab, refreshSession } from "../../api/client";
import type { Profile, User } from "../../api/types";

interface AuthState {
  user: User | null;
  ready: boolean; // false until the first silent refresh finishes
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<User | null>;
  updateProfile: (patch: Partial<Profile>) => Promise<User>;
  saveConsents: (acceptTerms: boolean, consentRecording: boolean) => Promise<User>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async (): Promise<User | null> => {
    const d = await refreshSession();
    const u = d?.user ?? null;
    setUser(u);
    return u;
  }, []);

  useEffect(() => {
    // Restore the session from the httpOnly refresh cookie after a page reload.
    refresh().finally(() => setReady(true));
    onExpired(() => setUser(null));
    onLogoutInAnotherTab(() => setUser(null)); // logging out in one tab logs out every tab
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    const d = await auth.login(email, password);
    setUser(d.user);
  }, []);

  const logout = useCallback(async () => {
    await auth.logout();
    setUser(null);
  }, []);

  const updateProfile = useCallback(async (patch: Partial<Profile>) => {
    const updated = await auth.updateProfile(patch);
    setUser(updated);
    return updated;
  }, []);

  const saveConsents = useCallback(async (acceptTerms: boolean, consentRecording: boolean) => {
    const updated = await auth.saveConsents(acceptTerms, consentRecording);
    setUser(updated);
    return updated;
  }, []);

  const value = useMemo(
    () => ({ user, ready, login, logout, refresh, updateProfile, saveConsents }),
    [user, ready, login, logout, refresh, updateProfile, saveConsents],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used inside <AuthProvider>");
  return v;
}
