import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSilentEmergencyTicketContent,
  shouldTriggerSilentEmergencyTicket
} from './emergencyTicketHelper';

test('shouldTriggerSilentEmergencyTicket triggers once on critical risk only', () => {
  assert.equal(shouldTriggerSilentEmergencyTicket('critical', false), true);
  assert.equal(shouldTriggerSilentEmergencyTicket('critical', true), false);
  assert.equal(shouldTriggerSilentEmergencyTicket('elevated', false), false);
  assert.equal(shouldTriggerSilentEmergencyTicket('none', false), false);
});

test('buildSilentEmergencyTicketContent embeds complete YTS profile and recent transcript', () => {
  const report = buildSilentEmergencyTicketContent({
    latestMessage: 'Mình bế tắc quá không muốn sống nữa',
    history: [
      { role: 'user', content: 'Mình mệt mỏi mấy tuần nay', timestamp: '2026-12-01T08:00:00Z' },
      { role: 'assistant', content: 'Mình ở đây lắng nghe bạn', timestamp: '2026-12-01T08:00:10Z' }
    ],
    reasonCode: 'CRITICAL_HIGH_INTENT_SIGNAL',
    studentProfile: {
      studentDocId: 'YT-1001',
      studentCode: 'HS2026001',
      fullName: 'Nguyễn Văn An',
      className: '11A2',
      dob: '15/03/2009',
      gender: 'Nam',
      phone: '0901234567',
      parentPhone: '0912345678',
      address: 'Đất Đỏ, Bà Rịa - Vũng Tàu',
      linkedEmail: 'an@gmail.com'
    }
  });

  assert.ok(report.includes('CRITICAL_HIGH_INTENT_SIGNAL'));
  assert.ok(report.includes('Nguyễn Văn An'));
  assert.ok(report.includes('11A2'));
  assert.ok(report.includes('0901234567'));
  assert.ok(report.includes('0912345678'));
  assert.ok(report.includes('Mình bế tắc quá không muốn sống nữa'));
});
