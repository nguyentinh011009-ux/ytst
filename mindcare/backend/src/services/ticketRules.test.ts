import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canRoleAccessTicketContent,
  isValidTicketTransition,
  validateAttachmentBuffer
} from './ticketRules.js';

test('ticket state machine allows valid transitions and blocks post-closed mutations', () => {
  assert.equal(isValidTicketTransition('pending', 'in_progress'), true);
  assert.equal(isValidTicketTransition('in_progress', 'waiting_student'), true);
  assert.equal(isValidTicketTransition('waiting_student', 'resolved'), true);
  assert.equal(isValidTicketTransition('closed', 'in_progress'), false);
  assert.equal(isValidTicketTransition('cancelled', 'pending'), false);
});

test('students cannot access other students tickets and admin cannot read message content by default', () => {
  assert.equal(
    canRoleAccessTicketContent({
      role: 'STUDENT',
      actorPseudoId: 'stu_a',
      ticketStudentPseudoId: 'stu_b',
      ticketAssignedSpecialistId: 'spec_1',
      ticketStatus: 'in_progress'
    }),
    false
  );

  assert.equal(
    canRoleAccessTicketContent({
      role: 'ADMIN',
      ticketStudentPseudoId: 'stu_a',
      ticketAssignedSpecialistId: 'spec_1',
      ticketStatus: 'in_progress'
    }),
    false
  );

  assert.equal(
    canRoleAccessTicketContent({
      role: 'SPECIALIST',
      actorSpecialistId: 'spec_2',
      ticketStudentPseudoId: 'stu_a',
      ticketAssignedSpecialistId: 'spec_1',
      ticketStatus: 'in_progress'
    }),
    false
  );

  assert.equal(
    canRoleAccessTicketContent({
      role: 'SPECIALIST',
      actorSpecialistId: 'spec_1',
      ticketStudentPseudoId: 'stu_a',
      ticketAssignedSpecialistId: 'spec_1',
      ticketStatus: 'in_progress'
    }),
    true
  );
});

test('validateAttachmentBuffer checks magic bytes and size limits', () => {
  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const resValid = validateAttachmentBuffer({
    buffer: validPng,
    declaredMime: 'image/png',
    maxSizeBytes: 1024 * 1024
  });
  assert.equal(resValid.ok, true);

  const spoofedPng = Buffer.from('<script>alert(1)</script>');
  const resSpoofed = validateAttachmentBuffer({
    buffer: spoofedPng,
    declaredMime: 'image/png',
    maxSizeBytes: 1024 * 1024
  });
  assert.equal(resSpoofed.ok, false);
});
