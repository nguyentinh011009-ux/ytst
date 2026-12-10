import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { getDataStore } from '../storage/dataStore.js';
import {
  createRateLimiter,
  requireRole,
  requireValidStudentConsent,
  verifyAuthBridge
} from '../middleware/authMiddleware.js';
import {
  canRoleAccessTicketContent,
  isTerminalTicketStatus,
  isValidTicketTransition,
  validateAttachmentBuffer
} from '../services/ticketRules.js';
import {
  executeNineStepPurge,
  readDecryptedAttachmentBytes,
  readDecryptedMessages,
  storeEncryptedAttachment,
  storeEncryptedMessage
} from '../services/purgeService.js';
import { checkAndTriggerPendingTicketReminder } from '../services/emailReminderService.js';
import { destroyCloudinaryAssetsServer } from '../services/cloudinaryDestroy.js';
import { resolveRtcIceServers } from '../services/iceServerService.js';
import type { CounselingSession, SupportTicket, TicketStatus } from '../../../shared/types.js';

export const counselingRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024 // Hard cap 25MB before per-setting validation
  }
});

counselingRouter.get('/availability', verifyAuthBridge, async (_req, res) => {
  const store = getDataStore();
  const [specialists, settings] = await Promise.all([
    store.listSpecialists(),
    store.getAdminSettings()
  ]);

  const activeSpecialists = specialists.filter((s) => s.status === 'active');
  const onlineCount = activeSpecialists.filter((s) => s.availability === 'online').length;
  const busyCount = activeSpecialists.filter((s) => s.availability === 'busy').length;

  res.json({
    onlineCount,
    busyCount,
    totalActiveCount: activeSpecialists.length,
    attachmentsEnabled: settings.attachmentsEnabled,
    maxAttachmentSizeMb: settings.maxAttachmentSizeMb,
    operatingHoursText: settings.operatingHoursText,
    afterHoursNotice: settings.afterHoursNotice,
    emergencyContacts: settings.emergencyContacts
  });
});

counselingRouter.get('/ice-servers', async (_req, res) => {
  const result = await resolveRtcIceServers();
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.json(result);
});

// ================= 1-1 LIVE COUNSELING SESSIONS =================

const createSessionSchema = z.object({
  topic: z.string().min(3).max(160),
  priority: z.enum(['normal', 'priority', 'urgent']).default('normal'),
  source: z.enum(['direct', 'ai_escalation', 'emergency_escalation']).default('direct'),
  identityMode: z.enum(['anonymous', 'public']).default('anonymous'),
  initialNote: z.string().max(1500).optional()
});

counselingRouter.post(
  '/sessions',
  verifyAuthBridge,
  requireRole('STUDENT'),
  requireValidStudentConsent,
  createRateLimiter(10, 60_000),
  async (req, res) => {
    const parsed = createSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Thông tin yêu cầu kết nối chưa hợp lệ.' });
    }

    const actor = req.actor!;
    const store = getDataStore();
    const consent = actor.studentPseudoId
      ? await store.getConsentByPseudoId(actor.studentPseudoId)
      : null;

    if (!consent?.purposes.specialistHandoff) {
      return res.status(403).json({
        error: 'Bạn chưa bật đồng ý kết nối chuyên viên tư vấn trong mục Quyền riêng tư.',
        code: 'HANDOFF_CONSENT_REQUIRED'
      });
    }

    const specialists = await store.listSpecialists();
    const onlineCount = specialists.filter(
      (s) => s.status === 'active' && s.availability === 'online'
    ).length;

    const nowIso = new Date().toISOString();
    const id = `ses_${crypto.randomUUID().slice(0, 12)}`;
    const sessionCode = `MC-S-${crypto.randomInt(100000, 999999)}`;
    const identityMode = parsed.data.identityMode || 'anonymous';
    const studentPublicLabel =
      identityMode === 'public' ? actor.displayName || 'Học sinh' : null;

    const session: CounselingSession = {
      id,
      sessionCode,
      studentPseudoId: actor.studentPseudoId!,
      identityMode,
      studentPublicLabel,
      specialistId: null,
      specialistName: null,
      topic: parsed.data.topic.trim(),
      priority: parsed.data.priority,
      status: 'waiting_specialist',
      isLocked: false,
      purgeStatus: 'active_encrypted',
      createdAt: nowIso,
      acceptedAt: null,
      endedAt: null,
      purgedAt: null,
      durationSeconds: null,
      deletedMessagesCount: 0,
      deletedAttachmentsCount: 0,
      source: parsed.data.source
    };

    await store.saveSession(session);

    if (parsed.data.initialNote?.trim()) {
      await storeEncryptedMessage({
        store,
        scopeType: 'session',
        scopeId: session.id,
        senderRole: 'STUDENT',
        senderLabel: studentPublicLabel || 'Học sinh ẩn danh',
        plaintext: parsed.data.initialNote.trim()
      });
    }

    await Promise.all([
      store.addPortalNotification({
        id: `pnoti_${crypto.randomUUID().slice(0, 12)}`,
        recipientRole: 'ADMIN',
        recipientSpecialistId: null,
        kind: 'session',
        refId: session.id,
        code: session.sessionCode,
        topic: session.topic,
        priority: session.priority,
        identityMode,
        studentPublicLabel,
        title: `Yêu cầu trò chuyện 1-1 mới (${session.sessionCode})`,
        message: `${studentPublicLabel || 'Học sinh ẩn danh'} vừa được AI điều phối kết nối chuyên viên · Chủ đề: ${session.topic}`,
        read: false,
        createdAt: nowIso
      }),
      store.addPortalNotification({
        id: `pnoti_${crypto.randomUUID().slice(0, 12)}`,
        recipientRole: 'SPECIALIST',
        recipientSpecialistId: null,
        kind: 'session',
        refId: session.id,
        code: session.sessionCode,
        topic: session.topic,
        priority: session.priority,
        identityMode,
        studentPublicLabel,
        title: `Có phiên 1-1 đang chờ tiếp nhận (${session.sessionCode})`,
        message: `${studentPublicLabel || 'Học sinh ẩn danh'} · Chủ đề: ${session.topic}`,
        read: false,
        createdAt: nowIso
      })
    ]);

    res.status(201).json({ session, onlineSpecialistsCount: onlineCount });
  }
);

counselingRouter.get('/sessions/mine', verifyAuthBridge, requireRole('STUDENT'), async (req, res) => {
  const store = getDataStore();
  const sessions = await store.listSessions();
  const mine = sessions.filter((s) => s.studentPseudoId === req.actor!.studentPseudoId);
  res.json({ sessions: mine });
});

async function assertSessionAccess(
  session: CounselingSession,
  actor: NonNullable<Express.Request['actor']>,
  requireParticipant = true
): Promise<{ allowed: boolean; readMessages: boolean }> {
  if (actor.role === 'STUDENT') {
    const isOwner = session.studentPseudoId === actor.studentPseudoId;
    return { allowed: isOwner, readMessages: isOwner };
  }
  if (actor.role === 'SPECIALIST') {
    if (session.specialistId === actor.specialistId) {
      return { allowed: true, readMessages: true };
    }
    if (!requireParticipant && session.status === 'waiting_specialist') {
      return { allowed: true, readMessages: false };
    }
    return { allowed: false, readMessages: false };
  }
  // ADMIN cannot read counseling session messages
  return { allowed: false, readMessages: false };
}

counselingRouter.get('/sessions/:id', verifyAuthBridge, async (req, res) => {
  const store = getDataStore();
  const session = await store.getSession(String(req.params.id));
  if (!session) {
    return res.status(404).json({ error: 'Không tìm thấy phiên tư vấn.' });
  }

  const access = await assertSessionAccess(session, req.actor!, false);
  if (!access.allowed) {
    return res.status(403).json({ error: 'Bạn không có quyền truy cập phiên tư vấn này.' });
  }

  const messages =
    access.readMessages && session.purgeStatus !== 'purged'
      ? await readDecryptedMessages(store, 'session', session.id)
      : [];

  res.json({ session, messages });
});

counselingRouter.post('/sessions/:id/accept', verifyAuthBridge, requireRole('SPECIALIST'), async (req, res) => {
  const store = getDataStore();
  const session = await store.getSession(String(req.params.id));
  if (!session) {
    return res.status(404).json({ error: 'Không tìm thấy phiên tư vấn.' });
  }
  if (session.isLocked || session.status !== 'waiting_specialist') {
    return res.status(409).json({ error: 'Phiên tư vấn này đã được tiếp nhận hoặc đã kết thúc.' });
  }

  const spec = await store.getSpecialistById(req.actor!.specialistId!);
  if (!spec || spec.status !== 'active') {
    return res.status(403).json({ error: 'Tài khoản chuyên viên không hợp lệ.' });
  }

  const nowIso = new Date().toISOString();
  session.specialistId = spec.id;
  session.specialistName = spec.fullName;
  session.status = 'active';
  session.acceptedAt = nowIso;
  await store.saveSession(session);

  await storeEncryptedMessage({
    store,
    scopeType: 'session',
    scopeId: session.id,
    senderRole: 'SYSTEM',
    senderLabel: 'Hệ thống',
    plaintext: `${spec.fullName} đã tham gia phiên hỗ trợ. Nội dung phiên được mã hóa tạm thời và sẽ xóa khi phiên kết thúc.`
  });

  await store.addAuditLog({
    id: `log_${crypto.randomUUID()}`,
    actorRole: 'SPECIALIST',
    actorId: spec.id,
    actorDisplay: spec.fullName,
    action: 'SESSION_ACCEPTED',
    targetType: 'mc_counseling_sessions',
    targetId: session.id,
    summary: `Chuyên viên ${spec.fullName} tiếp nhận phiên ${session.sessionCode}.`,
    createdAt: nowIso
  });

  res.json({ session });
});

counselingRouter.post('/sessions/:id/transfer', verifyAuthBridge, requireRole('SPECIALIST'), async (req, res) => {
  const targetId = String((req.body as { targetSpecialistId?: string })?.targetSpecialistId || '').trim();
  const store = getDataStore();
  const session = await store.getSession(String(req.params.id));
  if (!session || session.specialistId !== req.actor!.specialistId || session.isLocked) {
    return res.status(403).json({ error: 'Không thể chuyển tiếp phiên tư vấn này.' });
  }

  const target = await store.getSpecialistById(targetId);
  if (!target || target.status !== 'active') {
    return res.status(400).json({ error: 'Chuyên viên được chuyển tiếp không hợp lệ hoặc đang bị khóa.' });
  }

  session.specialistId = target.id;
  session.specialistName = target.fullName;
  await store.saveSession(session);

  await storeEncryptedMessage({
    store,
    scopeType: 'session',
    scopeId: session.id,
    senderRole: 'SYSTEM',
    senderLabel: 'Hệ thống',
    plaintext: `Phiên tư vấn đã được chuyển tiếp sang chuyên viên ${target.fullName}.`
  });

  await store.addAuditLog({
    id: `log_${crypto.randomUUID()}`,
    actorRole: 'SPECIALIST',
    actorId: req.actor!.specialistId!,
    actorDisplay: req.actor!.displayName,
    action: 'SESSION_TRANSFERRED',
    targetType: 'mc_counseling_sessions',
    targetId: session.id,
    summary: `Chuyển tiếp phiên ${session.sessionCode} sang chuyên viên ${target.fullName}.`,
    createdAt: new Date().toISOString()
  });

  res.json({ session });
});

const messageSchema = z.object({
  content: z.string().min(1).max(3000)
});

counselingRouter.post(
  '/sessions/:id/messages',
  verifyAuthBridge,
  createRateLimiter(30, 60_000),
  async (req, res) => {
    const parsed = messageSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Nội dung tin nhắn không hợp lệ.' });
    }
    const store = getDataStore();
    const session = await store.getSession(String(req.params.id));
    if (!session) {
      return res.status(404).json({ error: 'Không tìm thấy phiên tư vấn.' });
    }

    const access = await assertSessionAccess(session, req.actor!, true);
    if (!access.allowed || !access.readMessages) {
      return res.status(403).json({ error: 'Bạn không có quyền gửi tin nhắn trong phiên này.' });
    }
    if (session.isLocked || session.status === 'ended' || session.status === 'purged') {
      return res.status(409).json({ error: 'Phiên tư vấn đã khóa, không thể gửi thêm tin nhắn.' });
    }

    const senderLabel =
      req.actor!.role === 'STUDENT' ? 'Học sinh' : req.actor!.displayName;

    const saved = await storeEncryptedMessage({
      store,
      scopeType: 'session',
      scopeId: session.id,
      senderRole: req.actor!.role,
      senderLabel,
      plaintext: parsed.data.content.trim()
    });

    if (req.actor!.role === 'SPECIALIST') {
      await store.addAuditLog({
        id: `log_${crypto.randomUUID()}`,
        actorRole: 'SPECIALIST',
        actorId: req.actor!.specialistId || req.actor!.uid,
        actorDisplay: req.actor!.displayName,
        action: 'SESSION_MESSAGE_SENT',
        targetType: 'mc_counseling_sessions',
        targetId: session.id,
        summary: `Chuyên viên ${req.actor!.displayName} đã gửi phản hồi trong phiên ${session.sessionCode} (nội dung được ẩn bảo mật).`,
        createdAt: saved.createdAt
      });
    }

    res.status(201).json({ ok: true, id: saved.id, createdAt: saved.createdAt });
  }
);

counselingRouter.post('/sessions/:id/end', verifyAuthBridge, async (req, res) => {
  const store = getDataStore();
  const session = await store.getSession(String(req.params.id));
  if (!session) {
    return res.status(404).json({ error: 'Không tìm thấy phiên tư vấn.' });
  }

  const actor = req.actor!;
  const isOwner = actor.role === 'STUDENT' && session.studentPseudoId === actor.studentPseudoId;
  const isAssignedSpec = actor.role === 'SPECIALIST' && session.specialistId === actor.specialistId;
  if (!isOwner && !isAssignedSpec) {
    return res.status(403).json({ error: 'Bạn không có quyền kết thúc phiên này.' });
  }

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
    actorRole: actor.role,
    actorId: actor.specialistId || actor.studentPseudoId || actor.uid,
    actorDisplay: actor.displayName
  });

  const updated = await store.getSession(session.id);
  res.json({ session: updated, purgeResult });
});

// ================= SUPPORT TICKETS =================

const createTicketSchema = z.object({
  topic: z.string().min(3).max(160),
  priority: z.enum(['normal', 'priority', 'urgent']).default('normal'),
  identityMode: z.enum(['anonymous', 'public']).default('anonymous'),
  message: z.string().min(5).max(3000)
});

counselingRouter.post(
  '/tickets',
  verifyAuthBridge,
  requireRole('STUDENT'),
  requireValidStudentConsent,
  createRateLimiter(8, 60_000),
  async (req, res) => {
    const parsed = createTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Vui lòng nhập chủ đề và nội dung tối thiểu 5 ký tự.' });
    }

    const actor = req.actor!;
    const store = getDataStore();
    const nowIso = new Date().toISOString();
    const id = `tk_${crypto.randomUUID().slice(0, 12)}`;
    const ticketCode = `MC-${crypto.randomInt(100000, 999999)}`;
    const identityMode = parsed.data.identityMode || 'anonymous';
    const studentPublicLabel =
      identityMode === 'public' ? actor.displayName || 'Học sinh' : null;

    const ticket: SupportTicket = {
      id,
      ticketCode,
      studentPseudoId: actor.studentPseudoId!,
      identityMode,
      studentPublicLabel,
      topic: parsed.data.topic.trim(),
      priority: parsed.data.priority,
      status: 'pending',
      assignedSpecialistId: null,
      assignedSpecialistName: null,
      isLocked: false,
      purgeStatus: 'active_encrypted',
      createdAt: nowIso,
      updatedAt: nowIso,
      acceptedAt: null,
      closedAt: null,
      purgedAt: null,
      deletedMessagesCount: 0,
      deletedAttachmentsCount: 0
    };

    await store.saveTicket(ticket);
    await storeEncryptedMessage({
      store,
      scopeType: 'ticket',
      scopeId: ticket.id,
      senderRole: 'STUDENT',
      senderLabel: studentPublicLabel || 'Học sinh ẩn danh',
      plaintext: parsed.data.message.trim()
    });

    await Promise.all([
      store.addPortalNotification({
        id: `pnoti_${crypto.randomUUID().slice(0, 12)}`,
        recipientRole: 'ADMIN',
        recipientSpecialistId: null,
        kind: 'ticket',
        refId: ticket.id,
        code: ticket.ticketCode,
        topic: ticket.topic,
        priority: ticket.priority,
        identityMode,
        studentPublicLabel,
        title: `Phiếu hỗ trợ mới (${ticket.ticketCode})`,
        message: `${studentPublicLabel || 'Học sinh ẩn danh'} vừa gửi phiếu · Chủ đề: ${ticket.topic}`,
        read: false,
        createdAt: nowIso
      }),
      store.addPortalNotification({
        id: `pnoti_${crypto.randomUUID().slice(0, 12)}`,
        recipientRole: 'SPECIALIST',
        recipientSpecialistId: null,
        kind: 'ticket',
        refId: ticket.id,
        code: ticket.ticketCode,
        topic: ticket.topic,
        priority: ticket.priority,
        identityMode,
        studentPublicLabel,
        title: `Phiếu hỗ trợ mới trong hàng chờ (${ticket.ticketCode})`,
        message: `${studentPublicLabel || 'Học sinh ẩn danh'} · Chủ đề: ${ticket.topic}`,
        read: false,
        createdAt: nowIso
      })
    ]);

    const reminderLog = await checkAndTriggerPendingTicketReminder(store);

    res.status(201).json({
      ticket,
      reminderTriggered: Boolean(reminderLog && reminderLog.status === 'sent')
    });
  }
);

counselingRouter.get('/tickets/mine', verifyAuthBridge, requireRole('STUDENT'), async (req, res) => {
  const store = getDataStore();
  const tickets = await store.listTickets();
  const mine = tickets.filter((t) => t.studentPseudoId === req.actor!.studentPseudoId);
  res.json({ tickets: mine });
});

counselingRouter.get('/tickets/:id', verifyAuthBridge, async (req, res) => {
  const store = getDataStore();
  const ticket = await store.getTicket(String(req.params.id));
  if (!ticket) {
    return res.status(404).json({ error: 'Không tìm thấy phiếu hỗ trợ.' });
  }

  const allowed = canRoleAccessTicketContent({
    role: req.actor!.role,
    actorPseudoId: req.actor!.studentPseudoId,
    actorSpecialistId: req.actor!.specialistId,
    ticketStudentPseudoId: ticket.studentPseudoId,
    ticketAssignedSpecialistId: ticket.assignedSpecialistId,
    ticketStatus: ticket.status
  });

  if (!allowed) {
    return res.status(403).json({
      error: 'Bạn không có quyền xem nội dung phiếu hỗ trợ này.'
    });
  }

  const messages =
    ticket.purgeStatus !== 'purged'
      ? await readDecryptedMessages(store, 'ticket', ticket.id)
      : [];

  res.json({ ticket, messages });
});

counselingRouter.post(
  '/tickets/:id/messages',
  verifyAuthBridge,
  createRateLimiter(25, 60_000),
  async (req, res) => {
    const parsed = messageSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Nội dung tin nhắn không hợp lệ.' });
    }

    const store = getDataStore();
    const ticket = await store.getTicket(String(req.params.id));
    if (!ticket) {
      return res.status(404).json({ error: 'Không tìm thấy phiếu hỗ trợ.' });
    }
    if (ticket.isLocked || isTerminalTicketStatus(ticket.status)) {
      return res.status(409).json({ error: 'Phiếu đã kết thúc và khóa trao đổi.' });
    }

    const actor = req.actor!;
    const isStudentOwner =
      actor.role === 'STUDENT' && ticket.studentPseudoId === actor.studentPseudoId;
    const isAssignedSpecialist =
      actor.role === 'SPECIALIST' && ticket.assignedSpecialistId === actor.specialistId;

    if (!isStudentOwner && !isAssignedSpecialist) {
      return res.status(403).json({ error: 'Chỉ học sinh sở hữu phiếu hoặc chuyên viên phụ trách mới được nhắn tin.' });
    }

    const saved = await storeEncryptedMessage({
      store,
      scopeType: 'ticket',
      scopeId: ticket.id,
      senderRole: actor.role,
      senderLabel: actor.role === 'STUDENT' ? 'Học sinh' : actor.displayName,
      plaintext: parsed.data.content.trim()
    });

    ticket.updatedAt = saved.createdAt;
    if (actor.role === 'STUDENT' && ticket.status === 'waiting_student') {
      ticket.status = 'in_progress';
    }
    await store.saveTicket(ticket);

    if (actor.role === 'SPECIALIST') {
      await store.addAuditLog({
        id: `log_${crypto.randomUUID()}`,
        actorRole: 'SPECIALIST',
        actorId: actor.specialistId || actor.uid,
        actorDisplay: actor.displayName,
        action: 'TICKET_MESSAGE_SENT',
        targetType: 'mc_support_tickets',
        targetId: ticket.id,
        summary: `Chuyên viên ${actor.displayName} đã phản hồi phiếu ${ticket.ticketCode} (nội dung được ẩn bảo mật).`,
        createdAt: saved.createdAt
      });
    }

    res.status(201).json({ ok: true, id: saved.id, createdAt: saved.createdAt });
  }
);

const ticketStatusSchema = z.object({
  status: z.enum([
    'pending',
    'assigned',
    'in_progress',
    'waiting_student',
    'resolved',
    'closed',
    'cancelled'
  ])
});

counselingRouter.patch('/tickets/:id/status', verifyAuthBridge, async (req, res) => {
  const parsed = ticketStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Trạng thái phiếu không hợp lệ.' });
  }

  const store = getDataStore();
  const ticket = await store.getTicket(String(req.params.id));
  if (!ticket) {
    return res.status(404).json({ error: 'Không tìm thấy phiếu hỗ trợ.' });
  }

  const actor = req.actor!;
  const nextStatus: TicketStatus = parsed.data.status;

  if (!isValidTicketTransition(ticket.status, nextStatus)) {
    return res.status(400).json({
      error: `Không thể chuyển trạng thái từ ${ticket.status} sang ${nextStatus}.`
    });
  }

  if (actor.role === 'STUDENT') {
    if (ticket.studentPseudoId !== actor.studentPseudoId) {
      return res.status(403).json({ error: 'Không có quyền trên phiếu của học sinh khác.' });
    }
    if (nextStatus !== 'cancelled' && nextStatus !== 'closed') {
      return res.status(403).json({ error: 'Học sinh chỉ có thể đóng hoặc hủy phiếu của mình.' });
    }
  } else if (actor.role === 'SPECIALIST') {
    // Accepting a pending ticket assigns it to this specialist
    if (ticket.status === 'pending' && (nextStatus === 'in_progress' || nextStatus === 'assigned')) {
      const spec = await store.getSpecialistById(actor.specialistId!);
      ticket.assignedSpecialistId = actor.specialistId!;
      ticket.assignedSpecialistName = spec?.fullName || actor.displayName;
      ticket.acceptedAt = ticket.acceptedAt || new Date().toISOString();
    } else if (ticket.assignedSpecialistId !== actor.specialistId) {
      return res.status(403).json({ error: 'Chỉ chuyên viên được phân công mới được cập nhật phiếu này.' });
    }
  } else {
    return res.status(403).json({ error: 'Quản trị viên dùng mục phân công tại trang quản trị.' });
  }

  if (isTerminalTicketStatus(nextStatus)) {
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
      actorRole: actor.role,
      actorId: actor.specialistId || actor.studentPseudoId || actor.uid,
      actorDisplay: actor.displayName,
      finalTicketStatus: nextStatus
    });
    const updated = await store.getTicket(ticket.id);
    return res.json({ ticket: updated, purgeResult });
  }

  ticket.status = nextStatus;
  ticket.updatedAt = new Date().toISOString();
  await store.saveTicket(ticket);

  await store.addAuditLog({
    id: `log_${crypto.randomUUID()}`,
    actorRole: actor.role,
    actorId: actor.specialistId || actor.studentPseudoId || actor.uid,
    actorDisplay: actor.displayName,
    action: 'TICKET_STATUS_UPDATED',
    targetType: 'mc_support_tickets',
    targetId: ticket.id,
    summary: `Cập nhật trạng thái phiếu ${ticket.ticketCode} -> ${nextStatus}.`,
    createdAt: ticket.updatedAt
  });

  res.json({ ticket });
});

counselingRouter.post('/tickets/:id/transfer', verifyAuthBridge, requireRole('SPECIALIST'), async (req, res) => {
  const targetId = String((req.body as { targetSpecialistId?: string })?.targetSpecialistId || '').trim();
  const store = getDataStore();
  const ticket = await store.getTicket(String(req.params.id));
  if (!ticket || ticket.assignedSpecialistId !== req.actor!.specialistId || ticket.isLocked) {
    return res.status(403).json({ error: 'Bạn không thể chuyển tiếp phiếu này.' });
  }
  const target = await store.getSpecialistById(targetId);
  if (!target || target.status !== 'active') {
    return res.status(400).json({ error: 'Chuyên viên đích không hợp lệ hoặc đang bị khóa.' });
  }
  ticket.assignedSpecialistId = target.id;
  ticket.assignedSpecialistName = target.fullName;
  ticket.status = 'assigned';
  ticket.updatedAt = new Date().toISOString();
  await store.saveTicket(ticket);

  await store.addAuditLog({
    id: `log_${crypto.randomUUID()}`,
    actorRole: 'SPECIALIST',
    actorId: req.actor!.specialistId!,
    actorDisplay: req.actor!.displayName,
    action: 'TICKET_TRANSFERRED',
    targetType: 'mc_support_tickets',
    targetId: ticket.id,
    summary: `Chuyển tiếp phiếu ${ticket.ticketCode} cho chuyên viên ${target.fullName}.`,
    createdAt: ticket.updatedAt
  });

  res.json({ ticket });
});

// ================= SECURE TEMPORARY ATTACHMENTS =================

counselingRouter.post(
  '/attachments/:scopeType/:scopeId',
  verifyAuthBridge,
  createRateLimiter(10, 60_000),
  upload.single('file'),
  async (req, res) => {
    const scopeType = req.params.scopeType === 'session' ? 'session' : req.params.scopeType === 'ticket' ? 'ticket' : null;
    const scopeId = String(req.params.scopeId);
    if (!scopeType || !req.file) {
      return res.status(400).json({ error: 'Thiếu tệp hoặc phạm vi đính kèm không hợp lệ.' });
    }

    const store = getDataStore();
    const settings = await store.getAdminSettings();
    if (!settings.attachmentsEnabled) {
      return res.status(403).json({ error: 'Tính năng gửi ảnh/video tạm thời đang được tắt bởi quản trị viên.' });
    }

    const actor = req.actor!;
    let isLocked = true;
    let canUpload = false;

    if (scopeType === 'session') {
      const s = await store.getSession(scopeId);
      if (!s) return res.status(404).json({ error: 'Không tìm thấy phiên.' });
      isLocked = s.isLocked;
      canUpload =
        (actor.role === 'STUDENT' && s.studentPseudoId === actor.studentPseudoId) ||
        (actor.role === 'SPECIALIST' && s.specialistId === actor.specialistId);
    } else {
      const t = await store.getTicket(scopeId);
      if (!t) return res.status(404).json({ error: 'Không tìm thấy phiếu.' });
      isLocked = t.isLocked;
      canUpload =
        (actor.role === 'STUDENT' && t.studentPseudoId === actor.studentPseudoId) ||
        (actor.role === 'SPECIALIST' && t.assignedSpecialistId === actor.specialistId);
    }

    if (!canUpload) {
      return res.status(403).json({ error: 'Bạn không có quyền tải tệp vào phiên/phiếu này.' });
    }
    if (isLocked) {
      return res.status(409).json({ error: 'Phiên/phiếu đã khóa, không thể tải thêm tệp.' });
    }

    const maxBytes = (settings.maxAttachmentSizeMb || 10) * 1024 * 1024;
    const validation = validateAttachmentBuffer({
      buffer: req.file.buffer,
      declaredMime: req.file.mimetype,
      maxSizeBytes: maxBytes
    });

    if (!validation.ok) {
      return res.status(400).json({ error: validation.error });
    }

    const savedAtt = await storeEncryptedAttachment({
      store,
      scopeType,
      scopeId,
      fileName: req.file.originalname,
      mimeType: validation.verifiedMime,
      mediaKind: validation.mediaKind,
      rawBytes: req.file.buffer
    });

    const msg = await storeEncryptedMessage({
      store,
      scopeType,
      scopeId,
      senderRole: actor.role,
      senderLabel: actor.role === 'STUDENT' ? 'Học sinh' : actor.displayName,
      plaintext: `[Tệp đính kèm tạm: ${req.file.originalname}]`,
      attachmentId: savedAtt.id
    });

    res.status(201).json({
      attachmentId: savedAtt.id,
      messageId: msg.id,
      mediaKind: validation.mediaKind
    });
  }
);

counselingRouter.get('/attachments/:id/content', verifyAuthBridge, async (req, res) => {
  const store = getDataStore();
  const decrypted = await readDecryptedAttachmentBytes(store, String(req.params.id));
  if (!decrypted) {
    return res.status(404).json({ error: 'Tệp không tồn tại hoặc đã bị xóa sau khi kết thúc phiên.' });
  }

  const actor = req.actor!;
  let authorized = false;

  if (decrypted.scopeType === 'session') {
    const s = await store.getSession(decrypted.scopeId);
    if (s && !s.isLocked) {
      authorized =
        (actor.role === 'STUDENT' && s.studentPseudoId === actor.studentPseudoId) ||
        (actor.role === 'SPECIALIST' && s.specialistId === actor.specialistId);
    }
  } else {
    const t = await store.getTicket(decrypted.scopeId);
    if (t && !t.isLocked) {
      authorized =
        (actor.role === 'STUDENT' && t.studentPseudoId === actor.studentPseudoId) ||
        (actor.role === 'SPECIALIST' && t.assignedSpecialistId === actor.specialistId);
    }
  }

  if (!authorized) {
    return res.status(403).json({ error: 'Bạn không có quyền truy cập tệp này.' });
  }

  res.setHeader('Content-Type', decrypted.mimeType);
  res.setHeader('Cache-Control', 'no-store, private, max-age=0');
  res.setHeader('Content-Disposition', `inline; filename="${decrypted.fileName}"`);
  return res.send(decrypted.bytes);
});

// ================= OPTIONAL ANONYMOUS FEEDBACK =================

const feedbackSchema = z.object({
  scopeType: z.enum(['session', 'ticket']),
  scopeId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(600).default('')
});

counselingRouter.post(
  '/feedback',
  verifyAuthBridge,
  requireRole('STUDENT'),
  async (req, res) => {
    const parsed = feedbackSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Đánh giá không hợp lệ.' });
    }
    const store = getDataStore();
    if (parsed.data.scopeType === 'session') {
      const s = await store.getSession(parsed.data.scopeId);
      if (!s || s.studentPseudoId !== req.actor!.studentPseudoId) {
        return res.status(403).json({ error: 'Không thể gửi đánh giá cho phiên này.' });
      }
    } else {
      const t = await store.getTicket(parsed.data.scopeId);
      if (!t || t.studentPseudoId !== req.actor!.studentPseudoId) {
        return res.status(403).json({ error: 'Không thể gửi đánh giá cho phiếu này.' });
      }
    }

    const feedback = {
      id: `fb_${crypto.randomUUID().slice(0, 12)}`,
      scopeType: parsed.data.scopeType,
      scopeId: parsed.data.scopeId,
      rating: parsed.data.rating,
      comment: parsed.data.comment.trim(),
      createdAt: new Date().toISOString()
    };
    await store.saveFeedback(feedback);
    res.status(201).json({ ok: true, feedback });
  }
);

const cloudinaryDestroySchema = z.object({
  assets: z
    .array(
      z.object({
        publicId: z.string().min(1).max(300),
        resourceType: z.enum(['image', 'video', 'raw']).default('image')
      })
    )
    .max(100)
});

counselingRouter.post('/cloudinary/destroy', verifyAuthBridge, async (req, res) => {
  const parsed = cloudinaryDestroySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Danh sách tệp Cloudinary cần xóa không hợp lệ.' });
  }
  const result = await destroyCloudinaryAssetsServer(parsed.data.assets);
  res.json({ ok: true, ...result });
});

