import type { NotificationItem } from "../types/api";
import { apiClient } from "./apiClient";

export async function listNotifications(): Promise<NotificationItem[]> {
  const response = await apiClient.get<NotificationItem[]>("/api/v1/notifications");
  return response.data;
}

export async function getUnreadNotificationCount(): Promise<number> {
  const response = await apiClient.get<{ unread_count: number }>(
    "/api/v1/notifications/unread-count",
  );
  return response.data.unread_count;
}

export async function markNotificationRead(notificationId: string): Promise<NotificationItem> {
  const response = await apiClient.post<NotificationItem>(
    `/api/v1/notifications/${notificationId}/read`,
  );
  return response.data;
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiClient.post("/api/v1/notifications/read-all");
}
