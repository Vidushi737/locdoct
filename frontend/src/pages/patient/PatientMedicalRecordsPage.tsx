import { Download, Eye, Lock, Trash2, Upload } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as clinicalService from "../../services/clinicalService";
import type { MedicalRecordType, NormalizedApiError } from "../../types/api";

export function PatientMedicalRecordsPage() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [recordType, setRecordType] = useState<MedicalRecordType>("LAB_REPORT");
  const [description, setDescription] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recordsQuery = useQuery({
    queryKey: ["patient", "medical-records"],
    queryFn: clinicalService.listMedicalRecords,
  });

  const logsQuery = useQuery({
    queryKey: ["patient", "medical-records", "access-logs"],
    queryFn: clinicalService.listMedicalRecordAccessLogs,
  });

  const createMutation = useMutation({
    mutationFn: clinicalService.createMedicalRecord,
    onSuccess: () => {
      setTitle("");
      setDescription("");
      setIsPrivate(false);
      setErrorMsg(null);
      void queryClient.invalidateQueries({ queryKey: ["patient", "medical-records"] });
    },
    onError: (err) => {
      setErrorMsg((err as unknown as NormalizedApiError).message || "Failed to create record.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: clinicalService.deleteMedicalRecord,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["patient", "medical-records"] });
      void queryClient.invalidateQueries({ queryKey: ["patient", "medical-records", "access-logs"] });
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    createMutation.mutate({
      record_type: recordType,
      title: title.trim(),
      description: description.trim() || null,
      is_private: isPrivate,
    });
  };

  const handleFileUpload = async (recordId: string, file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    try {
      await clinicalService.uploadMedicalRecordFile(recordId, file);
      await queryClient.invalidateQueries({ queryKey: ["patient", "medical-records"] });
      await queryClient.invalidateQueries({ queryKey: ["patient", "medical-records", "access-logs"] });
    } catch (err) {
      setErrorMsg((err as NormalizedApiError).message || "File upload failed.");
    }
  };

  const handleDownload = async (fileId: string, filename: string) => {
    const blob = await clinicalService.downloadMedicalFile(fileId);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    void queryClient.invalidateQueries({ queryKey: ["patient", "medical-records", "access-logs"] });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Medical Records Vault</h1>
        <p className="mt-1 text-sm text-slate-600">
          Private, relationship-scoped records with fail-closed access audit logging.
        </p>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2"
      >
        <input
          type="text"
          aria-label="Record title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Record title (e.g., Complete Blood Count)"
          required
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <select
          aria-label="Record type"
          value={recordType}
          onChange={(e) => setRecordType(e.target.value as MedicalRecordType)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="LAB_REPORT">Lab report</option>
          <option value="IMAGING">Imaging / Scan</option>
          <option value="DISCHARGE_SUMMARY">Discharge summary</option>
          <option value="CLINICAL_NOTE">Clinical note</option>
          <option value="OTHER">Other</option>
        </select>
        <input
          type="text"
          aria-label="Record description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional description or lab notes"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
        />
        <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            checked={isPrivate}
            onChange={(e) => setIsPrivate(e.target.checked)}
          />
          <Lock className="h-3.5 w-3.5 text-slate-500" />
          Mark private (hidden from doctors unless explicitly shared)
        </label>
        <button
          type="submit"
          disabled={createMutation.isPending}
          className="justify-self-end rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
        >
          Add record
        </button>
      </form>

      <section className="space-y-3">
        {(recordsQuery.data ?? []).map((rec) => (
          <div key={rec.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900">{rec.title}</h2>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                    {rec.record_type}
                  </span>
                  {rec.is_private && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                      <Lock className="h-3 w-3" /> Private
                    </span>
                  )}
                </div>
                {rec.description && <p className="mt-1 text-xs text-slate-600">{rec.description}</p>}
              </div>

              <div className="flex items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" />
                  Upload PDF/Image
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    className="hidden"
                    onChange={(e) => void handleFileUpload(rec.id, e.target.files?.[0])}
                  />
                </label>
                <button
                  type="button"
                  aria-label={`Delete ${rec.title}`}
                  onClick={() => deleteMutation.mutate(rec.id)}
                  className="rounded-lg border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {rec.files.length > 0 && (
              <ul className="mt-3 space-y-1.5 border-t border-slate-100 pt-3">
                {rec.files.map((file) => (
                  <li key={file.id} className="flex items-center justify-between text-xs">
                    <span className="text-slate-700">
                      {file.original_filename} ({Math.max(1, Math.round(file.size_bytes / 1024))} KB)
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDownload(file.id, file.original_filename)}
                      className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <Eye className="h-4 w-4 text-teal-600" />
          <h2 className="text-sm font-bold text-slate-900">Who accessed my records</h2>
        </div>
        {logsQuery.data && logsQuery.data.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">No access events recorded yet.</p>
        ) : (
          <ul className="mt-3 space-y-1.5 text-xs text-slate-600">
            {(logsQuery.data ?? []).map((log) => (
              <li key={log.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-1.5">
                <span>
                  <strong>{log.action}</strong> on {log.record_title ?? "Record"} by{" "}
                  {log.accessor_email ?? "User"} ({log.accessor_role ?? "USER"})
                </span>
                <span>{new Date(log.accessed_at).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
