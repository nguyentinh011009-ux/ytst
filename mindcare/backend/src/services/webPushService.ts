import crypto from 'node:crypto';
import * as webPush from 'web-push';
import type {
  OpsPushSubscriptionRecord,
  PortalNotificationKind,
  WebPushDispatchPayload
} from '../../../shared/types.js';
import { getEnv } from '../config/env.js';
import { getFirestoreDb } from '../config/firebaseAdmin.js';
import { resolveYtsFirebaseProjectId } from './firebaseJwtVerifier.js';

export interface BrowserPushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export function isWebPushConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.vapidPublicKey && env.vapidPrivateKey);
}

export function derivePushSealKey(vapidPrivateKey: string): Buffer {
  return crypto
    .createHash('sha256')
    .update(`mc-web-push-seal:${vapidPrivateKey}`, 'utf8')
    .digest();
}

export function computeEndpointHash(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint.trim(), 'utf8').digest('hex').slice(0, 24);
}

export function isValidPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint.trim());
    return url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sealPushSubscription(
  subscription: BrowserPushSubscriptionInput,
  vapidPrivateKey: string
): string {
  const key = derivePushSealKey(vapidPrivateKey);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify({
    endpoint: subscription.endpoint.trim(),
    keys: {
      p256dh: subscription.keys.p256dh.trim(),
      auth: subscription.keys.auth.trim()
    }
  });
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function unsealPushSubscription(
  sealed: string,
  vapidPrivateKey: string
): BrowserPushSubscriptionInput | null {
  if (!sealed || !vapidPrivateKey || !sealed.startsWith('v1:')) return null;
  const parts = sealed.split(':');
  if (parts.length !== 4) return null;

  try {
    const key = derivePushSealKey(vapidPrivateKey);
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const ciphertext = Buffer.from(parts[3], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted) as Partial<BrowserPushSubscriptionInput>;
    if (
      !parsed?.endpoint ||
      !isValidPushEndpoint(parsed.endpoint) ||
      !parsed.keys?.p256dh ||
      !parsed.keys?.auth
    ) {
      return null;
    }
    return {
      endpoint: parsed.endpoint,
      keys: {
        p256dh: parsed.keys.p256dh,
        auth: parsed.keys.auth
      }
    };
  } catch {
    return null;
  }
}

export function matchesPushTarget(
  record: Pick<OpsPushSubscriptionRecord, 'role' | 'specialistId'>,
  targetRole: 'ADMIN' | 'SPECIALIST',
  targetSpecialistId?: string | null
): boolean {
  if (record.role !== targetRole) return false;
  if (targetRole === 'ADMIN') return true;
  if (!targetSpecialistId) return true;
  return record.specialistId === targetSpecialistId;
}

export function sanitizePushTargetUrl(rawUrl: string | undefined, role: 'ADMIN' | 'SPECIALIST'): string {
  const fallback = role === 'ADMIN' ? '/mindcare/?portal=admin' : '/mindcare/?portal=chuyen-vien';
  const trimmed = (rawUrl || '').trim();
  if (!trimmed.startsWith('/mindcare')) {
    return fallback;
  }
  return trimmed.slice(0, 220);
}

export function buildWebPushNotificationPayload(input: {
  recipientRole: 'ADMIN' | 'SPECIALIST';
  kind: PortalNotificationKind;
  title: string;
  body: string;
  url?: string;
  tag?: string;
  urgent?: boolean;
  requireInteraction?: boolean;
}): {
  title: string;
  body: string;
  url: string;
  tag: string;
  kind: PortalNotificationKind;
  urgent: boolean;
  requireInteraction: boolean;
} {
  const isUrgent = Boolean(
    input.urgent || input.kind === 'voice_call' || input.kind === 'emergency_alert'
  );
  return {
    title: input.title.trim().slice(0, 140) || 'Thông báo Tâm lý học đường',
    body: input.body.trim().slice(0, 260) || 'Bạn có cập nhật mới trong Cổng Tâm lý học đường.',
    url: sanitizePushTargetUrl(input.url, input.recipientRole),
    tag: (input.tag || `mc-${input.kind}-${Date.now()}`).slice(0, 80),
    kind: input.kind,
    urgent: isUrgent,
    requireInteraction: Boolean(input.requireInteraction || isUrgent)
  };
}

function readFirestoreStringField(
  fields: Record<string, { stringValue?: string | null; nullValue?: unknown } | undefined>,
  name: string
): string | null {
  const f = fields[name];
  if (!f || typeof f.stringValue !== 'string') return null;
  return f.stringValue;
}

async function listSubscriptionsFromFirestore(
  callerToken?: string
): Promise<OpsPushSubscriptionRecord[]> {
  const db = getFirestoreDb();
  if (db) {
    const snap = await db.collection('mc_push_subscriptions').get();
    return snap.docs.map((d) => d.data() as OpsPushSubscriptionRecord);
  }

  if (!callerToken) return [];
  const projectId = resolveYtsFirebaseProjectId();
  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/mc_push_subscriptions?pageSize=200`;

  const res = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${callerToken}` }
  });
  if (!res.ok) return [];

  const data = (await res.json()) as {
    documents?: Array<{
      name?: string;
      fields?: Record<string, { stringValue?: string | null; nullValue?: unknown } | undefined>;
    }>;
  };

  const results: OpsPushSubscriptionRecord[] = [];
  for (const docItem of data.documents || []) {
    const f = docItem.fields || {};
    const docId = (docItem.name || '').split('/').pop() || '';
    const role = readFirestoreStringField(f, 'role');
    const sealed = readFirestoreStringField(f, 'sealedSubscription');
    const uid = readFirestoreStringField(f, 'uid');
    if (!docId || (role !== 'ADMIN' && role !== 'SPECIALIST') || !sealed || !uid) continue;

    results.push({
      id: readFirestoreStringField(f, 'id') || docId,
      role,
      portal: readFirestoreStringField(f, 'portal') === 'admin' ? 'admin' : 'specialist',
      uid,
      specialistId: readFirestoreStringField(f, 'specialistId'),
      emailMasked: readFirestoreStringField(f, 'emailMasked') || '',
      endpointHash: readFirestoreStringField(f, 'endpointHash') || '',
      sealedSubscription: sealed,
      userAgent: readFirestoreStringField(f, 'userAgent') || undefined,
      createdAt: readFirestoreStringField(f, 'createdAt') || '',
      updatedAt: readFirestoreStringField(f, 'updatedAt') || ''
    });
  }
  return results;
}

export async function savePushSubscriptionServer(
  record: OpsPushSubscriptionRecord
): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db) return false;
  await db.collection('mc_push_subscriptions').doc(record.id).set(record, { merge: true });
  return true;
}

export async function deletePushSubscriptionServer(docId: string): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db) return false;
  await db.collection('mc_push_subscriptions').doc(docId).delete();
  return true;
}

export async function dispatchWebPushToTargets(params: {
  payload: WebPushDispatchPayload;
  callerToken?: string;
}): Promise<{
  configured: boolean;
  attemptedCount: number;
  sentCount: number;
  failedCount: number;
  expiredDocIds: string[];
}> {
  const env = getEnv();
  if (!env.vapidPublicKey || !env.vapidPrivateKey) {
    return {
      configured: false,
      attemptedCount: 0,
      sentCount: 0,
      failedCount: 0,
      expiredDocIds: []
    };
  }

  webPush.setVapidDetails(env.vapidSubject, env.vapidPublicKey, env.vapidPrivateKey);

  const allRecords = await listSubscriptionsFromFirestore(params.callerToken);
  const candidates = allRecords.filter((rec) =>
    matchesPushTarget(
      rec,
      params.payload.recipientRole,
      params.payload.recipientSpecialistId
    )
  );

  const seenEndpoints = new Set<string>();
  const targets: Array<{ id: string; sub: BrowserPushSubscriptionInput }> = [];
  for (const rec of candidates) {
    const sub = unsealPushSubscription(rec.sealedSubscription, env.vapidPrivateKey);
    if (!sub) continue;
    if (seenEndpoints.has(sub.endpoint)) continue;
    seenEndpoints.add(sub.endpoint);
    targets.push({ id: rec.id, sub });
  }

  if (targets.length === 0) {
    return {
      configured: true,
      attemptedCount: 0,
      sentCount: 0,
      failedCount: 0,
      expiredDocIds: []
    };
  }

  const pushJson = JSON.stringify(buildWebPushNotificationPayload(params.payload));
  const expiredDocIds: string[] = [];
  let sentCount = 0;
  let failedCount = 0;

  await Promise.allSettled(
    targets.map(async (target) => {
      try {
        await webPush.sendNotification(target.sub, pushJson, {
          TTL: params.payload.kind === 'voice_call' ? 60 : 3600,
          urgency:
            params.payload.urgent ||
            params.payload.kind === 'voice_call' ||
            params.payload.kind === 'emergency_alert'
              ? 'high'
              : 'normal'
        });
        sentCount += 1;
      } catch (err) {
        failedCount += 1;
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: unknown }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          expiredDocIds.push(target.id);
          await deletePushSubscriptionServer(target.id).catch(() => {});
        }
      }
    })
  );

  return {
    configured: true,
    attemptedCount: targets.length,
    sentCount,
    failedCount,
    expiredDocIds
  };
}
