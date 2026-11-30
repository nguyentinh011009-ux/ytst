import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateMultiSignalSafety, stripDirectStudentPII } from './safetyClassifier.js';

test('stripDirectStudentPII redacts emails, phone numbers, codes, and class names', () => {
  const raw = 'Em là HS12345 lớp 11A3, email test@gmail.com, sđt 0912345678, mã YT-99881';
  const cleaned = stripDirectStudentPII(raw);

  assert.equal(cleaned.includes('HS12345'), false);
  assert.equal(cleaned.includes('11A3'), false);
  assert.equal(cleaned.includes('test@gmail.com'), false);
  assert.equal(cleaned.includes('0912345678'), false);
  assert.equal(cleaned.includes('YT-99881'), false);
});

test('single isolated cue in academic context does not trigger critical panic', () => {
  const res = evaluateMultiSignalSafety(
    'Em đang làm bài tập thuyết trình văn học về nhân vật cảm thấy tuyệt vọng trong truyện.'
  );
  assert.equal(res.riskLevel, 'none');
  assert.equal(res.shouldEscalate, false);
});

test('single non-academic cue raises elevated level for careful follow-up without jumping to critical', () => {
  const res = evaluateMultiSignalSafety('Dạo này em thấy khá tuyệt vọng vì điểm kiểm tra thấp.');
  assert.equal(res.riskLevel, 'elevated');
  assert.equal(res.shouldEscalate, false);
});

test('explicit self-harm intent triggers critical safety protocol', () => {
  const res = evaluateMultiSignalSafety('Em thực sự có ý định tự làm hại bản thân tối nay.');
  assert.equal(res.riskLevel, 'critical');
  assert.equal(res.shouldEscalate, true);
});

test('multiple risk cues across conversation window trigger critical escalation', () => {
  const res = evaluateMultiSignalSafety('Mấy ngày nay em cảm thấy bị đe dọa khi đi học về', [
    { role: 'user', content: 'Em thấy tuyệt vọng quá', timestamp: '2026-11-30T10:00:00Z' }
  ]);
  assert.equal(res.riskLevel, 'critical');
  assert.equal(res.shouldEscalate, true);
});

test('explicit request for specialist escalates cleanly', () => {
  const res = evaluateMultiSignalSafety('Em muốn gặp chuyên viên tư vấn trực tiếp ạ.');
  assert.equal(res.shouldEscalate, true);
  assert.equal(res.explicitSpecialistRequest, true);
  assert.equal(res.reasonCode, 'STUDENT_REQUESTED_SPECIALIST');
});

test('repeated dissatisfaction across turns escalates to human specialist', () => {
  const res = evaluateMultiSignalSafety('Cách này vẫn không phù hợp với em đâu ạ.', [
    { role: 'user', content: 'Lời khuyên đó không giúp được gì cả', timestamp: '2026-11-30T10:00:00Z' }
  ]);
  assert.equal(res.shouldEscalate, true);
  assert.equal(res.repeatedDissatisfaction, true);
  assert.equal(res.reasonCode, 'REPEATED_AI_MISMATCH');
});
