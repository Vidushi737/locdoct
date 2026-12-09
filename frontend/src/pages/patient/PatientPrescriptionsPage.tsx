import { Download, FileText, History, Pill } from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import * as clinicalService from "../../services/clinicalService";
import type { PrescriptionVersion } from "../../types/api";

export function PatientPrescriptionsPage() {
  const [expandedRxId, setExpandedRxId] = useState<string | null>(null);
  const [versionsByRx, setVersionsByRx] = useState<Record<string, PrescriptionVersion[]>>({});

  const rxQuery = useQuery({
    queryKey: ["patient", "prescriptions"],
    queryFn: clinicalService.listPrescriptions,
  });

  const handleToggleVersions = async (rxId: string) => {
    if (expandedRxId === rxId) {
      setExpandedRxId(null);
      return;
    }
    setExpandedRxId(rxId);
    if (!versionsByRx[rxId]) {
      const list = await clinicalService.listPrescriptionVersions(rxId);
      setVersionsByRx((prev) => ({ ...prev, [rxId]: list }));
    }
  };

  const handleDownloadPdf = async (rxId: string, number: string, version: number) => {
    const blob = await clinicalService.downloadPrescriptionPdf(rxId);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `prescription-${number}-v${version}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Digital Prescriptions</h1>
        <p className="mt-1 text-sm text-slate-600">
          View issued prescriptions, full amendment history, PDF exports, and MedFind search links.
        </p>
      </div>

      {rxQuery.isLoading && <p className="text-sm text-slate-500">Loading prescriptions...</p>}

      {rxQuery.data && rxQuery.data.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          You have no issued prescriptions yet.
        </div>
      )}

      <div className="space-y-4">
        {(rxQuery.data ?? []).map((rx) => (
          <article key={rx.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <FileText className="h-4 w-4 text-teal-600" />
                  <h2 className="text-base font-bold text-slate-900">
                    {rx.number} · v{rx.version}
                  </h2>
                  <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800">
                    {rx.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Dr. {rx.doctor_name ?? "Doctor"}
                  {rx.doctor_verification_status === "VERIFIED"
                    ? " · Verified doctor"
                    : " · Profile unverified"}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleToggleVersions(rx.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <History className="h-3.5 w-3.5" />
                  Version history
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadPdf(rx.id, rx.number, rx.version)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download PDF
                </button>
              </div>
            </div>

            <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {rx.items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {item.medicine_name} {item.strength ?? ""}
                    </p>
                    <p className="text-xs text-slate-600">
                      {item.dosage} · {item.frequency} · {item.duration}
                      {item.food_instruction ? ` · ${item.food_instruction.replace("_", " ")}` : ""}
                    </p>
                  </div>
                  <Link
                    to={`/medfind?q=${encodeURIComponent(item.medicine_name)}&prescriptionId=${rx.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                  >
                    <Pill className="h-3.5 w-3.5" />
                    Find these medicines
                  </Link>
                </li>
              ))}
            </ul>

            {expandedRxId === rx.id && versionsByRx[rx.id] && (
              <div className="mt-4 rounded-xl bg-slate-50 p-3">
                <p className="text-xs font-semibold text-slate-700">Immutable Version History</p>
                <ul className="mt-2 space-y-1.5 text-xs text-slate-600">
                  {versionsByRx[rx.id].map((ver) => (
                    <li key={ver.id}>
                      <strong>v{ver.version}</strong> — {ver.reason ?? "Issued"} (
                      {new Date(ver.created_at).toLocaleString()})
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
