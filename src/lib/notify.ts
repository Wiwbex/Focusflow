export type PermissionState = NotificationPermission | 'unsupported';

export function notificationPermission(): PermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<PermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function showNotification(title: string, body: string): void {
  if (notificationPermission() !== 'granted') return;
  try {
    const notification = new Notification(title, {
      body,
      tag: 'focusflow-phase',
      silent: false,
    });
    window.setTimeout(() => notification.close(), 8000);
  } catch {
    /* some platforms only allow notifications from a service worker */
  }
}