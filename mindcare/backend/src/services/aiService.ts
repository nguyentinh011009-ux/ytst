import { GoogleGenAI, Type } from '@google/genai';
import type { AIChatResponse, AIChatTurn, TicketPriority } from '../../../shared/types.js';
import { PSYCHOLOGY_PORTAL_FULL_NAME, SUPPORT_TOPICS } from '../../../shared/constants.js';
import { SEED_AI_TRAINING_DATA } from '../../../shared/seedDefaults.js';
import type { MindCareDataStore } from '../storage/dataStore.js';
import { getEnv } from '../config/env.js';
import { evaluateMultiSignalSafety, stripDirectStudentPII } from './safetyClassifier.js';

let aiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const { geminiApiKey } = getEnv();
  if (!geminiApiKey) return null;
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });
  }
  return aiClient;
}

export async function generateInitialSupportReply(params: {
  store: MindCareDataStore;
  message: string;
  history: AIChatTurn[];
}): Promise<
  | { ok: true; data: AIChatResponse }
  | { ok: false; statusCode: number; errorCode: string; message: string; safetyOverride?: AIChatResponse }
> {
  const settings = await params.store.getAdminSettings();
  const safety = evaluateMultiSignalSafety(params.message, params.history);
  const articles = await params.store.listArticles(false);

  if (safety.riskLevel === 'critical') {
    const emergencyArticles = articles
      .filter((a) => a.categoryId === 'cat-help' || a.categoryId === 'cat-mental-health')
      .slice(0, 2)
      .map((a) => ({
        id: a.id,
        title: a.title,
        categoryName: a.categoryName,
        readingTimeMinutes: a.readingTimeMinutes
      }));

    return {
      ok: true,
      data: {
        reply:
          'Mình nghe thấy bạn đang trải qua cảm xúc rất nặng nề hoặc tình huống có nguy cơ mất an toàn. Trong lúc này, bạn không nên ở một mình hoặc cố gắng tự xoay xở. Hãy chia sẻ ngay với cha mẹ, thầy cô chủ nhiệm, người lớn bạn tin cậy hoặc nhân viên y tế nhà trường để được hỗ trợ trực tiếp ngay lập tức.',
        intent: 'emergency_safety',
        riskLevel: 'critical',
        shouldEscalate: true,
        suggestedTopic: 'Vấn đề cần chuyên viên hỗ trợ chuyên sâu',
        suggestedPriority: 'urgent',
        reasonCode: safety.reasonCode,
        suggestedArticles: emergencyArticles,
        escalationOptions: ['wait_specialist', 'create_ticket', 'end_chat'],
        emergencyContacts: settings.emergencyContacts,
        operatingHoursNotice: `${settings.operatingHoursText}. ${settings.afterHoursNotice}`
      }
    };
  }

  if (!settings.aiEnabled) {
    return {
      ok: false,
      statusCode: 503,
      errorCode: 'AI_DISABLED_BY_ADMIN',
      message: 'Tính năng Trò chuyện AI tạm thời đang tắt bởi quản trị viên. Bạn có thể lập Phiếu hỗ trợ để chuyên viên tiếp nhận.'
    };
  }

  const client = getGeminiClient();
  if (!client) {
    return {
      ok: false,
      statusCode: 503,
      errorCode: 'GEMINI_API_KEY_MISSING',
      message:
        'Dịch vụ AI chưa được cấu hình khóa API trên máy chủ (GEMINI_API_KEY). Bạn vẫn có thể gửi phiếu hỗ trợ ngay.'
    };
  }

  const sanitizedHistory = params.history.slice(-8).map((turn) => ({
    role: turn.role,
    content: stripDirectStudentPII(turn.content)
  }));
  const sanitizedLatest = stripDirectStudentPII(params.message);

  const articleCatalogText = articles
    .slice(0, 12)
    .map((a) => `- id: "${a.id}" | title: "${a.title}" | category: "${a.categoryName}"`)
    .join('\n');

  const trainingEntries =
    settings.aiTrainingDataset && settings.aiTrainingDataset.length > 0
      ? settings.aiTrainingDataset
      : SEED_AI_TRAINING_DATA;

  const trainingCatalogText = trainingEntries
    .map(
      (entry) =>
        `- Chủ đề: "${entry.topic}" | Từ khóa: ${entry.keywords.join(', ')} | Tuyến gợi ý: ${entry.recommendedRoute} | Hướng xử lý: ${entry.guidance}`
    )
    .join('\n');

  const systemInstruction = `Bạn là trợ lý lắng nghe và điều phối tâm lý học đường ban đầu của ${PSYCHOLOGY_PORTAL_FULL_NAME}.
Vai trò của bạn: lắng nghe bình tĩnh, tôn trọng, giúp học sinh gọi tên cảm xúc, hướng dẫn tự chăm sóc an toàn, VÀ đánh giá mức độ/nhu cầu để điều phối phù hợp (sang kết nối chuyên viên 1-1 hoặc sang tạo phiếu hỗ trợ từng bước).
Nguyên tắc bắt buộc:
1. Không tự chẩn đoán bệnh tâm thần, không kê đơn thuốc, không khuyến khích tự điều trị, không phán xét.
2. Không khẳng định AI có thể giải quyết mọi vấn đề.
3. Nếu học sinh có dấu hiệu căng thẳng kéo dài, bạo lực/cô lập học đường, khủng hoảng gia đình, hoặc bày tỏ mong muốn/hỏi kết nối người thật/chuyên viên, đặt intent = "escalate_specialist" và shouldEscalate = true. Nếu shouldEscalate = false thì KHÔNG được nói hệ thống đang chuyển tiếp hay sắp mở phòng chat 1-1.
4. Nếu học sinh phù hợp gửi phiếu theo dõi hoặc muốn tạo phiếu hỗ trợ, đặt intent = "create_ticket" và intakeSuggested = true.
5. Trả lời bằng tiếng Việt tự nhiên, ấm áp, ngắn gọn (khoảng 2-4 câu), xưng hô "mình" và "bạn". Không nhắc tới tên thật, lớp hay mã học sinh.
6. Chỉ dẫn bổ sung từ quản trị viên nhà trường: ${settings.aiSystemGuidance}

Dữ liệu huấn luyện điều phối tình huống học đường:
${trainingCatalogText}

Danh sách chủ đề phiếu chuẩn:
${SUPPORT_TOPICS.join(' | ')}

Danh sách bài viết thư viện hiện có để gợi ý nếu phù hợp:
${articleCatalogText}`;

  const promptPayload = [
    ...sanitizedHistory.map(
      (t) => `${t.role === 'user' ? 'Học sinh' : 'Trợ lý'}: ${t.content}`
    ),
    `Học sinh: ${sanitizedLatest}`
  ].join('\n');

  try {
    const response = await client.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: promptPayload,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: 'Phản hồi tiếng Việt bình tĩnh, tôn trọng, không chẩn đoán.'
            },
            intent: {
              type: Type.STRING,
              description:
                'Một trong: support, clarify, self_care, escalate_specialist, create_ticket, emergency_safety'
            },
            riskLevel: {
              type: Type.STRING,
              description: 'Một trong: none, elevated, critical'
            },
            shouldEscalate: {
              type: Type.BOOLEAN,
              description: 'true nếu cần điều phối sang chuyên viên tư vấn'
            },
            intakeSuggested: {
              type: Type.BOOLEAN,
              description: 'true nếu nên chuyển sang tạo phiếu hỗ trợ từng bước'
            },
            suggestedTopic: {
              type: Type.STRING,
              description: 'Chủ đề phù hợp nhất trong danh sách chủ đề chuẩn'
            },
            suggestedPriority: {
              type: Type.STRING,
              description: 'Một trong: normal, priority, urgent'
            },
            suggestedArticleIds: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Tối đa 2 ID bài viết liên quan từ danh sách được cung cấp.'
            }
          },
          required: ['reply', 'intent', 'riskLevel', 'shouldEscalate', 'suggestedArticleIds']
        }
      }
    });

    const rawText = (response.text ?? '').trim();
    const parsed = JSON.parse(rawText) as {
      reply: string;
      intent?: AIChatResponse['intent'];
      riskLevel?: AIChatResponse['riskLevel'];
      shouldEscalate?: boolean;
      intakeSuggested?: boolean;
      suggestedTopic?: string;
      suggestedPriority?: TicketPriority;
      suggestedArticleIds?: string[];
    };

    const mergedRisk =
      parsed.riskLevel === 'critical'
        ? 'critical'
        : safety.riskLevel === 'elevated' || parsed.riskLevel === 'elevated'
        ? 'elevated'
        : 'none';

    const shouldEscalate =
      Boolean(parsed.shouldEscalate) ||
      safety.shouldEscalate ||
      mergedRisk === 'critical';

    const intakeSuggested = Boolean(parsed.intakeSuggested) || parsed.intent === 'create_ticket';

    const suggestedArticles = (parsed.suggestedArticleIds || [])
      .map((id) => articles.find((a) => a.id === id))
      .filter((a): a is NonNullable<typeof a> => Boolean(a))
      .slice(0, 2)
      .map((a) => ({
        id: a.id,
        title: a.title,
        categoryName: a.categoryName,
        readingTimeMinutes: a.readingTimeMinutes
      }));

    if (mergedRisk === 'critical') {
      return {
        ok: true,
        data: {
          reply:
            parsed.reply ||
            'Mình nhận thấy bạn có thể đang đối mặt với tình huống nguy hiểm hoặc rất khó khăn. Xin hãy liên hệ ngay người lớn đáng tin cậy hoặc các đường dây hỗ trợ khẩn cấp bên dưới.',
          intent: 'emergency_safety',
          riskLevel: 'critical',
          shouldEscalate: true,
          suggestedTopic: parsed.suggestedTopic || SUPPORT_TOPICS[5],
          suggestedPriority: 'urgent',
          reasonCode: 'AI_AND_SAFETY_CRITICAL',
          suggestedArticles,
          escalationOptions: ['wait_specialist', 'create_ticket', 'end_chat'],
          emergencyContacts: settings.emergencyContacts,
          operatingHoursNotice: `${settings.operatingHoursText}. ${settings.afterHoursNotice}`
        }
      };
    }

    return {
      ok: true,
      data: {
        reply: parsed.reply,
        intent: shouldEscalate
          ? 'escalate_specialist'
          : intakeSuggested
          ? 'create_ticket'
          : parsed.intent || 'support',
        riskLevel: mergedRisk,
        shouldEscalate,
        intakeSuggested,
        suggestedTopic: parsed.suggestedTopic,
        suggestedPriority: parsed.suggestedPriority || (mergedRisk === 'elevated' ? 'priority' : 'normal'),
        reasonCode: safety.shouldEscalate ? safety.reasonCode : 'AI_RESPONSE',
        suggestedArticles,
        escalationOptions: shouldEscalate
          ? ['wait_specialist', 'create_ticket', 'end_chat']
          : intakeSuggested
          ? ['create_ticket']
          : []
      }
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Lỗi kết nối dịch vụ Gemini AI';
    return {
      ok: false,
      statusCode: 502,
      errorCode: 'AI_UPSTREAM_ERROR',
      message: `Không thể kết nối dịch vụ AI lúc này (${errMsg}). Bạn có thể gửi phiếu hỗ trợ ngay.`
    };
  }
}
