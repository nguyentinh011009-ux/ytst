import type {
  AuditLog,
  SessionAttachmentMeta,
  SessionMessage,
  Specialist,
  UserRole
} from '@shared/types';

export interface CloudinaryDestroyTarget {
  publicId: string;
  resourceType: 'image' | 'video' | 'raw';
  deleteToken?: string;
}

export interface AuditLogFilterOptions {
  roleFilter: 'ALL' | UserRole;
  actorQuery: string;
  actionFilter: string;
  search: string;
}

const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'audio/x-m4a'
]);

export function classifyMediaFile(
  mimeType: string,
  fileName = ''
): { ok: true; mediaKind: 'image' | 'video' | 'audio'; resourceType: 'image' | 'video' | 'raw'; maxBytes: number } | { ok: false; error: string } {
  const cleanMime = (mimeType || '').split(';')[0].trim().toLowerCase();
  const lowerName = fileName.toLowerCase();

  if (IMAGE_MIMES.has(cleanMime)) {
    return { ok: true, mediaKind: 'image', resourceType: 'image', maxBytes: 10 * 1024 * 1024 };
  }
  if (AUDIO_MIMES.has(cleanMime)) {
    return { ok: true, mediaKind: 'audio', resourceType: 'video', maxBytes: 15 * 1024 * 1024 };
  }
  if (VIDEO_MIMES.has(cleanMime)) {
    return { ok: true, mediaKind: 'video', resourceType: 'video', maxBytes: 25 * 1024 * 1024 };
  }

  if (/\.(jpg|jpeg|png|webp)$/.test(lowerName)) {
    return { ok: true, mediaKind: 'image', resourceType: 'image', maxBytes: 10 * 1024 * 1024 };
  }
  if (/\.(ogg|mp3|wav|m4a)$/.test(lowerName)) {
    return { ok: true, mediaKind: 'audio', resourceType: 'video', maxBytes: 15 * 1024 * 1024 };
  }
  if (/\.(mp4|webm|mov)$/.test(lowerName)) {
    return { ok: true, mediaKind: 'video', resourceType: 'video', maxBytes: 25 * 1024 * 1024 };
  }

  return {
    ok: false,
    error: 'Chỉ hỗ trợ ảnh (JPG/PNG/WebP), video (MP4/WebM/MOV) hoặc đoạn âm thanh thoại.'
  };
}

export function extractCloudinaryTargets(
  attachments: Array<Partial<SessionAttachmentMeta>>,
  messages: Array<Partial<SessionMessage>> = []
): CloudinaryDestroyTarget[] {
  const map = new Map<string, CloudinaryDestroyTarget>();

  const collect = (meta?: Partial<SessionAttachmentMeta>) => {
    if (!meta?.publicId) return;
    const resourceType: 'image' | 'video' | 'raw' =
      meta.resourceType === 'raw' || meta.resourceType === 'video' || meta.resourceType === 'image'
        ? meta.resourceType
        : meta.mediaKind === 'image'
          ? 'image'
          : 'video';
    const existing = map.get(meta.publicId);
    map.set(meta.publicId, {
      publicId: meta.publicId,
      resourceType,
      deleteToken: meta.deleteToken || existing?.deleteToken
    });
  };

  attachments.forEach(collect);
  messages.forEach((m) => collect(m.attachmentMeta));
  return Array.from(map.values());
}

export function canSpecialistReceiveVoiceCall(
  specialist: Pick<Specialist, 'status' | 'availability'> | null | undefined
): boolean {
  if (!specialist) return false;
  return specialist.status === 'active' && specialist.availability === 'online';
}

export function resolveVoiceCallStartRouting(
  onlineSpecialistsCount: number,
  totalActiveSpecialistsCount: number = onlineSpecialistsCount
):
  | { allowed: true; status: 'ringing'; routingMode: 'online_direct' | 'offline_random_ring' }
  | { allowed: false; reason: 'no_specialist_available'; title: string; suggestions: Array<'ai_chat' | 'create_ticket'> } {
  if (onlineSpecialistsCount > 0) {
    return { allowed: true, status: 'ringing', routingMode: 'online_direct' };
  }
  if (totalActiveSpecialistsCount > 0) {
    return { allowed: true, status: 'ringing', routingMode: 'offline_random_ring' };
  }
  return {
    allowed: false,
    reason: 'no_specialist_available',
    title: 'Hiện chưa có chuyên viên tâm lý nào khả dụng trong hệ thống.',
    suggestions: ['ai_chat', 'create_ticket']
  };
}

export function buildContentFreeStudentInboxPayload(params: {
  ticketCode: string;
  eventLabel: string;
}): { title: string; content: string } {
  return {
    title: `[Tâm lý học đường] Phiếu ${params.ticketCode} có cập nhật mới`,
    content: `Phiếu hỗ trợ ${params.ticketCode} của bạn vừa ghi nhận: ${params.eventLabel}. Để bảo mật quyền riêng tư, thông báo này không hiển thị nội dung trao đổi. Vui lòng mở mục Phiếu hỗ trợ tại Chuyên trang Tâm lý học đường để xem.`
  };
}

export function normalizeAuditActorLabel(log: Pick<AuditLog, 'actorRole' | 'actorDisplay' | 'actorId'>): string {
  const roleLabel =
    log.actorRole === 'SPECIALIST'
      ? 'Chuyên viên'
      : log.actorRole === 'ADMIN'
        ? 'Quản trị viên'
        : 'Học sinh';
  const name = (log.actorDisplay || '').trim();
  if (name) return `${name} (${roleLabel})`;
  return `${roleLabel} · ${log.actorId}`;
}

export function filterAuditLogs(logs: AuditLog[], filters: AuditLogFilterOptions): AuditLog[] {
  const actorNeedle = filters.actorQuery.trim().toLowerCase();
  const actionNeedle = filters.actionFilter.trim().toUpperCase();
  const textNeedle = filters.search.trim().toLowerCase();

  return logs.filter((log) => {
    if (filters.roleFilter !== 'ALL' && log.actorRole !== filters.roleFilter) {
      return false;
    }
    if (actionNeedle && actionNeedle !== 'ALL' && log.action.toUpperCase() !== actionNeedle) {
      return false;
    }
    if (actorNeedle) {
      const actorText = `${log.actorDisplay || ''} ${log.actorId}`.toLowerCase();
      if (!actorText.includes(actorNeedle)) return false;
    }
    if (textNeedle) {
      const fullText = `${log.action} ${log.summary} ${log.actorDisplay || ''} ${log.actorId} ${log.targetId}`.toLowerCase();
      if (!fullText.includes(textNeedle)) return false;
    }
    return true;
  });
}
