import assert from 'node:assert/strict';
import test from 'node:test';
import type { AIChatResponse } from '@shared/types';
import {
  advanceIntakeAnswer,
  assessTriageAfterAiTurn,
  buildFormattedTicketMessage,
  createInitialIntakeState,
  formatStudentPublicLabel,
  updateIntakeDraftField
} from './aiSupportFlow';

function makeAiResponse(partial: Partial<AIChatResponse> = {}): AIChatResponse {
  return {
    reply: 'Mình đang lắng nghe bạn.',
    intent: 'support',
    riskLevel: 'none',
    shouldEscalate: false,
    reasonCode: 'STANDARD_SUPPORT',
    suggestedArticles: [],
    escalationOptions: [],
    ...partial
  };
}

test('assessTriageAfterAiTurn routes to specialist_confirm when escalation suggested and specialist online', () => {
  const decision = assessTriageAfterAiTurn({
    aiResponse: makeAiResponse({
      intent: 'escalate_specialist',
      shouldEscalate: true,
      suggestedTopic: 'Mối quan hệ bạn bè / lớp học',
      suggestedPriority: 'priority'
    }),
    userMessage: 'Mình bị cô lập ở lớp',
    onlineSpecialistsCount: 2
  });

  assert.equal(decision.route, 'specialist_confirm');
  assert.equal(decision.suggestedPriority, 'priority');
  assert.equal(decision.suggestedTopic, 'Mối quan hệ bạn bè / lớp học');
});

test('assessTriageAfterAiTurn falls back to step-by-step ticket intake when no specialist is online', () => {
  const decision = assessTriageAfterAiTurn({
    aiResponse: makeAiResponse({
      intent: 'escalate_specialist',
      shouldEscalate: true
    }),
    userMessage: 'Mình muốn gặp chuyên viên',
    onlineSpecialistsCount: 0
  });

  assert.equal(decision.route, 'ticket_intake_fallback');
});

test('sequential AI intake walks topic -> priority -> details -> identityMode -> editable review', () => {
  let state = createInitialIntakeState({ fallbackFromSpecialist: true });
  assert.equal(state.step, 'topic');

  const r1 = advanceIntakeAnswer(state, 'Áp lực học tập & thi cử');
  state = r1.nextState;
  assert.equal(state.step, 'priority');
  assert.equal(state.draft.topic, 'Áp lực học tập & thi cử');

  const r2 = advanceIntakeAnswer(state, 'Ưu tiên');
  state = r2.nextState;
  assert.equal(state.step, 'details');
  assert.equal(state.draft.priority, 'priority');

  const r3Invalid = advanceIntakeAnswer(state, 'ngắn');
  assert.ok(r3Invalid.error);
  assert.equal(r3Invalid.nextState.step, 'details');

  const r3 = advanceIntakeAnswer(state, 'Em bị mất ngủ nhiều ngày trước kỳ thi học kỳ.');
  state = r3.nextState;
  assert.equal(state.step, 'identityMode');

  const r4 = advanceIntakeAnswer(state, 'Công khai');
  state = r4.nextState;
  assert.equal(state.step, 'review');
  assert.equal(state.draft.identityMode, 'public');
  assert.equal(state.answersRecorded.length, 4);

  // Student clicks to manually edit draft field on review
  state = updateIntakeDraftField(state, 'priority', 'urgent');
  assert.equal(state.draft.priority, 'urgent');

  const messageBody = buildFormattedTicketMessage(state);
  assert.match(messageBody, /mất ngủ nhiều ngày/i);
  assert.match(messageBody, /Công khai/);
});

test('formatStudentPublicLabel appends className cleanly when available', () => {
  assert.equal(formatStudentPublicLabel('Nguyễn Minh Anh', '11A2'), 'Nguyễn Minh Anh (11A2)');
  assert.equal(formatStudentPublicLabel('Nguyễn Minh Anh'), 'Nguyễn Minh Anh');
});
