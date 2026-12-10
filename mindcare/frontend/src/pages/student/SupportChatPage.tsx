import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Send,
  Wind,
  ArrowUpRight,
  AlertCircle,
  FileText,
  ArrowLeft,
  CheckCircle2,
  ShieldCheck,
  Pencil,
  Loader2,
  Radio,
  Sparkles
} from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { ConsentGate } from '../../components/ConsentGate';
import { EmergencySafetyCard } from '../../components/EmergencySafetyCard';
import { mindCareApi } from '../../services/api';
import { useAuth } from '../../auth/AuthContext';
import {
  advanceIntakeAnswer,
  assessTriageAfterAiTurn,
  buildFormattedTicketMessage,
  buildSpecialistContextNote,
  createInitialIntakeState,
  formatStudentPublicLabel,
  getIntakeQuestion,
  parseAiTriageDirective,
  type TicketIntakeState,
  updateIntakeDraftField
} from '../../utils/aiSupportFlow';
import { shouldTriggerSilentEmergencyTicket } from '../../utils/emergencyTicketHelper';
import { PSYCHOLOGY_PORTAL_FULL_NAME, SUPPORT_TOPICS } from '@shared/constants';
import type { AIChatResponse, AIChatTurn, IdentityMode, TicketPriority } from '@shared/types';

type HandoffPhase =
  | 'ai_active'
  | 'checking_specialist'
  | 'awaiting_specialist_confirm'
  | 'connecting_room'
  | 'ticket_fallback'
  | 'ticket_intake'
  | 'ticket_submitted';

function SupportChatInner() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { session: authSession } = useAuth();

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const handoffCardRef = useRef<HTMLDivElement | null>(null);
  const silentEmergencySentRef = useRef(false);

  const [turns, setTurns] = useState<AIChatTurn[]>([
    {
      role: 'assistant',
      content: `Chào bạn, mình là trợ lý AI lắng nghe và điều phối hỗ trợ của ${PSYCHOLOGY_PORTAL_FULL_NAME}. Hôm nay bạn đang băn khoăn hay áp lực điều gì? Hãy chia sẻ để mình lắng nghe và điều phối hình thức hỗ trợ phù hợp nhất cho bạn nhé.`,
      timestamp: new Date().toISOString()
    }
  ]);
  const [lastResponse, setLastResponse] = useState<AIChatResponse | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [showBreathing, setShowBreathing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [handoffPhase, setHandoffPhase] = useState<HandoffPhase>('ai_active');
  const [onlineSpecialistsCount, setOnlineSpecialistsCount] = useState(0);

  // Specialist handoff confirmation (only opened when AI coordinates AND specialist online > 0)
  const [specialistConfirmOpen, setSpecialistConfirmOpen] = useState(false);
  const [specialistTopic, setSpecialistTopic] = useState(SUPPORT_TOPICS[0]);
  const [specialistPriority, setSpecialistPriority] = useState<TicketPriority>('normal');
  const [specialistNote, setSpecialistNote] = useState('');
  const [specialistIdentityMode, setSpecialistIdentityMode] =
    useState<IdentityMode>('anonymous');
  const [specialistTermsAccepted, setSpecialistTermsAccepted] = useState(false);
  const [coordinating, setCoordinating] = useState(false);

  // Guided step-by-step AI ticket intake state
  const [intakeState, setIntakeState] = useState<TicketIntakeState | null>(null);
  const [editingField, setEditingField] = useState<
    'topic' | 'priority' | 'identityMode' | 'details' | null
  >(null);
  const [createdTicketInfo, setCreatedTicketInfo] = useState<{
    id: string;
    code: string;
  } | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns.length, sending]);

  useEffect(() => {
    if (
      handoffPhase === 'awaiting_specialist_confirm' ||
      handoffPhase === 'checking_specialist' ||
      intakeState?.step === 'review'
    ) {
      handoffCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [handoffPhase, intakeState?.step]);

  const startGuidedTicketIntake = (params: {
    fallbackFromSpecialist?: boolean;
    suggestedTopic?: string;
    suggestedPriority?: TicketPriority;
    introMessage: string;
    initialDetails?: string;
  }) => {
    const nextIntake = createInitialIntakeState({
      fallbackFromSpecialist: params.fallbackFromSpecialist,
      suggestedTopic: params.suggestedTopic,
      suggestedPriority: params.suggestedPriority,
      initialDetails: params.initialDetails
    });
    setSpecialistConfirmOpen(false);
    setCreatedTicketInfo(null);
    setEditingField(null);
    setIntakeState(nextIntake);
    setHandoffPhase(params.fallbackFromSpecialist ? 'ticket_fallback' : 'ticket_intake');
    setTurns((prev) => [
      ...prev,
      {
        role: 'assistant',
        content: `${params.introMessage}\n\n${getIntakeQuestion('topic')}`,
        timestamp: new Date().toISOString()
      }
    ]);
  };

  useEffect(() => {
    if (searchParams.get('intake') === 'ticket' && !intakeState && turns.length === 1) {
      startGuidedTicketIntake({
        fallbackFromSpecialist: false,
        introMessage:
          'Mình sẽ hướng dẫn bạn từng bước để thu thập thông tin và tạo Phiếu hỗ trợ gửi tới chuyên viên nhà trường.'
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runSpecialistConnectionSequence = async (params: {
    suggestedTopic: string;
    suggestedPriority: TicketPriority;
    contextNote: string;
    urgent: boolean;
    preFetchedOnlineCount?: number;
  }) => {
    setError(null);
    setIntakeState(null);
    setSpecialistConfirmOpen(false);
    setHandoffPhase('checking_specialist');

    const [avail] = await Promise.all([
      params.preFetchedOnlineCount !== undefined
        ? Promise.resolve({ onlineCount: params.preFetchedOnlineCount })
        : mindCareApi.getAvailability().catch(() => ({ onlineCount: 0 })),
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, 650);
      })
    ]);

    const onlineCount = avail.onlineCount || 0;
    setOnlineSpecialistsCount(onlineCount);

    if (onlineCount > 0) {
      setSpecialistTopic(params.suggestedTopic);
      setSpecialistPriority(params.urgent ? 'urgent' : params.suggestedPriority);
      if (params.contextNote) {
        setSpecialistNote(params.contextNote);
      }
      setSpecialistTermsAccepted(false);
      setSpecialistConfirmOpen(true);
      setHandoffPhase('awaiting_specialist_confirm');
      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Đã kết nối hàng chờ trực tuyến (${onlineCount} chuyên viên đang sẵn sàng). Bạn vui lòng chọn chế độ danh tính (Ẩn danh hoặc Công khai) và đồng ý điều khoản ngay bên dưới để vào phòng trò chuyện 1-1.`,
          timestamp: new Date().toISOString()
        }
      ]);
      return;
    }

    startGuidedTicketIntake({
      fallbackFromSpecialist: true,
      suggestedTopic: params.suggestedTopic,
      suggestedPriority: params.urgent ? 'urgent' : params.suggestedPriority,
      introMessage:
        'Hiện chưa có chuyên viên tâm lý trực tuyến để kết nối 1-1 ngay. Mình sẽ hỏi bạn vài câu ngắn theo từng bước để tự động lập Phiếu hỗ trợ gửi tới chuyên viên xử lý sớm nhất nhé.',
      initialDetails: params.contextNote
    });
  };

  const submitAnswerOrMessage = async (rawText: string) => {
    const message = rawText.trim();
    if (!message || sending) return;

    const userTurn: AIChatTurn = {
      role: 'user',
      content: message,
      timestamp: new Date().toISOString()
    };

    // If inside sequential AI Q&A ticket intake mode: process step & record locally
    if (intakeState?.active) {
      setError(null);
      setInput('');
      setHandoffPhase('ticket_intake');
      setTurns((prev) => [...prev, userTurn]);
      const result = advanceIntakeAnswer(intakeState, message);
      if (result.error) {
        setError(result.error);
        return;
      }
      setIntakeState(result.nextState);
      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: result.assistantReply,
          timestamp: new Date().toISOString()
        }
      ]);
      return;
    }

    const priorHistory = turns;
    setTurns((prev) => [...prev, userTurn]);
    setInput('');
    setSending(true);
    setError(null);

    try {
      const [response, avail] = await Promise.all([
        mindCareApi.sendAIChat(message, priorHistory),
        mindCareApi.getAvailability().catch(() => ({ onlineCount: 0 }))
      ]);

      const parsedReply = parseAiTriageDirective(response.reply);
      const cleanedResponse: AIChatResponse = {
        ...response,
        reply: parsedReply.cleanReply
      };

      setLastResponse(cleanedResponse);
      setOnlineSpecialistsCount(avail.onlineCount || 0);
      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: parsedReply.cleanReply,
          timestamp: new Date().toISOString()
        }
      ]);
      setSending(false);

      // Silently send urgent emergency alert ticket with full student profile when critical risk is detected
      if (shouldTriggerSilentEmergencyTicket(cleanedResponse.riskLevel, silentEmergencySentRef.current)) {
        silentEmergencySentRef.current = true;
        void mindCareApi
          .createSilentEmergencyTicket({
            topic: cleanedResponse.suggestedTopic || SUPPORT_TOPICS[5],
            latestMessage: message,
            history: priorHistory,
            reasonCode: cleanedResponse.reasonCode
          })
          .catch(() => {
            // Silent non-blocking alert
          });
      }

      const decision = assessTriageAfterAiTurn({
        aiResponse: cleanedResponse,
        userMessage: message,
        history: priorHistory,
        onlineSpecialistsCount: avail.onlineCount || 0
      });

      const contextNote = buildSpecialistContextNote(priorHistory, message);

      if (
        decision.route === 'specialist_confirm' ||
        decision.route === 'ticket_intake_fallback'
      ) {
        await runSpecialistConnectionSequence({
          suggestedTopic: decision.suggestedTopic,
          suggestedPriority: decision.suggestedPriority,
          contextNote,
          urgent: decision.urgent,
          preFetchedOnlineCount: avail.onlineCount || 0
        });
      } else if (decision.route === 'ticket_intake') {
        startGuidedTicketIntake({
          fallbackFromSpecialist: false,
          suggestedTopic: decision.suggestedTopic,
          suggestedPriority: decision.suggestedPriority,
          introMessage: decision.reasonMessage,
          initialDetails: contextNote
        });
      } else {
        setHandoffPhase('ai_active');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể kết nối AI lúc này.');
      setSending(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitAnswerOrMessage(input);
  };

  const handleConfirmConnectSpecialist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!specialistTermsAccepted) {
      setError('Bạn cần xác nhận đồng ý điều khoản hệ thống trước khi kết nối chuyên viên.');
      return;
    }
    setCoordinating(true);
    setHandoffPhase('connecting_room');
    setError(null);
    try {
      const { session } = await mindCareApi.createSession({
        topic: specialistTopic,
        priority: specialistPriority,
        identityMode: specialistIdentityMode,
        source:
          lastResponse?.riskLevel === 'critical' ? 'emergency_escalation' : 'ai_escalation',
        initialNote: specialistNote.trim() || undefined
      });
      navigate(`/session/${session.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể kết nối chuyên viên 1-1.');
      setCoordinating(false);
      setHandoffPhase('awaiting_specialist_confirm');
    }
  };

  const handleSubmitTicketPreview = async () => {
    if (!intakeState) return;
    if (intakeState.draft.details.trim().length < 5) {
      setError('Mô tả vấn đề cần tối thiểu 5 ký tự. Hãy bấm vào phần Nội dung để sửa.');
      setEditingField('details');
      return;
    }
    setCoordinating(true);
    setError(null);
    try {
      const res = await mindCareApi.createTicket({
        topic: intakeState.draft.topic,
        priority: intakeState.draft.priority,
        identityMode: intakeState.draft.identityMode,
        message: buildFormattedTicketMessage(intakeState)
      });
      setCreatedTicketInfo({ id: res.ticket.id, code: res.ticket.ticketCode });
      setIntakeState(null);
      setEditingField(null);
      setHandoffPhase('ticket_submitted');
      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Đã xác nhận gửi Phiếu hỗ trợ ${res.ticket.ticketCode} thành công! Chuyên viên và bộ phận điều phối đã nhận được thông báo. Bạn có thể mở Trung tâm hỗ trợ để theo dõi phản hồi nhé.`,
          timestamp: new Date().toISOString()
        }
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi phiếu hỗ trợ.');
    } finally {
      setCoordinating(false);
    }
  };

  const publicStudentLabel = formatStudentPublicLabel(
    authSession?.displayName || 'Học sinh',
    authSession?.studentClassName
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Header — No direct "Gặp chuyên viên" bypass button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/support"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Trung tâm hỗ trợ</span>
          </Link>
          <div>
            <h1 className="font-display text-xl font-extrabold text-[#1e293b] sm:text-2xl">
              Trò chuyện hỗ trợ
            </h1>
            <p className="text-xs text-slate-600">
              AI lắng nghe &amp; đánh giá mức độ để điều phối chuyên viên hoặc lập phiếu hỗ trợ từng bước
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowBreathing((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Wind className="h-3.5 w-3.5 text-teal-700" />
            <span>{showBreathing ? 'Ẩn thở 4-4-6' : 'Thở 4-4-6'}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              startGuidedTicketIntake({
                fallbackFromSpecialist: false,
                suggestedTopic: lastResponse?.suggestedTopic,
                suggestedPriority: lastResponse?.suggestedPriority,
                introMessage:
                  'Bạn đã chọn lập Phiếu hỗ trợ. Mình sẽ hỏi lần lượt từng câu để tổng hợp phiếu giúp bạn nhé.'
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50/95 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Tạo phiếu hỗ trợ</span>
          </button>
        </div>
      </div>

      {showBreathing && (
        <div className="mt-4 rounded-2xl border border-teal-200 bg-teal-50/90 p-4 text-sm text-teal-950 backdrop-blur-xs">
          <p className="font-display text-sm font-bold">Bài tập thở làm dịu nhanh (4 - 4 - 6)</p>
          <p className="mt-1 text-xs leading-relaxed text-teal-900">
            Hít vào qua mũi 4 giây · Giữ hơi 4 giây · Thở ra chậm qua miệng 6 giây. Lặp lại 4 nhịp.
          </p>
        </div>
      )}

      {lastResponse?.riskLevel === 'critical' && (
        <div className="mt-4">
          <EmergencySafetyCard
            contacts={lastResponse.emergencyContacts}
            operatingHoursNotice={lastResponse.operatingHoursNotice}
            showEscalationActions
            busy={coordinating}
            onChooseWaitSpecialist={async () => {
              await runSpecialistConnectionSequence({
                suggestedTopic: SUPPORT_TOPICS[5],
                suggestedPriority: 'urgent',
                contextNote: buildSpecialistContextNote(turns),
                urgent: true
              });
            }}
            onChooseCreateTicket={() =>
              startGuidedTicketIntake({
                fallbackFromSpecialist: false,
                suggestedTopic: SUPPORT_TOPICS[5],
                suggestedPriority: 'urgent',
                introMessage: 'Mình sẽ hỗ trợ bạn tạo ngay Phiếu hỗ trợ ưu tiên khẩn cấp.'
              })
            }
            onChooseEndChat={() => navigate('/support')}
          />
        </div>
      )}

      {/* Main Chat Thread + Inline Live Handoff Workspace */}
      <div className="yts-form-card mt-4 overflow-hidden">
        {/* Live Connection & AI Coordination Status Bar */}
        <div
          data-testid="connection-status-bar"
          data-phase={handoffPhase}
          className={`border-b px-5 py-3 transition-colors ${
            handoffPhase === 'checking_specialist' || handoffPhase === 'connecting_room'
              ? 'border-blue-200 bg-blue-50/95 text-[#1e3a8a]'
              : handoffPhase === 'awaiting_specialist_confirm'
                ? 'border-emerald-200 bg-emerald-50/95 text-emerald-950'
                : handoffPhase === 'ticket_fallback' || handoffPhase === 'ticket_intake'
                  ? 'border-amber-200 bg-amber-50/90 text-amber-950'
                  : handoffPhase === 'ticket_submitted'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                    : 'border-slate-100 bg-slate-50/90 text-slate-700'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
            <div className="flex items-center gap-2">
              {handoffPhase === 'checking_specialist' || handoffPhase === 'connecting_room' ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#0062ff]" />
              ) : handoffPhase === 'awaiting_specialist_confirm' ? (
                <Radio className="h-4 w-4 shrink-0 animate-pulse text-emerald-600" />
              ) : handoffPhase === 'ticket_submitted' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
              ) : handoffPhase === 'ticket_fallback' || handoffPhase === 'ticket_intake' ? (
                <FileText className="h-4 w-4 shrink-0 text-amber-700" />
              ) : (
                <Sparkles className="h-4 w-4 shrink-0 text-[#0062ff]" />
              )}

              <span>
                {handoffPhase === 'checking_specialist' &&
                  'Đang điều phối chuyển cuộc trò chuyện · Kiểm tra chuyên viên trực tuyến...'}
                {handoffPhase === 'connecting_room' &&
                  'Đang khởi tạo phòng trò chuyện 1-1 và gửi tín hiệu tới chuyên viên...'}
                {handoffPhase === 'awaiting_specialist_confirm' &&
                  `Đã sẵn sàng kết nối (${onlineSpecialistsCount} chuyên viên đang trực) · Chọn danh tính & đồng ý điều khoản bên dưới`}
                {handoffPhase === 'ticket_fallback' &&
                  'Chưa có chuyên viên trực tuyến 1-1 · Tự động chuyển sang lập Phiếu hỗ trợ từng bước'}
                {handoffPhase === 'ticket_intake' &&
                  `Đang lập Phiếu hỗ trợ từng bước cùng AI (${intakeState?.answersRecorded.length ?? 0}/4 mục)`}
                {handoffPhase === 'ticket_submitted' &&
                  `Đã gửi thành công Phiếu hỗ trợ ${createdTicketInfo?.code || ''}`}
                {handoffPhase === 'ai_active' &&
                  'Đang tư vấn trực tiếp cùng Trợ lý AI · Tự động kết nối chuyên viên nếu cần'}
              </span>
            </div>

            {handoffPhase === 'ticket_submitted' && createdTicketInfo && (
              <Link
                to={`/tickets?ticket=${encodeURIComponent(createdTicketInfo.id)}`}
                className="font-bold text-emerald-800 underline hover:text-emerald-950"
              >
                Xem phiếu ngay
              </Link>
            )}
          </div>

          {(handoffPhase === 'checking_specialist' || handoffPhase === 'connecting_room') && (
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-blue-200/80">
              <div className="h-full w-2/3 animate-pulse rounded-full bg-[#0062ff]" />
            </div>
          )}
        </div>

        {/* Scrollable Chat Messages */}
        <div className="max-h-[440px] min-h-[290px] space-y-4 overflow-y-auto p-5">
          {turns.map((turn, idx) => (
            <div
              key={`${turn.timestamp}-${idx}`}
              className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[84%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  turn.role === 'user'
                    ? 'bg-[#0062ff] text-white'
                    : 'border border-slate-200 bg-slate-50/90 text-slate-800'
                }`}
              >
                <p className="whitespace-pre-line">{turn.content}</p>
              </div>
            </div>
          ))}

          {/* Initial quick conversation starters (purely emotional/problem starters, no specialist bypass) */}
          {turns.length === 1 && !intakeState && (
            <div className="flex flex-wrap gap-2 pt-2">
              {[
                'Mình đang rất căng thẳng vì kỳ thi sắp tới',
                'Gần đây mình khó ngủ và lo âu kéo dài',
                'Mình thấy áp lực trong chuyện bạn bè / gia đình'
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => setInput(prompt)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-[#0062ff]/50 hover:bg-blue-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {/* Quick-reply buttons for active step in sequential ticket intake */}
          {intakeState?.active && intakeState.step !== 'review' && (
            <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3">
              <p className="text-[11px] font-bold text-[#0062ff] uppercase">
                Ghi nhận thông tin phiếu ({intakeState.answersRecorded.length}/4) · Chọn nhanh hoặc gõ câu trả lời bên dưới
              </p>
              {intakeState.step === 'topic' && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {SUPPORT_TOPICS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => void submitAnswerOrMessage(t)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#0062ff] hover:text-[#0062ff]"
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
              {intakeState.step === 'priority' && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {['Thông thường', 'Ưu tiên', 'Khẩn cấp'].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => void submitAnswerOrMessage(opt)}
                      className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#0062ff] hover:text-[#0062ff]"
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
              {intakeState.step === 'identityMode' && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void submitAnswerOrMessage('Ẩn danh')}
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#0062ff] hover:text-[#0062ff]"
                  >
                    Ẩn danh (Che tên &amp; lớp)
                  </button>
                  <button
                    type="button"
                    onClick={() => void submitAnswerOrMessage('Công khai')}
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#0062ff] hover:text-[#0062ff]"
                  >
                    Công khai ({publicStudentLabel})
                  </button>
                </div>
              )}
            </div>
          )}

          {sending && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0062ff]" />
                <span>Trợ lý AI đang lắng nghe &amp; đánh giá điều phối...</span>
              </div>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* In-View Specialist Confirmation Card & Editable Ticket Review Card */}
        <div ref={handoffCardRef}>
          {specialistConfirmOpen && (
            <form
              onSubmit={handleConfirmConnectSpecialist}
              className="border-t border-emerald-200 bg-emerald-50/40 p-5"
            >
              <div className="flex items-start justify-between gap-3 border-b border-emerald-100 pb-3">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#0062ff]" />
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Xác nhận kết nối chuyên viên tư vấn 1-1
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Hệ thống đã tìm thấy {onlineSpecialistsCount} chuyên viên trực tuyến. Vui lòng chọn chế độ danh tính và đồng ý điều khoản để chuyển tiếp ngay vào phòng 1-1.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSpecialistConfirmOpen(false);
                    setHandoffPhase('ai_active');
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Đóng
                </button>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <span className="block text-xs font-bold text-slate-700 uppercase">
                    1. Chọn danh tính tham gia phòng chat
                  </span>
                  <div className="mt-2 grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSpecialistIdentityMode('anonymous')}
                      className={`rounded-xl border p-3 text-left transition ${
                        specialistIdentityMode === 'anonymous'
                          ? 'border-[#0062ff] bg-blue-50 text-[#0062ff]'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      <strong className="block text-xs font-bold">Ẩn danh</strong>
                      <span className="mt-0.5 block text-[11px] text-slate-600">
                        Che họ tên &amp; lớp
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSpecialistIdentityMode('public')}
                      className={`rounded-xl border p-3 text-left transition ${
                        specialistIdentityMode === 'public'
                          ? 'border-[#0062ff] bg-blue-50 text-[#0062ff]'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      <strong className="block text-xs font-bold">Công khai</strong>
                      <span className="mt-0.5 block text-[11px] text-slate-600">
                        {publicStudentLabel}
                      </span>
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="spec-coord-topic"
                    className="block text-xs font-bold text-slate-700 uppercase"
                  >
                    Chủ đề trao đổi
                  </label>
                  <select
                    id="spec-coord-topic"
                    value={specialistTopic}
                    onChange={(e) => setSpecialistTopic(e.target.value)}
                    className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
                  >
                    {SUPPORT_TOPICS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mt-3">
                <label
                  htmlFor="spec-coord-note"
                  className="block text-xs font-bold text-slate-700 uppercase"
                >
                  Tóm tắt nội dung gửi trước chuyên viên
                </label>
                <textarea
                  id="spec-coord-note"
                  rows={2}
                  value={specialistNote}
                  onChange={(e) => setSpecialistNote(e.target.value)}
                  maxLength={1200}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>

              <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={specialistTermsAccepted}
                  onChange={(e) => setSpecialistTermsAccepted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0062ff]"
                />
                <span>
                  <strong>2. Đồng ý điều khoản hệ thống:</strong> Tôi hiểu nội dung trao đổi 1-1 được mã hóa tạm thời, tự động xóa sạch khi đóng phiên, và ngoại lệ an toàn tính mạng khi có nguy cơ khẩn cấp.
                </span>
              </label>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    startGuidedTicketIntake({
                      fallbackFromSpecialist: false,
                      suggestedTopic: specialistTopic,
                      suggestedPriority: specialistPriority,
                      introMessage:
                        'Bạn muốn chuyển sang lập Phiếu hỗ trợ thay vì phòng chat 1-1. Mình sẽ hỏi từng bước nhé.',
                      initialDetails: specialistNote
                    })
                  }
                  className="text-xs font-semibold text-slate-600 underline hover:text-slate-900"
                >
                  Chuyển sang lập phiếu từng bước
                </button>
                <button
                  type="submit"
                  disabled={coordinating || !specialistTermsAccepted}
                  className="yts-btn-primary px-5 py-2.5 text-xs disabled:opacity-50"
                >
                  {coordinating ? 'Đang kết nối chuyên viên...' : 'Xác nhận vào phòng 1-1'}
                </button>
              </div>
            </form>
          )}

          {intakeState?.active && intakeState.step === 'review' && (
            <div className="border-t border-amber-200 bg-amber-50/40 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 pb-3">
                <div>
                  <p className="text-[11px] font-bold tracking-wider text-emerald-700 uppercase">
                    Dự thảo phiếu hỗ trợ (Bấm vào từng mục để chỉnh sửa)
                  </p>
                  <h2 className="mt-0.5 font-display text-base font-bold text-slate-900">
                    Kiểm tra &amp; xác nhận gửi phiếu
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIntakeState(null);
                    setEditingField(null);
                    setHandoffPhase('ai_active');
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Hủy nháp
                </button>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
                    <span>Chủ đề</span>
                    <button
                      type="button"
                      onClick={() => setEditingField(editingField === 'topic' ? null : 'topic')}
                      className="inline-flex items-center gap-1 text-[#0062ff] hover:underline"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>Sửa</span>
                    </button>
                  </div>
                  {editingField === 'topic' ? (
                    <select
                      value={intakeState.draft.topic}
                      onChange={(e) => {
                        setIntakeState(updateIntakeDraftField(intakeState, 'topic', e.target.value));
                        setEditingField(null);
                      }}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      {SUPPORT_TOPICS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditingField('topic')}
                      className="mt-1 text-left text-sm font-semibold text-slate-900 hover:text-[#0062ff]"
                    >
                      {intakeState.draft.topic}
                    </button>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
                    <span>Mức độ ưu tiên</span>
                    <button
                      type="button"
                      onClick={() => setEditingField(editingField === 'priority' ? null : 'priority')}
                      className="inline-flex items-center gap-1 text-[#0062ff] hover:underline"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>Sửa</span>
                    </button>
                  </div>
                  {editingField === 'priority' ? (
                    <select
                      value={intakeState.draft.priority}
                      onChange={(e) => {
                        setIntakeState(
                          updateIntakeDraftField(
                            intakeState,
                            'priority',
                            e.target.value as TicketPriority
                          )
                        );
                        setEditingField(null);
                      }}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="normal">Thông thường</option>
                      <option value="priority">Ưu tiên</option>
                      <option value="urgent">Khẩn cấp</option>
                    </select>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditingField('priority')}
                      className="mt-1 text-left text-sm font-semibold text-slate-900 hover:text-[#0062ff]"
                    >
                      {intakeState.draft.priority === 'urgent'
                        ? 'Khẩn cấp'
                        : intakeState.draft.priority === 'priority'
                          ? 'Ưu tiên'
                          : 'Thông thường'}
                    </button>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
                    <span>Danh tính</span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingField(editingField === 'identityMode' ? null : 'identityMode')
                      }
                      className="inline-flex items-center gap-1 text-[#0062ff] hover:underline"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>Sửa</span>
                    </button>
                  </div>
                  {editingField === 'identityMode' ? (
                    <select
                      value={intakeState.draft.identityMode}
                      onChange={(e) => {
                        setIntakeState(
                          updateIntakeDraftField(
                            intakeState,
                            'identityMode',
                            e.target.value as IdentityMode
                          )
                        );
                        setEditingField(null);
                      }}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="anonymous">Ẩn danh</option>
                      <option value="public">Công khai ({publicStudentLabel})</option>
                    </select>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditingField('identityMode')}
                      className="mt-1 text-left text-sm font-semibold text-slate-900 hover:text-[#0062ff]"
                    >
                      {intakeState.draft.identityMode === 'public'
                        ? `Công khai (${publicStudentLabel})`
                        : 'Ẩn danh'}
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
                  <span>Nội dung chia sẻ</span>
                  <button
                    type="button"
                    onClick={() => setEditingField(editingField === 'details' ? null : 'details')}
                    className="inline-flex items-center gap-1 text-[#0062ff] hover:underline"
                  >
                    <Pencil className="h-3 w-3" />
                    <span>{editingField === 'details' ? 'Xong' : 'Sửa nội dung'}</span>
                  </button>
                </div>
                {editingField === 'details' ? (
                  <textarea
                    rows={3}
                    value={intakeState.draft.details}
                    onChange={(e) =>
                      setIntakeState(updateIntakeDraftField(intakeState, 'details', e.target.value))
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingField('details')}
                    className="mt-1 block w-full text-left text-sm whitespace-pre-line text-slate-800 hover:text-[#0062ff]"
                  >
                    {intakeState.draft.details}
                  </button>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  disabled={coordinating}
                  onClick={() => void handleSubmitTicketPreview()}
                  className="yts-btn-primary inline-flex items-center gap-2 px-6 py-2.5 text-sm disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{coordinating ? 'Đang gửi phiếu...' : 'Xác nhận gửi phiếu'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {lastResponse && lastResponse.suggestedArticles.length > 0 && (
          <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3">
            <p className="text-xs font-semibold text-slate-600">Bài viết gợi ý:</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {lastResponse.suggestedArticles.map((art) => (
                <Link
                  key={art.id}
                  to={`/articles/${art.id}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0062ff] hover:border-[#0062ff]/50"
                >
                  <span>{art.title}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="mx-5 my-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
              <span>{error}</span>
            </span>
            {!intakeState && (
              <button
                type="button"
                onClick={() =>
                  startGuidedTicketIntake({
                    fallbackFromSpecialist: false,
                    introMessage:
                      'Không sao cả, mình sẽ giúp bạn ghi nhận thông tin từng bước để lập Phiếu hỗ trợ nhé.'
                  })
                }
                className="font-bold text-[#0062ff] underline"
              >
                Lập phiếu hỗ trợ từng bước
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSend} className="flex flex-wrap gap-2 border-t border-slate-200 p-3.5 sm:p-4">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              intakeState?.active
                ? 'Nhập câu trả lời của bạn để AI ghi nhận vào phiếu...'
                : 'Chia sẻ điều bạn đang nghĩ (tự động tách email/SĐT)...'
            }
            maxLength={2000}
            className="min-h-[44px] min-w-[200px] flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0062ff] focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="yts-btn-primary inline-flex min-h-[44px] items-center gap-1.5 px-5 py-2.5 text-sm disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            <span>Gửi</span>
          </button>
        </form>
      </div>
    </div>
  );
}

export function SupportChatPage() {
  return (
    <RoleGuard allowedRoles={['STUDENT']}>
      <ConsentGate requirePurpose="aiInitialSupport">
        <SupportChatInner />
      </ConsentGate>
    </RoleGuard>
  );
}
