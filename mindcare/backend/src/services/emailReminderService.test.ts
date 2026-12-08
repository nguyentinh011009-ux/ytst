import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestStore } from '../storage/dataStore.js';
import {
  buildPrivacySafeReminderEmail,
  buildSpecialistAssignmentEmail,
  checkAndTriggerPendingTicketReminder,
  selectRandomEligibleSpecialists
} from './emailReminderService.js';
import type { Specialist, SupportTicket } from '../../../shared/types.js';

function makeTicket(id: string, status: SupportTicket['status']): SupportTicket {
  const now = new Date().toISOString();
  return {
    id,
    ticketCode: `MC-${id}`,
    studentPseudoId: 'stu_secret_123',
    topic: 'Áp lực học tập',
    priority: 'normal',
    status,
    assignedSpecialistId: null,
    assignedSpecialistName: null,
    isLocked: false,
    purgeStatus: 'active_encrypted',
    createdAt: now,
    updatedAt: now,
    acceptedAt: null,
    closedAt: null,
    purgedAt: null,
    deletedMessagesCount: 0,
    deletedAttachmentsCount: 0
  };
}

test('does not trigger below pending threshold and ignores non-pending tickets', async () => {
  const store = createTestStore();
  // 4 pending + 3 assigned/resolved = should NOT trigger threshold 5
  for (let i = 1; i <= 4; i++) {
    await store.saveTicket(makeTicket(`p${i}`, 'pending'));
  }
  await store.saveTicket(makeTicket('a1', 'assigned'));
  await store.saveTicket(makeTicket('r1', 'resolved'));
  await store.saveTicket(makeTicket('c1', 'cancelled'));

  let called = false;
  const res = await checkAndTriggerPendingTicketReminder(store, async () => {
    called = true;
    return { ok: true };
  });

  assert.equal(res, null);
  assert.equal(called, false);
});

test('selects at most 2 active specialists and excludes locked/disabled accounts', () => {
  const specs: Specialist[] = [
    {
      id: 's1',
      uid: 'u1',
      fullName: 'Active 1',
      workEmail: 'a1@vts.edu.vn',
      title: 'CV',
      specialty: 'TL',
      role: 'SPECIALIST',
      status: 'active',
      availability: 'online',
      canHandleTickets: true,
      createdAt: '',
      createdBy: '',
      updatedAt: ''
    },
    {
      id: 's2',
      uid: 'u2',
      fullName: 'Locked 2',
      workEmail: 'locked@vts.edu.vn',
      title: 'CV',
      specialty: 'TL',
      role: 'SPECIALIST',
      status: 'locked',
      availability: 'offline',
      canHandleTickets: true,
      createdAt: '',
      createdBy: '',
      updatedAt: ''
    },
    {
      id: 's3',
      uid: 'u3',
      fullName: 'Active 3',
      workEmail: 'a3@vts.edu.vn',
      title: 'CV',
      specialty: 'TL',
      role: 'SPECIALIST',
      status: 'active',
      availability: 'offline',
      canHandleTickets: true,
      createdAt: '',
      createdBy: '',
      updatedAt: ''
    },
    {
      id: 's4',
      uid: 'u4',
      fullName: 'Active 4',
      workEmail: 'a4@vts.edu.vn',
      title: 'CV',
      specialty: 'TL',
      role: 'SPECIALIST',
      status: 'active',
      availability: 'offline',
      canHandleTickets: true,
      createdAt: '',
      createdBy: '',
      updatedAt: ''
    }
  ];

  const picked = selectRandomEligibleSpecialists(specs, new Set(['s1']));
  assert.equal(picked.length, 2);
  assert.equal(picked.some((p) => p.status !== 'active'), false);
  assert.equal(picked.some((p) => p.id === 's1'), false);
});

test('triggers once at threshold 5 and deduplicates repeated calls on same wave', async () => {
  const store = createTestStore();
  for (let i = 1; i <= 5; i++) {
    await store.saveTicket(makeTicket(`p${i}`, 'pending'));
  }

  let sendCount = 0;
  const transport = async () => {
    sendCount += 1;
    return { ok: true as const };
  };

  const first = await checkAndTriggerPendingTicketReminder(store, transport, 1_000_000);
  assert.equal(first?.status, 'sent');
  assert.equal(sendCount, 1);

  const second = await checkAndTriggerPendingTicketReminder(store, transport, 1_005_000);
  assert.equal(second?.status, 'skipped_cooldown');
  assert.equal(sendCount, 1);
});

test('email reminder body never contains student PII or counseling content', () => {
  const mail = buildPrivacySafeReminderEmail({
    pendingCount: 5,
    appUrl: 'https://example.com/mindcare'
  });

  assert.equal(mail.text.includes('stu_'), false);
  assert.equal(mail.text.includes('tên học sinh'), false);
  assert.equal(mail.html.includes('/chuyen-vien/tickets'), true);
  assert.equal(mail.text.includes('5'), true);

  const assignMail = buildSpecialistAssignmentEmail({
    specialistName: 'Cô Lan',
    ticketCode: 'MC-888',
    topic: 'Áp lực học tập',
    priority: 'priority',
    appUrl: 'https://example.com/mindcare'
  });
  assert.equal(assignMail.subject.includes('MC-888'), true);
  assert.equal(assignMail.html.includes('/chuyen-vien/tickets'), true);
});
