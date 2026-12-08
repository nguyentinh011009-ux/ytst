import crypto from 'node:crypto';
import type { MindCareDataStore } from '../storage/dataStore.js';
import type { NotificationLog, Specialist } from '../../../shared/types.js';
import {
  MAX_PENDING_EMAIL_THRESHOLD,
  MAX_RANDOM_SPECIALISTS_PER_REMINDER,
  MIN_PENDING_EMAIL_THRESHOLD
} from '../../../shared/constants.js';
import { maskEmail } from '../crypto/sessionCrypto.js';
import { getEnv } from '../config/env.js';

export function selectRandomEligibleSpecialists(
  specialists: Specialist[],
  recentRecipientIds: Set<string>,
  maxPick = MAX_RANDOM_SPECIALISTS_PER_REMINDER
): Specialist[] {
  const eligible = specialists.filter(
    (s) => s.status === 'active' && s.canHandleTickets === true
  );
  if (eligible.length === 0) return [];

  // Prefer specialists who were NOT notified in the most recent reminder batch
  const nonRecent = eligible.filter((s) => !recentRecipientIds.has(s.id));
  const primaryPool = nonRecent.length >= maxPick ? nonRecent : eligible;

  const pool = [...primaryPool];
  const picked: Specialist[] = [];
  const targetCount = Math.min(maxPick, pool.length);

  for (let i = 0; i < targetCount; i++) {
    const randomIndex = crypto.randomInt(0, pool.length);
    const [chosen] = pool.splice(randomIndex, 1);
    if (chosen) picked.push(chosen);
  }
  return picked;
}

export function buildPrivacySafeReminderEmail(params: {
  pendingCount: number;
  appUrl: string;
}): { subject: string; text: string; html: string } {
  const ticketsUrl = `${params.appUrl}/chuyen-vien/tickets`;
  const subject = '[Tâm lý học đường · THPT Võ Thị Sáu] Nhắc nhở tiếp nhận phiếu hỗ trợ đang chờ';
  const text = [
    'Xin chào Chuyên viên tư vấn Tâm lý học đường - Trường THPT Võ Thị Sáu (Bà Rịa - Vũng Tàu),',
    '',
    `Hệ thống hiện có ${params.pendingCount} phiếu hỗ trợ đang ở trạng thái chờ tiếp nhận.`,
    'Vui lòng đăng nhập vào Cổng Chuyên viên để kiểm tra và xử lý hàng đợi phiếu.',
    `Đường dẫn truy cập: ${ticketsUrl}`,
    '',
    'Lưu ý bảo mật: Email này chỉ là thông báo hệ thống, không đính kèm thông tin cá nhân học sinh hay nội dung tư vấn.'
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; color: #0f172a;">
      <h2 style="margin: 0 0 12px; color: #0284c7;">Chuyên trang Tâm lý học đường · THPT Võ Thị Sáu</h2>
      <p style="line-height: 1.6; margin: 0 0 12px;">
        Hệ thống hiện có <strong>${params.pendingCount}</strong> phiếu hỗ trợ đang ở trạng thái chờ tiếp nhận.
      </p>
      <p style="line-height: 1.6; margin: 0 0 20px;">
        Đề nghị chuyên viên đăng nhập Cổng Chuyên viên để kiểm tra và tiếp nhận xử lý theo quy trình.
      </p>
      <a href="${ticketsUrl}" style="display: inline-block; background: #0284c7; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-weight: 600;">
        Mở hàng đợi phiếu hỗ trợ
      </a>
      <p style="margin-top: 20px; font-size: 12px; color: #64748b;">
        Email thông báo tự động. Không bao gồm thông tin học sinh hoặc nội dung chia sẻ.
      </p>
    </div>
  `.trim();

  return { subject, text, html };
}

export function buildSpecialistAssignmentEmail(params: {
  specialistName: string;
  ticketCode: string;
  topic: string;
  priority: 'normal' | 'priority' | 'urgent';
  appUrl: string;
}): { subject: string; text: string; html: string } {
  const priorityLabel =
    params.priority === 'urgent'
      ? 'KHẨN CẤP'
      : params.priority === 'priority'
        ? 'Ưu tiên'
        : 'Thông thường';
  const ticketsUrl = `${params.appUrl}/chuyen-vien/tickets`;
  const subject = `[Tâm lý học đường · THPT Võ Thị Sáu] Điều phối phiếu ${params.ticketCode} (${priorityLabel})`;
  const text = [
    `Xin chào ${params.specialistName},`,
    '',
    `Quản trị viên vừa phân công cho bạn xử lý phiếu hỗ trợ ${params.ticketCode}.`,
    `Chủ đề: ${params.topic}`,
    `Mức độ ưu tiên: ${priorityLabel}`,
    `Mở Cổng Chuyên viên: ${ticketsUrl}`,
    '',
    'Lưu ý: Toàn bộ nội dung trao đổi của học sinh được mã hóa riêng tư bên trong hệ thống.'
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; color: #0f172a;">
      <p style="margin: 0 0 6px; font-size: 11px; font-weight: 700; color: #0062ff; text-transform: uppercase;">
        Chuyên trang Tâm lý học đường - Trường THPT Võ Thị Sáu (Bà Rịa - Vũng Tàu)
      </p>
      <h2 style="margin: 0 0 12px; color: #0f172a;">Phân công xử lý phiếu ${params.ticketCode}</h2>
      <p style="line-height: 1.6; margin: 0 0 12px;">
        Xin chào <strong>${params.specialistName}</strong>, Quản trị viên vừa điều phối phiếu hỗ trợ mới tới bạn:
      </p>
      <p style="line-height: 1.6; margin: 0 0 16px;">
        Chủ đề: <strong>${params.topic}</strong><br />
        Mức độ: <strong>${priorityLabel}</strong>
      </p>
      <a href="${ticketsUrl}" style="display: inline-block; background: #0062ff; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-weight: 600;">
        Mở Cổng Chuyên viên để xử lý
      </a>
    </div>
  `.trim();

  return { subject, text, html };
}

export type EmailTransportFn = (params: {
  toEmails: string[];
  subject: string;
  text: string;
  html: string;
}) => Promise<{ ok: true } | { ok: false; reason: 'no_transport' | 'send_failed'; detail: string }>;

export const defaultServerEmailTransport: EmailTransportFn = async (params) => {
  const env = getEnv();

  if (env.resendApiKey && env.emailFrom) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.resendApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: env.emailFrom,
          to: params.toEmails,
          subject: params.subject,
          text: params.text,
          html: params.html
        })
      });
      if (!res.ok) {
        return {
          ok: false,
          reason: 'send_failed',
          detail: `Resend HTTP ${res.status}`
        };
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        reason: 'send_failed',
        detail: err instanceof Error ? err.message : 'Resend request error'
      };
    }
  }

  if (env.emailWebhookUrl) {
    try {
      const res = await fetch(env.emailWebhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(env.emailWebhookSecret ? { 'X-MindCare-Secret': env.emailWebhookSecret } : {})
        },
        body: JSON.stringify({
          to: params.toEmails,
          subject: params.subject,
          text: params.text,
          html: params.html
        })
      });
      if (!res.ok) {
        return {
          ok: false,
          reason: 'send_failed',
          detail: `Webhook HTTP ${res.status}`
        };
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        reason: 'send_failed',
        detail: err instanceof Error ? err.message : 'Webhook request error'
      };
    }
  }

  return {
    ok: false,
    reason: 'no_transport',
    detail: 'Chưa cấu hình RESEND_API_KEY + MINDCARE_EMAIL_FROM hoặc MINDCARE_EMAIL_WEBHOOK_URL ở backend.'
  };
};

export async function checkAndTriggerPendingTicketReminder(
  store: MindCareDataStore,
  transport: EmailTransportFn = defaultServerEmailTransport,
  nowMs = Date.now()
): Promise<NotificationLog | null> {
  const settings = await store.getAdminSettings();
  const threshold = Math.min(
    MAX_PENDING_EMAIL_THRESHOLD,
    Math.max(MIN_PENDING_EMAIL_THRESHOLD, settings.pendingThreshold || MIN_PENDING_EMAIL_THRESHOLD)
  );

  // Only count tickets strictly in 'pending' state
  const allTickets = await store.listTickets();
  const pendingTickets = allTickets.filter((t) => t.status === 'pending');

  if (pendingTickets.length < threshold) {
    return null;
  }

  const lockResult = await store.tryAcquireReminderLock({
    nowMs,
    cooldownMs: (settings.reminderCooldownMinutes || 60) * 60_000,
    maxPerDay: settings.maxReminderEmailsPerDay || 12,
    pendingTicketIds: pendingTickets.map((t) => t.id)
  });

  if (!lockResult.acquired) {
    const skippedLog: NotificationLog = {
      id: `nlog_${crypto.randomUUID()}`,
      triggeredAt: new Date(nowMs).toISOString(),
      pendingCountAtTrigger: pendingTickets.length,
      thresholdUsed: threshold,
      recipientSpecialistIds: [],
      recipientEmailsMasked: [],
      status: 'skipped_cooldown',
      detail: `Bỏ qua gửi trùng (${lockResult.reason || 'cooldown'}).`
    };
    await store.addNotificationLog(skippedLog);
    return skippedLog;
  }

  const recentLogs = await store.listNotificationLogs(3);
  const recentRecipientIds = new Set<string>();
  for (const log of recentLogs) {
    if (log.status === 'sent') {
      log.recipientSpecialistIds.forEach((id) => recentRecipientIds.add(id));
    }
  }

  const specialists = await store.listSpecialists();
  const chosen = selectRandomEligibleSpecialists(specialists, recentRecipientIds);

  if (chosen.length === 0) {
    const log: NotificationLog = {
      id: `nlog_${crypto.randomUUID()}`,
      triggeredAt: new Date(nowMs).toISOString(),
      pendingCountAtTrigger: pendingTickets.length,
      thresholdUsed: threshold,
      recipientSpecialistIds: [],
      recipientEmailsMasked: [],
      status: 'skipped_no_candidates',
      detail: 'Không có chuyên viên đang hoạt động (active) hợp lệ để nhận thông báo.'
    };
    await store.addNotificationLog(log);
    return log;
  }

  const emailContent = buildPrivacySafeReminderEmail({
    pendingCount: pendingTickets.length,
    appUrl: getEnv().appUrl
  });

  const sendResult = await transport({
    toEmails: chosen.map((c) => c.workEmail),
    subject: emailContent.subject,
    text: emailContent.text,
    html: emailContent.html
  });

  const log: NotificationLog = {
    id: `nlog_${crypto.randomUUID()}`,
    triggeredAt: new Date(nowMs).toISOString(),
    pendingCountAtTrigger: pendingTickets.length,
    thresholdUsed: threshold,
    recipientSpecialistIds: chosen.map((c) => c.id),
    recipientEmailsMasked: chosen.map((c) => maskEmail(c.workEmail)),
    status: sendResult.ok
      ? 'sent'
      : sendResult.reason === 'no_transport'
      ? 'skipped_no_transport'
      : 'failed',
    detail: sendResult.ok
      ? `Đã gửi thông báo nhắc tiếp nhận phiếu tới ${chosen.length} chuyên viên.`
      : sendResult.detail
  };

  await store.addNotificationLog(log);
  return log;
}
