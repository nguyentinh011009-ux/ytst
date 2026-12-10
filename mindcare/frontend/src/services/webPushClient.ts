import { doc, setDoc } from 'firebase/firestore';
import { getMindCareFirebaseAuth, getMindCareFirestore } from '../config/firebase';
import { getMindCareApiBase } from '../config/runtime';
import type {
  OpsPushSubscriptionRecord,
  PortalNotification,
  WebPushDispatchPayload
} from '@shared/types';

export type OpsPushClientStatus =
  | 'checking'
  | 'subscribed'
  | 'unconfigured'
  | 'unsupported'
  | 'permission_needed'
  | 'error';

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData =
    typeof atob === 'function'
      ? atob(base64)
      : Buffer.from(base64, 'base64').toString('binary');
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function resolvePushTargetUrl(
  recipientRole: 'ADMIN' | 'SPECIALIST',
  kind: PortalNotification['kind']
): string {
  if (recipientRole === 'ADMIN') {
    if (kind === 'voice_call') return '/mindcare/#/admin/tickets?tab=calls';
    if (kind === 'session') return '/mindcare/#/admin/tickets?tab=sessions';
    return '/mindcare/?portal=admin';
  }
  if (kind === 'voice_call') return '/mindcare/?portal=chuyen-vien';
  if (kind === 'emergency_alert') return '/mindcare/#/chuyen-vien/tickets?tab=alerts';
  if (kind === 'session') return '/mindcare/#/chuyen-vien/sessions';
  return '/mindcare/#/chuyen-vien/tickets';
}

export function buildOpsWebPushEntries(
  entries: PortalNotification[]
): WebPushDispatchPayload[] {
  const out: WebPushDispatchPayload[] = [];
  for (const item of entries) {
    if (item.recipientRole !== 'ADMIN' && item.recipientRole !== 'SPECIALIST') {
      continue;
    }
    const isUrgent = Boolean(
      item.priority === 'urgent' ||
        item.kind === 'voice_call' ||
        item.kind === 'emergency_alert'
    );
    const tag =
      item.kind === 'voice_call' && item.refId
        ? `mc-call-${item.refId}`
        : `mc-inbox-${item.id}`;
    out.push({
      recipientRole: item.recipientRole,
      recipientSpecialistId: item.recipientSpecialistId ?? null,
      kind: item.kind,
      title: item.title,
      body: item.message,
      url: resolvePushTargetUrl(item.recipientRole, item.kind),
      tag,
      urgent: isUrgent,
      requireInteraction: isUrgent
    });
  }
  return out;
}

let cachedVapidResult: Promise<{ configured: boolean; publicKey: string | null }> | null = null;
let inFlightSubscribe: Promise<{ status: OpsPushClientStatus; detail?: string }> | null = null;

export async function fetchPushAvailability(forceRefresh = false): Promise<{
  configured: boolean;
  publicKey: string | null;
}> {
  if (!forceRefresh && cachedVapidResult) {
    return cachedVapidResult;
  }
  cachedVapidResult = (async () => {
    try {
      const res = await fetch(`${getMindCareApiBase()}/push/vapid-public-key`);
      if (!res.ok) return { configured: false, publicKey: null };
      const data = (await res.json()) as { configured?: boolean; publicKey?: string | null };
      return {
        configured: Boolean(data?.configured && data?.publicKey),
        publicKey: data?.publicKey || null
      };
    } catch {
      return { configured: false, publicKey: null };
    }
  })();
  return cachedVapidResult;
}

export async function ensureOpsPushSubscription(params: {
  portal: 'specialist' | 'admin';
  specialistId?: string | null;
}): Promise<{ status: OpsPushClientStatus; detail?: string }> {
  if (params.portal !== 'specialist' && params.portal !== 'admin') {
    return { status: 'unsupported' };
  }
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  ) {
    return { status: 'unsupported' };
  }
  if (Notification.permission !== 'granted') {
    return { status: 'permission_needed' };
  }
  if (inFlightSubscribe) {
    return inFlightSubscribe;
  }

  inFlightSubscribe = (async () => {
    try {
      const auth = getMindCareFirebaseAuth();
      const token = auth?.currentUser ? await auth.currentUser.getIdToken() : null;
      if (!token) {
        return { status: 'permission_needed' as const };
      }

      const vapid = await fetchPushAvailability();
      if (!vapid.configured || !vapid.publicKey) {
        return {
          status: 'unconfigured' as const,
          detail: 'Máy chủ chưa gắn VAPID_PUBLIC_KEY và VAPID_PRIVATE_KEY.'
        };
      }

      const reg = await navigator.serviceWorker.ready;
      let subscription = await reg.pushManager.getSubscription();
      if (!subscription) {
        subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapid.publicKey)
        });
      }

      const subJson = subscription.toJSON();
      if (!subJson?.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
        return { status: 'error' as const, detail: 'Thiếu khóa khóa Web Push từ trình duyệt.' };
      }

      const sealRes = await fetch(`${getMindCareApiBase()}/push/seal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          portal: params.portal,
          specialistId: params.portal === 'specialist' ? params.specialistId || null : null,
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
          subscription: {
            endpoint: subJson.endpoint,
            keys: {
              p256dh: subJson.keys.p256dh,
              auth: subJson.keys.auth
            }
          }
        })
      });

      if (!sealRes.ok) {
        const errBody = (await sealRes.json().catch(() => null)) as {
          code?: string;
          error?: string;
        } | null;
        if (errBody?.code === 'VAPID_NOT_CONFIGURED') {
          return { status: 'unconfigured' as const, detail: errBody.error };
        }
        return { status: 'error' as const, detail: errBody?.error || 'Không thể lưu đăng ký đẩy.' };
      }

      const sealData = (await sealRes.json()) as {
        ok: boolean;
        persistedByServer?: boolean;
        record?: OpsPushSubscriptionRecord;
      };

      if (!sealData.persistedByServer && sealData.record) {
        const db = getMindCareFirestore();
        if (db) {
          await setDoc(doc(db, 'mc_push_subscriptions', sealData.record.id), sealData.record, {
            merge: true
          });
        }
      }

      return { status: 'subscribed' as const };
    } catch (err) {
      return {
        status: 'error' as const,
        detail: err instanceof Error ? err.message : 'Lỗi kết nối Web Push.'
      };
    } finally {
      inFlightSubscribe = null;
    }
  })();

  return inFlightSubscribe;
}

export async function dispatchOpsWebPush(entries: PortalNotification[]): Promise<void> {
  const dispatchEntries = buildOpsWebPushEntries(entries);
  if (dispatchEntries.length === 0) return;

  try {
    const auth = getMindCareFirebaseAuth();
    const token = auth?.currentUser ? await auth.currentUser.getIdToken() : null;
    if (!token) return;

    await fetch(`${getMindCareApiBase()}/push/notify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ entries: dispatchEntries }),
      keepalive: true
    });
  } catch {
    // Non-blocking Web Push dispatch
  }
}
