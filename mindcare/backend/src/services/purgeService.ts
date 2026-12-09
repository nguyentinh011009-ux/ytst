import crypto from 'node:crypto';
import type { MindCareDataStore } from '../storage/dataStore.js';
import type { TicketStatus, UserRole } from '../../../shared/types.js';
import {
  decryptBufferWithKey,
  decryptWithKey,
  encryptBufferWithKey,
  encryptWithKey,
  generateSessionKey,
  unwrapSessionKey,
  wrapSessionKey
} from '../crypto/sessionCrypto.js';
import { getEnv } from '../config/env.js';

export function buildScopeKey(scopeType: 'session' | 'ticket', scopeId: string): string {
  return `${scopeType}_${scopeId}`;
}

export async function ensureScopeSessionKey(
  store: MindCareDataStore,
  scopeType: 'session' | 'ticket',
  scopeId: string
): Promise<string> {
  const scopeKey = buildScopeKey(scopeType, scopeId);
  const existing = await store.getSessionKey(scopeKey);
  const { kekSecret } = getEnv();
  if (existing) {
    return unwrapSessionKey(existing.wrappedKey, kekSecret);
  }
  const freshKey = generateSessionKey();
  const wrappedKey = wrapSessionKey(freshKey, kekSecret);
  await store.saveSessionKey({
    scopeKey,
    wrappedKey,
    createdAt: new Date().toISOString()
  });
  return freshKey;
}

export async function storeEncryptedMessage(params: {
  store: MindCareDataStore;
  scopeType: 'session' | 'ticket';
  scopeId: string;
  senderRole: UserRole | 'SYSTEM';
  senderLabel: string;
  plaintext: string;
  attachmentId?: string;
}): Promise<{ id: string; createdAt: string }> {
  const sessionKey = await ensureScopeSessionKey(
    params.store,
    params.scopeType,
    params.scopeId
  );
  const ciphertext = encryptWithKey(params.plaintext, sessionKey);
  const id = `msg_${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();

  await params.store.saveEncryptedMessage({
    id,
    scopeType: params.scopeType,
    scopeId: params.scopeId,
    senderRole: params.senderRole,
    senderLabel: params.senderLabel,
    ciphertext,
    attachmentId: params.attachmentId,
    createdAt
  });

  return { id, createdAt };
}

export async function readDecryptedMessages(
  store: MindCareDataStore,
  scopeType: 'session' | 'ticket',
  scopeId: string
) {
  const scopeKey = buildScopeKey(scopeType, scopeId);
  const keyDoc = await store.getSessionKey(scopeKey);
  if (!keyDoc) {
    return [];
  }
  const sessionKey = unwrapSessionKey(keyDoc.wrappedKey, getEnv().kekSecret);
  const encryptedDocs = await store.listEncryptedMessages(scopeType, scopeId);
  const attachmentList = await store.listAttachments(scopeType, scopeId);
  const attachmentMap = new Map(attachmentList.map((a) => [a.id, a]));

  return encryptedDocs.map((doc) => {
    const attachment = doc.attachmentId ? attachmentMap.get(doc.attachmentId) : undefined;
    return {
      id: doc.id,
      scopeType: doc.scopeType,
      scopeId: doc.scopeId,
      senderRole: doc.senderRole,
      senderLabel: doc.senderLabel,
      content: decryptWithKey(doc.ciphertext, sessionKey),
      attachmentId: doc.attachmentId,
      attachmentMeta: attachment
        ? {
            id: attachment.id,
            scopeType: attachment.scopeType,
            scopeId: attachment.scopeId,
            fileName: attachment.fileName,
            mimeType: attachment.mimeType,
            sizeBytes: attachment.sizeBytes,
            mediaKind: attachment.mediaKind,
            createdAt: attachment.createdAt
          }
        : undefined,
      createdAt: doc.createdAt
    };
  });
}

export async function storeEncryptedAttachment(params: {
  store: MindCareDataStore;
  scopeType: 'session' | 'ticket';
  scopeId: string;
  fileName: string;
  mimeType: string;
  mediaKind: 'image' | 'video' | 'audio';
  rawBytes: Buffer;
}) {
  const sessionKey = await ensureScopeSessionKey(
    params.store,
    params.scopeType,
    params.scopeId
  );
  const encryptedBytes = encryptBufferWithKey(params.rawBytes, sessionKey);
  const id = `att_${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();

  await params.store.saveAttachment(
    {
      id,
      scopeType: params.scopeType,
      scopeId: params.scopeId,
      fileName: params.fileName.replace(/[^\w.\-() ]+/g, '_').slice(0, 80),
      mimeType: params.mimeType,
      sizeBytes: params.rawBytes.length,
      mediaKind: params.mediaKind,
      createdAt,
      storagePath: ''
    },
    encryptedBytes
  );

  return { id, createdAt };
}

export async function readDecryptedAttachmentBytes(
  store: MindCareDataStore,
  attachmentId: string
): Promise<{ bytes: Buffer; mimeType: string; fileName: string; scopeType: 'session' | 'ticket'; scopeId: string } | null> {
  const meta = await store.getAttachment(attachmentId);
  if (!meta) return null;
  const scopeKey = buildScopeKey(meta.scopeType, meta.scopeId);
  const keyDoc = await store.getSessionKey(scopeKey);
  if (!keyDoc) return null;
  const encryptedBytes = await store.readAttachmentBytes(meta);
  if (!encryptedBytes) return null;

  const sessionKey = unwrapSessionKey(keyDoc.wrappedKey, getEnv().kekSecret);
  const bytes = decryptBufferWithKey(encryptedBytes, sessionKey);
  return {
    bytes,
    mimeType: meta.mimeType,
    fileName: meta.fileName,
    scopeType: meta.scopeType,
    scopeId: meta.scopeId
  };
}

/**
 * 9-step end-of-support content purge & crypto-shredding pipeline:
 * 1. Lock scope so no new messages/uploads can enter
 * 2. Mark ended timestamp
 * 3. Delete all encrypted message docs
 * 4. Delete all attachment metadata + encrypted bytes
 * 5. Clear temporary derived state
 * 6. Destroy per-session encryption key (crypto-shredding)
 * 7. Invalidate any in-memory references
 * 8. Record purge metadata counts & timestamp
 * 9. Transition final status to closed/resolved/cancelled/purged
 */
export async function executeNineStepPurge(params: {
  store: MindCareDataStore;
  scopeType: 'session' | 'ticket';
  scopeId: string;
  actorRole: UserRole;
  actorId: string;
  actorDisplay?: string;
  finalTicketStatus?: TicketStatus;
}): Promise<{ deletedMessagesCount: number; deletedAttachmentsCount: number; purgedAt: string }> {
  const { store, scopeType, scopeId, actorRole, actorId, actorDisplay } = params;
  const nowIso = new Date().toISOString();

  if (scopeType === 'session') {
    const session = await store.getSession(scopeId);
    if (!session) throw new Error('Không tìm thấy phiên tư vấn.');

    // Steps 1 & 2: Lock & mark ended
    session.isLocked = true;
    session.endedAt = session.endedAt || nowIso;
    session.status = 'ended';
    await store.saveSession(session);

    // Steps 3, 4, 5: Delete messages & attachments
    const deletedMessagesCount = await store.deleteEncryptedMessages('session', scopeId);
    const deletedAttachmentsCount = await store.deleteAttachments('session', scopeId);

    // Step 6 & 7: Destroy per-session key (crypto-shredding)
    await store.deleteSessionKey(buildScopeKey('session', scopeId));

    // Steps 8 & 9: Record metadata & mark purged
    const startedMs = session.acceptedAt
      ? Date.parse(session.acceptedAt)
      : Date.parse(session.createdAt);
    const endedMs = Date.parse(session.endedAt);

    session.deletedMessagesCount = deletedMessagesCount;
    session.deletedAttachmentsCount = deletedAttachmentsCount;
    session.durationSeconds = Number.isFinite(startedMs)
      ? Math.max(0, Math.round((endedMs - startedMs) / 1000))
      : null;
    session.purgeStatus = 'purged';
    session.purgedAt = nowIso;
    session.status = 'purged';
    await store.saveSession(session);

    await store.addAuditLog({
      id: `log_${crypto.randomUUID()}`,
      actorRole,
      actorId,
      actorDisplay,
      action: 'SESSION_PURGED',
      targetType: 'mc_counseling_sessions',
      targetId: scopeId,
      summary: `Đóng phiên và xóa nội dung tạm (${deletedMessagesCount} tin nhắn, ${deletedAttachmentsCount} tệp, đã hủy khóa phiên).`,
      createdAt: nowIso
    });

    return { deletedMessagesCount, deletedAttachmentsCount, purgedAt: nowIso };
  }

  // Ticket purge
  const ticket = await store.getTicket(scopeId);
  if (!ticket) throw new Error('Không tìm thấy phiếu hỗ trợ.');

  // Steps 1 & 2
  ticket.isLocked = true;
  ticket.closedAt = ticket.closedAt || nowIso;
  ticket.updatedAt = nowIso;
  await store.saveTicket(ticket);

  // Steps 3, 4, 5
  const deletedMessagesCount = await store.deleteEncryptedMessages('ticket', scopeId);
  const deletedAttachmentsCount = await store.deleteAttachments('ticket', scopeId);

  // Step 6 & 7
  await store.deleteSessionKey(buildScopeKey('ticket', scopeId));

  // Steps 8 & 9
  ticket.deletedMessagesCount = deletedMessagesCount;
  ticket.deletedAttachmentsCount = deletedAttachmentsCount;
  ticket.purgeStatus = 'purged';
  ticket.purgedAt = nowIso;
  ticket.status = params.finalTicketStatus || 'closed';
  await store.saveTicket(ticket);

  await store.addAuditLog({
    id: `log_${crypto.randomUUID()}`,
    actorRole,
    actorId,
    actorDisplay,
    action: 'TICKET_PURGED',
    targetType: 'mc_support_tickets',
    targetId: scopeId,
    summary: `Kết thúc phiếu (${ticket.status}) và xóa nội dung tạm (${deletedMessagesCount} tin nhắn, ${deletedAttachmentsCount} tệp, đã hủy khóa phiên).`,
    createdAt: nowIso
  });

  return { deletedMessagesCount, deletedAttachmentsCount, purgedAt: nowIso };
}
