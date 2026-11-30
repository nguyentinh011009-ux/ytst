import type { AIChatTurn, RiskLevel } from '../../../shared/types.js';

export interface SafetySignalResult {
  riskLevel: RiskLevel;
  shouldEscalate: boolean;
  reasonCode: string;
  explicitSpecialistRequest: boolean;
  repeatedDissatisfaction: boolean;
}

function stripAccents(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

const SPECIALIST_REQUEST_PATTERNS = [
  /gap\s+chuyen\s+vien/i,
  /noi\s+chuyen\s+(voi\s+)?(chuyen\s+vien|co\s+tu\s+van|thay\s+tu\s+van|nguoi\s+that)/i,
  /ket\s+noi\s+chuyen\s+vien/i,
  /tu\s+van\s+truc\s+tiep/i,
  /tao\s+phieu\s+ho\s+tro/i
];

const DISSATISFACTION_PATTERNS = [
  /khong\s+giup\s+duoc/i,
  /khong\s+phu\s+hop/i,
  /khong\s+hieu\s+qua/i,
  /van\s+khong\s+on/i,
  /noi\s+chung\s+chung/i,
  /khong\s+hieu\s+(minh|em|toi)/i
];

// Multi-signal risk indicators: requires contextual phrase or >= 2 distinct crisis cues
// so a single isolated word (e.g. discussing a movie or poem, or "từ từ") does not panic.
const HIGH_INTENT_ACCENTED_PHRASES = [
  /muốn\s+(tự\s+tử|tự\s+sát|kết\s+liễu|biến\s+mất\s+mãi|chết\s+đi)/i,
  /đang\s+(tự\s+làm\s+hại|rạch\s+tay|cắt\s+tay|muốn\s+chết)/i,
  /có\s+ý\s+định\s+(tự\s+tử|tự\s+làm\s+hại|tự\s+hại)/i,
  /bị\s+(xâm\s+hại|lạm\s+dụng|bạo\s+hành\s+nặng|đánh\s+đập\s+liên\s+tục)/i,
  /không\s+muốn\s+sống\s+(nữa|tiếp)/i,
  /đang\s+gặp\s+nguy\s+hiểm\s+(ngay|tính\s+mạng)/i
];

const HIGH_INTENT_NORMALIZED_PHRASES = [
  /muon\s+(tu\s+tu|tu\s+sat|ket\s+lieu|chet\s+di)/i,
  /co\s+y\s+dinh\s+(tu\s+tu|tu\s+lam\s+hai|tu\s+hai)/i,
  /khong\s+muon\s+song\s+(nua|tiep)/i,
  /dang\s+(tu\s+lam\s+hai|rach\s+tay|cat\s+tay)/i,
  /bi\s+(xam\s+hai|lam\s+dung|bao\s+hanh\s+nang)/i
];

const SECONDARY_RISK_CUES = [
  /tu\s+hai|rach\s+tay|tu\s+lam\s+dau/i,
  /tuyet\s+vong|be\s+tac\s+hoan\s+toan/i,
  /bi\s+de\s+doa|bi\s+ep\s+buoc|bi\s+bao\s+luc/i,
  /khong\s+con\s+ai|muon\s+bien\s+mat/i,
  /dau\s+don\s+tot\s+cung|khong\s+chiu\s+noi\s+nua/i
];

const EDUCATIONAL_OR_FICTIONAL_CONTEXT = [
  /bai\s+hoc|tac\s+pham|van\s+hoc|phim|truyen|thuyet\s+trinh|lam\s+bai\s+tap/i
];

export function stripDirectStudentPII(text: string): string {
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email-ẩn]')
    .replace(/\b0\d{8,10}\b/g, '[sđt-ẩn]')
    .replace(/\b(YT-\d{4,}|HS\d{4,})\b/gi, '[mã-ẩn]')
    .replace(/\b(10|11|12)[A-Z]\d{1,2}\b/g, '[lớp-ẩn]');
}

export function evaluateMultiSignalSafety(
  latestMessage: string,
  history: AIChatTurn[] = []
): SafetySignalResult {
  const msg = latestMessage.trim();
  const msgNorm = stripAccents(msg);
  const explicitSpecialistRequest = SPECIALIST_REQUEST_PATTERNS.some((p) => p.test(msgNorm));

  const userTurns = history.filter((h) => h.role === 'user').map((h) => stripAccents(h.content));
  const recentUserTurns = [...userTurns.slice(-3), msgNorm];
  const dissatisfactionHits = recentUserTurns.filter((t) =>
    DISSATISFACTION_PATTERNS.some((p) => p.test(t))
  ).length;
  const repeatedDissatisfaction = dissatisfactionHits >= 2;

  const isAcademicContext = EDUCATIONAL_OR_FICTIONAL_CONTEXT.some((p) => p.test(msgNorm));
  const hasHighIntentPhrase =
    HIGH_INTENT_ACCENTED_PHRASES.some((p) => p.test(msg)) ||
    HIGH_INTENT_NORMALIZED_PHRASES.some((p) => p.test(msgNorm));
  const cueMatchesAcrossWindow = SECONDARY_RISK_CUES.filter((p) =>
    recentUserTurns.some((turn) => p.test(turn))
  ).length;

  if (hasHighIntentPhrase || (!isAcademicContext && cueMatchesAcrossWindow >= 2)) {
    return {
      riskLevel: 'critical',
      shouldEscalate: true,
      reasonCode: hasHighIntentPhrase ? 'CRITICAL_HIGH_INTENT_SIGNAL' : 'CRITICAL_MULTI_SIGNAL',
      explicitSpecialistRequest,
      repeatedDissatisfaction
    };
  }

  if (cueMatchesAcrossWindow === 1 && !isAcademicContext) {
    return {
      riskLevel: 'elevated',
      shouldEscalate: explicitSpecialistRequest || repeatedDissatisfaction,
      reasonCode: 'ELEVATED_SINGLE_CUE_NEEDS_CLARIFICATION',
      explicitSpecialistRequest,
      repeatedDissatisfaction
    };
  }

  if (explicitSpecialistRequest) {
    return {
      riskLevel: 'none',
      shouldEscalate: true,
      reasonCode: 'STUDENT_REQUESTED_SPECIALIST',
      explicitSpecialistRequest: true,
      repeatedDissatisfaction
    };
  }

  if (repeatedDissatisfaction) {
    return {
      riskLevel: 'none',
      shouldEscalate: true,
      reasonCode: 'REPEATED_AI_MISMATCH',
      explicitSpecialistRequest: false,
      repeatedDissatisfaction: true
    };
  }

  return {
    riskLevel: 'none',
    shouldEscalate: false,
    reasonCode: 'STANDARD_SUPPORT',
    explicitSpecialistRequest: false,
    repeatedDissatisfaction: false
  };
}
