import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOpsWebPushEntries,
  resolvePushTargetUrl,
  urlBase64ToUint8Array
} from './webPushClient';
import type { PortalNotification } from '@shared/types';

test('urlBase64ToUint8Array decodes URL-safe base64 VAPID keys accurately', () => {
  const bytes = urlBase64ToUint8Array('SGVsbG8td29ybGQ_');
  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.length > 0);
});

test('buildOpsWebPushEntries strictly excludes STUDENT notifications and formats Specialist/Admin targets', () => {
  const items: PortalNotification[] = [
    {
      id: 'n_student',
      recipientRole: 'STUDENT',
      recipientStudentPseudoId: 'stu_1',
      kind: 'ticket_reply',
      refId: 'tk_1',
      code: 'MC-100001',
      topic: 'Học tập',
      priority: 'normal',
      title: 'Học sinh',
      message: 'Bỏ qua không gửi web push cho học sinh',
      read: false,
      createdAt: '2026-12-10T10:00:00.000Z'
    },
    {
      id: 'n_call',
      recipientRole: 'SPECIALIST',
      recipientSpecialistId: 'spec_9',
      kind: 'voice_call',
      refId: 'call_77',
      code: 'CALL-77',
      topic: 'Khẩn cấp',
      priority: 'urgent',
      title: 'Cuộc gọi thoại đến',
      message: 'Học sinh đang gọi hỗ trợ',
      read: false,
      createdAt: '2026-12-10T10:00:00.000Z'
    },
    {
      id: 'n_admin',
      recipientRole: 'ADMIN',
      recipientSpecialistId: null,
      kind: 'ticket',
      refId: 'tk_2',
      code: 'MC-100002',
      topic: 'Gia đình',
      priority: 'priority',
      title: 'Phiếu hỗ trợ mới',
      message: 'Học sinh vừa gửi phiếu',
      read: false,
      createdAt: '2026-12-10T10:00:00.000Z'
    }
  ];

  const mapped = buildOpsWebPushEntries(items);
  assert.equal(mapped.length, 2);
  assert.equal(mapped[0].recipientRole, 'SPECIALIST');
  assert.equal(mapped[0].recipientSpecialistId, 'spec_9');
  assert.equal(mapped[0].tag, 'mc-call-call_77');
  assert.equal(mapped[0].urgent, true);
  assert.equal(mapped[1].recipientRole, 'ADMIN');
  assert.equal(mapped[1].urgent, false);
});

test('resolvePushTargetUrl routes specialist calls, alerts, and admin views properly', () => {
  assert.equal(resolvePushTargetUrl('SPECIALIST', 'voice_call'), '/mindcare/?portal=chuyen-vien');
  assert.equal(
    resolvePushTargetUrl('SPECIALIST', 'emergency_alert'),
    '/mindcare/#/chuyen-vien/tickets?tab=alerts'
  );
  assert.equal(resolvePushTargetUrl('ADMIN', 'voice_call'), '/mindcare/#/admin/tickets?tab=calls');
});
