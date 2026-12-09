import { Download, Users } from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import * as clinicalService from "../../services/clinicalService";

export function DoctorPatientsPage() {
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);

  const patientsQuery = useQuery({
    queryKey: ["doctor", "patients"],
    queryFn: clinicalService.listDoctorPatients,
  });

  const activePatientId = selectedPatientId ?? patientsQuery.data?.[0]?.patient_id ?? null;

  const summaryQuery = useQuery({
    queryKey: ["doctor", "patients", activePatientId, "summary"],
    enabled: activePatientId !== null,
    queryFn: () => clinicalService.getDoctorPatientSummary(activePatientId!),
  });

  const handleDownload = async (fileId: string, filename: string) => {
    const blob = await clinicalService.downloadMedicalFile(fileId);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">My Patients</h1>
        <p className="mt-1 text-sm text-slate-600">
          Patients with confirmed/completed visits and non-private or shared medical records.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[0.8fr_1.4fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Users className="h-4 w-4 text-indigo-600" />
            Authorized Patients
          </div>
          {patientsQuery.data && patientsQuery.data.length === 0 && (
            <p className="mt-3 text-xs text-slate-500">No active patient relationships yet.</p>
          )}
          <ul className="mt-3 space-y-2">
            {(patientsQuery.data ?? []).map((p) => (
              <li key={p.patient_id}>
                <button
                  type="button"
                  onClick={() => setSelectedPatientId(p.patient_id)}
                  className={[
                    "w-full rounded-xl border p-3 text-left text-sm transition",
                    p.patient_id === activePatientId
                      ? "border-indigo-500 bg-indigo-50/70"
                      : "border-slate-200 hover:border-slate-300",
                  ].join(" ")}
                >
                  <p className="font-semibold text-slate-900">{p.full_name}</p>
                  <p className="text-xs text-slate-600">
                    {p.blood_group ? `Blood: ${p.blood_group}` : "Profile"}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          {!summaryQuery.data ? (
            <p className="text-sm text-slate-500">Select a patient to view clinical summary.</p>
          ) : (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{summaryQuery.data.full_name}</h2>
                <p className="text-xs text-slate-600">
                  Consultations: {summaryQuery.data.consultation_count} · Prescriptions:{" "}
                  {summaryQuery.data.prescription_count}
                </p>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase text-slate-500">Allergies</h3>
                {summaryQuery.data.allergies.length === 0 ? (
                  <p className="mt-1 text-xs text-slate-500">No declared allergies.</p>
                ) : (
                  <ul className="mt-1 space-y-1 text-xs text-slate-700">
                    {summaryQuery.data.allergies.map((a) => (
                      <li key={a.allergen}>
                        <strong>{a.allergen}</strong> ({a.severity ?? "UNSPECIFIED"})
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase text-slate-500">
                  Accessible Medical Records
                </h3>
                {summaryQuery.data.accessible_records.length === 0 ? (
                  <p className="mt-1 text-xs text-slate-500">No accessible records.</p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {summaryQuery.data.accessible_records.map((rec) => (
                      <div key={rec.id} className="rounded-xl border border-slate-200 p-3 text-xs">
                        <p className="font-semibold text-slate-900">
                          {rec.title} ({rec.record_type})
                        </p>
                        {rec.files.map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => void handleDownload(f.id, f.original_filename)}
                            className="mt-1 inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline"
                          >
                            <Download className="h-3 w-3" />
                            {f.original_filename}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
