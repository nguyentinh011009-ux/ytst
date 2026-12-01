import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Send,
  Wind,
  ArrowUpRight,
  AlertCircle,
  Users,
  FileText,
  ArrowLeft,
  CheckCircle2
} from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { ConsentGate } from '../../components/ConsentGate';
import { EmergencySafetyCard } from '../../components/EmergencySafetyCard';
import { mindCareApi } from '../../services/api';
import { SUPPORT_TOPICS } from '@shared/constants';
import type { AIChatResponse, AIChatTurn, TicketPriority } from '@shared/types';

function studentRequestedHandoff(message: string): boolean {
  const lower = message.toLowerCase();
  return [
    'chuyên viên',
    'tư vấn 1-1',
    'tư vấn trực tiếp',
    'gặp cô',
    'gặp thầy',
    'người thật',
    'tạo phiếu',
    'gửi phiếu',
    'hỗ trợ trực tiếp'
  ].some((kw) => lower.includes(kw));
}

function SupportChatInner() {
  const navigate = useNavigate();

  const [turns, setTurns] = useState<AIChatTurn[]>([
    {
      role: 'assistant',
      content:
        'Chào bạn, mình là trợ lý lắng nghe ban đầu của YTS MindCare. Bạn đang băn khoăn hay áp lực điều gì hôm nay? Cứ chia sẻ thoải mái nhé — nếu cần trò chuyện trực tiếp với chuyên viên tâm lý hoặc tạo phiếu hỗ trợ, mình sẽ điều phối ngay cho bạn.',
      timestamp: new Date().toISOString()
    }
  ]);
  const [lastResponse, setLastResponse] = useState<AIChatResponse | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [showBreathing, setShowBreathing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Coordinator panel state ('none' | 'specialist' | 'ticket' | 'ticket_created')
  const [coordinatorMode, setCoordinatorMode] = useState<
    'none' | 'specialist' | 'ticket' | 'ticket_created'
  >('none');
  const [coordTopic, setCoordTopic] = useState(SUPPORT_TOPICS[0]);
  const [coordPriority, setCoordPriority] = useState<TicketPriority>('normal');
  const [coordNote, setCoordNote] = useState('');
  const [coordinating, setCoordinating] = useState(false);
  const [createdTicketInfo, setCreatedTicketInfo] = useState<{
    id: string;
    code: string;
  } | null>(null);

  const openCoordinator = (mode: 'specialist' | 'ticket') => {
    const latestStudentMsg = [...turns].reverse().find((t) => t.role === 'user')?.content || '';
    if (!coordNote && latestStudentMsg) {
      setCoordNote(latestStudentMsg.slice(0, 600));
    }
    if (lastResponse?.riskLevel === 'critical') {
      setCoordPriority('urgent');
    } else if (lastResponse?.shouldEscalate && coordPriority === 'normal') {
      setCoordPriority('priority');
    }
    setCoordinatorMode(mode);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const message = input.trim();
    if (!message || sending) return;

    const userTurn: AIChatTurn = {
      role: 'user',
      content: message,
      timestamp: new Date().toISOString()
    };
    const priorHistory = turns;
    setTurns((prev) => [...prev, userTurn]);
    setInput('');
    setSending(true);
    setError(null);

    try {
      const response = await mindCareApi.sendAIChat(message, priorHistory);
      setLastResponse(response);
      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: response.reply,
          timestamp: new Date().toISOString()
        }
      ]);

      if (response.riskLevel === 'critical') {
        setCoordPriority('urgent');
      } else if (response.shouldEscalate || studentRequestedHandoff(message)) {
        if (!coordNote) setCoordNote(message.slice(0, 600));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể kết nối AI lúc này.');
    } finally {
      setSending(false);
    }
  };

  const handleConfirmConnectSpecialist = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setCoordinating(true);
    setError(null);
    try {
      const { session } = await mindCareApi.createSession({
        topic: coordTopic,
        priority: coordPriority,
        source:
          lastResponse?.riskLevel === 'critical' ? 'emergency_escalation' : 'ai_escalation',
        initialNote: coordNote.trim() || undefined
      });
      navigate(`/session/${session.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể kết nối chuyên viên 1-1.');
      setCoordinating(false);
    }
  };

  const handleConfirmCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = coordNote.trim();
    if (trimmed.length < 5) {
      setError('Vui lòng nhập mô tả ngắn tối thiểu 5 ký tự để chuyên viên nắm thông tin.');
      return;
    }
    setCoordinating(true);
    setError(null);
    try {
      const res = await mindCareApi.createTicket({
        topic: coordTopic,
        priority: coordPriority,
        message: trimmed
      });
      setCreatedTicketInfo({ id: res.ticket.id, code: res.ticket.ticketCode });
      setCoordinatorMode('ticket_created');
      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Mình đã tạo giúp bạn phiếu hỗ trợ ${res.ticket.ticketCode} với chuyên viên. Bạn có thể theo dõi phản hồi bất cứ lúc nào tại Trung tâm hỗ trợ.`,
          timestamp: new Date().toISOString()
        }
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo phiếu hỗ trợ.');
    } finally {
      setCoordinating(false);
    }
  };

  const showEscalationBanner =
    coordinatorMode === 'none' &&
    ((lastResponse && lastResponse.riskLevel !== 'critical' && lastResponse.shouldEscalate) ||
      turns.some((t) => t.role === 'user' && studentRequestedHandoff(t.content)));

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/support"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Trung tâm hỗ trợ</span>
          </Link>
          <div>
            <h1 className="font-display text-xl font-extrabold text-[#1e293b] sm:text-2xl">
              Trò chuyện hỗ trợ
            </h1>
            <p className="text-xs text-slate-500">
              Kết nối AI trước · Sẵn sàng điều phối chuyên viên 1-1 hoặc tạo phiếu bất cứ lúc nào
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowBreathing((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Wind className="h-3.5 w-3.5 text-teal-700" />
            <span>{showBreathing ? 'Ẩn thở 4-4-6' : 'Thở 4-4-6'}</span>
          </button>
          <button
            type="button"
            onClick={() => openCoordinator('specialist')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#0062ff]/30 bg-blue-50 px-3 py-2 text-xs font-bold text-[#0062ff] hover:bg-blue-100"
          >
            <Users className="h-3.5 w-3.5" />
            <span>Gặp chuyên viên 1-1</span>
          </button>
          <button
            type="button"
            onClick={() => openCoordinator('ticket')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Tạo phiếu hỗ trợ</span>
          </button>
        </div>
      </div>

      {showBreathing && (
        <div className="mt-4 rounded-2xl border border-teal-200 bg-teal-50/70 p-4 text-sm text-teal-950">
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
            onChooseWaitSpecialist={() => void handleConfirmConnectSpecialist()}
            onChooseCreateTicket={() => openCoordinator('ticket')}
            onChooseEndChat={() => navigate('/support')}
          />
        </div>
      )}

      {showEscalationBanner && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-200 bg-sky-50/80 p-4">
          <div>
            <p className="font-display text-sm font-bold text-slate-900">
              AI gợi ý điều phối chuyên viên hỗ trợ trực tiếp cho bạn
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              Chọn kết nối phòng chat 1-1 ngay hoặc gửi phiếu hỗ trợ để chuyên viên phản hồi riêng.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => openCoordinator('specialist')}
              className="yts-btn-primary px-4 py-2 text-xs"
            >
              Chat 1-1 với chuyên viên
            </button>
            <button
              type="button"
              onClick={() => openCoordinator('ticket')}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
            >
              Tạo phiếu hỗ trợ
            </button>
          </div>
        </div>
      )}

      {/* Guided AI Coordinator Form (Specialist 1-1 OR Guided Ticket Intake) */}
      {(coordinatorMode === 'specialist' || coordinatorMode === 'ticket') && (
        <form
          onSubmit={
            coordinatorMode === 'specialist'
              ? handleConfirmConnectSpecialist
              : handleConfirmCreateTicket
          }
          className="yts-form-card mt-4 p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-slate-900">
              {coordinatorMode === 'specialist'
                ? 'Điều phối kết nối chuyên viên 1-1'
                : 'Thu thập thông tin tạo phiếu hỗ trợ'}
            </h2>
            <button
              type="button"
              onClick={() => setCoordinatorMode('none')}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Thu gọn
            </button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="coord-topic" className="block text-xs font-bold text-slate-700 uppercase">
                Chủ đề
              </label>
              <select
                id="coord-topic"
                value={coordTopic}
                onChange={(e) => setCoordTopic(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {SUPPORT_TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="coord-priority" className="block text-xs font-bold text-slate-700 uppercase">
                Mức độ ưu tiên
              </label>
              <select
                id="coord-priority"
                value={coordPriority}
                onChange={(e) => setCoordPriority(e.target.value as TicketPriority)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="normal">Thông thường</option>
                <option value="priority">Ưu tiên</option>
                <option value="urgent">Khẩn cấp</option>
              </select>
            </div>
          </div>
          <div className="mt-3">
            <label htmlFor="coord-note" className="block text-xs font-bold text-slate-700 uppercase">
              {coordinatorMode === 'specialist'
                ? 'Lời nhắn mở đầu gửi chuyên viên (không bắt buộc)'
                : 'Mô tả vấn đề cần hỗ trợ (bắt buộc)'}
            </label>
            <textarea
              id="coord-note"
              rows={3}
              value={coordNote}
              onChange={(e) => setCoordNote(e.target.value)}
              maxLength={2000}
              placeholder="Tóm tắt tình huống hoặc điều bạn muốn chuyên viên nắm trước..."
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setCoordinatorMode('none')}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Tiếp tục chat AI
            </button>
            <button
              type="submit"
              disabled={coordinating}
              className="yts-btn-primary px-5 py-2 text-xs disabled:opacity-50"
            >
              {coordinating
                ? 'Đang điều phối...'
                : coordinatorMode === 'specialist'
                  ? 'Mở phòng tư vấn 1-1'
                  : 'Xác nhận gửi phiếu'}
            </button>
          </div>
        </form>
      )}

      {coordinatorMode === 'ticket_created' && createdTicketInfo && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
          <span className="inline-flex items-center gap-2 font-semibold">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            <span>Đã tạo phiếu {createdTicketInfo.code} và báo cho bộ phận điều phối.</span>
          </span>
          <Link
            to={`/support?ticket=${encodeURIComponent(createdTicketInfo.id)}`}
            className="font-bold text-emerald-800 underline"
          >
            Xem phiếu ngay
          </Link>
        </div>
      )}

      {/* Main Chat Container */}
      <div className="yts-form-card mt-4 overflow-hidden">
        <div className="max-h-[470px] min-h-[320px] space-y-4 overflow-y-auto p-5">
          {turns.map((turn, idx) => (
            <div
              key={`${turn.timestamp}-${idx}`}
              className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[84%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  turn.role === 'user'
                    ? 'bg-[#0062ff] text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-800'
                }`}
              >
                <p className="whitespace-pre-line">{turn.content}</p>
              </div>
            </div>
          ))}

          {turns.length === 1 && (
            <div className="flex flex-wrap gap-2 pt-2">
              {[
                'Mình đang rất căng thẳng vì kỳ thi sắp tới',
                'Mình khó ngủ và lo âu kéo dài',
                'Mình muốn nói chuyện trực tiếp với chuyên viên 1-1'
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

          {sending && (
            <div className="flex justify-start">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-500">
                Trợ lý MindCare đang phản hồi...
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
            <button
              type="button"
              onClick={() => openCoordinator('specialist')}
              className="font-bold text-[#0062ff] underline"
            >
              Chuyển sang kết nối chuyên viên
            </button>
          </div>
        )}

        <form onSubmit={handleSend} className="flex gap-2 border-t border-slate-200 p-4">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Chia sẻ điều bạn đang nghĩ (tự động tách email/SĐT)..."
            maxLength={2000}
            className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0062ff] focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="yts-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 text-sm disabled:opacity-50"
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
