import assert from 'node:assert/strict';
import test from 'node:test';
import type { AIChatResponse } from '@shared/types';
import {
  advanceIntakeAnswer,
  assessTriageAfterAiTurn,
  buildFormattedTicketMessage,
  buildSpecialistContextNote,
  createInitialIntakeState,
  detectStudentHandoffIntent,
  formatStudentPublicLabel,
  parseAiTriageDirective,
  stripEncryptedPlaceholder,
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

test('parseAiTriageDirective strips worker footer and parses explicit ESCALATE_SPECIALIST tag', () => {
  const parsed = parseAiTriageDirective(
    'Mình hiểu bạn đang rất mệt mỏi, mình sẽ kết nối bạn với chuyên viên ngay nhé.\n[TRIAGE:ESCALATE_SPECIALIST|TOPIC=Cảm xúc lo âu / căng thẳng kéo dài|PRIORITY=priority]\n*(Phản hồi bởi Google Gemini - Model: gemini-3.5-flash)*'
  );

  assert.equal(parsed.explicitTagFound, true);
  assert.equal(parsed.action, 'escalate_specialist');
  assert.equal(parsed.suggestedTopic, 'Cảm xúc lo âu / căng thẳng kéo dài');
  assert.equal(parsed.suggestedPriority, 'priority');
  assert.doesNotMatch(parsed.cleanReply, /TRIAGE:/);
  assert.doesNotMatch(parsed.cleanReply, /Phản hồi bởi Google Gemini/);
});

test('parseAiTriageDirective catches semantic specialist handoff even when AI omits tag (screenshot regression)', () => {
  const parsed = parseAiTriageDirective(
    'Chào bạn, hệ thống đang hoàn tất những bước chuyển tiếp cuối cùng để thông báo tới chuyên viên tư vấn đang trực. Bạn vui lòng đợi trong giây lát và giữ nguyên màn hình để vào phòng trò chuyện 1-1 nhé.\n\n*(Phản hồi bởi Google Gemini - Model: gemini-3.5-flash)*'
  );

  assert.equal(parsed.action, 'escalate_specialist');
  assert.doesNotMatch(parsed.cleanReply, /Phản hồi bởi Google Gemini/);
});

test('detectStudentHandoffIntent detects follow-up confirmation questions after prior specialist discussion', () => {
  const history = [
    { role: 'user' as const, content: 'Mình muốn gặp chuyên viên tư vấn' },
    {
      role: 'assistant' as const,
      content: 'Mình sẽ chuyển tiếp bạn tới chuyên viên để vào phòng trò chuyện 1-1 nhé.'
    }
  ];

  const followUp = detectStudentHandoffIntent('Đã kết nối thành công chưa?', history);
  assert.equal(followUp.wantsSpecialist, true);

  const unrelated = detectStudentHandoffIntent('Đã kết nối thành công chưa?', []);
  assert.equal(unrelated.wantsSpecialist, false);
});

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

  state = updateIntakeDraftField(state, 'priority', 'urgent');
  assert.equal(state.draft.priority, 'urgent');

  const messageBody = buildFormattedTicketMessage(state);
  assert.match(messageBody, /mất ngủ nhiều ngày/i);
  assert.match(messageBody, /Công khai/);
});

test('formatStudentPublicLabel and stripEncryptedPlaceholder never expose U2FsdGVkX1 ciphertext', () => {
  const cipher = 'U2FsdGVkX1+pIfkTaO3Q2szab1uiapvRzHj1CKtQ253XYhPegUXzgtCzEj6pd3nI';
  assert.equal(stripEncryptedPlaceholder(cipher), '');
  assert.equal(formatStudentPublicLabel(cipher, cipher), 'Học sinh THPT Võ Thị Sáu');
  assert.equal(formatStudentPublicLabel('Nguyễn Minh Anh', '11A2'), 'Nguyễn Minh Anh (11A2)');
  assert.equal(formatStudentPublicLabel('Nguyễn Minh Anh'), 'Nguyễn Minh Anh');
});

test('buildSpecialistContextNote summarizes recent student messages without duplicating latest', () => {
  const note = buildSpecialistContextNote(
    [
      { role: 'assistant', content: 'Xin chào' },
      { role: 'user', content: 'Em bị mất ngủ cả tuần' },
      { role: 'user', content: 'Em muốn nói chuyện với cô' }
    ],
    'Em muốn nói chuyện với cô'
  );
  assert.equal(note, 'Em bị mất ngủ cả tuần\nEm muốn nói chuyện với cô');
});
