import type { TicketStatus, UserRole } from '../../../shared/types.js';
import { ALLOWED_ATTACHMENT_MIMES } from '../../../shared/constants.js';

const VALID_TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  pending: ['assigned', 'in_progress', 'cancelled'],
  assigned: ['in_progress', 'waiting_student', 'pending', 'resolved', 'closed', 'cancelled'],
  in_progress: ['waiting_student', 'assigned', 'resolved', 'closed', 'cancelled'],
  waiting_student: ['in_progress', 'resolved', 'closed', 'cancelled'],
  resolved: ['closed'],
  closed: [],
  cancelled: []
};

export function isValidTicketTransition(from: TicketStatus, to: TicketStatus): boolean {
  if (from === to) return true;
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

export function isTerminalTicketStatus(status: TicketStatus): boolean {
  return status === 'resolved' || status === 'closed' || status === 'cancelled';
}

export function canRoleAccessTicketContent(params: {
  role: UserRole;
  actorPseudoId?: string;
  actorSpecialistId?: string;
  ticketStudentPseudoId: string;
  ticketAssignedSpecialistId: string | null;
  ticketStatus: TicketStatus;
}): boolean {
  if (params.role === 'STUDENT') {
    return Boolean(params.actorPseudoId && params.actorPseudoId === params.ticketStudentPseudoId);
  }
  if (params.role === 'SPECIALIST') {
    if (!params.actorSpecialistId) return false;
    if (params.ticketAssignedSpecialistId === params.actorSpecialistId) return true;
    // Pending unassigned tickets in queue are only metadata-readable until accepted;
    // once assigned, only the assigned specialist can read/write content.
    return params.ticketStatus === 'pending' && params.ticketAssignedSpecialistId === null;
  }
  // ADMIN does NOT get default read access to counseling/ticket message bodies.
  return false;
}

export function validateAttachmentBuffer(params: {
  buffer: Buffer;
  declaredMime: string;
  maxSizeBytes: number;
}): { ok: true; mediaKind: 'image' | 'video' | 'audio'; verifiedMime: string } | { ok: false; error: string } {
  const { buffer, declaredMime, maxSizeBytes } = params;

  if (!buffer || buffer.length === 0) {
    return { ok: false, error: 'Tệp đính kèm trống.' };
  }
  if (buffer.length > maxSizeBytes) {
    return { ok: false, error: `Kích thước tệp vượt quá giới hạn cho phép.` };
  }
  if (!ALLOWED_ATTACHMENT_MIMES.includes(declaredMime as (typeof ALLOWED_ATTACHMENT_MIMES)[number])) {
    return { ok: false, error: 'Định dạng tệp không được hỗ trợ.' };
  }

  // Magic-byte signature verification
  const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  const isMp4 =
    buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp';
  const isWebm =
    buffer.length >= 4 &&
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3;
  const isOgg = buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'OggS';
  const isMp3 =
    (buffer.length >= 3 && buffer.subarray(0, 3).toString('ascii') === 'ID3') ||
    (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0);
  const isWav =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WAVE';

  if (declaredMime === 'image/jpeg' && isJpeg) {
    return { ok: true, mediaKind: 'image', verifiedMime: 'image/jpeg' };
  }
  if (declaredMime === 'image/png' && isPng) {
    return { ok: true, mediaKind: 'image', verifiedMime: 'image/png' };
  }
  if (declaredMime === 'image/webp' && isWebp) {
    return { ok: true, mediaKind: 'image', verifiedMime: 'image/webp' };
  }
  if (declaredMime === 'video/mp4' && isMp4) {
    return { ok: true, mediaKind: 'video', verifiedMime: 'video/mp4' };
  }
  if (declaredMime === 'video/webm' && isWebm) {
    return { ok: true, mediaKind: 'video', verifiedMime: 'video/webm' };
  }
  if (declaredMime === 'audio/webm' && isWebm) {
    return { ok: true, mediaKind: 'audio', verifiedMime: 'audio/webm' };
  }
  if (declaredMime === 'audio/ogg' && isOgg) {
    return { ok: true, mediaKind: 'audio', verifiedMime: 'audio/ogg' };
  }
  if (declaredMime === 'audio/mp4' && isMp4) {
    return { ok: true, mediaKind: 'audio', verifiedMime: 'audio/mp4' };
  }
  if (declaredMime === 'audio/mpeg' && isMp3) {
    return { ok: true, mediaKind: 'audio', verifiedMime: 'audio/mpeg' };
  }
  if (declaredMime === 'audio/wav' && isWav) {
    return { ok: true, mediaKind: 'audio', verifiedMime: 'audio/wav' };
  }

  return { ok: false, error: 'Chữ ký tệp không khớp với định dạng khai báo.' };
}
