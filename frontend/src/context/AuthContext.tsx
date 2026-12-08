import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { LoginFormValues, RegisterFormValues } from "../schemas/authSchema";
import { registerUnauthorizedHandler, setAccessToken } from "../services/apiClient";
import * as authService from "../services/authService";
import type { AuthResponse, AuthUser } from "../types/api";

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  sessionExpired: boolean;
  clearSessionExpired: () => void;
  login: (payload: LoginFormValues) => Promise<AuthUser>;
  registerPatient: (payload: RegisterFormValues) => Promise<AuthUser>;
  registerDoctor: (payload: RegisterFormValues) => Promise<AuthUser>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  children,
  bootstrapSession = true,
}: {
  children: ReactNode;
  bootstrapSession?: boolean;
}) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(bootstrapSession);
  const [sessionExpired, setSessionExpired] = useState<boolean>(false);

  const applyAuthResponse = useCallback((data: AuthResponse): AuthUser => {
    setAccessToken(data.access_token);
    setUser(data.user);
    setSessionExpired(false);
    return data.user;
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      setAccessToken(null);
      setUser(null);
      setSessionExpired(true);
    });
    return () => registerUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    if (!bootstrapSession) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    authService
      .refreshSession()
      .then((data) => {
        if (!cancelled) {
          applyAuthResponse(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAccessToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [applyAuthResponse, bootstrapSession]);

  const login = useCallback(
    async (payload: LoginFormValues) => {
      const data = await authService.login(payload);
      return applyAuthResponse(data);
    },
    [applyAuthResponse],
  );

  const registerPatient = useCallback(
    async (payload: RegisterFormValues) => {
      const data = await authService.registerPatient(payload);
      return applyAuthResponse(data);
    },
    [applyAuthResponse],
  );

  const registerDoctor = useCallback(
    async (payload: RegisterFormValues) => {
      const data = await authService.registerDoctor(payload);
      return applyAuthResponse(data);
    },
    [applyAuthResponse],
  );

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } finally {
      setAccessToken(null);
      setUser(null);
      setSessionExpired(false);
    }
  }, []);

  const logoutAll = useCallback(async () => {
    try {
      await authService.logoutAll();
    } finally {
      setAccessToken(null);
      setUser(null);
      setSessionExpired(false);
    }
  }, []);

  const clearSessionExpired = useCallback(() => setSessionExpired(false), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: user !== null,
      isLoading,
      sessionExpired,
      clearSessionExpired,
      login,
      registerPatient,
      registerDoctor,
      logout,
      logoutAll,
    }),
    [
      user,
      isLoading,
      sessionExpired,
      clearSessionExpired,
      login,
      registerPatient,
      registerDoctor,
      logout,
      logoutAll,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
