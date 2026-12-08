import { useState } from "react";

interface MapPinWrapperProps {
  lat: number | undefined;
  lng: number | undefined;
  label?: string;
  editable?: boolean;
  onSelectCoordinates?: (lat: number, lng: number) => void;
}

/**
 * Swappable coordinate/map pin component.
 * Encapsulates coordinate entry, browser geolocation lookup, and external map link
 * so Leaflet/Mapbox/Google Maps can be dropped in without changing page callers.
 */
export function MapPinWrapper({
  lat,
  lng,
  label,
  editable = false,
  onSelectCoordinates,
}: MapPinWrapperProps) {
  const [geoStatus, setGeoStatus] = useState<string | null>(null);

  const hasValidCoords =
    typeof lat === "number" &&
    !Number.isNaN(lat) &&
    typeof lng === "number" &&
    !Number.isNaN(lng);

  const handleUseBrowserLocation = () => {
    if (!onSelectCoordinates) return;
    if (!("geolocation" in navigator)) {
      setGeoStatus("Browser geolocation is unavailable on this device.");
      return;
    }
    setGeoStatus("Detecting location...");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextLat = Number(position.coords.latitude.toFixed(6));
        const nextLng = Number(position.coords.longitude.toFixed(6));
        onSelectCoordinates(nextLat, nextLng);
        setGeoStatus(`Pin updated to ${nextLat}, ${nextLng}`);
      },
      (err) => {
        setGeoStatus(err.message || "Could not retrieve current location.");
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-semibold text-slate-900">
            {label ? `${label} Pin` : "Clinic Location Pin"}
          </span>
          <p className="mt-0.5 text-slate-600">
            {hasValidCoords
              ? `WGS84 Coordinates: ${lat.toFixed(4)}, ${lng.toFixed(4)}`
              : "Coordinates not set yet."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editable && onSelectCoordinates && (
            <button
              type="button"
              onClick={handleUseBrowserLocation}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Use Current Location
            </button>
          )}
          {hasValidCoords && (
            <a
              href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`}
              target="_blank"
              rel="noreferrer"
              className="rounded border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-100"
            >
              View on Map
            </a>
          )}
        </div>
      </div>
      {geoStatus && <p className="text-xs text-slate-600">{geoStatus}</p>}
    </div>
  );
}
