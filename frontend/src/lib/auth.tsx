"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  api,
  clearStoredSession,
  isNativeRuntime,
  readStoredSession,
  SESSION_EXPIRED_EVENT,
  writeStoredSession,
} from "@/lib/api";
import type { UserProfile } from "@/lib/types";

type AuthStatus = "loading" | "authenticated" | "anonymous";

interface AuthContextValue {
  status: AuthStatus;
  user: UserProfile | null;
  signIn: (email: string, password: string) => Promise<UserProfile>;
  signUp: (payload: {
    full_name: string;
    email: string;
    password: string;
    roll_number: string;
    department?: string | null;
    phone?: string | null;
  }) => Promise<UserProfile>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<UserProfile | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      const stored = readStoredSession();
      if (!stored) {
        if (!cancelled) setStatus("anonymous");
        return;
      }
      try {
        const profile = await api.auth.me();
        if (!cancelled) {
          setUser(profile);
          setStatus("authenticated");
        }
      } catch {
        if (!cancelled) {
          clearStoredSession();
          setUser(null);
          setStatus("anonymous");
        }
      }
    }

    void boot();

    const onExpired = () => {
      setUser(null);
      setStatus("anonymous");
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => {
      cancelled = true;
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const login = await api.auth.login(email, password);
    writeStoredSession({
      accessToken: login.access_token,
      refreshToken: login.refresh_token,
    });
    try {
      const profile = await api.auth.me();
      setUser(profile);
      setStatus("authenticated");
      return profile;
    } catch (error) {
      clearStoredSession();
      setUser(null);
      setStatus("anonymous");
      throw error;
    }
  }, []);

  const signUp = useCallback<AuthContextValue["signUp"]>(async (payload) => {
    const registration = await api.auth.register(payload);

    let tokens = {
      accessToken: registration.access_token,
      refreshToken: registration.refresh_token,
    };

    if (isNativeRuntime()) {
      try {
        const login = await api.auth.login(payload.email, payload.password);
        tokens = {
          accessToken: login.access_token,
          refreshToken: login.refresh_token,
        };
      } catch {
        // The account exists even if device binding failed. Keep the
        // registration tokens and let the user retry login from Account.
      }
    }

    writeStoredSession(tokens);
    try {
      const profile = await api.auth.me();
      setUser(profile);
      setStatus("authenticated");
      return profile;
    } catch (error) {
      clearStoredSession();
      setUser(null);
      setStatus("anonymous");
      throw error;
    }
  }, []);

  const signOut = useCallback(async () => {
    const stored = readStoredSession();
    if (stored) {
      try {
        await api.auth.logout(stored.refreshToken);
      } catch {
        // Logout is best-effort; local credentials are cleared regardless.
      }
    }
    clearStoredSession();
    setUser(null);
    setStatus("anonymous");
  }, []);

  const refreshUser = useCallback(async () => {
    const profile = await api.auth.me();
    setUser(profile);
    setStatus("authenticated");
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ status, user, signIn, signUp, signOut, refreshUser }),
    [status, user, signIn, signUp, signOut, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return context;
}
