import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type {
  DoctorRegisterFormValues,
  LoginFormValues,
  RegisterFormValues,
} from "../schemas/authSchema";
import {
  isNeonAuthEnabled,
  signInWithNeonAuth,
  signOutNeonAuth,
  signUpWithNeonAuth,
} from "../lib/neonAuth";
import { registerUnauthorizedHandler, setAccessToken } from "../services/apiClient";
import * as authService from "../services/authService";
import type { AuthResponse, AuthUser, UserRole } from "../types/api";
import { queryClient } from "../app/queryClient";

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  sessionExpired: boolean;
  neonAuthEnabled: boolean;
  clearSessionExpired: () => void;
  login: (payload: LoginFormValues) => Promise<AuthUser>;
  loginWithNeonAuth: (payload: LoginFormValues) => Promise<AuthUser>;
  registerPatient: (payload: RegisterFormValues) => Promise<AuthUser>;
  registerDoctor: (payload: RegisterFormValues | DoctorRegisterFormValues) => Promise<AuthUser>;
  registerWithNeonAuth: (
    payload: RegisterFormValues & { role: UserRole },
  ) => Promise<AuthUser>;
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
      // Drop cached responses so another account cannot read the previous
      // user's medical data from the shared in-memory cache.
      queryClient.clear();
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

  const loginWithNeonAuth = useCallback(
    async (payload: LoginFormValues) => {
      const neonToken = await signInWithNeonAuth(payload.email, payload.password);
      const data = await authService.exchangeNeonAuthSession({ neon_token: neonToken });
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
    async (payload: RegisterFormValues | DoctorRegisterFormValues) => {
      const data = await authService.registerDoctor(payload);
      return applyAuthResponse(data);
    },
    [applyAuthResponse],
  );

  const registerWithNeonAuth = useCallback(
    async (payload: RegisterFormValues & { role: UserRole }) => {
      const neonToken = await signUpWithNeonAuth({
        email: payload.email,
        password: payload.password,
        name: payload.full_name,
      });
      const data = await authService.exchangeNeonAuthSession({
        neon_token: neonToken,
        role: payload.role,
        phone: payload.phone,
        full_name: payload.full_name,
      });
      return applyAuthResponse(data);
    },
    [applyAuthResponse],
  );

  const logout = useCallback(async () => {
    try {
      await Promise.allSettled([authService.logout(), signOutNeonAuth()]);
    } finally {
      setAccessToken(null);
      setUser(null);
      setSessionExpired(false);
      queryClient.clear();
    }
  }, []);

  const logoutAll = useCallback(async () => {
    try {
      await Promise.allSettled([authService.logoutAll(), signOutNeonAuth()]);
    } finally {
      setAccessToken(null);
      setUser(null);
      setSessionExpired(false);
      queryClient.clear();
    }
  }, []);

  const clearSessionExpired = useCallback(() => setSessionExpired(false), []);
  const neonAuthEnabled = isNeonAuthEnabled();

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: user !== null,
      isLoading,
      sessionExpired,
      neonAuthEnabled,
      clearSessionExpired,
      login,
      loginWithNeonAuth,
      registerPatient,
      registerDoctor,
      registerWithNeonAuth,
      logout,
      logoutAll,
    }),
    [
      user,
      isLoading,
      sessionExpired,
      neonAuthEnabled,
      clearSessionExpired,
      login,
      loginWithNeonAuth,
      registerPatient,
      registerDoctor,
      registerWithNeonAuth,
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
