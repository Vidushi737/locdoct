import { Link } from "react-router-dom";
import { APP_CONFIG } from "../../app/config";

export function HomePage() {
  return (
    <section className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">
          {APP_CONFIG.appName}
        </h1>
        <p className="mt-2 max-w-2xl text-slate-600">
          Digital practice platform for independent local doctors and their patients, with
          integrated MedFind medicine discovery.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/status"
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Check System Status
          </Link>
          <Link
            to="/doctors"
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Find Local Doctors
          </Link>
          <Link
            to="/medfind"
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Search MedFind
          </Link>
        </div>
      </div>
    </section>
  );
}
