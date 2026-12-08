import { SUPPORT_TOPICS } from '@shared/constants';
import type { AIChatResponse, IdentityMode, TicketPriority } from '@shared/types';

export type TriageRoute =
  | 'stay_ai'
  | 'specialist_confirm'
  | 'ticket_intake'
  | 'ticket_intake_fallback';

export interface TriageDecision {
  route: TriageRoute;
  urgent: boolean;
  suggestedTopic: string;
  suggestedPriority: TicketPriority;
  reasonMessage: string;
}

export type IntakeStep = 'topic' | 'priority' | 'details' | 'identityMode' | 'review';

export interface TicketDraft {
  topic: string;
  priority: TicketPriority;
  details: string;
  identityMode: IdentityMode;
}

export interface TicketIntakeState {
  active: boolean;
  step: IntakeStep;
  fallbackFromSpecialist: boolean;
  draft: TicketDraft;
  answersRecorded: Array<{
    step: Exclude<IntakeStep, 'review'>;
    question: string;
    answer: string;
    recordedAt: string;
  }>;
}

export function formatStudentPublicLabel(displayName: string, className?: string): string {
  const cleanName = displayName.trim() || 'Học sinh Y tế số';
  const cleanClass = (className || '').trim();
  return cleanClass ? `${cleanName} (${cleanClass})` : cleanName;
}

export function detectStudentHandoffIntent(message: string): {
  wantsSpecialist: boolean;
  wantsTicket: boolean;
} {
  const lower = message.toLowerCase();
  const wantsSpecialist = [
    'chuyên viên',
    'tư vấn 1-1',
    'tư vấn trực tiếp',
    'gặp cô',
    'gặp thầy',
    'người thật',
    'nói chuyện với người'
  ].some((kw) => lower.includes(kw));

  const wantsTicket = ['tạo phiếu', 'gửi phiếu', 'lập phiếu', 'phiếu hỗ trợ'].some((kw) =>
    lower.includes(kw)
  );

  return { wantsSpecialist, wantsTicket };
}

export function assessTriageAfterAiTurn(params: {
  aiResponse: AIChatResponse;
  userMessage: string;
  onlineSpecialistsCount: number;
}): TriageDecision {
  const { aiResponse, userMessage, onlineSpecialistsCount } = params;
  const studentIntent = detectStudentHandoffIntent(userMessage);
  const urgent = aiResponse.riskLevel === 'critical';
  const suggestedTopic =
    aiResponse.suggestedTopic && SUPPORT_TOPICS.includes(aiResponse.suggestedTopic)
      ? aiResponse.suggestedTopic
      : SUPPORT_TOPICS[0];
  const suggestedPriority: TicketPriority = urgent
    ? 'urgent'
    : aiResponse.suggestedPriority ||
      (aiResponse.riskLevel === 'elevated' ? 'priority' : 'normal');

  const needsSpecialist =
    urgent ||
    aiResponse.intent === 'escalate_specialist' ||
    aiResponse.shouldEscalate ||
    studentIntent.wantsSpecialist;

  if (needsSpecialist) {
    if (onlineSpecialistsCount > 0) {
      return {
        route: 'specialist_confirm',
        urgent,
        suggestedTopic,
        suggestedPriority,
        reasonMessage:
          'Hiện có chuyên viên tâm lý đang trực tuyến. Bạn vui lòng chọn chế độ danh tính (Ẩn danh hoặc Công khai) và đồng ý điều khoản trước khi vào phòng tư vấn 1-1.'
      };
    }
    return {
      route: 'ticket_intake_fallback',
      urgent,
      suggestedTopic,
      suggestedPriority,
      reasonMessage:
        'Hiện chưa có chuyên viên tâm lý trực tuyến để kết nối 1-1 ngay. Mình sẽ hỏi bạn vài câu ngắn theo từng bước để tự động lập Phiếu hỗ trợ gửi tới chuyên viên xử lý sớm nhất nhé.'
    };
  }

  if (
    aiResponse.intent === 'create_ticket' ||
    Boolean(aiResponse.intakeSuggested) ||
    studentIntent.wantsTicket
  ) {
    return {
      route: 'ticket_intake',
      urgent: false,
      suggestedTopic,
      suggestedPriority,
      reasonMessage:
        'Mình sẽ hỗ trợ bạn ghi nhận thông tin từng bước để lập Phiếu hỗ trợ gửi lên hệ thống nhé.'
    };
  }

  return {
    route: 'stay_ai',
    urgent: false,
    suggestedTopic,
    suggestedPriority,
    reasonMessage: ''
  };
}

export function getIntakeQuestion(step: Exclude<IntakeStep, 'review'>): string {
  switch (step) {
    case 'topic':
      return 'Bước 1/4 · Bạn đang cần hỗ trợ về chủ đề nào nhất? Bạn có thể chọn nhanh chủ đề bên dưới hoặc nhập chủ đề bạn muốn.';
    case 'priority':
      return 'Bước 2/4 · Mức độ ảnh hưởng hiện tại đối với bạn là Thông thường, Ưu tiên hay Khẩn cấp?';
    case 'details':
      return 'Bước 3/4 · Hãy chia sẻ ngắn gọn điều khiến bạn bận tâm nhất hoặc điều bạn muốn chuyên viên nắm trước (tối thiểu 5 ký tự).';
    case 'identityMode':
      return 'Bước 4/4 · Bạn muốn gửi phiếu theo chế độ Ẩn danh (che danh tính) hay Công khai (hiện Họ tên & Lớp để chuyên viên tiện hỗ trợ trực tiếp)?';
  }
}

export function createInitialIntakeState(params: {
  fallbackFromSpecialist?: boolean;
  suggestedTopic?: string;
  suggestedPriority?: TicketPriority;
  initialDetails?: string;
}): TicketIntakeState {
  const topic =
    params.suggestedTopic && params.suggestedTopic.trim().length >= 3
      ? params.suggestedTopic.trim()
      : SUPPORT_TOPICS[0];

  return {
    active: true,
    step: 'topic',
    fallbackFromSpecialist: Boolean(params.fallbackFromSpecialist),
    draft: {
      topic,
      priority: params.suggestedPriority || 'normal',
      details: (params.initialDetails || '').trim(),
      identityMode: 'anonymous'
    },
    answersRecorded: []
  };
}

function parseTopicAnswer(answer: string, fallbackTopic: string): string {
  const trimmed = answer.trim();
  const numMatch = trimmed.match(/^([1-6])$/);
  if (numMatch) {
    const idx = Number(numMatch[1]) - 1;
    return SUPPORT_TOPICS[idx] || fallbackTopic;
  }
  const exact = SUPPORT_TOPICS.find((t) => t.toLowerCase() === trimmed.toLowerCase());
  if (exact) return exact;
  if (trimmed.length >= 3) return trimmed.slice(0, 150);
  return fallbackTopic;
}

function parsePriorityAnswer(answer: string, fallbackPriority: TicketPriority): TicketPriority {
  const lower = answer.toLowerCase();
  if (lower.includes('khẩn') || lower.includes('gấp') || lower.includes('urgent')) {
    return 'urgent';
  }
  if (lower.includes('ưu tiên') || lower.includes('priority') || lower.includes('cao')) {
    return 'priority';
  }
  if (lower.includes('thông thường') || lower.includes('bình thường') || lower.includes('normal')) {
    return 'normal';
  }
  return fallbackPriority;
}

function parseIdentityAnswer(answer: string): IdentityMode {
  const lower = answer.toLowerCase();
  if (lower.includes('công khai') || lower.includes('hiện tên') || lower.includes('public')) {
    return 'public';
  }
  return 'anonymous';
}

export function advanceIntakeAnswer(
  state: TicketIntakeState,
  rawAnswer: string,
  nowIso = new Date().toISOString()
): {
  nextState: TicketIntakeState;
  error?: string;
  assistantReply: string;
} {
  const answer = rawAnswer.trim();
  if (!answer) {
    return {
      nextState: state,
      error: 'Bạn vui lòng nhập câu trả lời hoặc chọn một phương án bên dưới.',
      assistantReply: ''
    };
  }

  if (state.step === 'review') {
    return {
      nextState: state,
      assistantReply:
        'Dự thảo phiếu đã sẵn sàng bên dưới. Bạn có thể bấm trực tiếp vào từng mục để tự chỉnh sửa hoặc nhấn "Xác nhận gửi phiếu".'
    };
  }

  const currentQuestion = getIntakeQuestion(state.step);
  const nextDraft: TicketDraft = { ...state.draft };
  let nextStep: IntakeStep = 'review';

  if (state.step === 'topic') {
    nextDraft.topic = parseTopicAnswer(answer, state.draft.topic);
    nextStep = 'priority';
  } else if (state.step === 'priority') {
    nextDraft.priority = parsePriorityAnswer(answer, state.draft.priority);
    nextStep = 'details';
  } else if (state.step === 'details') {
    if (answer.length < 5) {
      return {
        nextState: state,
        error: 'Vui lòng mô tả ngắn ít nhất 5 ký tự để chuyên viên có thể hỗ trợ chính xác.',
        assistantReply: ''
      };
    }
    nextDraft.details = answer.slice(0, 2500);
    nextStep = 'identityMode';
  } else if (state.step === 'identityMode') {
    nextDraft.identityMode = parseIdentityAnswer(answer);
    nextStep = 'review';
  }

  const nextState: TicketIntakeState = {
    ...state,
    step: nextStep,
    draft: nextDraft,
    answersRecorded: [
      ...state.answersRecorded,
      {
        step: state.step,
        question: currentQuestion,
        answer,
        recordedAt: nowIso
      }
    ]
  };

  const ackPrefix = 'Đã ghi nhận thông tin vào phiếu.';
  const assistantReply =
    nextStep === 'review'
      ? `${ackPrefix} Mình đã tổng hợp xong dự thảo Phiếu hỗ trợ bên dưới. Bạn có thể bấm vào từng mục để tự chỉnh sửa nếu muốn, rồi nhấn "Xác nhận gửi phiếu" để hoàn tất nhé!`
      : `${ackPrefix}\n\n${getIntakeQuestion(nextStep)}`;

  return {
    nextState,
    assistantReply
  };
}

export function updateIntakeDraftField<K extends keyof TicketDraft>(
  state: TicketIntakeState,
  field: K,
  value: TicketDraft[K]
): TicketIntakeState {
  return {
    ...state,
    draft: {
      ...state.draft,
      [field]: value
    }
  };
}

export function buildFormattedTicketMessage(state: TicketIntakeState): string {
  const details = state.draft.details.trim();
  const modeLabel =
    state.draft.identityMode === 'public' ? 'Công khai (Họ tên & Lớp)' : 'Ẩn danh';
  return [
    details,
    '',
    '--- Thông tin AI ghi nhận hỗ trợ ---',
    `• Hình thức gửi: ${modeLabel}`,
    state.fallbackFromSpecialist
      ? '• Nguồn: Điều phối tự động khi chưa có chuyên viên trực tuyến 1-1'
      : '• Nguồn: Hỗ trợ lập phiếu từng bước cùng AI'
  ].join('\n');
}
