import { useCallback, useEffect, useState } from 'react';
import { FieldReminder } from '../types/caderno';

export type PushPermissionState = NotificationPermission | 'unsupported';

export function usePushNotifications(reminders: FieldReminder[]) {
  const [permission, setPermission] = useState<PushPermissionState>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  });

  const requestPermission = useCallback(async (): Promise<PushPermissionState> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermission('unsupported');
      return 'unsupported';
    }
    const result = await Notification.requestPermission();
    setPermission(result);
    return result;
  }, []);

  const showPushNotification = useCallback(async (title: string, body: string, tag?: string) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    if (Notification.permission !== 'granted') return false;

    const options: NotificationOptions = {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: tag || `agrocaderno-${Date.now()}`,
    };

    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, options);
          return true;
        }
      }
      new Notification(title, options);
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    if (permission !== 'granted' || reminders.length === 0) return;

    const today = new Date().toISOString().slice(0, 10);
    const notifiedKey = `agrocaderno_notified_${today}`;
    let alreadyNotified: string[] = [];
    try {
      alreadyNotified = JSON.parse(sessionStorage.getItem(notifiedKey) || '[]');
    } catch {
      alreadyNotified = [];
    }

    const dueToday = reminders.filter(
      (r) =>
        r.status === 'pendente' &&
        r.notifyPush &&
        r.dueDate <= today &&
        !alreadyNotified.includes(r.id)
    );

    if (dueToday.length > 0) {
      const next = dueToday[0];
      const label = next.cultura ? `${next.cultura}${next.setor ? ` · Setor ${next.setor}` : ''}` : 'Lembrete de campo';
      void showPushNotification(`AgroCaderno: ${next.titulo}`, `${label} — Previsto para ${next.dueDate}`, `rem-${next.id}`);
      try {
        sessionStorage.setItem(notifiedKey, JSON.stringify([...alreadyNotified, ...dueToday.map((d) => d.id)]));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [permission, reminders, showPushNotification]);

  return {
    permission,
    requestPermission,
    showPushNotification,
  };
}
