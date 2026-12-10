import axios from "axios";
import { APP_CONFIG } from "../app/config";
import type {
  ExternalClinicsResponse,
  LocationSearchResponse,
  LocationSuggestion,
  ReverseGeocodeResponse,
} from "../types/api";
import { apiClient } from "./apiClient";

const CACHE_TTL_MS = 1000 * 60 * 30;
const MIN_PHOTON_INTERVAL_MS = 350;

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const searchCache = new Map<string, CacheEntry<LocationSearchResponse>>();
const reverseCache = new Map<string, CacheEntry<ReverseGeocodeResponse>>();
const overpassCache = new Map<string, CacheEntry<ExternalClinicsResponse>>();
let lastPhotonCallAt = 0;

function readCache<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function writeCache<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T): void {
  if (cache.size > 200) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
}

async function throttlePhoton(): Promise<void> {
  const elapsed = Date.now() - lastPhotonCallAt;
  if (elapsed < MIN_PHOTON_INTERVAL_MS) {
    await new Promise((resolve) => setTimeout(resolve, MIN_PHOTON_INTERVAL_MS - elapsed));
  }
  lastPhotonCallAt = Date.now();
}

function parsePhotonFeatureClient(feature: {
  geometry?: { coordinates?: [number, number] };
  properties?: Record<string, unknown>;
}): LocationSuggestion | null {
  const coords = feature.geometry?.coordinates;
  if (!coords || coords.length < 2) return null;
  const [lng, lat] = coords;
  if (typeof lat !== "number" || typeof lng !== "number") return null;

  const p = feature.properties ?? {};
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const name = str(p.name);
  const street = [str(p.housenumber), str(p.street)].filter(Boolean).join(" ") || null;
  const locality = str(p.district) ?? str(p.locality) ?? str(p.county);
  const city = str(p.city) ?? str(p.town) ?? str(p.village) ?? str(p.county);
  const state = str(p.state);
  const postalCode = str(p.postcode);
  const country = str(p.country);
  const osmType = str(p.osm_type);
  const osmId = p.osm_id;
  const osmPlaceId = osmType && osmId !== undefined && osmId !== null ? `${osmType}:${osmId}` : null;

  const parts = Array.from(
    new Set([name, street, locality, city, state, postalCode, country].filter(Boolean) as string[]),
  );
  const formattedAddress = parts.length ? parts.join(", ") : `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  return {
    osm_place_id: osmPlaceId,
    label: parts[0] ?? formattedAddress,
    formatted_address: formattedAddress,
    name,
    street,
    locality,
    city,
    state,
    postal_code: postalCode,
    country,
    lat,
    lng,
  };
}

/**
 * Search OpenStreetMap addresses via backend-proxied/cached Photon endpoint
 * or optional configured self-hosted VITE_PHOTON_URL. Never uses paid APIs or public Nominatim.
 */
export async function searchPlaces(
  query: string,
  options?: { limit?: number; lat?: number; lng?: number; signal?: AbortSignal },
): Promise<LocationSearchResponse> {
  const cleaned = query.trim().replace(/\s+/g, " ");
  if (cleaned.length < 2) {
    return {
      items: [],
      source: "photon",
      cached: false,
      degraded: false,
      attribution: "OpenStreetMap contributors via Photon",
    };
  }

  const limit = options?.limit ?? 7;
  const cacheKey = `${cleaned.toLowerCase()}|${limit}|${options?.lat?.toFixed(2) ?? ""}|${options?.lng?.toFixed(2) ?? ""}`;
  const cached = readCache(searchCache, cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  await throttlePhoton();
  if (options?.signal?.aborted) {
    return {
      items: [],
      source: "photon",
      cached: false,
      degraded: false,
      attribution: "OpenStreetMap contributors via Photon",
    };
  }

  if (APP_CONFIG.photonUrl) {
    try {
      const response = await axios.get<{
        features?: Array<{ geometry?: { coordinates?: [number, number] }; properties?: Record<string, unknown> }>;
      }>(`${APP_CONFIG.photonUrl.replace(/\/$/, "")}/api/`, {
        params: {
          q: cleaned,
          limit,
          lang: "en",
          ...(options?.lat !== undefined && options?.lng !== undefined
            ? { lat: options.lat, lon: options.lng }
            : {}),
        },
        signal: options?.signal,
        timeout: 6000,
      });
      const items = (response.data.features ?? [])
        .map(parsePhotonFeatureClient)
        .filter((item): item is LocationSuggestion => item !== null);
      const result: LocationSearchResponse = {
        items,
        source: "photon",
        cached: false,
        degraded: false,
        attribution: "OpenStreetMap contributors via Photon",
      };
      writeCache(searchCache, cacheKey, result);
      return result;
    } catch (err) {
      if (axios.isCancel(err)) {
        return {
          items: [],
          source: "photon",
          cached: false,
          degraded: false,
          attribution: "OpenStreetMap contributors via Photon",
        };
      }
      // Fall through to backend Photon proxy before marking degraded
    }
  }

  try {
    const response = await apiClient.get<LocationSearchResponse>("/api/v1/location/search", {
      params: {
        q: cleaned,
        limit,
        ...(options?.lat !== undefined && options?.lng !== undefined
          ? { lat: options.lat, lng: options.lng }
          : {}),
      },
      signal: options?.signal,
    });
    writeCache(searchCache, cacheKey, response.data);
    return response.data;
  } catch {
    return {
      items: [],
      source: "photon",
      cached: false,
      degraded: true,
      attribution: "OpenStreetMap contributors via Photon",
    };
  }
}

/**
 * Reverse-geocode coordinates via cached/throttled Photon endpoint.
 */
export async function reverseGeocode(lat: number, lng: number): Promise<ReverseGeocodeResponse> {
  const key = `${lat.toFixed(4)}|${lng.toFixed(4)}`;
  const cached = readCache(reverseCache, key);
  if (cached) {
    return { ...cached, cached: true };
  }

  await throttlePhoton();

  if (APP_CONFIG.photonUrl) {
    try {
      const directRev = await axios.get<{
        features?: Array<{ geometry?: { coordinates?: [number, number] }; properties?: Record<string, unknown> }>;
      }>(`${APP_CONFIG.photonUrl.replace(/\/$/, "")}/reverse`, {
        params: { lat: Number(lat.toFixed(6)), lon: Number(lng.toFixed(6)), lang: "en" },
        timeout: 6000,
      });
      const parsed = (directRev.data.features ?? [])
        .map(parsePhotonFeatureClient)
        .find((item): item is LocationSuggestion => item !== null) ?? null;
      const result: ReverseGeocodeResponse = {
        place: parsed,
        lat,
        lng,
        source: "photon",
        cached: false,
        degraded: false,
        attribution: "OpenStreetMap contributors via Photon",
      };
      writeCache(reverseCache, key, result);
      return result;
    } catch {
      // Fall back to backend reverse-geocode proxy below
    }
  }

  try {
    const response = await apiClient.get<ReverseGeocodeResponse>("/api/v1/location/reverse-geocode", {
      params: { lat, lng },
    });
    writeCache(reverseCache, key, response.data);
    return response.data;
  } catch {
    return {
      place: null,
      lat,
      lng,
      source: "photon",
      cached: false,
      degraded: true,
      attribution: "OpenStreetMap contributors via Photon",
    };
  }
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const earthRadiusKm = 6371.0;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

export function formatAreaCityState(place: LocationSuggestion | null | undefined): string {
  if (!place) return "";
  const parts = Array.from(
    new Set([place.locality, place.city, place.state].filter(Boolean) as string[]),
  );
  return parts.join(", ") || place.formatted_address;
}

export function buildOsmDirectionsUrl(lat: number, lng: number): string {
  return `https://www.openstreetmap.org/directions?to=${encodeURIComponent(`${lat.toFixed(6)},${lng.toFixed(6)}`)}`;
}

export function buildOsmMapUrl(lat: number, lng: number): string {
  return `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=16/${lat.toFixed(6)}/${lng.toFixed(6)}`;
}

export interface BrowserLocationResult {
  lat: number;
  lng: number;
}

export function detectBrowserLocation(): Promise<BrowserLocationResult> {
  return new Promise((resolve, reject) => {
    if (typeof window !== "undefined" && !window.isSecureContext && window.location.hostname !== "localhost") {
      reject(new Error("Location access requires a secure HTTPS connection."));
      return;
    }
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      reject(new Error("Browser geolocation is unavailable on this device."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
      },
      (err) => {
        if (err.code === 1) {
          reject(new Error("Location permission was denied. You can search manually or click the map."));
        } else if (err.code === 2) {
          reject(new Error("Your location could not be determined. Try searching your area manually."));
        } else if (err.code === 3) {
          reject(new Error("Location request timed out. Please try again or search manually."));
        } else {
          reject(new Error(err.message || "Could not detect your current location."));
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  });
}

export async function fetchExternalClinics(
  lat: number,
  lng: number,
  radiusKm = 10,
  limit = 25,
): Promise<ExternalClinicsResponse> {
  const key = `${lat.toFixed(3)}|${lng.toFixed(3)}|${radiusKm}|${limit}`;
  const cached = readCache(overpassCache, key);
  if (cached) {
    return { ...cached, cached: true };
  }
  try {
    const response = await apiClient.get<ExternalClinicsResponse>("/api/v1/location/external-clinics", {
      params: { lat, lng, radius_km: radiusKm, limit },
    });
    writeCache(overpassCache, key, response.data);
    return response.data;
  } catch {
    return {
      items: [],
      source: "overpass",
      cached: false,
      degraded: true,
      attribution: "OpenStreetMap contributors via Overpass API",
    };
  }
}

export function clearLocationClientCache(): void {
  searchCache.clear();
  reverseCache.clear();
  overpassCache.clear();
}
