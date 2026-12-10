export const APP_CONFIG = {
  appName: import.meta.env.VITE_APP_NAME || "LOCDOCT",
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || "",
  neonAuthUrl: import.meta.env.VITE_NEON_AUTH_URL || "",
  mapTileUrl:
    import.meta.env.VITE_MAP_TILE_URL || "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  mapTileAttribution:
    import.meta.env.VITE_MAP_TILE_ATTRIBUTION ||
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  photonUrl: import.meta.env.VITE_PHOTON_URL || "https://photon.komoot.io",
} as const;
