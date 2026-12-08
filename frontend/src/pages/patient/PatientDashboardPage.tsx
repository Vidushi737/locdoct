import { Link } from "react-router-dom";

export function PatientDashboardPage() {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Patient Dashboard</h1>
        <p className="mt-2 text-sm text-slate-600">
          Find verified local doctors, check live chamber availability, and manage your
          appointments and health profile.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link
          to="/doctors"
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Find Local Doctors
        </Link>
        <Link
          to="/patient/appointments"
          className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          My Appointments
        </Link>
        <Link
          to="/patient/profile"
          className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Health Profile
        </Link>
      </div>
    </div>
  );
}
