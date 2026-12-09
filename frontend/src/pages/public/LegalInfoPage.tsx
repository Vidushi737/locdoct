import { Link } from "react-router-dom";

export function LegalInfoPage({ mode }: { mode: "privacy" | "terms" }) {
  const isPrivacy = mode === "privacy";

  return (
    <section className="glass-dark mx-auto max-w-3xl space-y-5 rounded-3xl p-7 text-slate-200">
      <p className="font-hand text-xl text-amber-200">trust &amp; transparency</p>
      <h1 className="font-display text-2xl font-extrabold text-white">
        {isPrivacy ? "Privacy Policy" : "Terms of Service"}
      </h1>
      {isPrivacy ? (
        <div className="space-y-3 text-sm leading-relaxed text-slate-300">
          <p>
            LOCDOCT stores only the account, chamber, appointment, prescription, and clinical
            records required to operate direct patient-to-doctor care workflows.
          </p>
          <p>
            Medical records and uploaded documents are stored privately behind backend authorization
            checks (`can_access_patient_records`) with access audit logging.
          </p>
          <p className="text-xs text-amber-200/90">
            Privacy safeguards are designed with India&apos;s DPDP Act principles in mind and
            require independent legal review prior to commercial clinic deployment.
          </p>
        </div>
      ) : (
        <div className="space-y-3 text-sm leading-relaxed text-slate-300">
          <p>
            LOCDOCT connects patients with independent medical practitioners and local chambers.
            Practitioners are solely responsible for clinical care, verification credentials, and
            issued prescriptions.
          </p>
          <p>
            Slot availability, stock freshness labels, and appointment statuses represent recorded
            data without synthetic confirmations.
          </p>
        </div>
      )}
      <div className="pt-2">
        <Link to="/" className="text-xs font-semibold text-cyan-300 hover:underline">
          &larr; Back to Home
        </Link>
      </div>
    </section>
  );
}
