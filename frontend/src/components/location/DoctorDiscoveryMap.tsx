import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import { Link } from "react-router-dom";
import { ExternalLink, MapPin, Navigation } from "lucide-react";
import { buildOsmDirectionsUrl } from "../../services/locationService";
import type { ChamberSearchItem, DoctorSearchItem, ExternalClinicItem } from "../../types/api";
import {
  createClinicPinIcon,
  createExternalClinicPinIcon,
  createUserOriginIcon,
} from "./leafletIcons";
import { useLeafletMap } from "./useLeafletMap";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

interface DoctorDiscoveryMapProps {
  doctors: DoctorSearchItem[];
  externalClinics?: ExternalClinicItem[];
  originCoords: { lat: number; lng: number } | null;
  radiusKm?: number;
  selectedDoctorId: string | null;
  onSelectDoctor: (doctorId: string) => void;
  selectedExternalId?: string | null;
  onSelectExternal?: (osmId: string | null) => void;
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
  externalClinics = [],
  originCoords,
  radiusKm = 10,
  selectedDoctorId,
  onSelectDoctor,
  selectedExternalId = null,
  onSelectExternal,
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
  const onSelectExternalRef = useRef(onSelectExternal);
  onSelectExternalRef.current = onSelectExternal;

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
      selectedExternalId
        ? null
        : (plottedClinics.find((entry) => entry.doctor.id === selectedDoctorId) ??
          plottedClinics[0] ??
          null),
    [plottedClinics, selectedDoctorId, selectedExternalId],
  );

  const selectedExternal = useMemo(
    () => externalClinics.find((c) => c.osm_id === selectedExternalId) ?? null,
    [externalClinics, selectedExternalId],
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
        const isSelected = !selectedExternalId && entry.doctor.id === selectedDoctorId;
        const point: [number, number] = [entry.lat, entry.lng];
        boundsPoints.push(point);

        const marker = L.marker(point, {
          icon: createClinicPinIcon(isSelected),
          zIndexOffset: isSelected ? 500 : 100,
        });

        const distanceText =
          entry.chamber.distance_km !== null
            ? `${entry.chamber.distance_km.toFixed(1)} km away`
            : entry.chamber.city;

        marker.bindPopup(
          `<div style="min-width:190px;font-size:12px;line-height:1.45">
            <div style="font-size:10px;font-weight:700;color:#6ee7b7;text-transform:uppercase;letter-spacing:0.04em">Registered on LOCDOCT</div>
            <div style="font-weight:700;color:#ffffff;margin-top:2px">${escapeHtml(entry.doctor.full_name)}</div>
            <div style="color:#67e8f9">${escapeHtml(entry.doctor.specialization)}</div>
            <div style="color:#cbd5e1;margin-top:4px">${escapeHtml(entry.chamber.name)}</div>
            <div style="color:#94a3b8;font-size:11px;margin-bottom:6px">${escapeHtml(distanceText)}</div>
            <a href="/doctors/${entry.doctor.id}#book" style="display:inline-block;padding:4px 10px;border-radius:6px;background:#22d3ee;color:#082f49;font-weight:700;text-decoration:none;font-size:11px">Book Appointment</a>
          </div>`,
          { className: "locdoct-leaflet-popup" },
        );

        marker.on("click", () => {
          onSelectExternalRef.current?.(null);
          onSelectDoctorRef.current(entry.doctor.id);
        });

        marker.addTo(group);
      }

      for (const ext of externalClinics) {
        const isSelected = ext.osm_id === selectedExternalId;
        const point: [number, number] = [ext.lat, ext.lng];
        boundsPoints.push(point);

        const marker = L.marker(point, {
          icon: createExternalClinicPinIcon(isSelected),
          zIndexOffset: isSelected ? 480 : 10,
        });

        marker.bindPopup(
          `<div style="min-width:190px;font-size:12px;line-height:1.45">
            <div style="font-size:10px;font-weight:700;color:#fbbf24;text-transform:uppercase;letter-spacing:0.04em">${escapeHtml(ext.notice)}</div>
            <div style="font-weight:700;color:#ffffff;margin-top:2px">${escapeHtml(ext.name)}</div>
            ${ext.specialty ? `<div style="color:#fcd34d">${escapeHtml(ext.specialty)}</div>` : `<div style="color:#cbd5e1">${escapeHtml(ext.category)}</div>`}
            ${ext.address ? `<div style="color:#cbd5e1;margin-top:4px">${escapeHtml(ext.address)}</div>` : ""}
            ${ext.distance_km !== null ? `<div style="color:#94a3b8;font-size:11px;margin-top:2px">${ext.distance_km.toFixed(1)} km away</div>` : ""}
          </div>`,
          { className: "locdoct-leaflet-popup" },
        );

        marker.on("click", () => {
          onSelectExternalRef.current?.(ext.osm_id);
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
  }, [
    externalClinics,
    mapReady,
    mapRef,
    originCoords,
    plottedClinics,
    radiusKm,
    selectedDoctorId,
    selectedExternalId,
  ]);

  return (
    <div className="glass-dark relative overflow-hidden rounded-2xl border border-white/15">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-slate-200">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-cyan-300" />
            <span>
              <strong>{plottedClinics.length}</strong> registered ·{" "}
              <strong>{externalClinics.length}</strong> external OSM
            </span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border border-cyan-300 bg-cyan-400/30" />
              LOCDOCT Bookable
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-amber-400 bg-amber-400/20" />
              External OSM (Not registered)
            </span>
          </div>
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
      {(plottedClinics.length > 0 || externalClinics.length > 0) && (
        <div className="border-t border-white/10 bg-slate-950/75 px-4 py-3">
          <div className="flex flex-wrap gap-1.5">
            {plottedClinics.map((entry) => {
              const active = !selectedExternalId && selectedEntry?.chamber.id === entry.chamber.id;
              return (
                <button
                  key={entry.chamber.id}
                  type="button"
                  onClick={() => {
                    onSelectExternal?.(null);
                    onSelectDoctor(entry.doctor.id);
                  }}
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
            {externalClinics.map((ext) => {
              const active = selectedExternalId === ext.osm_id;
              return (
                <button
                  key={ext.osm_id}
                  type="button"
                  onClick={() => onSelectExternal?.(ext.osm_id)}
                  className={`rounded-full border border-dashed px-2.5 py-1 text-[11px] font-medium transition ${
                    active
                      ? "border-amber-400/70 bg-amber-500/25 text-amber-100"
                      : "border-amber-400/30 bg-amber-500/10 text-amber-200/80 hover:bg-amber-500/15"
                  }`}
                >
                  {ext.name}
                  {ext.distance_km !== null ? ` · ${ext.distance_km.toFixed(1)} km` : ""}
                </button>
              );
            })}
          </div>

          {selectedExternal ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/30 bg-amber-950/20 p-3 text-xs">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-amber-400/40 bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                    {selectedExternal.notice}
                  </span>
                  <h3 className="text-sm font-semibold text-white">{selectedExternal.name}</h3>
                </div>
                <p className="mt-0.5 text-slate-300">
                  {selectedExternal.category}
                  {selectedExternal.specialty ? ` · ${selectedExternal.specialty}` : ""}
                  {selectedExternal.address ? ` · ${selectedExternal.address}` : ""}
                </p>
                {selectedExternal.distance_km !== null && (
                  <p className="mt-0.5 text-[11px] text-amber-200/80">
                    {selectedExternal.distance_km.toFixed(1)} km away · OpenStreetMap listing
                  </p>
                )}
              </div>
              <a
                href={buildOsmDirectionsUrl(selectedExternal.lat, selectedExternal.lng)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-3 py-1.5 font-medium text-amber-100 hover:bg-amber-500/25"
              >
                <Navigation className="h-3.5 w-3.5" />
                Directions
              </a>
            </div>
          ) : (
            selectedEntry && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-400/25 bg-slate-900/90 p-3 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                      Registered on LOCDOCT
                    </span>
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
                    to={`/doctors/${selectedEntry.doctor.id}#book`}
                    className="inline-flex items-center gap-1 rounded-lg bg-cyan-400 px-3 py-1.5 font-semibold text-slate-950 hover:bg-cyan-300"
                  >
                    Book Appointment
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}
