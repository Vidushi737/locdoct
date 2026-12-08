import type { VerificationStatus } from "../types/api";

interface VerificationStatusBannerProps {
  status: VerificationStatus;
  notes?: string | null;
}

const STATUS_COPY: Record<
  VerificationStatus,
  { title: string; detail: string; classes: string }
> = {
  VERIFIED: {
    title: "Verified Doctor",
    detail: "Your medical registration has been verified.",
    classes: "border-emerald-200 bg-emerald-50 text-emerald-900",
  },
  PENDING: {
    title: "Verification Pending",
    detail: "Your profile is awaiting off-platform credential verification.",
    classes: "border-amber-200 bg-amber-50 text-amber-900",
  },
  REJECTED: {
    title: "Verification Rejected",
    detail: "Review the notes below, update your documents, and re-submit.",
    classes: "border-red-200 bg-red-50 text-red-900",
  },
  UNSUBMITTED: {
    title: "Verification Not Submitted",
    detail: "Complete your registration info and upload credentials to submit.",
    classes: "border-slate-200 bg-slate-100 text-slate-800",
  },
};

export function VerificationStatusBanner({ status, notes }: VerificationStatusBannerProps) {
  const info = STATUS_COPY[status];
  return (
    <div role="status" className={`rounded-lg border p-4 text-sm ${info.classes}`}>
      <p className="font-semibold">{info.title}</p>
      <p className="mt-1">{info.detail}</p>
      {notes && <p className="mt-2 font-medium">Notes: {notes}</p>}
    </div>
  );
}
