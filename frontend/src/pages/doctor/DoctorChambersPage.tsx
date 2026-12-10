import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import {
  ClinicLocationPicker,
  type SelectedClinicLocation,
} from "../../components/location/ClinicLocationPicker";
import { MapPinWrapper } from "../../components/MapPinWrapper";
import { chamberFormSchema, type ChamberFormValues } from "../../schemas/chamberSchema";
import {
  createChamber,
  deleteChamber,
  fetchMyChambers,
  updateChamber,
} from "../../services/chamberService";
import type { Chamber, NormalizedApiError } from "../../types/api";

const EMPTY_CHAMBER_DEFAULTS: ChamberFormValues = {
  name: "",
  address_line1: "",
  address_line2: "",
  city: "",
  postal_code: "",
  formatted_address: "",
  locality: "",
  state: "",
  country: "",
  osm_place_id: "",
  lat: 12.9716,
  lng: 77.5946,
  phone: "",
  consultation_fee: 500,
  currency: "INR",
  timezone: "Asia/Kolkata",
  slot_duration_minutes: 15,
  notes: "",
  is_active: true,
};

export function DoctorChambersPage() {
  const [chambers, setChambers] = useState<Chamber[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingChamberId, setEditingChamberId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const form = useForm<ChamberFormValues>({
    resolver: zodResolver(chamberFormSchema),
    defaultValues: EMPTY_CHAMBER_DEFAULTS,
  });

  const watchedLat = form.watch("lat");
  const watchedLng = form.watch("lng");

  const loadChambers = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await fetchMyChambers();
      setChambers(data);
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Failed to load chambers.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadChambers();
  }, []);

  const handleStartEdit = (chamber: Chamber) => {
    setEditingChamberId(chamber.id);
    setFeedback(null);
    setErrorMessage(null);
    form.reset({
      name: chamber.name,
      address_line1: chamber.address_line1,
      address_line2: chamber.address_line2 ?? "",
      city: chamber.city,
      postal_code: chamber.postal_code,
      formatted_address: chamber.formatted_address ?? "",
      locality: chamber.locality ?? "",
      state: chamber.state ?? "",
      country: chamber.country ?? "",
      osm_place_id: chamber.osm_place_id ?? "",
      lat: chamber.lat ?? 12.9716,
      lng: chamber.lng ?? 77.5946,
      phone: chamber.phone,
      consultation_fee: Number(chamber.consultation_fee),
      currency: chamber.currency,
      timezone: chamber.timezone,
      slot_duration_minutes: chamber.slot_duration_minutes,
      notes: chamber.notes ?? "",
      is_active: chamber.is_active,
    });
  };

  const handlePickerSelect = (loc: SelectedClinicLocation) => {
    form.setValue("lat", loc.lat, { shouldValidate: true });
    form.setValue("lng", loc.lng, { shouldValidate: true });
    if (loc.formatted_address) form.setValue("formatted_address", loc.formatted_address);
    if (loc.address_line1) form.setValue("address_line1", loc.address_line1, { shouldValidate: true });
    if (loc.locality) form.setValue("locality", loc.locality);
    if (loc.city) form.setValue("city", loc.city, { shouldValidate: true });
    if (loc.state) form.setValue("state", loc.state);
    if (loc.postal_code) form.setValue("postal_code", loc.postal_code, { shouldValidate: true });
    if (loc.country) form.setValue("country", loc.country);
    if (loc.osm_place_id) form.setValue("osm_place_id", loc.osm_place_id);
  };

  const handleCancelEdit = () => {
    setEditingChamberId(null);
    form.reset(EMPTY_CHAMBER_DEFAULTS);
  };

  const handleSubmit = form.handleSubmit(async (values) => {
    setFeedback(null);
    setErrorMessage(null);
    try {
      if (editingChamberId) {
        const updated = await updateChamber(editingChamberId, values);
        setChambers((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
        setEditingChamberId(null);
        form.reset(EMPTY_CHAMBER_DEFAULTS);
        setFeedback(`Updated "${updated.name}".`);
      } else {
        const created = await createChamber(values);
        setChambers((prev) => [...prev, created]);
        form.reset(EMPTY_CHAMBER_DEFAULTS);
        setFeedback(`Added "${created.name}".`);
      }
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not save chamber.");
    }
  });

  const handleDelete = async (chamber: Chamber) => {
    setFeedback(null);
    setErrorMessage(null);
    try {
      await deleteChamber(chamber.id);
      setChambers((prev) => prev.filter((c) => c.id !== chamber.id));
      if (editingChamberId === chamber.id) {
        handleCancelEdit();
      }
      setFeedback(`Removed "${chamber.name}".`);
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not remove chamber.");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Practice Chambers</h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage your independent consultation chambers, clinic fees, coordinates, and hours timezone.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {feedback}
        </div>
      )}
      {errorMessage && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {errorMessage}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">
              {editingChamberId ? "Edit Chamber" : "Add New Chamber"}
            </h2>
            {editingChamberId && (
              <button
                type="button"
                onClick={handleCancelEdit}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="chamber-name" className="block text-sm font-medium text-slate-700">
                Chamber / Clinic Name
              </label>
              <input
                id="chamber-name"
                type="text"
                {...form.register("name")}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                placeholder="Indiranagar Heart Care"
              />
              {form.formState.errors.name && (
                <p className="mt-1 text-xs text-red-600">{form.formState.errors.name.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="chamber-address1" className="block text-sm font-medium text-slate-700">
                Address Line 1
              </label>
              <input
                id="chamber-address1"
                type="text"
                {...form.register("address_line1")}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                placeholder="100 Feet Road, HAL 2nd Stage"
              />
              {form.formState.errors.address_line1 && (
                <p className="mt-1 text-xs text-red-600">
                  {form.formState.errors.address_line1.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="chamber-address2" className="block text-sm font-medium text-slate-700">
                Address Line 2 (Optional)
              </label>
              <input
                id="chamber-address2"
                type="text"
                {...form.register("address_line2")}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                placeholder="Suite 204, 2nd Floor"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="chamber-city" className="block text-sm font-medium text-slate-700">
                  City
                </label>
                <input
                  id="chamber-city"
                  type="text"
                  {...form.register("city")}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  placeholder="Bengaluru"
                />
                {form.formState.errors.city && (
                  <p className="mt-1 text-xs text-red-600">{form.formState.errors.city.message}</p>
                )}
              </div>
              <div>
                <label htmlFor="chamber-postal" className="block text-sm font-medium text-slate-700">
                  Postal Code
                </label>
                <input
                  id="chamber-postal"
                  type="text"
                  {...form.register("postal_code")}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  placeholder="560038"
                />
                {form.formState.errors.postal_code && (
                  <p className="mt-1 text-xs text-red-600">
                    {form.formState.errors.postal_code.message}
                  </p>
                )}
              </div>
            </div>

            <ClinicLocationPicker
              lat={Number(watchedLat)}
              lng={Number(watchedLng)}
              label="Search Clinic Address (OpenStreetMap / Photon)"
              onLocationChange={handlePickerSelect}
            />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="chamber-locality" className="block text-sm font-medium text-slate-700">
                  Locality / Area
                </label>
                <input
                  id="chamber-locality"
                  type="text"
                  {...form.register("locality")}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  placeholder="Indiranagar"
                />
              </div>
              <div>
                <label htmlFor="chamber-state" className="block text-sm font-medium text-slate-700">
                  State
                </label>
                <input
                  id="chamber-state"
                  type="text"
                  {...form.register("state")}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  placeholder="Karnataka"
                />
              </div>
              <div>
                <label htmlFor="chamber-lat" className="block text-sm font-medium text-slate-700">
                  Latitude
                </label>
                <input
                  id="chamber-lat"
                  type="number"
                  step="any"
                  {...form.register("lat")}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
                {form.formState.errors.lat && (
                  <p className="mt-1 text-xs text-red-600">{form.formState.errors.lat.message}</p>
                )}
              </div>
              <div>
                <label htmlFor="chamber-lng" className="block text-sm font-medium text-slate-700">
                  Longitude
                </label>
                <input
                  id="chamber-lng"
                  type="number"
                  step="any"
                  {...form.register("lng")}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
                {form.formState.errors.lng && (
                  <p className="mt-1 text-xs text-red-600">{form.formState.errors.lng.message}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="chamber-phone" className="block text-sm font-medium text-slate-700">
                  Reception Phone
                </label>
                <input
                  id="chamber-phone"
                  type="text"
                  {...form.register("phone")}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  placeholder="+919800000111"
                />
                {form.formState.errors.phone && (
                  <p className="mt-1 text-xs text-red-600">{form.formState.errors.phone.message}</p>
                )}
              </div>
              <div>
                <label htmlFor="chamber-fee" className="block text-sm font-medium text-slate-700">
                  Consultation Fee
                </label>
                <input
                  id="chamber-fee"
                  type="number"
                  step="0.01"
                  {...form.register("consultation_fee")}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
                {form.formState.errors.consultation_fee && (
                  <p className="mt-1 text-xs text-red-600">
                    {form.formState.errors.consultation_fee.message}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="chamber-currency" className="block text-sm font-medium text-slate-700">
                  Currency
                </label>
                <input
                  id="chamber-currency"
                  type="text"
                  maxLength={3}
                  {...form.register("currency")}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase"
                />
              </div>
              <div>
                <label htmlFor="chamber-timezone" className="block text-sm font-medium text-slate-700">
                  Timezone
                </label>
                <input
                  id="chamber-timezone"
                  type="text"
                  {...form.register("timezone")}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
                {form.formState.errors.timezone && (
                  <p className="mt-1 text-xs text-red-600">
                    {form.formState.errors.timezone.message}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="chamber-slot" className="block text-sm font-medium text-slate-700">
                  Slot (min)
                </label>
                <input
                  id="chamber-slot"
                  type="number"
                  {...form.register("slot_duration_minutes")}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
                {form.formState.errors.slot_duration_minutes && (
                  <p className="mt-1 text-xs text-red-600">
                    {form.formState.errors.slot_duration_minutes.message}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="chamber-notes" className="block text-sm font-medium text-slate-700">
                Patient Instructions / Notes
              </label>
              <textarea
                id="chamber-notes"
                rows={2}
                {...form.register("notes")}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                placeholder="Bring prior lab reports if available."
              />
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" {...form.register("is_active")} className="rounded border-slate-300" />
              Active and visible in patient search
            </label>

            <button
              type="submit"
              disabled={form.formState.isSubmitting}
              className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {editingChamberId ? "Save Chamber Changes" : "Add Chamber"}
            </button>
          </form>
        </section>

        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Your Chambers ({chambers.length})
          </h2>

          {loading ? (
            <p className="text-sm text-slate-600">Loading chambers...</p>
          ) : chambers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
              No chambers added yet. Add your clinic address, consultation fee, and coordinates to
              appear in patient search.
            </div>
          ) : (
            <div className="space-y-4">
              {chambers.map((chamber) => (
                <article
                  key={chamber.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">{chamber.name}</h3>
                      <p className="text-sm text-slate-600">
                        {chamber.address_line1}
                        {chamber.address_line2 ? `, ${chamber.address_line2}` : ""}, {chamber.city}{" "}
                        {chamber.postal_code}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        chamber.is_active
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {chamber.is_active ? "Active" : "Paused"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
                    <p>
                      Fee: <strong className="text-slate-900">{chamber.currency} {chamber.consultation_fee}</strong>
                    </p>
                    <p>
                      Slot length: <strong className="text-slate-900">{chamber.slot_duration_minutes} min</strong>
                    </p>
                    <p>Phone: {chamber.phone}</p>
                    <p>Timezone: {chamber.timezone}</p>
                  </div>

                  {chamber.notes && <p className="text-xs text-slate-600">{chamber.notes}</p>}

                  <MapPinWrapper
                    lat={chamber.lat}
                    lng={chamber.lng}
                    label={chamber.name}
                    address={
                      chamber.formatted_address ??
                      `${chamber.address_line1}, ${chamber.city} ${chamber.postal_code}`
                    }
                  />

                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => handleStartEdit(chamber)}
                      className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(chamber)}
                      className="rounded border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                    >
                      Remove
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
