import { StatusBadge } from "../../components/StatusBadge";
import { useHealthReady } from "../../hooks/useHealthReady";

export function SystemStatusPage() {
  const { data, error, isLoading, refetch, isFetching, dataUpdatedAt } = useHealthReady();

  return (
    <section className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">System Status</h1>
          <p className="text-sm text-slate-600">
            Live connectivity check across Frontend, FastAPI Backend, PostgreSQL, and Redis.
            Auto-refreshes every 30 seconds.
          </p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isFetching}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {isFetching ? "Checking..." : "Refresh"}
        </button>
      </div>

      {isLoading && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Checking backend readiness...
          <span className="mt-1 block text-xs text-slate-500">
            The free API instance can take up to a minute to wake from sleep.
          </span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-6 text-sm text-red-900"
        >
          <p className="font-semibold">Backend unavailable ({error.code})</p>
          <p className="mt-1">{error.message}</p>
          {error.requestId && (
            <p className="mt-2 font-mono text-xs text-red-700">
              Request ID: {error.requestId}
            </p>
          )}
        </div>
      )}

      {data && (
        <div
          aria-live="polite"
          className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <p className="text-sm text-slate-500">Overall Readiness</p>
              <p className="text-lg font-semibold text-slate-900">{data.app}</p>
            </div>
            <StatusBadge
              ok={data.status === "ok"}
              label={data.status === "ok" ? "Operational" : "Degraded"}
            />
          </div>

          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-md border border-slate-100 bg-slate-50 p-4">
              <dt className="text-xs font-medium uppercase text-slate-500">PostgreSQL + PostGIS</dt>
              <dd className="mt-2 flex items-center justify-between">
                <span className="font-mono text-sm text-slate-800">{data.checks.db}</span>
                <StatusBadge ok={data.checks.db === "ok"} label={data.checks.db === "ok" ? "OK" : "Down"} />
              </dd>
            </div>
            <div className="rounded-md border border-slate-100 bg-slate-50 p-4">
              <dt className="text-xs font-medium uppercase text-slate-500">Redis</dt>
              <dd className="mt-2 flex items-center justify-between">
                <span className="font-mono text-sm text-slate-800">{data.checks.redis}</span>
                <StatusBadge
                  ok={data.checks.redis === "ok"}
                  label={data.checks.redis === "ok" ? "OK" : "Down"}
                />
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            {data.request_id && (
              <p className="font-mono text-xs text-slate-500">Request ID: {data.request_id}</p>
            )}
            {dataUpdatedAt > 0 && (
              <p className="text-xs text-slate-500">
                Last checked {new Date(dataUpdatedAt).toLocaleTimeString()}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
