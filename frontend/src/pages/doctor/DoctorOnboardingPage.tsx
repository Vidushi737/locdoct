import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState, type ChangeEvent } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { VerificationStatusBanner } from "../../components/VerificationStatusBanner";
import {
  doctorProfileSchema,
  qualificationSchema,
  type DoctorProfileFormValues,
  type QualificationFormValues,
} from "../../schemas/profileSchema";
import {
  addDoctorQualification,
  deleteDoctorQualification,
  fetchMyDoctorProfile,
  submitDoctorVerification,
  updateMyDoctorProfile,
  uploadDoctorPhoto,
  uploadVerificationDocument,
} from "../../services/doctorService";
import type { DoctorPrivateProfile, DocumentType, NormalizedApiError } from "../../types/api";

export function DoctorOnboardingPage() {
  const [profile, setProfile] = useState<DoctorPrivateProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [docType, setDocType] = useState<DocumentType>("MEDICAL_REGISTRATION");

  const profileForm = useForm<DoctorProfileFormValues>({
    resolver: zodResolver(doctorProfileSchema),
    defaultValues: { experience_years: 0 },
  });
  const qualForm = useForm<QualificationFormValues>({
    resolver: zodResolver(qualificationSchema),
  });

  const loadProfile = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await fetchMyDoctorProfile();
      setProfile(data);
      profileForm.reset({
        full_name: data.full_name,
        specialization: data.specialization,
        registration_number: data.registration_number ?? "",
        registration_council: data.registration_council ?? "",
        experience_years: data.experience_years,
        bio: data.bio ?? "",
      });
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Failed to load doctor profile.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onSaveProfile = async (values: DoctorProfileFormValues) => {
    setFeedback(null);
    setErrorMessage(null);
    try {
      const updated = await updateMyDoctorProfile(values);
      setProfile(updated);
      setFeedback("Doctor profile saved.");
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Failed to save doctor profile.");
    }
  };

  const onPhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    setErrorMessage(null);
    try {
      const updated = await uploadDoctorPhoto(file);
      setProfile(updated);
      setFeedback("Profile photo uploaded.");
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Failed to upload photo.");
    }
  };

  const onAddQualification = async (values: QualificationFormValues) => {
    setErrorMessage(null);
    try {
      const created = await addDoctorQualification(values);
      setProfile((prev) =>
        prev ? { ...prev, qualifications: [...prev.qualifications, created] } : prev,
      );
      qualForm.reset({ degree: "", institution: "", completion_year: undefined });
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Failed to add qualification.");
    }
  };

  const onRemoveQualification = async (qualId: string) => {
    setErrorMessage(null);
    try {
      await deleteDoctorQualification(qualId);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              qualifications: prev.qualifications.filter((q) => q.id !== qualId),
            }
          : prev,
      );
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Failed to delete qualification.");
    }
  };

  const onDocumentUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    setErrorMessage(null);
    try {
      const doc = await uploadVerificationDocument(docType, file);
      setProfile((prev) =>
        prev
          ? { ...prev, verification_documents: [...prev.verification_documents, doc] }
          : prev,
      );
      setFeedback(`Uploaded ${doc.original_filename}.`);
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Document upload failed.");
    }
  };

  const onSubmitVerification = async () => {
    setFeedback(null);
    setErrorMessage(null);
    try {
      const res = await submitDoctorVerification();
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              verification_status: res.verification_status,
              is_verified: res.is_verified,
            }
          : prev,
      );
      setFeedback("Verification submission recorded (status: PENDING).");
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Verification submission failed.");
    }
  };

  if (loading) {
    return <p className="text-sm text-slate-600">Loading doctor profile...</p>;
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Doctor Profile &amp; Onboarding</h1>
          <p className="text-sm text-slate-600">
            Complete your clinical profile, upload verification documents, and submit for review.
          </p>
        </div>
        {profile && (
          <Link
            to={`/doctors/${profile.id}`}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            View Public Profile
          </Link>
        )}
      </div>

      {profile && (
        <VerificationStatusBanner
          status={profile.verification_status}
          notes={profile.verification_notes}
        />
      )}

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
        <h2 className="text-lg font-semibold text-slate-900">Step 1: Professional Details &amp; Photo</h2>
        <form onSubmit={profileForm.handleSubmit(onSaveProfile)} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="d_name" className="block text-sm font-medium text-slate-700">
              Full name
            </label>
            <input
              id="d_name"
              {...profileForm.register("full_name")}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="d_spec" className="block text-sm font-medium text-slate-700">
              Specialization
            </label>
            <input
              id="d_spec"
              {...profileForm.register("specialization")}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="d_reg_no" className="block text-sm font-medium text-slate-700">
              Registration number
            </label>
            <input
              id="d_reg_no"
              {...profileForm.register("registration_number")}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="d_council" className="block text-sm font-medium text-slate-700">
              Registration council
            </label>
            <input
              id="d_council"
              {...profileForm.register("registration_council")}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="d_exp" className="block text-sm font-medium text-slate-700">
              Years of experience
            </label>
            <input
              id="d_exp"
              type="number"
              {...profileForm.register("experience_years")}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="d_photo" className="block text-sm font-medium text-slate-700">
              Profile photo (JPEG/PNG)
            </label>
            <input
              id="d_photo"
              type="file"
              accept="image/jpeg,image/png"
              onChange={(e) => void onPhotoChange(e)}
              className="mt-1 block w-full text-sm text-slate-600"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="d_bio" className="block text-sm font-medium text-slate-700">
              Bio
            </label>
            <textarea
              id="d_bio"
              rows={3}
              {...profileForm.register("bio")}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Save Professional Info
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-slate-900">Step 2: Qualifications</h2>
        <ul className="mt-3 space-y-2">
          {profile?.qualifications.map((q) => (
            <li
              key={q.id}
              className="flex items-center justify-between rounded-md border border-slate-100 bg-slate-50 px-3 py-2 text-sm"
            >
              <span>
                <strong>{q.degree}</strong> — {q.institution}
                {q.completion_year ? ` (${q.completion_year})` : ""}
              </span>
              <button
                type="button"
                onClick={() => void onRemoveQualification(q.id)}
                className="text-xs font-medium text-red-700 hover:underline"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={qualForm.handleSubmit(onAddQualification)} className="mt-4 flex flex-wrap gap-3">
          <input
            placeholder="Degree (e.g., MBBS)"
            aria-label="Degree"
            {...qualForm.register("degree")}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            placeholder="Institution"
            aria-label="Institution"
            {...qualForm.register("institution")}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            placeholder="Year"
            aria-label="Completion year"
            {...qualForm.register("completion_year")}
            className="w-28 rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-md bg-indigo-700 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-600"
          >
            Add Qualification
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">
          Step 3: Verification Documents &amp; Submit
        </h2>
        <ul className="space-y-2">
          {profile?.verification_documents.map((doc) => (
            <li
              key={doc.id}
              className="flex items-center justify-between rounded-md border border-slate-100 bg-slate-50 px-3 py-2 text-sm"
            >
              <span>
                <strong>{doc.document_type}</strong> — {doc.original_filename} ({doc.mime_type})
              </span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Document type"
            value={docType}
            onChange={(e) => setDocType(e.target.value as DocumentType)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="MEDICAL_REGISTRATION">Medical Registration</option>
            <option value="DEGREE_CERTIFICATE">Degree Certificate</option>
            <option value="GOVT_ID">Government ID</option>
          </select>
          <input
            aria-label="Upload verification document"
            type="file"
            accept=".pdf,image/jpeg,image/png"
            onChange={(e) => void onDocumentUpload(e)}
            className="text-sm text-slate-600"
          />
        </div>
        <div>
          <button
            type="button"
            disabled={profile?.verification_status === "VERIFIED"}
            onClick={() => void onSubmitVerification()}
            className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50"
          >
            Submit for Verification
          </button>
        </div>
      </section>
    </div>
  );
}
