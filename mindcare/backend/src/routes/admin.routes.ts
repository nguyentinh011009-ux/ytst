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
import { executeNineStepPurge } from '../services/purgeService.js';
import { destroyCloudinaryAssetsServer } from '../services/cloudinaryDestroy.js';
import {
  MAX_PENDING_EMAIL_THRESHOLD,
  MIN_PENDING_EMAIL_THRESHOLD
} from '../../../shared/constants.js';
import type { TicketStatus } from '../../../shared/types.js';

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
    actorDisplay: req.actor!.displayName,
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

// Metadata-only Ticket Status Update & Permanent Delete (Admin cannot view content)
const adminTicketStatusSchema = z.object({
  status: z.enum(['pending', 'assigned', 'in_progress', 'waiting_student', 'resolved', 'closed', 'cancelled'])
});

adminRouter.patch('/tickets/:id/status', async (req, res) => {
  const parsed = adminTicketStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Trạng thái phiếu không hợp lệ.' });
  }
  const store = getDataStore();
  const ticket = await store.getTicket(String(req.params.id));
  if (!ticket) return res.status(404).json({ error: 'Không tìm thấy phiếu.' });

  const nextStatus: TicketStatus = parsed.data.status;
  if (nextStatus === 'resolved' || nextStatus === 'closed' || nextStatus === 'cancelled') {
    const atts = await store.listAttachments('ticket', ticket.id);
    const cloudTargets = atts
      .filter((a) => Boolean(a.publicId))
      .map((a) => ({
        publicId: a.publicId!,
        resourceType: a.resourceType || (a.mediaKind === 'image' ? 'image' : 'video')
      }));
    if (cloudTargets.length > 0) {
      await destroyCloudinaryAssetsServer(cloudTargets);
    }
    const purgeResult = await executeNineStepPurge({
      store,
      scopeType: 'ticket',
      scopeId: ticket.id,
      actorRole: 'ADMIN',
      actorId: req.actor!.uid,
      actorDisplay: req.actor!.displayName,
      finalTicketStatus: nextStatus
    });
    const updated = await store.getTicket(ticket.id);
    return res.json({ ticket: updated, purgeResult });
  }

  const nowIso = new Date().toISOString();
  ticket.status = nextStatus;
  ticket.updatedAt = nowIso;
  await store.saveTicket(ticket);

  await store.addAuditLog({
    id: `log_${crypto.randomUUID()}`,
    actorRole: 'ADMIN',
    actorId: req.actor!.uid,
    actorDisplay: req.actor!.displayName,
    action: 'TICKET_STATUS_UPDATED',
    targetType: 'mc_support_tickets',
    targetId: ticket.id,
    summary: `Admin cập nhật trạng thái phiếu ${ticket.ticketCode} -> ${nextStatus}.`,
    createdAt: nowIso
  });

  res.json({ ticket });
});

adminRouter.delete('/tickets/:id', async (req, res) => {
  const store = getDataStore();
  const ticket = await store.getTicket(String(req.params.id));
  if (!ticket) return res.status(404).json({ error: 'Không tìm thấy phiếu.' });

  const atts = await store.listAttachments('ticket', ticket.id);
  const cloudTargets = atts
    .filter((a) => Boolean(a.publicId))
    .map((a) => ({
      publicId: a.publicId!,
      resourceType: a.resourceType || (a.mediaKind === 'image' ? 'image' : 'video')
    }));
  if (cloudTargets.length > 0) {
    await destroyCloudinaryAssetsServer(cloudTargets);
  }
  await executeNineStepPurge({
    store,
    scopeType: 'ticket',
    scopeId: ticket.id,
    actorRole: 'ADMIN',
    actorId: req.actor!.uid,
    actorDisplay: req.actor!.displayName,
    finalTicketStatus: 'closed'
  });
  await store.deleteTicket(ticket.id);

  await store.addAuditLog({
    id: `log_${crypto.randomUUID()}`,
    actorRole: 'ADMIN',
    actorId: req.actor!.uid,
    actorDisplay: req.actor!.displayName,
    action: 'TICKET_DELETED_PERMANENTLY',
    targetType: 'mc_support_tickets',
    targetId: ticket.id,
    summary: `Admin xóa vĩnh viễn phiếu ${ticket.ticketCode} và toàn bộ tệp đính kèm liên quan.`,
    createdAt: new Date().toISOString()
  });

  res.json({ ok: true });
});

// Metadata-only 1-1 Counseling Sessions Oversight
adminRouter.get('/sessions', async (_req, res) => {
  const store = getDataStore();
  const sessions = await store.listSessions();
  res.json({ sessions });
});

adminRouter.patch('/sessions/:id/assign', async (req, res) => {
  const parsed = assignTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Thiếu mã chuyên viên được phân công.' });
  }
  const store = getDataStore();
  const [session, specialist] = await Promise.all([
    store.getSession(String(req.params.id)),
    store.getSpecialistById(parsed.data.specialistId)
  ]);

  if (!session) return res.status(404).json({ error: 'Không tìm thấy phiên.' });
  if (session.isLocked) return res.status(409).json({ error: 'Phiên đã kết thúc và khóa.' });
  if (!specialist || specialist.status !== 'active') {
    return res.status(400).json({ error: 'Chuyên viên được chọn không hợp lệ hoặc đang bị khóa.' });
  }

  const nowIso = new Date().toISOString();
  session.specialistId = specialist.id;
  session.specialistName = specialist.fullName;
  if (session.status === 'waiting_specialist') {
    session.status = 'active';
    session.acceptedAt = session.acceptedAt || nowIso;
  }
  await store.saveSession(session);

  await store.addAuditLog({
    id: `log_${crypto.randomUUID()}`,
    actorRole: 'ADMIN',
    actorId: req.actor!.uid,
    actorDisplay: req.actor!.displayName,
    action: 'SESSION_ASSIGNED',
    targetType: 'mc_counseling_sessions',
    targetId: session.id,
    summary: `Admin phân công phiên ${session.sessionCode} cho chuyên viên ${specialist.fullName}.`,
    createdAt: nowIso
  });

  await store.addPortalNotification({
    id: `pnoti_${crypto.randomUUID().slice(0, 12)}`,
    recipientRole: 'SPECIALIST',
    recipientSpecialistId: specialist.id,
    kind: 'session',
    refId: session.id,
    code: session.sessionCode,
    topic: session.topic,
    priority: session.priority,
    identityMode: session.identityMode,
    studentPublicLabel: session.studentPublicLabel,
    title: `Admin đã điều phối phiên 1-1 ${session.sessionCode} cho bạn`,
    message: `Chủ đề: ${session.topic} · Vui lòng mở Cổng Chuyên viên để tham gia phòng trò chuyện.`,
    read: false,
    createdAt: nowIso
  });

  res.json({ session });
});

adminRouter.post('/sessions/:id/end', async (req, res) => {
  const store = getDataStore();
  const session = await store.getSession(String(req.params.id));
  if (!session) return res.status(404).json({ error: 'Không tìm thấy phiên.' });

  const atts = await store.listAttachments('session', session.id);
  const cloudTargets = atts
    .filter((a) => Boolean(a.publicId))
    .map((a) => ({
      publicId: a.publicId!,
      resourceType: a.resourceType || (a.mediaKind === 'image' ? 'image' : 'video')
    }));
  if (cloudTargets.length > 0) {
    await destroyCloudinaryAssetsServer(cloudTargets);
  }

  const purgeResult = await executeNineStepPurge({
    store,
    scopeType: 'session',
    scopeId: session.id,
    actorRole: 'ADMIN',
    actorId: req.actor!.uid,
    actorDisplay: req.actor!.displayName
  });

  const updated = await store.getSession(session.id);
  res.json({ session: updated, purgeResult });
});

adminRouter.delete('/sessions/:id', async (req, res) => {
  const store = getDataStore();
  const session = await store.getSession(String(req.params.id));
  if (!session) return res.status(404).json({ error: 'Không tìm thấy phiên.' });

  const atts = await store.listAttachments('session', session.id);
  const cloudTargets = atts
    .filter((a) => Boolean(a.publicId))
    .map((a) => ({
      publicId: a.publicId!,
      resourceType: a.resourceType || (a.mediaKind === 'image' ? 'image' : 'video')
    }));
  if (cloudTargets.length > 0) {
    await destroyCloudinaryAssetsServer(cloudTargets);
  }
  await executeNineStepPurge({
    store,
    scopeType: 'session',
    scopeId: session.id,
    actorRole: 'ADMIN',
    actorId: req.actor!.uid,
    actorDisplay: req.actor!.displayName
  });
  await store.deleteSession(session.id);

  await store.addAuditLog({
    id: `log_${crypto.randomUUID()}`,
    actorRole: 'ADMIN',
    actorId: req.actor!.uid,
    actorDisplay: req.actor!.displayName,
    action: 'SESSION_DELETED_PERMANENTLY',
    targetType: 'mc_counseling_sessions',
    targetId: session.id,
    summary: `Admin xóa vĩnh viễn phiên ${session.sessionCode} và toàn bộ tệp đính kèm liên quan.`,
    createdAt: new Date().toISOString()
  });

  res.json({ ok: true });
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
    actorDisplay: req.actor!.displayName,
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
    actorDisplay: req.actor!.displayName,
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
