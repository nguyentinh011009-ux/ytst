import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestStore } from '../storage/dataStore.js';
import {
  buildScopeKey,
  executeNineStepPurge,
  readDecryptedAttachmentBytes,
  readDecryptedMessages,
  storeEncryptedAttachment,
  storeEncryptedMessage
} from './purgeService.js';

test('9-step purge deletes messages, attachments, and session key while keeping metadata', async () => {
  const store = createTestStore();
  const ticketId = 'tk_test_1';
  await store.saveTicket({
    id: ticketId,
    ticketCode: 'MC-100001',
    studentPseudoId: 'stu_abc',
    topic: 'Áp lực học tập',
    priority: 'normal',
    status: 'in_progress',
    assignedSpecialistId: 'spec_preview_1',
    assignedSpecialistName: 'Cô An',
    isLocked: false,
    purgeStatus: 'active_encrypted',
    createdAt: '2026-11-30T08:00:00.000Z',
    updatedAt: '2026-11-30T08:00:00.000Z',
    acceptedAt: '2026-11-30T08:05:00.000Z',
    closedAt: null,
    purgedAt: null,
    deletedMessagesCount: 0,
    deletedAttachmentsCount: 0
  });

  const att = await storeEncryptedAttachment({
    store,
    scopeType: 'ticket',
    scopeId: ticketId,
    fileName: 'note.png',
    mimeType: 'image/png',
    mediaKind: 'image',
    rawBytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  });

  await storeEncryptedMessage({
    store,
    scopeType: 'ticket',
    scopeId: ticketId,
    senderRole: 'STUDENT',
    senderLabel: 'Học sinh',
    plaintext: 'Em cần trao đổi thêm về lịch ôn thi.',
    attachmentId: att.id
  });

  const beforeMessages = await readDecryptedMessages(store, 'ticket', ticketId);
  assert.equal(beforeMessages.length, 1);
  assert.equal(beforeMessages[0].content, 'Em cần trao đổi thêm về lịch ôn thi.');

  const result = await executeNineStepPurge({
    store,
    scopeType: 'ticket',
    scopeId: ticketId,
    actorRole: 'SPECIALIST',
    actorId: 'spec_preview_1',
    finalTicketStatus: 'resolved'
  });

  assert.equal(result.deletedMessagesCount, 1);
  assert.equal(result.deletedAttachmentsCount, 1);

  const afterMessages = await readDecryptedMessages(store, 'ticket', ticketId);
  assert.equal(afterMessages.length, 0);

  const afterAttachment = await readDecryptedAttachmentBytes(store, att.id);
  assert.equal(afterAttachment, null);

  const afterKey = await store.getSessionKey(buildScopeKey('ticket', ticketId));
  assert.equal(afterKey, null);

  const ticketMeta = await store.getTicket(ticketId);
  assert.equal(ticketMeta?.status, 'resolved');
  assert.equal(ticketMeta?.isLocked, true);
  assert.equal(ticketMeta?.purgeStatus, 'purged');
  assert.equal(ticketMeta?.deletedMessagesCount, 1);
  assert.equal(ticketMeta?.deletedAttachmentsCount, 1);
});
