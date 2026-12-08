import { Router } from 'express';
import { z } from 'zod';
import { getEnv } from '../config/env.js';
import { getFirebaseAuth, isFirebaseConfigured } from '../config/firebaseAdmin.js';
import { computeStudentPseudoId } from '../crypto/sessionCrypto.js';
import { getDataStore } from '../storage/dataStore.js';
import {
  issuePreviewToken,
  requireRole,
  verifyAuthBridge
} from '../middleware/authMiddleware.js';
import type { AuthSessionResponse } from '../../../shared/types.js';

export const authRouter = Router();

authRouter.get('/health', async (_req, res) => {
  const env = getEnv();
  const store = getDataStore();
  const settings = await store.getAdminSettings();
  res.json({
    ok: true,
    storeMode: store.mode,
    firebaseConfigured: isFirebaseConfigured(),
    aiConfigured: Boolean(env.geminiApiKey),
    emailConfigured: Boolean((env.resendApiKey && env.emailFrom) || env.emailWebhookUrl),
    allowPreviewAuth: env.allowPreviewAuth,
    attachmentsEnabled: settings.attachmentsEnabled
  });
});

// Preview-only synthetic persona login (disabled whenever FIREBASE_SERVICE_ACCOUNT is configured)
const previewLoginSchema = z.object({
  persona: z.enum(['student_fresh', 'student_consented', 'specialist_1', 'specialist_2', 'admin'])
});

authRouter.post('/preview-login', async (req, res) => {
  const env = getEnv();
  if (!env.allowPreviewAuth) {
    return res.status(403).json({
      error: 'Chế độ đăng nhập thử nghiệm đã tắt vì hệ thống đang kết nối Firebase Auth thực.'
    });
  }

  const parsed = previewLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Persona không hợp lệ.' });
  }

  const store = getDataStore();
  const persona = parsed.data.persona;

  if (persona === 'admin') {
    const token = issuePreviewToken({
      uid: 'preview-admin-1',
      role: 'ADMIN',
      displayName: 'Quản trị viên Tâm lý học đường (Mẫu)',
      email: 'admin.demo@vts-psych.local'
    });
    return res.json({ token });
  }

  if (persona === 'specialist_1' || persona === 'specialist_2') {
    const specId = persona === 'specialist_1' ? 'spec_preview_1' : 'spec_preview_2';
    const spec = await store.getSpecialistById(specId);
    if (!spec) {
      return res.status(404).json({ error: 'Không tìm thấy chuyên viên mẫu.' });
    }
    if (spec.status !== 'active') {
      return res.status(403).json({
        error: 'Tài khoản chuyên viên mẫu này hiện đang bị khóa hoặc vô hiệu hóa.'
      });
    }
    const token = issuePreviewToken({
      uid: spec.uid,
      role: 'SPECIALIST',
      displayName: spec.fullName,
      email: spec.workEmail,
      specialistId: spec.id
    });
    return res.json({ token });
  }

  const isFresh = persona === 'student_fresh';
  const uid = isFresh ? 'preview-student-fresh' : 'preview-student-demo';
  const studentDocId = isFresh ? 'PREVIEW-ST-FRESH' : 'PREVIEW-ST-DEMO';

  if (!isFresh) {
    const pseudoId = computeStudentPseudoId(studentDocId, env.pseudoSecret);
    const existingConsent = await store.getConsentByPseudoId(pseudoId);
    if (!existingConsent) {
      const policy = await store.getCurrentConsentVersion();
      const nowIso = new Date().toISOString();
      await store.saveConsent({
        id: pseudoId,
        studentPseudoId: pseudoId,
        version: policy.version,
        purposes: {
          psychologicalDataProcessing: true,
          aiInitialSupport: true,
          specialistHandoff: true
        },
        acceptedAt: nowIso,
        updatedAt: nowIso
      });
    }
  }

  const token = issuePreviewToken({
    uid,
    role: 'STUDENT',
    displayName: isFresh ? 'Học sinh Mới (Chưa đồng ý)' : 'Học sinh Thử nghiệm (Mẫu)',
    email: isFresh ? 'student.fresh@vts-mindcare.local' : 'student.demo@vts-mindcare.local',
    studentDocId
  });

  return res.json({ token });
});

authRouter.get('/session', verifyAuthBridge, async (req, res) => {
  const actor = req.actor!;
  const env = getEnv();
  const store = getDataStore();
  const [settings, consentVersion] = await Promise.all([
    store.getAdminSettings(),
    store.getCurrentConsentVersion()
  ]);

  let consentRecord = null;
  let consentRequired = false;

  if (actor.role === 'STUDENT' && actor.studentPseudoId) {
    consentRecord = await store.getConsentByPseudoId(actor.studentPseudoId);
    consentRequired =
      !consentRecord ||
      consentRecord.version !== consentVersion.version ||
      !consentRecord.purposes.psychologicalDataProcessing;
  }

  let specialistStatus = undefined;
  if (actor.role === 'SPECIALIST' && actor.specialistId) {
    const spec = await store.getSpecialistById(actor.specialistId);
    specialistStatus = spec?.status;
  }

  const payload: AuthSessionResponse = {
    authenticated: true,
    mode: actor.mode,
    role: actor.role,
    displayName: actor.displayName,
    emailMasked: actor.emailMasked,
    studentPseudoId: actor.studentPseudoId,
    specialistId: actor.specialistId,
    specialistStatus,
    consentRequired,
    currentConsentVersion: consentVersion.version,
    consentRecord,
    activeCapabilities: {
      firebaseConfigured: isFirebaseConfigured(),
      aiConfigured: Boolean(env.geminiApiKey),
      emailConfigured: Boolean((env.resendApiKey && env.emailFrom) || env.emailWebhookUrl),
      attachmentsEnabled: settings.attachmentsEnabled,
      maxAttachmentSizeMb: settings.maxAttachmentSizeMb
    }
  };

  return res.json(payload);
});

authRouter.get('/consent-policy', async (_req, res) => {
  const store = getDataStore();
  const [policy, settings] = await Promise.all([
    store.getCurrentConsentVersion(),
    store.getAdminSettings()
  ]);
  res.json({
    policy,
    operatingHoursText: settings.operatingHoursText,
    afterHoursNotice: settings.afterHoursNotice,
    emergencyContacts: settings.emergencyContacts
  });
});

const consentSubmitSchema = z.object({
  psychologicalDataProcessing: z.literal(true),
  aiInitialSupport: z.boolean(),
  specialistHandoff: z.boolean()
});

authRouter.post('/consent', verifyAuthBridge, requireRole('STUDENT'), async (req, res) => {
  const parsed = consentSubmitSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error:
        'Bạn cần xác nhận đồng ý mục đích xử lý dữ liệu tâm lý tạm thời để sử dụng Chuyên trang Tâm lý học đường.'
    });
  }

  const actor = req.actor!;
  if (!actor.studentPseudoId) {
    return res.status(400).json({ error: 'Thiếu mã ẩn danh học sinh.' });
  }

  const store = getDataStore();
  const currentPolicy = await store.getCurrentConsentVersion();
  const nowIso = new Date().toISOString();
  const existing = await store.getConsentByPseudoId(actor.studentPseudoId);

  const record = {
    id: actor.studentPseudoId,
    studentPseudoId: actor.studentPseudoId,
    version: currentPolicy.version,
    purposes: parsed.data,
    acceptedAt: existing?.acceptedAt || nowIso,
    updatedAt: nowIso
  };

  await store.saveConsent(record);
  res.json({ ok: true, consentRecord: record });
});

// Verify Firebase token utility for checking revoked state
authRouter.post('/revoke-self-check', verifyAuthBridge, async (req, res) => {
  const auth = getFirebaseAuth();
  res.json({ ok: true, firebaseAdminActive: Boolean(auth), role: req.actor!.role });
});
