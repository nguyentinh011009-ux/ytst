import { Router } from 'express';
import { z } from 'zod';
import { getEnv } from '../config/env.js';
import { getFirestoreDb } from '../config/firebaseAdmin.js';
import { maskEmail } from '../crypto/sessionCrypto.js';
import { createRateLimiter } from '../middleware/authMiddleware.js';
import {
  resolveYtsFirebaseProjectId,
  verifyFirebaseCallerToken
} from '../services/firebaseJwtVerifier.js';
import {
  computeEndpointHash,
  dispatchWebPushToTargets,
  isValidPushEndpoint,
  isWebPushConfigured,
  savePushSubscriptionServer,
  sealPushSubscription
} from '../services/webPushService.js';
import type { OpsPushSubscriptionRecord } from '../../../shared/types.js';

export const pushRouter = Router();

function extractBearerToken(headerValue: string | undefined): string {
  const raw = (headerValue || '').trim();
  return raw.startsWith('Bearer ') ? raw.slice(7).trim() : '';
}

async function verifyActiveSpecialistOwnership(params: {
  specialistId: string;
  callerEmail: string;
  callerUid: string;
  callerToken: string;
}): Promise<boolean> {
  const db = getFirestoreDb();
  if (db) {
    const snap = await db.collection('mc_specialists').doc(params.specialistId).get();
    if (!snap.exists) return false;
    const data = snap.data() as { status?: string; uid?: string; workEmail?: string } | undefined;
    if (!data || data.status !== 'active') return false;
    const emailMatch =
      Boolean(params.callerEmail) &&
      (data.workEmail || '').trim().toLowerCase() === params.callerEmail;
    const uidMatch = Boolean(data.uid) && data.uid === params.callerUid;
    return emailMatch || uidMatch;
  }

  const projectId = resolveYtsFirebaseProjectId();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/mc_specialists/${encodeURIComponent(params.specialistId)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${params.callerToken}` }
  });
  if (!res.ok) return false;
  const docJson = (await res.json()) as {
    fields?: {
      status?: { stringValue?: string };
      uid?: { stringValue?: string };
      workEmail?: { stringValue?: string };
    };
  };
  const status = docJson.fields?.status?.stringValue;
  const uid = docJson.fields?.uid?.stringValue || '';
  const workEmail = (docJson.fields?.workEmail?.stringValue || '').trim().toLowerCase();
  if (status !== 'active') return false;
  return (Boolean(params.callerEmail) && workEmail === params.callerEmail) || uid === params.callerUid;
}

pushRouter.get('/vapid-public-key', (_req, res) => {
  const env = getEnv();
  const configured = isWebPushConfigured();
  res.json({
    configured,
    publicKey: configured ? env.vapidPublicKey : null
  });
});

const sealSubscriptionSchema = z.object({
  portal: z.enum(['admin', 'specialist']),
  specialistId: z.string().min(1).max(120).nullable().optional(),
  userAgent: z.string().max(300).optional(),
  subscription: z.object({
    endpoint: z.string().min(12).max(2048),
    keys: z.object({
      p256dh: z.string().min(16).max(512),
      auth: z.string().min(8).max(256)
    })
  })
});

pushRouter.post('/seal', createRateLimiter(20, 60_000), async (req, res) => {
  const token = extractBearerToken(req.headers.authorization);
  const caller = await verifyFirebaseCallerToken(token);
  if (!caller) {
    return res.status(401).json({ error: 'Cần xác thực Firebase hợp lệ để đăng ký đẩy thông báo.' });
  }

  const parsed = sealSubscriptionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Dữ liệu đăng ký Web Push không hợp lệ.' });
  }

  const { portal, specialistId, subscription, userAgent } = parsed.data;
  if (!isValidPushEndpoint(subscription.endpoint)) {
    return res.status(400).json({ error: 'Endpoint đẩy thông báo không hợp lệ (chỉ hỗ trợ HTTPS).' });
  }

  const env = getEnv();
  if (!env.vapidPublicKey || !env.vapidPrivateKey) {
    return res.status(503).json({
      error: 'Máy chủ chưa cấu hình VAPID_PUBLIC_KEY và VAPID_PRIVATE_KEY.',
      code: 'VAPID_NOT_CONFIGURED'
    });
  }

  if (portal === 'admin') {
    if (!caller.email || !env.adminEmails.includes(caller.email)) {
      return res.status(403).json({ error: 'Tài khoản không có quyền Admin MindCare.' });
    }
  } else {
    if (!specialistId) {
      return res.status(400).json({ error: 'Thiếu mã chuyên viên để liên kết thiết bị.' });
    }
    const okSpec = await verifyActiveSpecialistOwnership({
      specialistId,
      callerEmail: caller.email,
      callerUid: caller.uid,
      callerToken: caller.token
    });
    if (!okSpec) {
      return res.status(403).json({ error: 'Không thể xác minh quyền chuyên viên đang hoạt động.' });
    }
  }

  const nowIso = new Date().toISOString();
  const endpointHash = computeEndpointHash(subscription.endpoint);
  const docId = `ps_${caller.uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)}_${endpointHash.slice(0, 12)}`;
  const sealedSubscription = sealPushSubscription(subscription, env.vapidPrivateKey);

  const record: OpsPushSubscriptionRecord = {
    id: docId,
    role: portal === 'admin' ? 'ADMIN' : 'SPECIALIST',
    portal,
    uid: caller.uid,
    specialistId: portal === 'specialist' ? specialistId || null : null,
    emailMasked: caller.email ? maskEmail(caller.email) : 'ops',
    endpointHash,
    sealedSubscription,
    userAgent: userAgent ? userAgent.slice(0, 180) : undefined,
    createdAt: nowIso,
    updatedAt: nowIso
  };

  const persistedByServer = await savePushSubscriptionServer(record).catch(() => false);
  res.json({
    ok: true,
    persistedByServer,
    docId,
    record
  });
});

const dispatchEntrySchema = z.object({
  recipientRole: z.enum(['ADMIN', 'SPECIALIST']),
  recipientSpecialistId: z.string().max(120).nullable().optional(),
  kind: z.enum([
    'session',
    'ticket',
    'ticket_assigned',
    'ticket_reply',
    'voice_call',
    'emergency_alert'
  ]),
  title: z.string().min(1).max(160),
  body: z.string().min(1).max(320),
  url: z.string().max(240),
  tag: z.string().min(1).max(100),
  urgent: z.boolean().optional(),
  requireInteraction: z.boolean().optional()
});

const notifySchema = z.object({
  entries: z.array(dispatchEntrySchema).min(1).max(6)
});

pushRouter.post('/notify', createRateLimiter(45, 60_000), async (req, res) => {
  const token = extractBearerToken(req.headers.authorization);
  const caller = await verifyFirebaseCallerToken(token);
  if (!caller) {
    return res.status(401).json({ error: 'Cần xác thực phiên YTS hợp lệ.' });
  }

  const parsed = notifySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Nội dung yêu cầu đẩy thông báo không hợp lệ.' });
  }

  let configured = isWebPushConfigured();
  let attemptedCount = 0;
  let sentCount = 0;
  let failedCount = 0;
  const expiredDocIds: string[] = [];

  for (const entry of parsed.data.entries) {
    const resItem = await dispatchWebPushToTargets({
      payload: entry,
      callerToken: caller.token
    });
    configured = resItem.configured;
    attemptedCount += resItem.attemptedCount;
    sentCount += resItem.sentCount;
    failedCount += resItem.failedCount;
    expiredDocIds.push(...resItem.expiredDocIds);
  }

  res.json({
    ok: true,
    configured,
    attemptedCount,
    sentCount,
    failedCount,
    expiredDocIds
  });
});
