import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { MapPin, Navigation } from "lucide-react";
import {
  buildOsmDirectionsUrl,
  buildOsmMapUrl,
  detectBrowserLocation,
} from "../services/locationService";
import { createClinicPinIcon } from "./location/leafletIcons";
import { useLeafletMap } from "./location/useLeafletMap";

interface MapPinWrapperProps {
  lat: number | null | undefined;
  lng: number | null | undefined;
  label?: string;
  address?: string | null;
  editable?: boolean;
  showEmbeddedMap?: boolean;
  onSelectCoordinates?: (lat: number, lng: number) => void;
}

/**
 * Interactive OpenStreetMap + Leaflet clinic pin viewer with OpenStreetMap directions link.
 * Zero paid map APIs; degrades gracefully when coordinates are absent.
 */
export function MapPinWrapper({
  lat,
  lng,
  label,
  address,
  editable = false,
  showEmbeddedMap = true,
  onSelectCoordinates,
}: MapPinWrapperProps) {
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  const hasValidCoords =
    typeof lat === "number" &&
    !Number.isNaN(lat) &&
    typeof lng === "number" &&
    !Number.isNaN(lng) &&
    (lat !== 0 || lng !== 0);

  const { mapRef, mapReady } = useLeafletMap(mapContainerRef, {
    center: hasValidCoords ? [lat, lng] : [20.5937, 78.9629],
    zoom: hasValidCoords ? 15 : 5,
    onMapClick:
      editable && onSelectCoordinates
        ? (clickedLat, clickedLng) => {
            onSelectCoordinates(clickedLat, clickedLng);
          }
        : undefined,
  });

  useEffect(() => {
    const map = mapRef.current;
    if (!showEmbeddedMap || !hasValidCoords || !mapReady || !map) return;

    const coords: [number, number] = [lat, lng];
    try {
      if (!markerRef.current) {
        const marker = L.marker(coords, {
          draggable: editable,
          icon: createClinicPinIcon(true),
        }).addTo(map);
        marker.bindPopup(label || "Clinic location", { className: "locdoct-leaflet-popup" });
        if (editable && onSelectCoordinates) {
          marker.on("dragend", () => {
            const p = marker.getLatLng();
            onSelectCoordinates(Number(p.lat.toFixed(6)), Number(p.lng.toFixed(6)));
          });
        }
        markerRef.current = marker;
      } else {
        markerRef.current.setLatLng(coords);
      }
      map.setView(coords, 15);
    } catch {
      // ignore in headless DOM
    }
  }, [editable, hasValidCoords, label, lat, lng, mapReady, mapRef, onSelectCoordinates, showEmbeddedMap]);

  const handleUseBrowserLocation = async () => {
    if (!onSelectCoordinates) return;
    setGeoStatus("Detecting location...");
    try {
      const next = await detectBrowserLocation();
      onSelectCoordinates(next.lat, next.lng);
      setGeoStatus(`Pin updated to ${next.lat}, ${next.lng}`);
    } catch (err) {
      setGeoStatus((err as Error).message || "Could not retrieve current location.");
    }
  };

  return (
    <div className="space-y-2.5 rounded-xl border border-white/15 bg-slate-900/60 p-3 text-xs text-slate-300">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 font-semibold text-white">
            <MapPin className="h-3.5 w-3.5 text-cyan-300" />
            <span>{label ? `${label} Pin` : "Clinic Location Pin"}</span>
          </div>
          {address && <p className="mt-0.5 truncate text-[11px] text-slate-400">{address}</p>}
          <p className="mt-0.5 text-[11px] text-slate-400">
            {hasValidCoords
              ? `WGS84 Coordinates: ${lat.toFixed(4)}, ${lng.toFixed(4)}`
              : "Coordinates not pinned yet."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {editable && onSelectCoordinates && (
            <button
              type="button"
              onClick={() => void handleUseBrowserLocation()}
              className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-white/10"
            >
              Use Current Location
            </button>
          )}
          {hasValidCoords && (
            <>
              <a
                href={buildOsmDirectionsUrl(lat, lng)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-1 text-xs font-medium text-cyan-100 hover:bg-cyan-500/25"
              >
                <Navigation className="h-3 w-3" />
                Get Directions
              </a>
              <a
                href={buildOsmMapUrl(lat, lng)}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-white/10"
              >
                View on Map
              </a>
            </>
          )}
        </div>
      </div>

      {showEmbeddedMap && hasValidCoords && (
        <div className="locdoct-leaflet-container overflow-hidden rounded-lg border border-white/10">
          <div
            ref={mapContainerRef}
            aria-label={`${label ?? "Clinic"} OpenStreetMap location`}
            className="h-44 w-full"
          />
        </div>
      )}

      {geoStatus && <p className="text-xs text-cyan-200">{geoStatus}</p>}
    </div>
  );
}
