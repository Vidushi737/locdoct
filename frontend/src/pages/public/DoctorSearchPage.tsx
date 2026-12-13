import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Calendar, Clock, Crosshair, List, Map as MapIcon, MapPin, Navigation, Phone } from "lucide-react";
import { DoctorDiscoveryMap } from "../../components/location/DoctorDiscoveryMap";
import { PhotonAutocompleteInput } from "../../components/location/PhotonAutocompleteInput";
import { searchDoctors } from "../../services/doctorService";
import {
  buildOsmDirectionsUrl,
  detectBrowserLocation,
  fetchExternalClinics,
  formatAreaCityState,
  reverseGeocode,
} from "../../services/locationService";
import type {
  DoctorSearchItem,
  DoctorSearchParams,
  ExternalClinicItem,
  LocationSuggestion,
  NormalizedApiError,
} from "../../types/api";

const RADIUS_OPTIONS = ["2", "5", "10", "25", "50"] as const;
const WEEKDAYS = [
  { value: "", label: "Any day" },
  { value: "0", label: "Monday" },
  { value: "1", label: "Tuesday" },
  { value: "2", label: "Wednesday" },
  { value: "3", label: "Thursday" },
  { value: "4", label: "Friday" },
  { value: "5", label: "Saturday" },
  { value: "6", label: "Sunday" },
] as const;

export function DoctorSearchPage() {
  const [q, setQ] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [locationQuery, setLocationQuery] = useState("");
  const [city, setCity] = useState("");
  const [pincode, setPincode] = useState("");
  const [area, setArea] = useState("");
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [detectedPlaceLabel, setDetectedPlaceLabel] = useState<string | null>(null);
  const [radiusKm, setRadiusKm] = useState("10");
  const [consultationDay, setConsultationDay] = useState("");
  const [availabilityWindow, setAvailabilityWindow] = useState<"" | "today" | "tomorrow" | "week">("");
  const [timeOfDay, setTimeOfDay] = useState<"" | "morning" | "afternoon" | "evening">("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [feeMinInput, setFeeMinInput] = useState("");
  const [feeMaxInput, setFeeMaxInput] = useState("");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [sort, setSort] = useState<
    "distance" | "availability" | "name" | "fee" | "experience"
  >("distance");
  const [page, setPage] = useState(1);

  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [pickOriginMode, setPickOriginMode] = useState(false);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string | null>(null);
  const [selectedExternalId, setSelectedExternalId] = useState<string | null>(null);

  const [items, setItems] = useState<DoctorSearchItem[]>([]);
  const [total, setTotal] = useState(0);
  const [externalClinics, setExternalClinics] = useState<ExternalClinicItem[]>([]);
  const [externalLoading, setExternalLoading] = useState(false);
  const [externalDegraded, setExternalDegraded] = useState(false);
  const [showLocationBar, setShowLocationBar] = useState(true);
  const [limit] = useState(10);
  const [loading, setLoading] = useState(true);
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  // Guards against out-of-order responses when filters change faster than the API replies.
  const latestSearchRef = useRef(0);

  const runSearch = useCallback(
    async (
      targetPage: number,
      overrides?: {
        coords?: { lat: number; lng: number } | null;
        radius?: string;
        city?: string;
        area?: string;
        pincode?: string;
        availabilityWindow?: "" | "today" | "tomorrow" | "week";
        timeOfDay?: "" | "morning" | "afternoon" | "evening";
      },
    ) => {
      const requestId = ++latestSearchRef.current;
      setLoading(true);
      setError(null);
      try {
        const params: DoctorSearchParams = {
          sort,
          page: targetPage,
          limit,
          verified_only: verifiedOnly,
        };
        if (q.trim()) params.q = q.trim();
        if (specialization.trim()) params.specialization = specialization.trim();

        const effectiveCity = overrides?.city !== undefined ? overrides.city : city;
        const effectivePincode = overrides?.pincode !== undefined ? overrides.pincode : pincode;
        const effectiveArea = overrides?.area !== undefined ? overrides.area : area;

        if (effectiveCity.trim()) params.city = effectiveCity.trim();
        if (effectivePincode.trim()) params.pincode = effectivePincode.trim();
        if (effectiveArea.trim()) params.area = effectiveArea.trim();

        const effectiveCoords =
          overrides && "coords" in overrides ? overrides.coords ?? null : gpsCoords;
        const effectiveRadius = Number(overrides?.radius ?? radiusKm) || 10;

        if (effectiveCoords) {
          params.lat = effectiveCoords.lat;
          params.lng = effectiveCoords.lng;
          params.radius_km = effectiveRadius;
        }

        if (consultationDay !== "") {
          params.consultation_day = Number(consultationDay);
        }
        const effectiveWindow =
          overrides?.availabilityWindow !== undefined
            ? overrides.availabilityWindow
            : availabilityWindow;
        const effectiveTimeOfDay =
          overrides?.timeOfDay !== undefined ? overrides.timeOfDay : timeOfDay;
        if (effectiveWindow) params.availability_window = effectiveWindow;
        if (effectiveTimeOfDay) params.time_of_day = effectiveTimeOfDay;
        if (availableOnly) {
          params.available_only = true;
        }

        if (feeMinInput.trim() !== "") params.fee_min = Number(feeMinInput);
        if (feeMaxInput.trim() !== "") params.fee_max = Number(feeMaxInput);

        if (effectiveCoords) {
          setExternalLoading(true);
          void fetchExternalClinics(effectiveCoords.lat, effectiveCoords.lng, effectiveRadius)
            .then((ext) => {
              if (requestId !== latestSearchRef.current) return;
              setExternalClinics(ext.items);
              setExternalDegraded(ext.degraded);
            })
            .finally(() => {
              if (requestId === latestSearchRef.current) {
                setExternalLoading(false);
              }
            });
        } else {
          setExternalClinics([]);
          setExternalDegraded(false);
        }

        const data = await searchDoctors(params);
        if (requestId !== latestSearchRef.current) {
          return;
        }
        setItems(data.items);
        setTotal(data.total);
        setPage(data.page);
        if (data.items.length > 0) {
          setSelectedDoctorId((prev) =>
            prev && data.items.some((d) => d.id === prev) ? prev : data.items[0].id,
          );
        } else {
          setSelectedDoctorId(null);
        }
      } catch (err) {
        if (requestId === latestSearchRef.current) {
          setError((err as NormalizedApiError).message || "Failed to search doctors.");
        }
      } finally {
        if (requestId === latestSearchRef.current) {
          setLoading(false);
        }
      }
    },
    [
      area,
      availabilityWindow,
      availableOnly,
      city,
      consultationDay,
      feeMaxInput,
      feeMinInput,
      gpsCoords,
      limit,
      pincode,
      q,
      radiusKm,
      sort,
      specialization,
      timeOfDay,
      verifiedOnly,
    ],
  );

  useEffect(() => {
    void runSearch(1);
    // Initial directory load on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runSearch(1);
  };

  const handleUseMyLocation = async () => {
    setDetecting(true);
    setGeoMessage("Detecting your current location...");
    try {
      const nextCoords = await detectBrowserLocation();
      setGpsCoords(nextCoords);
      let readable = `${nextCoords.lat.toFixed(4)}, ${nextCoords.lng.toFixed(4)}`;
      try {
        const rev = await reverseGeocode(nextCoords.lat, nextCoords.lng);
        readable = rev.place ? formatAreaCityState(rev.place) : readable;
      } catch {
        // Reverse geocoding is optional; the GPS coordinates are enough to search.
      }
      setDetectedPlaceLabel(readable);
      setLocationQuery(readable);
      setGeoMessage(
        `Detected ${readable} — showing registered LOCDOCT doctors within ${radiusKm} km.`,
      );
      await runSearch(1, { coords: nextCoords, city: "", area: "", pincode: "" });
    } catch (err) {
      setGeoMessage(
        (err as Error).message ||
          "Could not get browser location. Try searching by city, area, or PIN code.",
      );
    } finally {
      setDetecting(false);
    }
  };

  const handleLocationSuggestionSelect = (place: LocationSuggestion) => {
    const nextCoords = {
      lat: Number(place.lat.toFixed(6)),
      lng: Number(place.lng.toFixed(6)),
    };
    const readable = formatAreaCityState(place) || place.formatted_address;
    setGpsCoords(nextCoords);
    setDetectedPlaceLabel(readable);
    setGeoMessage(`Searching LOCDOCT doctors within ${radiusKm} km of ${readable}.`);
    void runSearch(1, { coords: nextCoords, city: "", area: "", pincode: "" });
  };

  const handlePickOriginFromMap = async (lat: number, lng: number) => {
    const nextCoords = { lat, lng };
    setGpsCoords(nextCoords);
    setPickOriginMode(false);
    let readable = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    try {
      const rev = await reverseGeocode(lat, lng);
      readable = rev.place ? formatAreaCityState(rev.place) : readable;
    } catch {
      // Reverse geocoding is optional; the map pin coordinates are enough to search.
    }
    setDetectedPlaceLabel(readable);
    setLocationQuery(readable);
    setGeoMessage(`Map pin set to ${readable} — showing doctors within ${radiusKm} km.`);
    await runSearch(1, { coords: nextCoords, city: "", area: "", pincode: "" });
  };

  const handleRadiusSelect = (nextRadius: string) => {
    setRadiusKm(nextRadius);
    if (gpsCoords) {
      setGeoMessage(
        `Updated radius to ${nextRadius} km around ${detectedPlaceLabel ?? "selected location"}.`,
      );
      void runSearch(1, { radius: nextRadius });
    }
  };

  const handleClearFilters = () => {
    setQ("");
    setSpecialization("");
    setLocationQuery("");
    setCity("");
    setPincode("");
    setArea("");
    setGpsCoords(null);
    setDetectedPlaceLabel(null);
    setRadiusKm("10");
    setConsultationDay("");
    setAvailabilityWindow("");
    setTimeOfDay("");
    setAvailableOnly(false);
    setFeeMinInput("");
    setFeeMaxInput("");
    setVerifiedOnly(false);
    setSort("distance");
    setPickOriginMode(false);
    setSelectedExternalId(null);
    setExternalClinics([]);
    setExternalDegraded(false);
    setGeoMessage(null);
    setError(null);
    const requestId = ++latestSearchRef.current;
    void searchDoctors({ page: 1, limit, sort: "distance" })
      .then((data) => {
        if (requestId !== latestSearchRef.current) return;
        setItems(data.items);
        setTotal(data.total);
        setPage(data.page);
        setSelectedDoctorId(data.items[0]?.id ?? null);
      })
      .catch((err) => {
        if (requestId === latestSearchRef.current) {
          setError((err as NormalizedApiError).message || "Failed to search doctors.");
        }
      });
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-hand text-xl text-cyan-200">zero-cost OpenStreetMap discovery</span>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">Find Local Doctors &amp; Chambers</h1>
          <p className="mt-1 text-sm text-slate-300">
            Search verified independent doctors registered on LOCDOCT using Photon location lookup
            and accurate Haversine distance filtering.
          </p>
        </div>

        <div
          role="group"
          aria-label="Results view mode"
          className="inline-flex rounded-xl border border-white/15 bg-slate-900/80 p-1"
        >
          <button
            type="button"
            onClick={() => {
              setViewMode("list");
              setPickOriginMode(false);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              viewMode === "list"
                ? "bg-cyan-400 text-slate-950"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <List className="h-3.5 w-3.5" />
            List View
          </button>
          <button
            type="button"
            onClick={() => setViewMode("map")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              viewMode === "map"
                ? "bg-cyan-400 text-slate-950"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" />
            Map View
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="glass-dark space-y-4 rounded-2xl p-5">
        {/* Practo-style current selected location header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-400/20 bg-slate-900/70 px-4 py-3">
          <div className="flex items-center gap-2.5 text-xs">
            <MapPin className="h-4 w-4 shrink-0 text-cyan-300" />
            <div>
              <span className="text-slate-400">Selected location: </span>
              <strong className="text-white">
                {detectedPlaceLabel || (city ? `${area ? `${area}, ` : ""}${city}` : "All India (search or detect nearby)")}
              </strong>
              {gpsCoords && (
                <span className="ml-2 rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] text-cyan-200">
                  Within {radiusKm} km
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowLocationBar((prev) => !prev)}
              className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
            >
              {showLocationBar ? "Hide Location Search" : "Change Location"}
            </button>
            <button
              type="button"
              disabled={detecting}
              onClick={() => void handleUseMyLocation()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-500/25 disabled:opacity-60"
            >
              <Crosshair className="h-3.5 w-3.5" />
              {detecting ? "Detecting..." : "Use My Current Location"}
            </button>
          </div>
        </div>

        {/* Location search & quick detection row */}
        {showLocationBar && (
          <div className="grid gap-3 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <PhotonAutocompleteInput
                id="search-photon-location"
                label="Search Area, City, or PIN Code (OpenStreetMap / Photon)"
                placeholder="e.g. Indiranagar, Bengaluru, or 560038"
                value={locationQuery}
                onChange={setLocationQuery}
                onSelect={handleLocationSuggestionSelect}
                biasCoords={gpsCoords}
              />
            </div>

            <div className="flex flex-wrap items-end gap-2 lg:col-span-5">
              <button
                type="button"
                onClick={() => {
                  setViewMode("map");
                  setPickOriginMode((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${
                  pickOriginMode
                    ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-100"
                    : "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                {pickOriginMode ? "Click Map Now..." : "Select on Map"}
              </button>

              {gpsCoords && (
                <button
                  type="button"
                  onClick={() => {
                    setGpsCoords(null);
                    setDetectedPlaceLabel(null);
                    setLocationQuery("");
                    setExternalClinics([]);
                    setGeoMessage(null);
                    void runSearch(1, { coords: null });
                  }}
                  className="rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-xs text-slate-300 hover:bg-white/10"
                >
                  Clear Pin
                </button>
              )}
            </div>
          </div>
        )}

        {/* Distance radius selector (2, 5, 10, 25, 50 km) */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-slate-900/50 px-3.5 py-2.5 text-xs">
          <span className="font-semibold text-slate-300">Nearby radius:</span>
          {RADIUS_OPTIONS.map((km) => (
            <button
              key={km}
              type="button"
              onClick={() => handleRadiusSelect(km)}
              className={`rounded-full border px-3 py-1 font-medium transition ${
                radiusKm === km
                  ? "border-cyan-400/60 bg-cyan-500/25 text-cyan-100"
                  : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
              }`}
            >
              {km} km
            </button>
          ))}
          {detectedPlaceLabel && (
            <span className="ml-auto text-[11px] text-cyan-200">
              Center: <strong>{detectedPlaceLabel}</strong>
            </span>
          )}
        </div>

        {/* Practo-style quick availability & time-of-day filter pills */}
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-white/10 bg-slate-900/40 px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-semibold text-slate-300">
              <Calendar className="h-3.5 w-3.5 text-cyan-300" />
              Availability:
            </span>
            {[
              { id: "", label: "Any" },
              { id: "today", label: "Available today" },
              { id: "tomorrow", label: "Available tomorrow" },
              { id: "week", label: "This week" },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => {
                  const val = opt.id as "" | "today" | "tomorrow" | "week";
                  setAvailabilityWindow(val);
                  void runSearch(1, { availabilityWindow: val });
                }}
                className={`rounded-full border px-2.5 py-1 font-medium transition ${
                  availabilityWindow === opt.id
                    ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-100"
                    : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-semibold text-slate-300">
              <Clock className="h-3.5 w-3.5 text-cyan-300" />
              Session:
            </span>
            {[
              { id: "", label: "All slots" },
              { id: "morning", label: "Morning" },
              { id: "afternoon", label: "Afternoon" },
              { id: "evening", label: "Evening" },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => {
                  const val = opt.id as "" | "morning" | "afternoon" | "evening";
                  setTimeOfDay(val);
                  void runSearch(1, { timeOfDay: val });
                }}
                className={`rounded-full border px-2.5 py-1 font-medium transition ${
                  timeOfDay === opt.id
                    ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-100"
                    : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <label htmlFor="search-q" className="block text-xs font-medium text-slate-300">
              Doctor, Clinic, or City
            </label>
            <input
              id="search-q"
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="e.g. Sharma, Heart Clinic"
              className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>
          <div>
            <label htmlFor="search-spec" className="block text-xs font-medium text-slate-300">
              Specialization
            </label>
            <input
              id="search-spec"
              type="text"
              value={specialization}
              onChange={(e) => setSpecialization(e.target.value)}
              placeholder="e.g. Cardiology, Pediatrics"
              className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>
          <div>
            <label htmlFor="search-sort" className="block text-xs font-medium text-slate-300">
              Sort Results
            </label>
            <select
              id="search-sort"
              value={sort}
              onChange={(e) =>
                setSort(
                  e.target.value as
                    | "distance"
                    | "availability"
                    | "name"
                    | "fee"
                    | "experience",
                )
              }
              className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100"
            >
              <option value="distance">Nearest first</option>
              <option value="availability">Availability first</option>
              <option value="name">Name (A–Z)</option>
              <option value="fee">Lowest fee first</option>
              <option value="experience">Most experienced</option>
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label htmlFor="search-city" className="block text-xs font-medium text-slate-300">
              City
            </label>
            <input
              id="search-city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. Bengaluru"
              className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>
          <div>
            <label htmlFor="search-pincode" className="block text-xs font-medium text-slate-300">
              Pincode
            </label>
            <input
              id="search-pincode"
              type="text"
              value={pincode}
              onChange={(e) => setPincode(e.target.value)}
              placeholder="e.g. 560038"
              className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>
          <div>
            <label htmlFor="search-area" className="block text-xs font-medium text-slate-300">
              Area / Locality
            </label>
            <input
              id="search-area"
              type="text"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="e.g. Indiranagar, MG Road"
              className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>
          <div>
            <label htmlFor="search-radius" className="block text-xs font-medium text-slate-300">
              Distance Radius
            </label>
            <select
              id="search-radius"
              value={radiusKm}
              onChange={(e) => handleRadiusSelect(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100"
            >
              <option value="2">Within 2 km</option>
              <option value="5">Within 5 km</option>
              <option value="10">Within 10 km</option>
              <option value="25">Within 25 km</option>
              <option value="50">Within 50 km</option>
            </select>
          </div>
          <div>
            <label htmlFor="search-day" className="block text-xs font-medium text-slate-300">
              Consultation Day
            </label>
            <select
              id="search-day"
              value={consultationDay}
              onChange={(e) => setConsultationDay(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100"
            >
              {WEEKDAYS.map((day) => (
                <option key={day.label} value={day.value}>
                  {day.label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="search-fee-min" className="block text-xs font-medium text-slate-300">
                Min Fee
              </label>
              <input
                id="search-fee-min"
                type="number"
                min="0"
                value={feeMinInput}
                onChange={(e) => setFeeMinInput(e.target.value)}
                placeholder="0"
                className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-2.5 py-2 text-sm text-slate-100 placeholder:text-slate-500"
              />
            </div>
            <div>
              <label htmlFor="search-fee-max" className="block text-xs font-medium text-slate-300">
                Max Fee
              </label>
              <input
                id="search-fee-max"
                type="number"
                min="0"
                value={feeMaxInput}
                onChange={(e) => setFeeMaxInput(e.target.value)}
                placeholder="2000"
                className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-2.5 py-2 text-sm text-slate-100 placeholder:text-slate-500"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(e) => setVerifiedOnly(e.target.checked)}
                className="rounded border-white/25 bg-slate-900 text-cyan-400"
              />
              Verified practitioners only
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={availableOnly}
                onChange={(e) => setAvailableOnly(e.target.checked)}
                className="rounded border-white/25 bg-slate-900 text-cyan-400"
              />
              Published schedule only
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClearFilters}
              className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-white/10"
            >
              Reset
            </button>
            <button
              type="submit"
              className="rounded-lg bg-cyan-300 px-4 py-2 text-sm font-semibold text-slate-950 shadow-glow-cyan transition hover:bg-cyan-200"
            >
              Search Doctors
            </button>
          </div>
        </div>
        {geoMessage && <p className="text-xs text-cyan-200/90">{geoMessage}</p>}
      </form>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-3 text-sm text-rose-200"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <p className="text-sm text-slate-400">Searching doctors...</p>
          {[1, 2].map((skeleton) => (
            <div
              key={skeleton}
              className="glass-dark h-36 animate-pulse rounded-2xl border border-white/10 bg-slate-900/50 p-5"
            />
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-300">
              Found <strong className="text-white">{total}</strong> matching{" "}
              {total === 1 ? "doctor" : "doctors"}.
            </p>
            {gpsCoords && (
              <p className="text-xs text-cyan-200">
                Sorted by Haversine distance within {radiusKm} km
              </p>
            )}
          </div>

          {viewMode === "map" && (
            <DoctorDiscoveryMap
              doctors={items}
              externalClinics={externalClinics}
              originCoords={gpsCoords}
              radiusKm={Number(radiusKm) || 10}
              selectedDoctorId={selectedDoctorId}
              onSelectDoctor={(id) => {
                setSelectedExternalId(null);
                setSelectedDoctorId(id);
              }}
              selectedExternalId={selectedExternalId}
              onSelectExternal={setSelectedExternalId}
              pickOriginMode={pickOriginMode}
              onPickOrigin={(lat, lng) => void handlePickOriginFromMap(lat, lng)}
            />
          )}

          {items.length === 0 ? (
            <div className="glass-dark rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-slate-300">
              No doctors matched your current filters. Try expanding the distance radius (e.g.
              25 km or 50 km), choosing another city/pincode, or clearing filters.
            </div>
          ) : viewMode === "list" ? (
            <div className="space-y-4">
              {items.map((doctor) => {
                const isHighlighted = doctor.id === selectedDoctorId;
                const primaryChamber = doctor.chambers[0];
                return (
                  <article
                    key={doctor.id}
                    onMouseEnter={() => setSelectedDoctorId(doctor.id)}
                    className={`glass-dark space-y-4 rounded-2xl border p-5 transition ${
                      isHighlighted
                        ? "border-cyan-400/50 shadow-glow-cyan"
                        : "border-white/15 hover:border-white/25"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="flex items-center gap-3">
                        {doctor.photo_url ? (
                          <img
                            src={doctor.photo_url}
                            alt={doctor.full_name}
                            className="h-14 w-14 rounded-full border border-white/20 object-cover"
                          />
                        ) : (
                          <div className="flex h-14 w-14 items-center justify-center rounded-full border border-cyan-400/30 bg-cyan-500/15 text-sm font-bold text-cyan-200">
                            {doctor.full_name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <Link
                            to={`/doctors/${doctor.id}`}
                            className="text-lg font-semibold text-white hover:text-cyan-300 hover:underline"
                          >
                            {doctor.full_name}
                          </Link>
                          <p className="text-sm text-slate-300">
                            {doctor.specialization || "General Practice"} • {doctor.experience_years}{" "}
                            yrs experience
                          </p>
                          {doctor.qualifications && doctor.qualifications.length > 0 && (
                            <p className="mt-0.5 text-xs text-cyan-200/90">
                              {doctor.qualifications.join(" · ")}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            doctor.is_verified
                              ? "border border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                              : "border border-white/15 bg-white/5 text-slate-300"
                          }`}
                        >
                          {doctor.is_verified ? "Verified Practitioner" : "Registered on LOCDOCT"}
                        </span>
                        <p className="text-sm font-semibold text-white">
                          {doctor.min_fee === doctor.max_fee
                            ? `${doctor.currency} ${doctor.min_fee}`
                            : `${doctor.currency} ${doctor.min_fee} – ${doctor.max_fee}`}
                        </p>
                        {doctor.distance_km !== null && (
                          <p className="text-xs font-medium text-cyan-200">
                            {doctor.distance_km} km away
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                        Matching Chambers ({doctor.chambers.length})
                      </h3>
                      <div className="grid gap-2 md:grid-cols-2">
                        {doctor.chambers.map((chamber) => (
                          <div
                            key={chamber.id}
                            className="rounded-xl border border-white/10 bg-slate-900/70 p-3 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <strong className="text-white">{chamber.name}</strong>
                              <span className="font-medium text-cyan-200">
                                {chamber.currency} {chamber.consultation_fee}
                              </span>
                            </div>
                            <p className="mt-1 text-slate-300">
                              {chamber.formatted_address ??
                                `${chamber.address_line1}, ${chamber.city} ${chamber.postal_code}`}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-slate-400">
                              <span>Slot: {chamber.slot_duration_minutes} min</span>
                              {chamber.distance_km !== null && (
                                <span className="text-cyan-300">{chamber.distance_km} km</span>
                              )}
                              {typeof chamber.lat === "number" &&
                                typeof chamber.lng === "number" &&
                                (chamber.lat !== 0 || chamber.lng !== 0) && (
                                  <a
                                    href={buildOsmDirectionsUrl(chamber.lat, chamber.lng)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                                  >
                                    <Navigation className="h-3 w-3" />
                                    Directions
                                  </a>
                                )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs">
                      <div className="flex flex-wrap items-center gap-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium ${
                            (doctor.today_slots_count ?? 0) > 0
                              ? "border border-emerald-400/30 bg-emerald-500/15 text-emerald-200"
                              : "border border-white/10 bg-white/5 text-slate-400"
                          }`}
                        >
                          {(doctor.today_slots_count ?? 0) > 0
                            ? `${doctor.today_slots_count} slots open today`
                            : "No slots open today"}
                        </span>
                        <span className="text-slate-400">
                          {doctor.today_next_slot
                            ? `Today's next: ${new Date(doctor.today_next_slot).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                            : doctor.next_available_slot
                              ? `Next open: ${new Date(doctor.next_available_slot).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`
                              : "Appointment schedule slots will appear here once published."}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        {primaryChamber &&
                          typeof primaryChamber.lat === "number" &&
                          typeof primaryChamber.lng === "number" && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedExternalId(null);
                                setSelectedDoctorId(doctor.id);
                                setViewMode("map");
                              }}
                              className="inline-flex items-center gap-1 text-slate-300 hover:text-cyan-200"
                            >
                              <MapPin className="h-3.5 w-3.5" />
                              Show on Map
                            </button>
                          )}
                        <Link
                          to={`/doctors/${doctor.id}`}
                          className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 font-medium text-slate-200 transition hover:bg-white/10"
                        >
                          View Profile
                        </Link>
                        <Link
                          to={`/doctors/${doctor.id}#book`}
                          className="rounded-lg bg-cyan-400 px-3 py-1.5 font-semibold text-slate-950 transition hover:bg-cyan-300"
                        >
                          Book Appointment
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : null}

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => void runSearch(page - 1)}
                className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-sm font-medium text-slate-200 disabled:opacity-50"
              >
                Previous
              </button>
              <span className="text-sm text-slate-300">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => void runSearch(page + 1)}
                className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-sm font-medium text-slate-200 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          )}

          {/* Category B: External Local Clinics discovered via OpenStreetMap Overpass */}
          {gpsCoords && (
            <section aria-labelledby="external-osm-heading" className="space-y-3 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4">
                <div>
                  <h2 id="external-osm-heading" className="text-base font-semibold text-amber-200">
                    External Local Clinics &amp; Healthcare Facilities (OpenStreetMap)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Community-mapped clinics nearby. These facilities are{" "}
                    <strong className="text-amber-200">Not registered on LocDoct</strong> and cannot
                    be booked online through LocDoct.
                  </p>
                </div>
                {externalClinics.length > 0 && (
                  <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-200">
                    {externalClinics.length} OSM listings nearby
                  </span>
                )}
              </div>

              {externalLoading ? (
                <div className="grid gap-3 md:grid-cols-2">
                  {[1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="h-28 animate-pulse rounded-xl border border-amber-400/20 bg-slate-900/50"
                    />
                  ))}
                </div>
              ) : externalDegraded && externalClinics.length === 0 ? (
                <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-4 text-xs text-amber-200">
                  OpenStreetMap Overpass listings are temporarily unavailable right now. Registered
                  LOCDOCT doctors above remain fully searchable and bookable.
                </div>
              ) : externalClinics.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 p-4 text-xs text-slate-400">
                  No additional community-mapped clinics found in OpenStreetMap within {radiusKm} km.
                </div>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {externalClinics.map((ext) => (
                    <article
                      key={ext.osm_id}
                      onMouseEnter={() => setSelectedExternalId(ext.osm_id)}
                      className="glass-dark flex flex-col justify-between gap-3 rounded-xl border border-amber-400/25 bg-slate-900/60 p-4 text-xs"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-200">
                            {ext.notice}
                          </span>
                          {ext.distance_km !== null && (
                            <span className="font-medium text-amber-200">
                              {ext.distance_km.toFixed(1)} km away
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-semibold text-white">{ext.name}</h3>
                        <p className="text-slate-300">
                          {ext.category}
                          {ext.specialty ? ` · ${ext.specialty}` : ""}
                        </p>
                        {ext.address && <p className="text-slate-400">{ext.address}</p>}
                        {ext.phone && (
                          <p className="inline-flex items-center gap-1 text-slate-300">
                            <Phone className="h-3 w-3 text-amber-300" />
                            {ext.phone}
                          </p>
                        )}
                        {ext.opening_hours && (
                          <p className="text-[11px] text-slate-400">Hours: {ext.opening_hours}</p>
                        )}
                      </div>

                      <div className="flex items-center justify-between border-t border-white/10 pt-2.5">
                        <a
                          href={buildOsmDirectionsUrl(ext.lat, ext.lng)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-amber-200 hover:underline"
                        >
                          <Navigation className="h-3.5 w-3.5" />
                          Directions
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedExternalId(ext.osm_id);
                            setViewMode("map");
                          }}
                          className="inline-flex items-center gap-1 text-slate-300 hover:text-amber-200"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          View on Map
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
