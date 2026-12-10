import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { CheckCircle2, Crosshair, MapPin } from "lucide-react";
import {
  detectBrowserLocation,
  reverseGeocode,
} from "../../services/locationService";
import type { LocationSuggestion } from "../../types/api";
import { PhotonAutocompleteInput } from "./PhotonAutocompleteInput";
import { createClinicPinIcon } from "./leafletIcons";
import { useLeafletMap } from "./useLeafletMap";

export interface SelectedClinicLocation {
  formatted_address?: string;
  address_line1?: string;
  locality?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country?: string;
  osm_place_id?: string;
  lat: number;
  lng: number;
  pin_confirmed?: boolean;
}

interface ClinicLocationPickerProps {
  lat: number | undefined;
  lng: number | undefined;
  label?: string;
  defaultCenter?: [number, number];
  onLocationChange: (loc: SelectedClinicLocation) => void;
}

const DEFAULT_INDIA_CENTER: [number, number] = [20.5937, 78.9629];

export function ClinicLocationPicker({
  lat,
  lng,
  label = "Search Clinic Address (OpenStreetMap / Photon)",
  defaultCenter = DEFAULT_INDIA_CENTER,
  onLocationChange,
}: ClinicLocationPickerProps) {
  const [searchText, setSearchText] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [pinConfirmed, setPinConfirmed] = useState(false);

  const hasValidCoords =
    typeof lat === "number" &&
    !Number.isNaN(lat) &&
    typeof lng === "number" &&
    !Number.isNaN(lng) &&
    (lat !== 0 || lng !== 0);

  const initialCenter: [number, number] = hasValidCoords ? [lat, lng] : defaultCenter;
  const initialZoom = hasValidCoords ? 15 : 5;

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onLocationChangeRef = useRef(onLocationChange);
  onLocationChangeRef.current = onLocationChange;

  const handlePinMoved = async (nextLat: number, nextLng: number, panMap = false) => {
    setPinConfirmed(true);
    setStatusMessage(`Pin updated to ${nextLat.toFixed(5)}, ${nextLng.toFixed(5)}. Looking up address...`);
    onLocationChangeRef.current({ lat: nextLat, lng: nextLng, pin_confirmed: true });

    if (panMap && mapRef.current) {
      try {
        mapRef.current.setView([nextLat, nextLng], Math.max(mapRef.current.getZoom(), 15));
      } catch {
        // ignore in headless DOM
      }
    }

    const rev = await reverseGeocode(nextLat, nextLng);
    if (rev.place) {
      const p = rev.place;
      setSearchText(p.formatted_address);
      onLocationChangeRef.current({
        formatted_address: p.formatted_address,
        address_line1: p.street ?? p.name ?? p.formatted_address,
        locality: p.locality ?? undefined,
        city: p.city ?? undefined,
        state: p.state ?? undefined,
        postal_code: p.postal_code ?? undefined,
        country: p.country ?? undefined,
        osm_place_id: p.osm_place_id ?? undefined,
        lat: nextLat,
        lng: nextLng,
        pin_confirmed: true,
      });
      setStatusMessage(`Pinned at ${p.formatted_address} (${nextLat.toFixed(4)}, ${nextLng.toFixed(4)})`);
    } else {
      setStatusMessage(
        `Coordinates saved (${nextLat.toFixed(4)}, ${nextLng.toFixed(4)}). Complete address details manually if needed.`,
      );
    }
  };

  const { mapRef, mapReady } = useLeafletMap(mapContainerRef, {
    center: initialCenter,
    zoom: initialZoom,
    onMapClick: (clickedLat, clickedLng) => {
      void handlePinMoved(clickedLat, clickedLng, false);
    },
  });

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;

    if (!hasValidCoords) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      return;
    }

    const targetLatLng: [number, number] = [lat, lng];
    try {
      if (!markerRef.current) {
        const marker = L.marker(targetLatLng, {
          draggable: true,
          icon: createClinicPinIcon(true),
        }).addTo(map);
        marker.on("dragend", () => {
          const pos = marker.getLatLng();
          void handlePinMoved(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)), false);
        });
        markerRef.current = marker;
      } else {
        markerRef.current.setLatLng(targetLatLng);
      }
      map.setView(targetLatLng, Math.max(map.getZoom(), 15));
    } catch {
      // ignore in headless DOM
    }
  }, [hasValidCoords, lat, lng, mapReady, mapRef]);

  const handlePlaceSelect = (place: LocationSuggestion) => {
    const streetOrName = [place.name, place.street].filter(Boolean).join(", ");
    setPinConfirmed(true);
    setStatusMessage(
      `Selected "${place.label}" (${place.lat.toFixed(4)}, ${place.lng.toFixed(4)}). Drag pin on map to fine-tune.`,
    );
    onLocationChange({
      formatted_address: place.formatted_address,
      address_line1: streetOrName || place.formatted_address,
      locality: place.locality ?? undefined,
      city: place.city ?? undefined,
      state: place.state ?? undefined,
      postal_code: place.postal_code ?? undefined,
      country: place.country ?? undefined,
      osm_place_id: place.osm_place_id ?? undefined,
      lat: Number(place.lat.toFixed(6)),
      lng: Number(place.lng.toFixed(6)),
      pin_confirmed: true,
    });
    if (mapRef.current) {
      try {
        mapRef.current.setView([place.lat, place.lng], 16);
      } catch {
        // ignore in headless DOM
      }
    }
  };

  const handleUseCurrentLocation = async () => {
    setStatusMessage("Detecting current browser coordinates...");
    try {
      const coords = await detectBrowserLocation();
      await handlePinMoved(coords.lat, coords.lng, true);
    } catch (err) {
      setStatusMessage((err as Error).message || "Could not detect current location.");
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-white/15 bg-slate-900/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-cyan-200">
          <MapPin className="h-4 w-4 text-cyan-300" />
          <span>Interactive OpenStreetMap Clinic Locator</span>
        </div>
        <button
          type="button"
          onClick={() => void handleUseCurrentLocation()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-100 transition hover:bg-cyan-500/25"
        >
          <Crosshair className="h-3.5 w-3.5" />
          Use Current Location
        </button>
      </div>

      <PhotonAutocompleteInput
        label={label}
        value={searchText}
        onChange={setSearchText}
        onSelect={handlePlaceSelect}
        biasCoords={hasValidCoords ? { lat, lng } : null}
        hint="Pick a Photon suggestion, or click/drag the pin directly on the OpenStreetMap map below."
      />

      <div className="locdoct-leaflet-container relative overflow-hidden rounded-xl border border-white/15 bg-slate-950/90">
        <div
          ref={mapContainerRef}
          aria-label="Interactive clinic location map"
          className="h-60 w-full"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 text-slate-300">
          {hasValidCoords ? (
            <>
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>
                {pinConfirmed ? "Confirmed" : "Pinned"} coordinates:{" "}
                <strong className="font-mono text-white">
                  {lat.toFixed(5)}, {lng.toFixed(5)}
                </strong>
              </span>
            </>
          ) : (
            <span className="text-slate-400">
              No pin placed yet — search above or click on the map to set clinic coordinates.
            </span>
          )}
        </div>
        {hasValidCoords && !pinConfirmed && (
          <button
            type="button"
            onClick={() => {
              setPinConfirmed(true);
              onLocationChange({ lat, lng, pin_confirmed: true });
            }}
            className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
          >
            Confirm Location
          </button>
        )}
      </div>

      {statusMessage && <p className="text-xs text-cyan-200/90">{statusMessage}</p>}
    </div>
  );
}
