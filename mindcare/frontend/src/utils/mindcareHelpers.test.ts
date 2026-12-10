import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildContentFreeStudentInboxPayload,
  canSpecialistReceiveVoiceCall,
  classifyMediaFile,
  extractCloudinaryTargets,
  filterAuditLogs,
  normalizeAuditActorLabel,
  resolveVoiceCallStartRouting
} from './mindcareHelpers';
import { buildStudentTicketReplyEmailPayload } from '../services/emailDispatcher';
import type { AuditLog } from '@shared/types';

test('classifyMediaFile validates image, video, and voice audio clips while rejecting invalid files', () => {
  const img = classifyMediaFile('image/jpeg', 'photo.jpg');
  assert.equal(img.ok, true);
  if (img.ok) {
    assert.equal(img.mediaKind, 'image');
    assert.equal(img.resourceType, 'image');
  }

  const vid = classifyMediaFile('video/mp4', 'clip.mp4');
  assert.equal(vid.ok, true);
  if (vid.ok) {
    assert.equal(vid.mediaKind, 'video');
    assert.equal(vid.resourceType, 'video');
  }

  const audio = classifyMediaFile('audio/webm;codecs=opus', 'voice.webm');
  assert.equal(audio.ok, true);
  if (audio.ok) {
    assert.equal(audio.mediaKind, 'audio');
    assert.equal(audio.resourceType, 'video');
  }

  const bad = classifyMediaFile('application/pdf', 'secret.pdf');
  assert.equal(bad.ok, false);
});

test('extractCloudinaryTargets deduplicates publicIds across attachments and message metadata for mandatory purge', () => {
  const targets = extractCloudinaryTargets(
    [
      {
        publicId: 'yts_mindcare/ses_1/img1',
        resourceType: 'image',
        deleteToken: 'tok_a'
      }
    ],
    [
      {
        attachmentMeta: {
          id: 'att1',
          scopeType: 'session',
          scopeId: 'ses_1',
          fileName: 'img1.png',
          mimeType: 'image/png',
          sizeBytes: 1024,
          mediaKind: 'image',
          publicId: 'yts_mindcare/ses_1/img1',
          createdAt: '2026-01-01T00:00:00.000Z'
        }
      },
      {
        attachmentMeta: {
          id: 'att2',
          scopeType: 'session',
          scopeId: 'ses_1',
          fileName: 'voice.webm',
          mimeType: 'audio/webm',
          sizeBytes: 4096,
          mediaKind: 'audio',
          publicId: 'yts_mindcare/ses_1/voice2',
          resourceType: 'video',
          deleteToken: 'tok_v',
          createdAt: '2026-01-01T00:01:00.000Z'
        }
      }
    ]
  );

  assert.equal(targets.length, 2);
  assert.deepEqual(targets[0], {
    publicId: 'yts_mindcare/ses_1/img1',
    resourceType: 'image',
    deleteToken: 'tok_a'
  });
  assert.deepEqual(targets[1], {
    publicId: 'yts_mindcare/ses_1/voice2',
    resourceType: 'video',
    deleteToken: 'tok_v'
  });
});

test('voice call routing supports offline random specialist ringing and blocks only when no active specialist exists', () => {
  assert.equal(canSpecialistReceiveVoiceCall({ status: 'active', availability: 'online' }), true);
  assert.equal(canSpecialistReceiveVoiceCall({ status: 'active', availability: 'busy' }), false);
  assert.equal(canSpecialistReceiveVoiceCall({ status: 'locked', availability: 'online' }), false);

  const noSpecialists = resolveVoiceCallStartRouting(0, 0);
  assert.equal(noSpecialists.allowed, false);
  if (!noSpecialists.allowed) {
    assert.deepEqual(noSpecialists.suggestions, ['ai_chat', 'create_ticket']);
  }

  const offlineRandom = resolveVoiceCallStartRouting(0, 3);
  assert.equal(offlineRandom.allowed, true);
  if (offlineRandom.allowed) {
    assert.equal(offlineRandom.routingMode, 'offline_random_ring');
  }

  const online = resolveVoiceCallStartRouting(2, 3);
  assert.equal(online.allowed, true);
  if (online.allowed) {
    assert.equal(online.routingMode, 'online_direct');
  }
});

test('student reply notifications (email & inbox) never expose counseling message text', () => {
  const email = buildStudentTicketReplyEmailPayload({
    ticketCode: 'MC-TK-1024',
    eventLabel: 'Chuyên viên đã gửi phản hồi mới',
    ticketPortalUrl: 'https://ytesovts.netlify.app/mindcare/#/tickets?ticket=tk_1'
  });
  assert.ok(email.subject.includes('MC-TK-1024'));
  assert.ok(email.htmlBody.includes('MC-TK-1024'));
  assert.ok(!email.htmlBody.includes('SECRET_COUNSELING_BODY'));

  const inbox = buildContentFreeStudentInboxPayload({
    ticketCode: 'MC-TK-1024',
    eventLabel: 'Chuyên viên đã gửi phản hồi mới'
  });
  assert.ok(inbox.title.includes('MC-TK-1024'));
  assert.ok(inbox.content.includes('không hiển thị nội dung'));
});

test('filterAuditLogs filters accurately by specialist name, role, action, and search query', () => {
  const logs: AuditLog[] = [
    {
      id: '1',
      actorRole: 'SPECIALIST',
      actorId: 'spec_1',
      actorDisplay: 'Cô Nguyễn Thị A',
      action: 'SESSION_ACCEPTED',
      targetType: 'mc_counseling_sessions',
      targetId: 'ses_1',
      summary: 'Chuyên viên tiếp nhận phiên MC-11-1001',
      createdAt: '2026-10-10T10:00:00Z'
    },
    {
      id: '2',
      actorRole: 'ADMIN',
      actorId: 'admin@vts.edu.vn',
      actorDisplay: 'Quản trị viên YTS',
      action: 'TICKET_ASSIGNED',
      targetType: 'mc_support_tickets',
      targetId: 'tk_1',
      summary: 'Điều phối phiếu MC-TK-2002',
      createdAt: '2026-10-10T09:00:00Z'
    }
  ];

  const bySpec = filterAuditLogs(logs, {
    roleFilter: 'SPECIALIST',
    actorQuery: 'Nguyễn Thị A',
    actionFilter: 'ALL',
    search: ''
  });
  assert.equal(bySpec.length, 1);
  assert.equal(bySpec[0].id, '1');
  assert.equal(normalizeAuditActorLabel(bySpec[0]), 'Cô Nguyễn Thị A (Chuyên viên)');

  const byAction = filterAuditLogs(logs, {
    roleFilter: 'ALL',
    actorQuery: '',
    actionFilter: 'TICKET_ASSIGNED',
    search: '2002'
  });
  assert.equal(byAction.length, 1);
  assert.equal(byAction[0].id, '2');
});
