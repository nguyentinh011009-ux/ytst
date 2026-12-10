import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeVoiceCallQueueInfo,
  evaluateCallTimeoutAndRotation,
  isVoiceCallTargetedToSpecialist,
  pickRandomSpecialistTarget
} from './voiceCallDispatch';
import type { Specialist } from '@shared/types';

function makeSpecialist(
  id: string,
  availability: Specialist['availability'] = 'offline',
  status: Specialist['status'] = 'active'
): Specialist {
  return {
    id,
    uid: `uid_${id}`,
    fullName: `Chuyên viên ${id}`,
    workEmail: `${id}@vts.edu.vn`,
    title: 'Tư vấn viên',
    specialty: 'Tâm lý học đường',
    role: 'SPECIALIST',
    status,
    availability,
    canHandleTickets: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    createdBy: 'admin',
    updatedAt: '2026-01-01T00:00:00.000Z'
  };
}

test('pickRandomSpecialistTarget prefers untried online specialists then untried offline active specialists', () => {
  const specs = [
    makeSpecialist('s1', 'offline'),
    makeSpecialist('s2', 'online'),
    makeSpecialist('s3', 'offline'),
    makeSpecialist('s4', 'online', 'locked')
  ];

  // Prefers online s2 first
  const first = pickRandomSpecialistTarget(specs, [], () => 0);
  assert.equal(first?.id, 's2');

  // After s2 was attempted, picks untried offline active specialist (s1 or s3)
  const second = pickRandomSpecialistTarget(specs, ['s2'], () => 0.9);
  assert.equal(second?.id, 's3');

  // After all active specialists tried, picks someone other than last tried (s3)
  const recycled = pickRandomSpecialistTarget(specs, ['s2', 's1', 's3'], () => 0);
  assert.ok(recycled && recycled.id !== 's3');
});

test('evaluateCallTimeoutAndRotation rotates at 60s and expires as missed at 180s', () => {
  const createdMs = Date.parse('2026-12-01T08:00:00.000Z');
  const baseCall = {
    status: 'ringing' as const,
    createdAt: new Date(createdMs).toISOString(),
    currentOfferStartedAt: new Date(createdMs).toISOString(),
    targetSpecialistId: 's1'
  };

  const at30s = evaluateCallTimeoutAndRotation(baseCall, createdMs + 30_000);
  assert.equal(at30s.action, 'none');
  assert.equal(at30s.remainingOfferSeconds, 30);
  assert.equal(at30s.remainingTotalSeconds, 150);

  const at61s = evaluateCallTimeoutAndRotation(baseCall, createdMs + 61_000);
  assert.equal(at61s.action, 'rotate_specialist');

  const afterRotateAt125s = evaluateCallTimeoutAndRotation(
    {
      ...baseCall,
      targetSpecialistId: 's2',
      currentOfferStartedAt: new Date(createdMs + 61_000).toISOString()
    },
    createdMs + 125_000
  );
  assert.equal(afterRotateAt125s.action, 'rotate_specialist');

  const at180s = evaluateCallTimeoutAndRotation(baseCall, createdMs + 180_000);
  assert.equal(at180s.action, 'expire_missed');
  assert.equal(at180s.remainingTotalSeconds, 0);
});

test('computeVoiceCallQueueInfo orders urgent calls ahead and computes wait minutes', () => {
  const calls = [
    { id: 'c1', createdAt: '2026-12-01T08:00:00Z', priority: 'normal' as const, status: 'ringing' as const },
    { id: 'c2', createdAt: '2026-12-01T08:01:00Z', priority: 'urgent' as const, status: 'ringing' as const },
    { id: 'c3', createdAt: '2026-12-01T08:02:00Z', priority: 'priority' as const, status: 'ringing' as const }
  ];

  const qUrgent = computeVoiceCallQueueInfo(calls[1], calls, 1);
  assert.equal(qUrgent.queuePosition, 1);
  assert.equal(qUrgent.aheadCount, 0);

  const qNormal = computeVoiceCallQueueInfo(calls[0], calls, 1);
  assert.equal(qNormal.queuePosition, 3);
  assert.equal(qNormal.aheadCount, 2);
  assert.equal(qNormal.estimatedWaitMinutes, 8);
});

test('isVoiceCallTargetedToSpecialist allows ringing targeted specialist even when offline', () => {
  const offlineSpec = makeSpecialist('s1', 'offline');
  const otherSpec = makeSpecialist('s2', 'online');

  assert.equal(
    isVoiceCallTargetedToSpecialist({ status: 'ringing', targetSpecialistId: 's1' }, offlineSpec),
    true
  );
  assert.equal(
    isVoiceCallTargetedToSpecialist({ status: 'ringing', targetSpecialistId: 's1' }, otherSpec),
    false
  );
  assert.equal(
    isVoiceCallTargetedToSpecialist({ status: 'ringing', targetSpecialistId: null }, otherSpec),
    true
  );
});
