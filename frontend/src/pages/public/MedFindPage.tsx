import { AlertTriangle, MapPin, Phone, Pill, Search, Send } from "lucide-react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { useOptionalAuth } from "../../context/AuthContext";
import * as medfindService from "../../services/medfindService";
import type { FreshnessLabel, NormalizedApiError } from "../../types/api";

function freshnessBadge(freshness: FreshnessLabel): string {
  if (freshness === "RECENTLY_CONFIRMED") {
    return "bg-emerald-50 text-emerald-800 border-emerald-200";
  }
  if (freshness === "STALE") {
    return "bg-amber-50 text-amber-900 border-amber-200";
  }
  if (freshness === "UNAVAILABLE") {
    return "bg-rose-50 text-rose-800 border-rose-200";
  }
  return "bg-slate-100 text-slate-700 border-slate-200";
}

function freshnessLabelText(freshness: FreshnessLabel): string {
  if (freshness === "RECENTLY_CONFIRMED") return "Recently confirmed";
  if (freshness === "STALE") return "Stale stock data";
  if (freshness === "UNAVAILABLE") return "Unavailable";
  return "Unknown";
}

export function MedFindPage() {
  const [searchParams] = useSearchParams();
  const initialQuery = searchParams.get("q") || "";
  const prescriptionId = searchParams.get("prescriptionId");
  const auth = useOptionalAuth();
  const queryClient = useQueryClient();

  const [queryText, setQueryText] = useState(initialQuery);
  const [strength, setStrength] = useState("");
  const [selectedMedicineId, setSelectedMedicineId] = useState<string | null>(null);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | undefined>(undefined);
  const [enquiryFeedback, setEnquiryFeedback] = useState<string | null>(null);
  const [enquiryError, setEnquiryError] = useState<string | null>(null);

  const medicinesQuery = useQuery({
    queryKey: ["medfind", "search", queryText, strength],
    queryFn: () =>
      medfindService.searchMedicines({
        q: queryText || undefined,
        strength: strength || undefined,
      }),
  });

  const activeMedicineId = selectedMedicineId ?? medicinesQuery.data?.[0]?.id ?? null;

  const availabilityQuery = useQuery({
    queryKey: ["medfind", "availability", activeMedicineId, coords],
    enabled: activeMedicineId !== null,
    queryFn: () => medfindService.getMedicineAvailability(activeMedicineId!, coords),
  });

  const enquiriesQuery = useQuery({
    queryKey: ["medfind", "enquiries"],
    enabled: auth?.user?.role === "PATIENT",
    queryFn: medfindService.listMedicineEnquiries,
  });

  const enquiryMutation = useMutation({
    mutationFn: medfindService.createMedicineEnquiry,
    onSuccess: (created) => {
      setEnquiryError(null);
      setEnquiryFeedback(
        `Enquiry ${created.status} to ${created.pharmacy_name ?? "pharmacy"}. Waiting for external confirmation.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["medfind", "enquiries"] });
    },
    onError: (err) => {
      setEnquiryFeedback(null);
      const apiErr = err as unknown as NormalizedApiError;
      setEnquiryError(apiErr.message || "Could not submit enquiry.");
    },
  });

  const handleUseLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
    });
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">MedFind Medicine & Pharmacy Search</h1>
            <p className="mt-1 text-sm text-slate-600">
              Honest inventory freshness with zero synthetic stock or fake reservations.
            </p>
          </div>
          {prescriptionId && (
            <span className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
              Linked to prescription
            </span>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSelectedMedicineId(null);
          }}
          className="mt-4 grid gap-3 sm:grid-cols-[1fr_180px_auto]"
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              aria-label="Search medicine brand or generic name"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search brand or generic name (e.g., Paracetamol)"
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
            />
          </div>
          <input
            type="text"
            aria-label="Filter by strength"
            value={strength}
            onChange={(e) => setStrength(e.target.value)}
            placeholder="Strength (e.g., 500mg)"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={handleUseLocation}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <MapPin className="h-3.5 w-3.5" />
            Near me
          </button>
        </form>
      </div>

      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.3fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Matching Medicines
          </h2>
          {medicinesQuery.isLoading && (
            <p className="mt-3 text-sm text-slate-500">Searching medicine catalog...</p>
          )}
          {medicinesQuery.data && medicinesQuery.data.length === 0 && (
            <p className="mt-3 text-sm text-slate-500">No catalog medicines matched your query.</p>
          )}
          <ul className="mt-3 space-y-2">
            {(medicinesQuery.data ?? []).map((med) => (
              <li key={med.id}>
                <button
                  type="button"
                  onClick={() => setSelectedMedicineId(med.id)}
                  className={[
                    "w-full rounded-xl border p-3 text-left transition",
                    med.id === activeMedicineId
                      ? "border-teal-500 bg-teal-50/70 ring-1 ring-teal-500"
                      : "border-slate-200 hover:border-slate-300",
                  ].join(" ")}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {med.brand_name} {med.strength ?? ""}
                      </p>
                      <p className="text-xs text-slate-600">
                        Generic: {med.generic_name}
                        {med.dosage_form ? ` · ${med.dosage_form}` : ""}
                      </p>
                    </div>
                    {med.requires_prescription && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                        Rx Required
                      </span>
                    )}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-4">
          {enquiryFeedback && (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
            >
              {enquiryFeedback}
            </div>
          )}
          {enquiryError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              {enquiryError}
            </div>
          )}

          {availabilityQuery.data && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2">
                <Pill className="h-4 w-4 text-teal-600" />
                <h2 className="text-base font-bold text-slate-900">
                  {availabilityQuery.data.medicine.brand_name} Availability
                </h2>
              </div>

              {availabilityQuery.data.availability.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">No nearby pharmacies listed yet.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {availabilityQuery.data.availability.map((row) => {
                    const supportsEnquiry =
                      row.pharmacy.reservation_channel === "API" ||
                      row.pharmacy.reservation_channel === "EMAIL_VERIFIED";
                    return (
                      <div
                        key={row.pharmacy.id}
                        className="rounded-xl border border-slate-200 p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-slate-900">
                              {row.pharmacy.name}
                            </p>
                            <p className="text-xs text-slate-600">{row.pharmacy.address}</p>
                            {row.pharmacy.distance_km !== null && (
                              <p className="text-xs text-slate-500">
                                {row.pharmacy.distance_km} km away
                              </p>
                            )}
                          </div>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${freshnessBadge(row.freshness)}`}
                          >
                            {freshnessLabelText(row.freshness)}
                          </span>
                        </div>

                        <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-600">
                          {row.freshness === "STALE" && (
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                          )}
                          <span>{row.freshness_notice}</span>
                          {row.price && <span className="font-semibold">· Rs {row.price}</span>}
                          {row.freshness === "RECENTLY_CONFIRMED" && row.quantity !== null && (
                            <span>· Qty confirmed: {row.quantity}</span>
                          )}
                        </p>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                          {row.pharmacy.phone && (
                            <a
                              href={`tel:${row.pharmacy.phone}`}
                              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                            >
                              <Phone className="h-3.5 w-3.5" />
                              Call {row.pharmacy.phone}
                            </a>
                          )}

                          {auth?.user?.role === "PATIENT" && supportsEnquiry && (
                            <button
                              type="button"
                              disabled={enquiryMutation.isPending}
                              onClick={() =>
                                enquiryMutation.mutate({
                                  pharmacy_id: row.pharmacy.id,
                                  medicine_id: availabilityQuery.data!.medicine.id,
                                  prescription_id: prescriptionId,
                                  requested_quantity: 1,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                            >
                              <Send className="h-3.5 w-3.5" />
                              Send enquiry
                            </button>
                          )}
                          {!supportsEnquiry && (
                            <span className="text-[11px] text-slate-500">
                              Contact pharmacy directly (no digital enquiry channel)
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {availabilityQuery.data.same_generic_options.length > 0 && (
                <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs font-semibold text-slate-700">
                    Other brands with the same generic (informational only — not a substitute)
                  </p>
                  <ul className="mt-2 space-y-1 text-xs text-slate-600">
                    {availabilityQuery.data.same_generic_options.map((opt) => (
                      <li key={opt.id}>
                        {opt.brand_name} ({opt.generic_name} {opt.strength ?? ""})
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {auth?.user?.role === "PATIENT" && (enquiriesQuery.data?.length ?? 0) > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-900">Your Recent Enquiries</h2>
              <ul className="mt-3 space-y-2 text-xs">
                {enquiriesQuery.data!.map((enq) => (
                  <li
                    key={enq.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2"
                  >
                    <div>
                      <span className="font-semibold text-slate-900">
                        {enq.medicine_name ?? "Medicine"}
                      </span>{" "}
                      at {enq.pharmacy_name ?? "Pharmacy"}
                    </div>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                      {enq.status}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
