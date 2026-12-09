import { PSYCHOLOGY_PORTAL_FULL_NAME } from '@shared/constants';
import type { TicketPriority } from '@shared/types';

interface GasEmailProvider {
  id: string;
  name: string;
  sender: string;
  url: string;
  dailyLimit: number;
}

const GAS_PROVIDERS: GasEmailProvider[] = [
  {
    id: 'gas_noreply1',
    name: 'GAS Chính (Noreply1)',
    sender: 'noreply1.yte.thptvothisaubrvt@gmail.com',
    url: 'https://script.google.com/macros/s/AKfycbyYlJK7ifekJhkUkHVW_jKMY1nItkHUYABcsezIuiY1f2UyyhBY42uodWNlLW7Pm3wFgA/exec',
    dailyLimit: 95
  },
  {
    id: 'gas_yte',
    name: 'GAS Dự Phòng (Y Tế Gốc)',
    sender: 'yte.thptvothisaubrvt@gmail.com',
    url: 'https://script.google.com/macros/s/AKfycbwxC8WvkDMzkhTdW5tzQYIAHw-KNsFsFVUDjdKc_10AbENlUQQnhQeuuLHLpOFGTAM0/exec',
    dailyLimit: 95
  }
];

const QUOTA_STORAGE_KEY = 'vts_email_quota_tracker';

interface QuotaData {
  date: string;
  counts: Record<string, number>;
}

function getQuotaData(): QuotaData {
  const todayStr = new Date().toISOString().split('T')[0];
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(QUOTA_STORAGE_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw) as QuotaData;
      if (parsed?.date === todayStr && parsed.counts) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage parse issues
  }
  return { date: todayStr, counts: {} };
}

function incrementQuotaUsage(providerId: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const data = getQuotaData();
    data.counts[providerId] = (data.counts[providerId] || 0) + 1;
    localStorage.setItem(QUOTA_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota issues
  }
}

function isQuotaAvailable(provider: GasEmailProvider): boolean {
  const data = getQuotaData();
  return (data.counts[provider.id] || 0) < provider.dailyLimit;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildSpecialistAssignmentEmailPayload(params: {
  specialistName: string;
  ticketCode: string;
  topic: string;
  priority: TicketPriority;
  portalUrl: string;
}): { subject: string; htmlBody: string } {
  const priorityLabel =
    params.priority === 'urgent'
      ? 'KHẨN CẤP'
      : params.priority === 'priority'
        ? 'Ưu tiên'
        : 'Thông thường';

  const safeName = escapeHtml(params.specialistName);
  const safeCode = escapeHtml(params.ticketCode);
  const safeTopic = escapeHtml(params.topic);
  const safeUrl = escapeHtml(params.portalUrl);

  const subject = `[Tâm lý học đường · THPT Võ Thị Sáu] Điều phối phiếu ${params.ticketCode} (${priorityLabel})`;
  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 14px; color: #0f172a; background: #ffffff;">
      <p style="margin: 0 0 6px; font-size: 11px; font-weight: 700; color: #0062ff; text-transform: uppercase; letter-spacing: 0.08em;">
        ${escapeHtml(PSYCHOLOGY_PORTAL_FULL_NAME)}
      </p>
      <h2 style="margin: 0 0 14px; font-size: 20px; color: #0f172a;">
        Thông báo phân công xử lý phiếu hỗ trợ ${safeCode}
      </h2>
      <p style="line-height: 1.6; margin: 0 0 14px; font-size: 14px;">
        Xin chào <strong>${safeName}</strong>, Quản trị viên vừa điều phối cho bạn một phiếu hỗ trợ học sinh cần xử lý:
      </p>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px; margin-bottom: 18px; font-size: 14px;">
        <p style="margin: 0 0 6px;"><strong>Mã phiếu:</strong> ${safeCode}</p>
        <p style="margin: 0 0 6px;"><strong>Chủ đề:</strong> ${safeTopic}</p>
        <p style="margin: 0;"><strong>Mức độ ưu tiên:</strong> ${priorityLabel}</p>
      </div>
      <a href="${safeUrl}" style="display: inline-block; background: #0062ff; color: #ffffff; text-decoration: none; padding: 11px 20px; border-radius: 10px; font-weight: 700; font-size: 14px;">
        Mở Cổng Chuyên viên để xử lý phiếu
      </a>
      <p style="margin-top: 20px; font-size: 12px; color: #64748b; line-height: 1.5;">
        Lưu ý bảo mật: Email chỉ thông báo mã phiếu và chủ đề phân công, toàn bộ nội dung chia sẻ của học sinh được mã hóa riêng trong cổng chuyên viên.
      </p>
    </div>
  `.trim();

  return { subject, htmlBody };
}

export function buildStudentTicketReplyEmailPayload(params: {
  ticketCode: string;
  eventLabel: string;
  ticketPortalUrl: string;
}): { subject: string; htmlBody: string } {
  const safeCode = escapeHtml(params.ticketCode);
  const safeEvent = escapeHtml(params.eventLabel);
  const safeUrl = escapeHtml(params.ticketPortalUrl);

  const subject = `[Tâm lý học đường · THPT Võ Thị Sáu] Cập nhật mới cho phiếu ${params.ticketCode}`;
  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 14px; color: #0f172a; background: #ffffff;">
      <p style="margin: 0 0 6px; font-size: 11px; font-weight: 700; color: #0062ff; text-transform: uppercase; letter-spacing: 0.08em;">
        ${escapeHtml(PSYCHOLOGY_PORTAL_FULL_NAME)}
      </p>
      <h2 style="margin: 0 0 12px; font-size: 20px; color: #0f172a;">
        Phiếu hỗ trợ ${safeCode} có cập nhật mới
      </h2>
      <p style="line-height: 1.6; margin: 0 0 14px; font-size: 14px;">
        Chào bạn, phiếu hỗ trợ <strong>${safeCode}</strong> của bạn vừa ghi nhận hoạt động: <strong>${safeEvent}</strong>.
      </p>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px; margin-bottom: 18px; font-size: 13px; color: #334155;">
        Để đảm bảo quyền riêng tư tuyệt đối, email này chỉ thông báo trạng thái và hoàn toàn không chứa nội dung trao đổi.
      </div>
      <a href="${safeUrl}" style="display: inline-block; background: #0062ff; color: #ffffff; text-decoration: none; padding: 11px 20px; border-radius: 10px; font-weight: 700; font-size: 14px;">
        Mở mục Phiếu hỗ trợ để xem chi tiết
      </a>
    </div>
  `.trim();

  return { subject, htmlBody };
}

export async function dispatchEmailViaGasFailover(params: {
  toEmail: string;
  subject: string;
  htmlBody: string;
}): Promise<{ sent: boolean; providerName?: string; detail: string }> {
  const cleanEmail = params.toEmail.trim();
  if (!cleanEmail) {
    return { sent: false, detail: 'Chuyên viên chưa có email công việc hợp lệ.' };
  }

  for (const provider of GAS_PROVIDERS) {
    if (!isQuotaAvailable(provider)) {
      continue;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(provider.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          to_email: cleanEmail,
          subject: params.subject,
          html_body: params.htmlBody,
          provider_name: provider.id
        }),
        signal: controller.signal
      });
      clearTimeout(timer);

      if (!response.ok) {
        continue;
      }
      const data = (await response.json()) as { status?: string; message?: string };
      if (data?.status === 'success') {
        incrementQuotaUsage(provider.id);
        return {
          sent: true,
          providerName: provider.name,
          detail: `Đã gửi email thông báo tới ${cleanEmail} qua ${provider.name}.`
        };
      }
    } catch {
      clearTimeout(timer);
    }
  }

  return {
    sent: false,
    detail: `Đã phân công trên hệ thống nhưng chưa thể gửi email tự động tới ${cleanEmail} lúc này.`
  };
}
