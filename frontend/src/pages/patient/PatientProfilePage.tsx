import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import {
  allergySchema,
  emergencyContactSchema,
  locationSchema,
  patientProfileSchema,
  type AllergyFormValues,
  type EmergencyContactFormValues,
  type LocationFormValues,
  type PatientProfileFormValues,
} from "../../schemas/profileSchema";
import {
  addPatientAllergy,
  addPatientEmergencyContact,
  deletePatientAllergy,
  deletePatientEmergencyContact,
  fetchMyPatientProfile,
  updateMyPatientLocation,
  updateMyPatientProfile,
} from "../../services/patientService";
import type { NormalizedApiError, PatientProfile } from "../../types/api";

export function PatientProfilePage() {
  const [profile, setProfile] = useState<PatientProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const profileForm = useForm<PatientProfileFormValues>({
    resolver: zodResolver(patientProfileSchema),
  });
  const locationForm = useForm<LocationFormValues>({
    resolver: zodResolver(locationSchema),
  });
  const allergyForm = useForm<AllergyFormValues>({
    resolver: zodResolver(allergySchema),
    defaultValues: { severity: "MILD" },
  });
  const contactForm = useForm<EmergencyContactFormValues>({
    resolver: zodResolver(emergencyContactSchema),
  });

  const loadProfile = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await fetchMyPatientProfile();
      setProfile(data);
      profileForm.reset({
        full_name: data.full_name,
        date_of_birth: data.date_of_birth ?? "",
        gender: data.gender ?? "",
        blood_group: data.blood_group ?? "",
        address_line1: data.address_line1 ?? "",
        city: data.city ?? "",
        postal_code: data.postal_code ?? "",
        medical_history_summary: data.medical_history_summary ?? "",
      });
      if (data.lat !== null && data.lng !== null) {
        locationForm.reset({ lat: data.lat, lng: data.lng });
      }
    } catch (err) {
      const apiErr = err as NormalizedApiError;
      setErrorMessage(apiErr.message || "Failed to load patient profile.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onSaveProfile = async (values: PatientProfileFormValues) => {
    setFeedback(null);
    setErrorMessage(null);
    try {
      const updated = await updateMyPatientProfile(values);
      setProfile(updated);
      setFeedback("Patient profile saved.");
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Failed to save profile.");
    }
  };

  const onSaveLocation = async (values: LocationFormValues) => {
    setFeedback(null);
    setErrorMessage(null);
    try {
      const coords = await updateMyPatientLocation(values);
      setProfile((prev) => (prev ? { ...prev, lat: coords.lat, lng: coords.lng } : prev));
      setFeedback("Location updated.");
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Failed to save location.");
    }
  };

  const onAddAllergy = async (values: AllergyFormValues) => {
    setFeedback(null);
    setErrorMessage(null);
    try {
      const created = await addPatientAllergy(values);
      setProfile((prev) =>
        prev ? { ...prev, allergies: [...prev.allergies, created] } : prev,
      );
      allergyForm.reset({ allergen: "", reaction: "", severity: "MILD" });
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Failed to add allergy.");
    }
  };

  const onRemoveAllergy = async (allergyId: string) => {
    setErrorMessage(null);
    try {
      await deletePatientAllergy(allergyId);
      setProfile((prev) =>
        prev ? { ...prev, allergies: prev.allergies.filter((a) => a.id !== allergyId) } : prev,
      );
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Failed to delete allergy.");
    }
  };

  const onAddContact = async (values: EmergencyContactFormValues) => {
    setFeedback(null);
    setErrorMessage(null);
    try {
      const created = await addPatientEmergencyContact(values);
      setProfile((prev) =>
        prev ? { ...prev, emergency_contacts: [...prev.emergency_contacts, created] } : prev,
      );
      contactForm.reset({ name: "", relationship: "", phone: "" });
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Failed to add emergency contact.");
    }
  };

  const onRemoveContact = async (contactId: string) => {
    setErrorMessage(null);
    try {
      await deletePatientEmergencyContact(contactId);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              emergency_contacts: prev.emergency_contacts.filter((c) => c.id !== contactId),
            }
          : prev,
      );
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Failed to delete contact.");
    }
  };

  if (loading) {
    return <p className="text-sm text-slate-600">Loading patient profile...</p>;
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Patient Profile</h1>
        <p className="text-sm text-slate-600">
          Manage your personal details, saved location, allergies, and emergency contacts.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
        >
          {feedback}
        </div>
      )}
      {errorMessage && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {errorMessage}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-slate-900">Personal Information</h2>
        <form onSubmit={profileForm.handleSubmit(onSaveProfile)} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="p_full_name" className="block text-sm font-medium text-slate-700">
              Full name
            </label>
            <input
              id="p_full_name"
              {...profileForm.register("full_name")}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            {profileForm.formState.errors.full_name && (
              <p className="mt-1 text-xs text-red-600">
                {profileForm.formState.errors.full_name.message}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="p_dob" className="block text-sm font-medium text-slate-700">
              Date of birth
            </label>
            <input
              id="p_dob"
              type="date"
              {...profileForm.register("date_of_birth")}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="p_gender" className="block text-sm font-medium text-slate-700">
              Gender
            </label>
            <input
              id="p_gender"
              {...profileForm.register("gender")}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="p_blood" className="block text-sm font-medium text-slate-700">
              Blood group
            </label>
            <input
              id="p_blood"
              {...profileForm.register("blood_group")}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="p_addr" className="block text-sm font-medium text-slate-700">
              Address
            </label>
            <input
              id="p_addr"
              {...profileForm.register("address_line1")}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="p_city" className="block text-sm font-medium text-slate-700">
              City
            </label>
            <input
              id="p_city"
              {...profileForm.register("city")}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="p_postal" className="block text-sm font-medium text-slate-700">
              Postal code
            </label>
            <input
              id="p_postal"
              {...profileForm.register("postal_code")}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="p_history" className="block text-sm font-medium text-slate-700">
              Medical history summary
            </label>
            <textarea
              id="p_history"
              rows={3}
              {...profileForm.register("medical_history_summary")}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={profileForm.formState.isSubmitting}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Save Profile
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-slate-900">Saved Location</h2>
        <form onSubmit={locationForm.handleSubmit(onSaveLocation)} className="mt-4 flex flex-wrap gap-4 items-end">
          <div>
            <label htmlFor="p_lat" className="block text-sm font-medium text-slate-700">
              Latitude
            </label>
            <input
              id="p_lat"
              type="number"
              step="any"
              {...locationForm.register("lat")}
              className="mt-1 w-40 rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="p_lng" className="block text-sm font-medium text-slate-700">
              Longitude
            </label>
            <input
              id="p_lng"
              type="number"
              step="any"
              {...locationForm.register("lng")}
              className="mt-1 w-40 rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Update Location
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-slate-900">Allergies</h2>
        <ul className="mt-3 space-y-2">
          {profile?.allergies.map((a) => (
            <li
              key={a.id}
              className="flex items-center justify-between rounded-md border border-slate-100 bg-slate-50 px-3 py-2 text-sm"
            >
              <span>
                <strong>{a.allergen}</strong>
                {a.severity ? ` (${a.severity})` : ""}
                {a.reaction ? ` — ${a.reaction}` : ""}
              </span>
              <button
                type="button"
                onClick={() => void onRemoveAllergy(a.id)}
                className="text-xs font-medium text-red-700 hover:underline"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={allergyForm.handleSubmit(onAddAllergy)} className="mt-4 flex flex-wrap gap-3">
          <input
            placeholder="Allergen"
            aria-label="Allergen"
            {...allergyForm.register("allergen")}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            placeholder="Reaction"
            aria-label="Reaction"
            {...allergyForm.register("reaction")}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            aria-label="Severity"
            {...allergyForm.register("severity")}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="MILD">MILD</option>
            <option value="MODERATE">MODERATE</option>
            <option value="SEVERE">SEVERE</option>
          </select>
          <button
            type="submit"
            className="rounded-md bg-teal-700 px-3 py-2 text-sm font-medium text-white hover:bg-teal-600"
          >
            Add Allergy
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-slate-900">Emergency Contacts</h2>
        <ul className="mt-3 space-y-2">
          {profile?.emergency_contacts.map((c) => (
            <li
              key={c.id}
              className="flex items-center justify-between rounded-md border border-slate-100 bg-slate-50 px-3 py-2 text-sm"
            >
              <span>
                <strong>{c.name}</strong> ({c.relationship}) — {c.phone}
              </span>
              <button
                type="button"
                onClick={() => void onRemoveContact(c.id)}
                className="text-xs font-medium text-red-700 hover:underline"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={contactForm.handleSubmit(onAddContact)} className="mt-4 flex flex-wrap gap-3">
          <input
            placeholder="Contact name"
            aria-label="Contact name"
            {...contactForm.register("name")}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            placeholder="Relationship"
            aria-label="Relationship"
            {...contactForm.register("relationship")}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            placeholder="Phone"
            aria-label="Contact phone"
            {...contactForm.register("phone")}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-md bg-teal-700 px-3 py-2 text-sm font-medium text-white hover:bg-teal-600"
          >
            Add Contact
          </button>
        </form>
      </section>
    </div>
  );
}
