import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDataStore } from '../storage/dataStore.js';
import { requireRole, verifyAuthBridge } from '../middleware/authMiddleware.js';
import {
  createSpecialistAccount,
  updateSpecialistAccountStatus
} from '../services/specialistService.js';
import {
  buildSpecialistAssignmentEmail,
  checkAndTriggerPendingTicketReminder,
  defaultServerEmailTransport
} from '../services/emailReminderService.js';
import { getEnv } from '../config/env.js';
import {
  MAX_PENDING_EMAIL_THRESHOLD,
  MIN_PENDING_EMAIL_THRESHOLD
} from '../../../shared/constants.js';

export const adminRouter = Router();

adminRouter.use(verifyAuthBridge, requireRole('ADMIN'));

// Aggregated metadata-only dashboard (no message contents exposed to Admin)
adminRouter.get('/overview', async (_req, res) => {
  const store = getDataStore();
  const [tickets, sessions, specialists, articles, feedbacks, settings] = await Promise.all([
    store.listTickets(),
    store.listSessions(),
    store.listSpecialists(),
    store.listArticles(true),
    store.listFeedbacks(),
    store.getAdminSettings()
  ]);

  const pendingTickets = tickets.filter((t) => t.status === 'pending').length;
  const activeTickets = tickets.filter((t) =>
    ['assigned', 'in_progress', 'waiting_student'].includes(t.status)
  ).length;
  const purgedTickets = tickets.filter((t) => t.purgeStatus === 'purged').length;

  const avgRating =
    feedbacks.length > 0
      ? Number(
          (
            feedbacks.reduce((acc, f) => acc + f.rating, 0) / feedbacks.length
          ).toFixed(1)
        )
      : null;

  res.json({
    stats: {
      totalTickets: tickets.length,
      pendingTickets,
      activeTickets,
      purgedTickets,
      totalSessions: sessions.length,
      purgedSessions: sessions.filter((s) => s.purgeStatus === 'purged').length,
      activeSpecialists: specialists.filter((s) => s.status === 'active').length,
      onlineSpecialists: specialists.filter(
        (s) => s.status === 'active' && s.availability === 'online'
      ).length,
      publishedArticles: articles.filter((a) => a.status === 'published').length,
      avgRating,
      feedbackCount: feedbacks.length
    },
    pendingThreshold: settings.pendingThreshold
  });
});

// Specialists management
adminRouter.get('/specialists', async (_req, res) => {
  const store = getDataStore();
  const specialists = await store.listSpecialists();
  res.json({ specialists });
});

const createSpecialistSchema = z.object({
  fullName: z.string().min(3).max(120),
  workEmail: z.string().email().max(160),
  title: z.string().min(2).max(120).default('Chuyên viên Tâm lý học đường'),
  specialty: z.string().min(2).max(160).default('Tư vấn tâm lý học đường')
});

adminRouter.post('/specialists', async (req, res) => {
  const parsed = createSpecialistSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Thông tin chuyên viên chưa hợp lệ.' });
  }

  try {
    const store = getDataStore();
    const result = await createSpecialistAccount({
      store,
      actorId: req.actor!.uid,
      ...parsed.data
    });
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Không thể tạo tài khoản chuyên viên.'
    });
  }
});

const updateSpecialistStatusSchema = z.object({
  status: z.enum(['active', 'locked', 'disabled']),
  canHandleTickets: z.boolean().optional()
});

adminRouter.patch('/specialists/:id/status', async (req, res) => {
  const parsed = updateSpecialistStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Trạng thái chuyên viên không hợp lệ.' });
  }
  try {
    const store = getDataStore();
    const updated = await updateSpecialistAccountStatus({
      store,
      actorId: req.actor!.uid,
      specialistId: String(req.params.id),
      status: parsed.data.status,
      canHandleTickets: parsed.data.canHandleTickets
    });
    res.json({ specialist: updated });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Không thể cập nhật trạng thái chuyên viên.'
    });
  }
});

// Metadata-only ticket queue & assignment
adminRouter.get('/tickets', async (_req, res) => {
  const store = getDataStore();
  const tickets = await store.listTickets();
  res.json({ tickets });
});

const assignTicketSchema = z.object({
  specialistId: z.string().min(1)
});

adminRouter.patch('/tickets/:id/assign', async (req, res) => {
  const parsed = assignTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Thiếu mã chuyên viên được phân công.' });
  }
  const store = getDataStore();
  const [ticket, specialist] = await Promise.all([
    store.getTicket(String(req.params.id)),
    store.getSpecialistById(parsed.data.specialistId)
  ]);

  if (!ticket) return res.status(404).json({ error: 'Không tìm thấy phiếu.' });
  if (ticket.isLocked) return res.status(409).json({ error: 'Phiếu đã kết thúc và khóa.' });
  if (!specialist || specialist.status !== 'active') {
    return res.status(400).json({ error: 'Chuyên viên được chọn không hợp lệ hoặc đang bị khóa.' });
  }

  const nowIso = new Date().toISOString();
  ticket.assignedSpecialistId = specialist.id;
  ticket.assignedSpecialistName = specialist.fullName;
  ticket.status = ticket.status === 'pending' ? 'assigned' : ticket.status;
  ticket.acceptedAt = ticket.acceptedAt || nowIso;
  ticket.updatedAt = nowIso;
  await store.saveTicket(ticket);

  await store.addAuditLog({
    id: `log_${crypto.randomUUID()}`,
    actorRole: 'ADMIN',
    actorId: req.actor!.uid,
    action: 'TICKET_ASSIGNED',
    targetType: 'mc_support_tickets',
    targetId: ticket.id,
    summary: `Phân công phiếu ${ticket.ticketCode} cho chuyên viên ${specialist.fullName}.`,
    createdAt: nowIso
  });

  await store.addPortalNotification({
    id: `pnoti_${crypto.randomUUID().slice(0, 12)}`,
    recipientRole: 'SPECIALIST',
    recipientSpecialistId: specialist.id,
    kind: 'ticket_assigned',
    refId: ticket.id,
    code: ticket.ticketCode,
    topic: ticket.topic,
    priority: ticket.priority,
    identityMode: ticket.identityMode,
    studentPublicLabel: ticket.studentPublicLabel,
    title: `Admin đã điều phối phiếu ${ticket.ticketCode} cho bạn`,
    message: `Chủ đề: ${ticket.topic} · Vui lòng mở Cổng Chuyên viên để tiếp nhận và phản hồi học sinh.`,
    read: false,
    createdAt: nowIso
  });

  const emailContent = buildSpecialistAssignmentEmail({
    specialistName: specialist.fullName,
    ticketCode: ticket.ticketCode,
    topic: ticket.topic,
    priority: ticket.priority,
    appUrl: getEnv().appUrl
  });
  const sendRes = await defaultServerEmailTransport({
    toEmails: [specialist.workEmail],
    subject: emailContent.subject,
    text: emailContent.text,
    html: emailContent.html
  });

  res.json({
    ticket,
    emailStatus: {
      sent: sendRes.ok,
      detail: sendRes.ok
        ? `Đã gửi email thông báo tới ${specialist.workEmail}.`
        : sendRes.detail
    }
  });
});

// Settings & consent version management
adminRouter.get('/settings', async (_req, res) => {
  const store = getDataStore();
  const [settings, consentVersion] = await Promise.all([
    store.getAdminSettings(),
    store.getCurrentConsentVersion()
  ]);
  res.json({ settings, consentVersion });
});

const updateSettingsSchema = z.object({
  pendingThreshold: z
    .number()
    .int()
    .min(MIN_PENDING_EMAIL_THRESHOLD)
    .max(MAX_PENDING_EMAIL_THRESHOLD),
  reminderCooldownMinutes: z.number().int().min(5).max(1440),
  maxReminderEmailsPerDay: z.number().int().min(1).max(50),
  aiEnabled: z.boolean(),
  aiSystemGuidance: z.string().min(10).max(2000),
  aiTrainingDataset: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        topic: z.string().min(2).max(160),
        keywords: z.array(z.string().min(1).max(60)).min(1),
        guidance: z.string().min(5).max(1200),
        recommendedRoute: z.enum(['self_care', 'specialist', 'ticket'])
      })
    )
    .optional(),
  attachmentsEnabled: z.boolean(),
  maxAttachmentSizeMb: z.number().int().min(1).max(25),
  sessionInactivityHours: z.number().int().min(1).max(168),
  operatingHoursText: z.string().min(5).max(300),
  afterHoursNotice: z.string().min(10).max(600),
  emergencyContacts: z
    .array(
      z.object({
        name: z.string().min(2).max(120),
        phone: z.string().min(2).max(80),
        description: z.string().min(2).max(200),
        hours: z.string().min(2).max(80)
      })
    )
    .min(1)
});

adminRouter.put('/settings', async (req, res) => {
  const parsed = updateSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Thông số cấu hình không hợp lệ (ngưỡng email phải từ 5 đến 7).' });
  }
  const store = getDataStore();
  const nowIso = new Date().toISOString();
  const settings = {
    ...parsed.data,
    updatedAt: nowIso,
    updatedBy: req.actor!.uid
  };
  await store.saveAdminSettings(settings);

  await store.addAuditLog({
    id: `log_${crypto.randomUUID()}`,
    actorRole: 'ADMIN',
    actorId: req.actor!.uid,
    action: 'SETTINGS_UPDATED',
    targetType: 'mc_admin_settings',
    targetId: 'global',
    summary: `Cập nhật cấu hình hệ thống Tâm lý học đường (ngưỡng phiếu nhắc email: ${settings.pendingThreshold}, AI: ${settings.aiEnabled ? 'bật' : 'tắt'}).`,
    createdAt: nowIso
  });

  res.json({ settings });
});

const updateConsentVersionSchema = z.object({
  version: z.string().min(2).max(40),
  title: z.string().min(5).max(200),
  summary: z.string().min(20).max(2000),
  aiDataFlowNotice: z.string().min(20).max(2000),
  retentionNotice: z.string().min(20).max(2000),
  backupLimitationNotice: z.string().min(20).max(2000),
  emergencyExceptionNotice: z.string().min(20).max(2000)
});

adminRouter.put('/consent-version', async (req, res) => {
  const parsed = updateConsentVersionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Nội dung phiên bản điều khoản chưa hợp lệ.' });
  }

  const store = getDataStore();
  const nowIso = new Date().toISOString();
  const version = {
    ...parsed.data,
    effectiveFrom: nowIso,
    updatedBy: req.actor!.uid
  };
  await store.saveConsentVersion(version);

  await store.addAuditLog({
    id: `log_${crypto.randomUUID()}`,
    actorRole: 'ADMIN',
    actorId: req.actor!.uid,
    action: 'CONSENT_VERSION_UPDATED',
    targetType: 'mc_consent_versions',
    targetId: version.version,
    summary: `Phát hành phiên bản điều khoản sử dụng mới: ${version.version}.`,
    createdAt: nowIso
  });

  res.json({ consentVersion: version });
});

// Trigger reminder check manually (also respects backend lock & threshold)
adminRouter.post('/reminders/check', async (_req, res) => {
  const store = getDataStore();
  const log = await checkAndTriggerPendingTicketReminder(store);
  res.json({
    triggered: Boolean(log),
    log
  });
});

adminRouter.get('/logs', async (_req, res) => {
  const store = getDataStore();
  const [auditLogs, notificationLogs] = await Promise.all([
    store.listAuditLogs(100),
    store.listNotificationLogs(50)
  ]);
  res.json({ auditLogs, notificationLogs });
});

adminRouter.get('/notifications', async (_req, res) => {
  const store = getDataStore();
  const notifications = await store.listPortalNotifications({ role: 'ADMIN', limit: 40 });
  res.json({ notifications });
});

adminRouter.patch('/notifications/:id/read', async (req, res) => {
  const store = getDataStore();
  await store.markPortalNotificationRead(String(req.params.id));
  res.json({ ok: true });
});

adminRouter.post('/notifications/read-all', async (_req, res) => {
  const store = getDataStore();
  await store.markAllPortalNotificationsRead({ role: 'ADMIN' });
  res.json({ ok: true });
});
