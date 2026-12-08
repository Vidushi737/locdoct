export const APP_CONFIG = {
  appName: import.meta.env.VITE_APP_NAME || "LOCDOCT",
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || "",
  neonAuthUrl: import.meta.env.VITE_NEON_AUTH_URL || "",
} as const;
