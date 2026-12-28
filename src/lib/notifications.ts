/**
 * Desktop & mobile OS notifications backed by Service Worker showNotification
 * with graceful fallback to the standard Notification constructor.
 */

export type NotificationPermissionState = NotificationPermission | 'unsupported';

export function getNotificationPermission(): NotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function showBackgroundNotification(options: {
  title: string;
  body: string;
  chatId?: string;
  tag?: string;
  requireInteraction?: boolean;
  onClickFallback?: () => void;
}): Promise<void> {
  if (getNotificationPermission() !== 'granted') return;

  const iconUrl = `${import.meta.env.BASE_URL}pwa-192x192.png`;
  const notifOptions: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body: options.body,
    icon: iconUrl,
    badge: iconUrl,
    tag: options.tag || (options.chatId ? `kith-chat-${options.chatId}` : 'kith-alert'),
    renotify: true,
    requireInteraction: options.requireInteraction ?? false,
    vibrate: [180, 80, 180],
    data: { chatId: options.chatId || '' },
  };

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(options.title, notifOptions);
        return;
      }
    } catch {
      // Fallback below
    }
  }

  try {
    const n = new Notification(options.title, notifOptions);
    n.onclick = () => {
      window.focus();
      options.onClickFallback?.();
      n.close();
    };
  } catch {
    // Browser blocked notification creation
  }
}
