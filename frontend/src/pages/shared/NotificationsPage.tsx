import { Bell, CheckCheck } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as notificationsService from "../../services/notificationsService";

export function NotificationsPage() {
  const queryClient = useQueryClient();

  const listQuery = useQuery({
    queryKey: ["notifications", "list"],
    queryFn: notificationsService.listNotifications,
  });

  const markOneMutation = useMutation({
    mutationFn: notificationsService.markNotificationRead,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: notificationsService.markAllNotificationsRead,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Notifications</h1>
          <p className="mt-1 text-sm text-slate-600">
            Appointment updates, issued prescriptions, and care reminders.
          </p>
        </div>
        <button
          type="button"
          onClick={() => markAllMutation.mutate()}
          disabled={markAllMutation.isPending}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <CheckCheck className="h-4 w-4" />
          Mark all read
        </button>
      </div>

      {listQuery.isLoading && <p className="text-sm text-slate-500">Loading notifications...</p>}

      {listQuery.data && listQuery.data.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          You have no notifications yet.
        </div>
      )}

      <ul className="space-y-3">
        {(listQuery.data ?? []).map((item) => (
          <li
            key={item.id}
            className={[
              "rounded-2xl border p-4 shadow-sm",
              item.read_at
                ? "border-slate-200 bg-white"
                : "border-teal-200 bg-teal-50/40",
            ].join(" ")}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Bell className="mt-0.5 h-4 w-4 text-teal-600" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                  <p className="mt-0.5 text-xs text-slate-600">{item.body}</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {new Date(item.created_at).toLocaleString()}
                  </p>
                </div>
              </div>
              {!item.read_at && (
                <button
                  type="button"
                  onClick={() => markOneMutation.mutate(item.id)}
                  className="rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-50"
                >
                  Mark read
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
