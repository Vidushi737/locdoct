import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import { Link } from "react-router-dom";
import { ExternalLink, MapPin, Navigation } from "lucide-react";
import { buildOsmDirectionsUrl } from "../../services/locationService";
import type { ChamberSearchItem, DoctorSearchItem } from "../../types/api";
import { createClinicPinIcon, createUserOriginIcon } from "./leafletIcons";
import { useLeafletMap } from "./useLeafletMap";

interface DoctorDiscoveryMapProps {
  doctors: DoctorSearchItem[];
  originCoords: { lat: number; lng: number } | null;
  radiusKm?: number;
  selectedDoctorId: string | null;
  onSelectDoctor: (doctorId: string) => void;
  pickOriginMode?: boolean;
  onPickOrigin?: (lat: number, lng: number) => void;
}

interface PlottedClinic {
  doctor: DoctorSearchItem;
  chamber: ChamberSearchItem;
  lat: number;
  lng: number;
}

const DEFAULT_INDIA_CENTER: [number, number] = [20.5937, 78.9629];

export function DoctorDiscoveryMap({
  doctors,
  originCoords,
  radiusKm = 10,
  selectedDoctorId,
  onSelectDoctor,
  pickOriginMode = false,
  onPickOrigin,
}: DoctorDiscoveryMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const pickModeRef = useRef(pickOriginMode);
  pickModeRef.current = pickOriginMode;
  const onPickOriginRef = useRef(onPickOrigin);
  onPickOriginRef.current = onPickOrigin;
  const onSelectDoctorRef = useRef(onSelectDoctor);
  onSelectDoctorRef.current = onSelectDoctor;

  const plottedClinics = useMemo<PlottedClinic[]>(() => {
    const out: PlottedClinic[] = [];
    for (const doctor of doctors) {
      for (const chamber of doctor.chambers) {
        if (
          typeof chamber.lat === "number" &&
          !Number.isNaN(chamber.lat) &&
          typeof chamber.lng === "number" &&
          !Number.isNaN(chamber.lng)
        ) {
          out.push({ doctor, chamber, lat: chamber.lat, lng: chamber.lng });
        }
      }
    }
    return out;
  }, [doctors]);

  const selectedEntry = useMemo(
    () =>
      plottedClinics.find((entry) => entry.doctor.id === selectedDoctorId) ??
      plottedClinics[0] ??
      null,
    [plottedClinics, selectedDoctorId],
  );

  const initialCenter: [number, number] = originCoords
    ? [originCoords.lat, originCoords.lng]
    : plottedClinics[0]
      ? [plottedClinics[0].lat, plottedClinics[0].lng]
      : DEFAULT_INDIA_CENTER;

  const { mapRef, mapReady } = useLeafletMap(mapContainerRef, {
    center: initialCenter,
    zoom: originCoords || plottedClinics.length > 0 ? 12 : 5,
    onMapClick: (lat, lng) => {
      if (pickModeRef.current && onPickOriginRef.current) {
        onPickOriginRef.current(lat, lng);
      }
    },
  });

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;

    const boundsPoints: Array<[number, number]> = [];
    try {
      if (!layerGroupRef.current) {
        layerGroupRef.current = L.layerGroup().addTo(map);
      }
      const group = layerGroupRef.current;
      group.clearLayers();

      if (originCoords) {
        const originLatLng: [number, number] = [originCoords.lat, originCoords.lng];
        boundsPoints.push(originLatLng);

        L.marker(originLatLng, { icon: createUserOriginIcon() })
          .bindPopup("Your selected search location", { className: "locdoct-leaflet-popup" })
          .addTo(group);

        try {
          L.circle(originLatLng, {
            radius: radiusKm * 1000,
            color: "#22d3ee",
            weight: 1.5,
            opacity: 0.55,
            fillColor: "#06b6d4",
            fillOpacity: 0.08,
            dashArray: "6 6",
          }).addTo(group);
        } catch {
          // ignore SVG/canvas renderer unavailability in headless DOM
        }
      }

      for (const entry of plottedClinics) {
        const isSelected = entry.doctor.id === selectedDoctorId;
        const point: [number, number] = [entry.lat, entry.lng];
        boundsPoints.push(point);

        const marker = L.marker(point, {
          icon: createClinicPinIcon(isSelected),
          zIndexOffset: isSelected ? 500 : 0,
        });

        const distanceText =
          entry.chamber.distance_km !== null
            ? `${entry.chamber.distance_km.toFixed(1)} km away`
            : entry.chamber.city;

        marker.bindPopup(
          `<div style="min-width:170px;font-size:12px;line-height:1.4">
            <div style="font-weight:700;color:#ffffff">${entry.doctor.full_name}</div>
            <div style="color:#67e8f9">${entry.doctor.specialization}</div>
            <div style="color:#cbd5e1;margin-top:4px">${entry.chamber.name}</div>
            <div style="color:#94a3b8;font-size:11px">${distanceText}</div>
          </div>`,
          { className: "locdoct-leaflet-popup" },
        );

        marker.on("click", () => {
          onSelectDoctorRef.current(entry.doctor.id);
        });

        marker.addTo(group);
      }

      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 14);
      } else if (boundsPoints.length > 1) {
        map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36], maxZoom: 14 });
      }
    } catch {
      // ignore Leaflet layer errors in headless DOM
    }
  }, [mapReady, mapRef, originCoords, plottedClinics, radiusKm, selectedDoctorId]);

  return (
    <div className="glass-dark relative overflow-hidden rounded-2xl border border-white/15">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2 text-slate-200">
          <MapPin className="h-4 w-4 text-cyan-300" />
          <span>
            Showing <strong>{plottedClinics.length}</strong> clinic pin
            {plottedClinics.length === 1 ? "" : "s"} on OpenStreetMap
          </span>
        </div>
        {pickOriginMode && (
          <span className="rounded-full border border-cyan-400/40 bg-cyan-500/20 px-2.5 py-0.5 text-[11px] font-medium text-cyan-200">
            Click anywhere on the map to set your search center
          </span>
        )}
      </div>

      <div className="locdoct-leaflet-container relative">
        <div
          ref={mapContainerRef}
          aria-label="Doctors discovery OpenStreetMap view"
          className={`h-[420px] w-full ${pickOriginMode ? "cursor-crosshair" : ""}`}
        />
      </div>

      {/* Synchronized clinic markers quick switcher (accessible even without map mouse gestures) */}
      {plottedClinics.length > 0 && (
        <div className="border-t border-white/10 bg-slate-950/75 px-4 py-3">
          <div className="flex flex-wrap gap-1.5">
            {plottedClinics.map((entry) => {
              const active = selectedEntry?.chamber.id === entry.chamber.id;
              return (
                <button
                  key={entry.chamber.id}
                  type="button"
                  onClick={() => onSelectDoctor(entry.doctor.id)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    active
                      ? "border-cyan-400/60 bg-cyan-500/25 text-cyan-100"
                      : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {entry.doctor.full_name}
                  {entry.chamber.distance_km !== null
                    ? ` · ${entry.chamber.distance_km.toFixed(1)} km`
                    : ""}
                </button>
              );
            })}
          </div>

          {selectedEntry && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-400/25 bg-slate-900/90 p-3 text-xs">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-white">
                    {selectedEntry.doctor.full_name}
                  </h3>
                  <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[11px] text-cyan-200">
                    {selectedEntry.doctor.specialization}
                  </span>
                </div>
                <p className="mt-0.5 text-slate-300">
                  {selectedEntry.chamber.name} ·{" "}
                  {selectedEntry.chamber.formatted_address ??
                    `${selectedEntry.chamber.address_line1}, ${selectedEntry.chamber.city}`}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {selectedEntry.chamber.distance_km !== null
                    ? `${selectedEntry.chamber.distance_km.toFixed(1)} km away`
                    : selectedEntry.chamber.city}{" "}
                  · {selectedEntry.chamber.currency} {selectedEntry.chamber.consultation_fee}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={buildOsmDirectionsUrl(selectedEntry.lat, selectedEntry.lng)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 font-medium text-slate-200 hover:bg-white/10"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  Directions
                </a>
                <Link
                  to={`/doctors/${selectedEntry.doctor.id}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-400 px-3 py-1.5 font-semibold text-slate-950 hover:bg-cyan-300"
                >
                  View Profile
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
