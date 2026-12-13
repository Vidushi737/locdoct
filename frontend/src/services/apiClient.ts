import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import { APP_CONFIG } from "../app/config";
import type { ApiErrorEnvelope, AuthResponse, NormalizedApiError } from "../types/api";
import { generateRequestId } from "../utils/requestId";

type UnauthorizedHandler = () => void;

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

let accessTokenInMemory: string | null = null;
let onUnauthorizedHook: UnauthorizedHandler | null = null;
let inflightRefreshPromise: Promise<string> | null = null;

export function setAccessToken(token: string | null): void {
  accessTokenInMemory = token;
}

export function getAccessToken(): string | null {
  return accessTokenInMemory;
}

export function registerUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  onUnauthorizedHook = handler;
}

export function normalizeAxiosError(error: unknown): NormalizedApiError {
  if (axios.isAxiosError(error)) {
    const axiosErr = error as AxiosError<ApiErrorEnvelope & Partial<Record<string, unknown>>>;
    const status = axiosErr.response?.status ?? 0;
    const data = axiosErr.response?.data;
    const headerRequestId = axiosErr.response?.headers?.["x-request-id"] as string | undefined;

    if (data && typeof data === "object" && "error" in data && data.error) {
      return {
        status,
        code: data.error.code || "API_ERROR",
        message: data.error.message || axiosErr.message,
        requestId: data.error.request_id || headerRequestId,
      };
    }

    const isTimeout =
      axiosErr.code === "ECONNABORTED" || axiosErr.code === "ETIMEDOUT";
    if (isTimeout) {
      return {
        status,
        code: "REQUEST_TIMEOUT",
        message: "The request timed out. Please check your connection and try again.",
        requestId: headerRequestId,
      };
    }

    if (status >= 500) {
      return {
        status,
        code: `HTTP_${status}`,
        message: "The server is temporarily unavailable. Please try again in a moment.",
        requestId: headerRequestId,
      };
    }

    if (!status) {
      return {
        status,
        code: "NETWORK_ERROR",
        message:
          "Unable to reach the server. Please check your internet connection and try again.",
        requestId: headerRequestId,
      };
    }

    return {
      status,
      code: `HTTP_${status}`,
      message: axiosErr.message || "The request could not be completed.",
      requestId: headerRequestId,
    };
  }

  return {
    status: 0,
    code: "UNKNOWN_ERROR",
    message: error instanceof Error ? error.message : "An unexpected error occurred.",
  };
}

export const apiClient = axios.create({
  baseURL: APP_CONFIG.apiBaseUrl,
  timeout: 15000,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
    "X-Requested-With": "XMLHttpRequest",
  },
});

const AUTH_NO_REFRESH_PATHS = [
  "/api/v1/auth/login",
  "/api/v1/auth/register/",
  "/api/v1/auth/refresh",
  "/api/v1/auth/forgot-password",
  "/api/v1/auth/reset-password",
  "/api/v1/auth/verify-email",
];

async function refreshAccessTokenSingleFlight(): Promise<string> {
  if (!inflightRefreshPromise) {
    inflightRefreshPromise = apiClient
      .post<AuthResponse>("/api/v1/auth/refresh")
      .then((resp) => {
        const nextToken = resp.data.access_token;
        setAccessToken(nextToken);
        return nextToken;
      })
      .finally(() => {
        inflightRefreshPromise = null;
      });
  }
  return inflightRefreshPromise;
}

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (!config.headers["X-Request-ID"]) {
    config.headers["X-Request-ID"] = generateRequestId();
  }
  if (!config.headers["X-Requested-With"]) {
    config.headers["X-Requested-With"] = "XMLHttpRequest";
  }
  if (accessTokenInMemory && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${accessTokenInMemory}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (axios.isAxiosError(error)) {
      const originalConfig = error.config as RetryableRequestConfig | undefined;
      const status = error.response?.status;
      const url = originalConfig?.url || "";
      const skipRefresh = AUTH_NO_REFRESH_PATHS.some((prefix) => url.includes(prefix));

      if (status === 401 && originalConfig && !originalConfig._retry && !skipRefresh) {
        originalConfig._retry = true;
        try {
          const newToken = await refreshAccessTokenSingleFlight();
          originalConfig.headers.Authorization = `Bearer ${newToken}`;
          return await apiClient(originalConfig);
        } catch {
          setAccessToken(null);
          if (onUnauthorizedHook) {
            onUnauthorizedHook();
          }
        }
      }
    }

    const normalized = normalizeAxiosError(error);
    return Promise.reject(normalized);
  },
);
