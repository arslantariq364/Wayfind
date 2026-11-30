"use client";

export type NotificationSyncDetail =
  | { kind: "mark-all"; readAt: string }
  | { kind: "mark-ids"; ids: string[]; readAt: string }
  | { kind: "set-unread"; unread: number };

export type SavedSyncDetail = {
  opportunityId: string;
  status: "saved" | "applied" | null;
};

const NOTIF_EVENT = "wf-notifications-sync";
const SAVED_EVENT = "wf-saved-sync";

export function emitNotificationSync(detail: NotificationSyncDetail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<NotificationSyncDetail>(NOTIF_EVENT, { detail }));
}

export function onNotificationSync(handler: (detail: NotificationSyncDetail) => void) {
  if (typeof window === "undefined") return () => {};
  const listener = (e: Event) => handler((e as CustomEvent<NotificationSyncDetail>).detail);
  window.addEventListener(NOTIF_EVENT, listener);
  return () => window.removeEventListener(NOTIF_EVENT, listener);
}

export function emitSavedSync(detail: SavedSyncDetail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<SavedSyncDetail>(SAVED_EVENT, { detail }));
}

export function onSavedSync(handler: (detail: SavedSyncDetail) => void) {
  if (typeof window === "undefined") return () => {};
  const listener = (e: Event) => handler((e as CustomEvent<SavedSyncDetail>).detail);
  window.addEventListener(SAVED_EVENT, listener);
  return () => window.removeEventListener(SAVED_EVENT, listener);
}
