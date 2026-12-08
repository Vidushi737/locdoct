import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { searchDoctors } from "../../services/doctorService";
import type {
  DoctorSearchItem,
  DoctorSearchParams,
  NormalizedApiError,
} from "../../types/api";

export function DoctorSearchPage() {
  const [q, setQ] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [latInput, setLatInput] = useState("");
  const [lngInput, setLngInput] = useState("");
  const [radiusKm, setRadiusKm] = useState("10");
  const [feeMinInput, setFeeMinInput] = useState("");
  const [feeMaxInput, setFeeMaxInput] = useState("");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [sort, setSort] = useState<"distance" | "fee" | "experience">("distance");
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<DoctorSearchItem[]>([]);
  const [total, setTotal] = useState(0);
  const [limit] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);

  const runSearch = useCallback(
    async (targetPage: number, overrideCoords?: { lat: number; lng: number }) => {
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

        const effectiveLat =
          overrideCoords !== undefined
            ? overrideCoords.lat
            : latInput.trim() !== ""
              ? Number(latInput)
              : undefined;
        const effectiveLng =
          overrideCoords !== undefined
            ? overrideCoords.lng
            : lngInput.trim() !== ""
              ? Number(lngInput)
              : undefined;

        if ((effectiveLat === undefined) !== (effectiveLng === undefined)) {
          setError("Enter both latitude and longitude to filter by distance.");
          setLoading(false);
          return;
        }
        if (effectiveLat !== undefined && effectiveLng !== undefined) {
          if (Number.isNaN(effectiveLat) || Number.isNaN(effectiveLng)) {
            setError("Latitude and longitude must be valid numbers.");
            setLoading(false);
            return;
          }
          params.lat = effectiveLat;
          params.lng = effectiveLng;
          params.radius_km = Number(radiusKm) || 10;
        }

        if (feeMinInput.trim() !== "") params.fee_min = Number(feeMinInput);
        if (feeMaxInput.trim() !== "") params.fee_max = Number(feeMaxInput);

        const data = await searchDoctors(params);
        setItems(data.items);
        setTotal(data.total);
        setPage(data.page);
      } catch (err) {
        setError((err as NormalizedApiError).message || "Failed to search doctors.");
      } finally {
        setLoading(false);
      }
    },
    [feeMaxInput, feeMinInput, latInput, limit, lngInput, q, radiusKm, sort, specialization, verifiedOnly],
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

  const handleUseMyLocation = () => {
    if (!("geolocation" in navigator)) {
      setGeoMessage("Browser geolocation is unavailable.");
      return;
    }
    setGeoMessage("Requesting current location...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        setLatInput(String(nextLat));
        setLngInput(String(nextLng));
        setGeoMessage(`Searching near ${nextLat}, ${nextLng}`);
        void runSearch(1, { lat: nextLat, lng: nextLng });
      },
      (err) => {
        setGeoMessage(err.message || "Could not get browser location.");
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleClearFilters = () => {
    setQ("");
    setSpecialization("");
    setLatInput("");
    setLngInput("");
    setRadiusKm("10");
    setFeeMinInput("");
    setFeeMaxInput("");
    setVerifiedOnly(false);
    setSort("distance");
    setGeoMessage(null);
    setError(null);
    void searchDoctors({ page: 1, limit, sort: "distance" })
      .then((data) => {
        setItems(data.items);
        setTotal(data.total);
        setPage(data.page);
      })
      .catch((err) => setError((err as NormalizedApiError).message || "Failed to search doctors."));
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Find Local Doctors &amp; Chambers</h1>
        <p className="mt-1 text-sm text-slate-600">
          Search independent medical practitioners by location, specialty, consultation fee, and
          verification status.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
      >
        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <label htmlFor="search-q" className="block text-xs font-medium text-slate-700">
              Doctor, Clinic, or City
            </label>
            <input
              id="search-q"
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="e.g. Sharma, Indiranagar, Bengaluru"
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="search-spec" className="block text-xs font-medium text-slate-700">
              Specialization
            </label>
            <input
              id="search-spec"
              type="text"
              value={specialization}
              onChange={(e) => setSpecialization(e.target.value)}
              placeholder="e.g. Cardiology, Pediatrics"
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="search-sort" className="block text-xs font-medium text-slate-700">
              Sort Results
            </label>
            <select
              id="search-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value as "distance" | "fee" | "experience")}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="distance">Nearest first</option>
              <option value="fee">Lowest fee first</option>
              <option value="experience">Most experienced</option>
            </select>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-5">
          <div>
            <label htmlFor="search-lat" className="block text-xs font-medium text-slate-700">
              Latitude
            </label>
            <input
              id="search-lat"
              type="number"
              step="any"
              value={latInput}
              onChange={(e) => setLatInput(e.target.value)}
              placeholder="12.9756"
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="search-lng" className="block text-xs font-medium text-slate-700">
              Longitude
            </label>
            <input
              id="search-lng"
              type="number"
              step="any"
              value={lngInput}
              onChange={(e) => setLngInput(e.target.value)}
              placeholder="77.6066"
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="search-radius" className="block text-xs font-medium text-slate-700">
              Radius (km)
            </label>
            <select
              id="search-radius"
              value={radiusKm}
              onChange={(e) => setRadiusKm(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="5">Within 5 km</option>
              <option value="10">Within 10 km</option>
              <option value="25">Within 25 km</option>
              <option value="50">Within 50 km</option>
              <option value="100">Within 100 km</option>
            </select>
          </div>
          <div>
            <label htmlFor="search-fee-min" className="block text-xs font-medium text-slate-700">
              Min Fee
            </label>
            <input
              id="search-fee-min"
              type="number"
              min="0"
              value={feeMinInput}
              onChange={(e) => setFeeMinInput(e.target.value)}
              placeholder="0"
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="search-fee-max" className="block text-xs font-medium text-slate-700">
              Max Fee
            </label>
            <input
              id="search-fee-max"
              type="number"
              min="0"
              value={feeMaxInput}
              onChange={(e) => setFeeMaxInput(e.target.value)}
              placeholder="2000"
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(e) => setVerifiedOnly(e.target.checked)}
                className="rounded border-slate-300"
              />
              Verified practitioners only
            </label>
            <button
              type="button"
              onClick={handleUseMyLocation}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Use My Location
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClearFilters}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Reset
            </button>
            <button
              type="submit"
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Search Doctors
            </button>
          </div>
        </div>
        {geoMessage && <p className="text-xs text-slate-600">{geoMessage}</p>}
      </form>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-600">Searching doctors...</p>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Found <strong className="text-slate-900">{total}</strong> matching{" "}
            {total === 1 ? "doctor" : "doctors"}.
          </p>

          {items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
              No doctors matched your current filters. Try widening the radius or clearing filters.
            </div>
          ) : (
            <div className="space-y-4">
              {items.map((doctor) => (
                <article
                  key={doctor.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-center gap-3">
                      {doctor.photo_url ? (
                        <img
                          src={doctor.photo_url}
                          alt={doctor.full_name}
                          className="h-14 w-14 rounded-full border border-slate-200 object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-800">
                          {doctor.full_name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <Link
                          to={`/doctors/${doctor.id}`}
                          className="text-lg font-semibold text-slate-900 hover:underline"
                        >
                          {doctor.full_name}
                        </Link>
                        <p className="text-sm text-slate-600">
                          {doctor.specialization || "General Practice"} • {doctor.experience_years}{" "}
                          yrs experience
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          doctor.is_verified
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {doctor.is_verified ? "Verified Practitioner" : "Unverified"}
                      </span>
                      <p className="text-sm font-semibold text-slate-900">
                        {doctor.min_fee === doctor.max_fee
                          ? `${doctor.currency} ${doctor.min_fee}`
                          : `${doctor.currency} ${doctor.min_fee} – ${doctor.max_fee}`}
                      </p>
                      {doctor.distance_km !== null && (
                        <p className="text-xs text-slate-600">{doctor.distance_km} km away</p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Matching Chambers ({doctor.chambers.length})
                    </h3>
                    <div className="grid gap-2 md:grid-cols-2">
                      {doctor.chambers.map((chamber) => (
                        <div
                          key={chamber.id}
                          className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <strong className="text-slate-900">{chamber.name}</strong>
                            <span className="font-medium text-slate-800">
                              {chamber.currency} {chamber.consultation_fee}
                            </span>
                          </div>
                          <p className="mt-1 text-slate-600">
                            {chamber.address_line1}, {chamber.city} {chamber.postal_code}
                          </p>
                          <div className="mt-1 flex items-center justify-between text-slate-500">
                            <span>Slot: {chamber.slot_duration_minutes} min</span>
                            {chamber.distance_km !== null && <span>{chamber.distance_km} km</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                    <span className="text-slate-500">
                      {doctor.next_available_slot ??
                        "Appointment schedule slots will appear here once published."}
                    </span>
                    <Link
                      to={`/doctors/${doctor.id}`}
                      className="font-semibold text-indigo-700 hover:text-indigo-900"
                    >
                      View Full Profile &rarr;
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => void runSearch(page - 1)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 disabled:opacity-50"
              >
                Previous
              </button>
              <span className="text-sm text-slate-600">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => void runSearch(page + 1)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
