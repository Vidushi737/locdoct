import { FilePlus2, History, Plus, Printer, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as appointmentService from "../../services/appointmentService";
import * as clinicalService from "../../services/clinicalService";
import * as medfindService from "../../services/medfindService";
import type {
  Consultation,
  DiagnosisType,
  Medicine,
  NormalizedApiError,
  Prescription,
  PrescriptionVersion,
} from "../../types/api";

interface PrescriptionBuilderValues {
  items: Array<{
    medicine_id?: string | null;
    medicine_name: string;
    generic_name: string;
    strength: string;
    dosage_form: string;
    dosage: string;
    frequency: string;
    duration: string;
    food_instruction: "AFTER_FOOD" | "BEFORE_FOOD" | "WITH_FOOD" | "ANYTIME" | "EMPTY_STOMACH";
    instructions: string;
  }>;
}

export function DoctorConsultationsPage() {
  const queryClient = useQueryClient();
  const [selectedApptId, setSelectedApptId] = useState<string>("");
  const [chiefComplaint, setChiefComplaint] = useState("");
  const [observations, setObservations] = useState("");
  const [diagDescription, setDiagDescription] = useState("");
  const [diagType, setDiagType] = useState<DiagnosisType>("PRIMARY");
  const [amendReason, setAmendReason] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [catalogMatches, setCatalogMatches] = useState<Medicine[]>([]);
  const [activeVersions, setActiveVersions] = useState<PrescriptionVersion[]>([]);

  const apptsQuery = useQuery({
    queryKey: ["doctor", "appointments", "consultable"],
    queryFn: () => appointmentService.fetchDoctorAppointments({ limit: 50 }),
  });

  const consultQuery = useQuery({
    queryKey: ["doctor", "consultation", selectedApptId],
    enabled: Boolean(selectedApptId),
    retry: false,
    queryFn: async (): Promise<Consultation | null> => {
      try {
        return await clinicalService.getAppointmentConsultation(selectedApptId);
      } catch {
        return null;
      }
    },
  });

  const rxListQuery = useQuery({
    queryKey: ["doctor", "prescriptions"],
    queryFn: clinicalService.listPrescriptions,
  });

  const { register, control, handleSubmit, setValue } = useForm<PrescriptionBuilderValues>({
    defaultValues: {
      items: [
        {
          medicine_name: "",
          generic_name: "",
          strength: "",
          dosage_form: "",
          dosage: "1 tablet",
          frequency: "Twice daily",
          duration: "5 days",
          food_instruction: "AFTER_FOOD",
          instructions: "",
        },
      ],
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: "items" });

  const eligibleAppts = (apptsQuery.data?.items ?? []).filter(
    (a) => a.status === "CONFIRMED" || a.status === "COMPLETED",
  );
  const activeConsultation = consultQuery.data ?? null;
  const activePrescription: Prescription | undefined = activeConsultation
    ? (rxListQuery.data ?? []).find((p) => p.consultation_id === activeConsultation.id)
    : undefined;

  const handleAutocomplete = async (term: string) => {
    if (term.trim().length < 2) {
      setCatalogMatches([]);
      return;
    }
    try {
      const matches = await medfindService.searchMedicines({ q: term.trim() });
      setCatalogMatches(matches.slice(0, 5));
    } catch {
      setCatalogMatches([]);
    }
  };

  const handleSaveConsultation = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedApptId || !chiefComplaint.trim()) return;
    setErrorMessage(null);
    try {
      await clinicalService.createConsultation(selectedApptId, {
        chief_complaint: chiefComplaint.trim(),
        observations: observations.trim() || null,
        diagnoses: diagDescription.trim()
          ? [{ description: diagDescription.trim(), diagnosis_type: diagType }]
          : [],
      });
      setStatusMessage("Consultation recorded.");
      await queryClient.invalidateQueries({ queryKey: ["doctor", "consultation", selectedApptId] });
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not create consultation.");
    }
  };

  const onSaveAndIssue = async (values: PrescriptionBuilderValues) => {
    if (!activeConsultation) return;
    setErrorMessage(null);
    try {
      const normalized = values.items.map((i) => ({
        medicine_id: i.medicine_id || null,
        medicine_name: i.medicine_name,
        generic_name: i.generic_name || null,
        strength: i.strength || null,
        dosage_form: i.dosage_form || null,
        dosage: i.dosage,
        frequency: i.frequency,
        duration: i.duration,
        food_instruction: i.food_instruction,
        instructions: i.instructions || null,
      }));
      if (activePrescription && activePrescription.status !== "DRAFT") {
        await clinicalService.amendPrescription(activePrescription.id, {
          reason: amendReason.trim() || "Clinical dosage adjustment",
          items: normalized,
        });
        setStatusMessage("Prescription amended (new immutable version saved).");
      } else {
        const draft = activePrescription
          ? activePrescription
          : await clinicalService.createDraftPrescription(activeConsultation.id, normalized);
        await clinicalService.issuePrescription(draft.id);
        setStatusMessage("Prescription issued (version 1).");
      }
      await queryClient.invalidateQueries({ queryKey: ["doctor", "prescriptions"] });
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not save prescription.");
    }
  };

  const handleLoadVersionsAndPdf = async (rx: Prescription) => {
    const versions = await clinicalService.listPrescriptionVersions(rx.id);
    setActiveVersions(versions);
    const blob = await clinicalService.downloadPrescriptionPdf(rx.id);
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Consultations & Prescriptions</h1>
        <p className="mt-1 text-sm text-slate-600">
          Document consultations for confirmed appointments and issue versioned digital prescriptions.
        </p>
      </div>

      {statusMessage && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {errorMessage}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <label htmlFor="appt-select" className="block text-xs font-semibold uppercase text-slate-500">
          Select Confirmed / Completed Appointment
        </label>
        <select
          id="appt-select"
          value={selectedApptId}
          onChange={(e) => {
            setSelectedApptId(e.target.value);
            setStatusMessage(null);
            setErrorMessage(null);
          }}
          className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">Choose an appointment...</option>
          {eligibleAppts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.patient_name} — {new Date(a.slot_start).toLocaleString()} ({a.status})
            </option>
          ))}
        </select>
      </div>

      {selectedApptId && !activeConsultation && (
        <form
          onSubmit={handleSaveConsultation}
          className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h2 className="text-base font-bold text-slate-900">Create Consultation Notes</h2>
          <textarea
            aria-label="Chief complaint"
            value={chiefComplaint}
            onChange={(e) => setChiefComplaint(e.target.value)}
            placeholder="Chief complaint"
            required
            className="w-full rounded-lg border border-slate-300 p-2.5 text-sm"
          />
          <textarea
            aria-label="Clinical observations"
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
            placeholder="Observations (optional)"
            className="w-full rounded-lg border border-slate-300 p-2.5 text-sm"
          />
          <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
            <input
              type="text"
              aria-label="Diagnosis"
              value={diagDescription}
              onChange={(e) => setDiagDescription(e.target.value)}
              placeholder="Primary diagnosis description (optional)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              aria-label="Diagnosis type"
              value={diagType}
              onChange={(e) => setDiagType(e.target.value as DiagnosisType)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="PRIMARY">Primary</option>
              <option value="PROVISIONAL">Provisional</option>
              <option value="SECONDARY">Secondary</option>
            </select>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <FilePlus2 className="h-4 w-4" />
            Save Consultation
          </button>
        </form>
      )}

      {activeConsultation && (
        <form
          onSubmit={handleSubmit(onSaveAndIssue)}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Prescription Builder {activePrescription ? `(${activePrescription.number} · v${activePrescription.version})` : ""}
              </h2>
              <p className="text-xs text-slate-600">Chief complaint: {activeConsultation.chief_complaint}</p>
            </div>
            {activePrescription && activePrescription.status !== "DRAFT" && (
              <button
                type="button"
                onClick={() => void handleLoadVersionsAndPdf(activePrescription)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" />
                Open PDF & Versions
              </button>
            )}
          </div>

          {fields.map((field, idx) => (
            <div key={field.id} className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <input
                  {...register(`items.${idx}.medicine_name` as const, { required: true })}
                  onChange={(e) => {
                    void register(`items.${idx}.medicine_name`).onChange(e);
                    void handleAutocomplete(e.target.value);
                  }}
                  placeholder="Medicine name (type 2+ chars for MedFind suggestions)"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
                {catalogMatches.length > 0 && idx === 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {catalogMatches.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setValue(`items.${idx}.medicine_id`, m.id);
                          setValue(`items.${idx}.medicine_name`, m.brand_name);
                          setValue(`items.${idx}.generic_name`, m.generic_name);
                          setValue(`items.${idx}.strength`, m.strength ?? "");
                          setCatalogMatches([]);
                        }}
                        className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-800 hover:bg-teal-100"
                      >
                        {m.brand_name} ({m.strength ?? m.generic_name})
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <input
                {...register(`items.${idx}.strength` as const)}
                placeholder="Strength (e.g. 500mg)"
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
              />
              <input
                {...register(`items.${idx}.dosage` as const, { required: true })}
                placeholder="Dosage"
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
              />
              <input
                {...register(`items.${idx}.frequency` as const, { required: true })}
                placeholder="Frequency"
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
              />
              <div className="flex gap-2">
                <input
                  {...register(`items.${idx}.duration` as const, { required: true })}
                  placeholder="Duration"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
                {fields.length > 1 && (
                  <button
                    type="button"
                    onClick={() => remove(idx)}
                    aria-label="Remove medicine item"
                    className="rounded-lg border border-rose-200 px-2 text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}

          {activePrescription && activePrescription.status !== "DRAFT" && (
            <input
              type="text"
              aria-label="Amendment reason"
              value={amendReason}
              onChange={(e) => setAmendReason(e.target.value)}
              placeholder="Amendment reason (required to create a new version)"
              required
              className="w-full rounded-lg border border-amber-300 bg-amber-50/40 px-3 py-2 text-sm"
            />
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                append({
                  medicine_name: "",
                  generic_name: "",
                  strength: "",
                  dosage_form: "",
                  dosage: "1 tablet",
                  frequency: "Once daily",
                  duration: "5 days",
                  food_instruction: "AFTER_FOOD",
                  instructions: "",
                })
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add medicine row
            </button>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              {activePrescription && activePrescription.status !== "DRAFT"
                ? "Amend Prescription (New Version)"
                : "Issue Prescription"}
            </button>
          </div>

          {activeVersions.length > 0 && (
            <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              <p className="flex items-center gap-1 font-semibold text-slate-800">
                <History className="h-3.5 w-3.5" />
                Version History
              </p>
              <ul className="mt-1 space-y-1">
                {activeVersions.map((v) => (
                  <li key={v.id}>
                    v{v.version}: {v.reason ?? "Issued"} ({new Date(v.created_at).toLocaleString()})
                  </li>
                ))}
              </ul>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
