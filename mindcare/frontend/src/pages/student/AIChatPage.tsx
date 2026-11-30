import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Send, Wind, Info, ArrowUpRight, AlertCircle } from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { ConsentGate } from '../../components/ConsentGate';
import { EmergencySafetyCard } from '../../components/EmergencySafetyCard';
import { mindCareApi } from '../../services/api';
import type { AIChatResponse, AIChatTurn } from '@shared/types';

function AIChatInner() {
  const navigate = useNavigate();
  const [turns, setTurns] = useState<AIChatTurn[]>([]);
  const [lastResponse, setLastResponse] = useState<AIChatResponse | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [escalating, setEscalating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showBreathing, setShowBreathing] = useState(false);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const message = input.trim();
    if (!message || sending) return;

    const userTurn: AIChatTurn = {
      role: 'user',
      content: message,
      timestamp: new Date().toISOString()
    };

    const nextHistory = [...turns, userTurn];
    setTurns(nextHistory);
    setInput('');
    setSending(true);
    setError(null);

    try {
      const response = await mindCareApi.sendAIChat(message, turns);
      setLastResponse(response);
      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: response.reply,
          timestamp: new Date().toISOString()
        }
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể kết nối AI lúc này.');
    } finally {
      setSending(false);
    }
  };

  const handleWaitSpecialist = async () => {
    setEscalating(true);
    try {
      const { session } = await mindCareApi.createSession({
        topic: 'Kết nối chuyên viên sau trao đổi ban đầu với AI',
        priority: lastResponse?.riskLevel === 'critical' ? 'urgent' : 'priority',
        source:
          lastResponse?.riskLevel === 'critical'
            ? 'emergency_escalation'
            : 'ai_escalation',
        initialNote:
          'Học sinh chuyển tiếp từ trò chuyện hỗ trợ ban đầu qua AI (nội dung hội thoại AI không tự động sao chép nếu học sinh không nhập thêm).'
      });
      navigate(`/session/${session.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo phiên chờ chuyên viên.');
      setEscalating(false);
    }
  };

  const handleEndChat = () => {
    setTurns([]);
    setLastResponse(null);
    setError(null);
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            Trò chuyện hỗ trợ ban đầu cùng AI
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Lắng nghe không phán xét, gợi ý bài viết phù hợp và hỗ trợ kết nối chuyên viên tâm lý trường.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowBreathing((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Wind className="h-4 w-4 text-teal-700" />
          <span>{showBreathing ? 'Ẩn bài tập thở' : 'Thở chậm 4-4-6'}</span>
        </button>
      </div>

      {/* Honest AI disclosure before conversation */}
      <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-600">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
        <div>
          <strong className="text-slate-900">Lưu ý minh bạch trước khi trò chuyện: </strong>
          AI chỉ hỗ trợ định hướng ban đầu, không chẩn đoán y khoa hay kê đơn. Trước khi gửi sang dịch vụ Gemini API, hệ thống tự động tách bỏ email, số điện thoại và mã học sinh. Không nhập họ tên đầy đủ hoặc số CCCD của bạn.
        </div>
      </div>

      {showBreathing && (
        <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-sm text-teal-950">
          <h2 className="font-display text-sm font-semibold">
            Bài tập thở làm dịu nhanh (4 - 4 - 6)
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-teal-900">
            Hít vào nhẹ nhàng qua mũi 4 giây · Giữ hơi êm dịu 4 giây · Thở ra chậm rãi qua miệng 6 giây. Lặp lại 4 vòng trước khi viết tiếp điều bạn đang băn khoăn.
          </p>
        </div>
      )}

      {/* Critical Emergency Card */}
      {lastResponse?.riskLevel === 'critical' && (
        <div className="mt-5">
          <EmergencySafetyCard
            contacts={lastResponse.emergencyContacts}
            operatingHoursNotice={lastResponse.operatingHoursNotice}
            showEscalationActions
            busy={escalating}
            onChooseWaitSpecialist={() => void handleWaitSpecialist()}
            onChooseCreateTicket={() => navigate('/tickets?priority=urgent')}
            onChooseEndChat={handleEndChat}
          />
        </div>
      )}

      {/* Non-critical escalation bar */}
      {lastResponse && lastResponse.riskLevel !== 'critical' && lastResponse.shouldEscalate && (
        <div className="mt-5 rounded-xl border border-sky-200 bg-sky-50/70 p-4">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Bạn có muốn kết nối thêm với chuyên viên tâm lý?
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            {lastResponse.operatingHoursNotice ||
              'Bạn có thể chờ chuyên viên trực tuyến hoặc gửi phiếu hỗ trợ để được phản hồi riêng.'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={escalating}
              onClick={() => void handleWaitSpecialist()}
              className="rounded-lg bg-sky-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-50"
            >
              Chờ chuyên viên tiếp nhận
            </button>
            <button
              type="button"
              disabled={escalating}
              onClick={() => navigate('/tickets')}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              Tạo phiếu hỗ trợ
            </button>
            <button
              type="button"
              onClick={handleEndChat}
              className="rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-sky-100/70"
            >
              Kết thúc phiên chat
            </button>
          </div>
        </div>
      )}

      {/* Chat Conversation Area */}
      <div className="mt-5 rounded-2xl border border-slate-200 bg-white">
        <div className="max-h-[440px] min-h-[260px] space-y-4 overflow-y-auto p-5">
          {turns.length === 0 ? (
            <div className="py-10 text-center">
              <p className="font-display text-base font-medium text-slate-800">
                Hôm nay điều gì đang khiến bạn bận lòng nhất?
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Bạn có thể chia sẻ vài dòng ngắn gọn, hoặc chọn nhanh một gợi ý bên dưới.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {[
                  'Gần đây mình rất căng thẳng vì kỳ thi sắp tới',
                  'Mình khó ngủ và hay lo nghĩ buổi tối',
                  'Mình muốn nói chuyện với chuyên viên tâm lý'
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => setInput(prompt)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 hover:border-sky-300 hover:bg-sky-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            turns.map((turn, idx) => (
              <div
                key={`${turn.timestamp}-${idx}`}
                className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                    turn.role === 'user'
                      ? 'bg-sky-700 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-800'
                  }`}
                >
                  <p className="whitespace-pre-line">{turn.content}</p>
                </div>
              </div>
            ))
          )}

          {sending && (
            <div className="flex justify-start">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-500">
                Đang lắng nghe và chuẩn bị phản hồi...
              </div>
            </div>
          )}
        </div>

        {/* Suggested Articles */}
        {lastResponse && lastResponse.suggestedArticles.length > 0 && (
          <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3">
            <p className="text-xs font-medium text-slate-600">Bài viết gợi ý phù hợp với bạn:</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {lastResponse.suggestedArticles.map((art) => (
                <Link
                  key={art.id}
                  to={`/articles/${art.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-sky-800 hover:border-sky-300"
                >
                  <span>{art.title}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="mx-5 my-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
              <span>{error}</span>
            </span>
            <Link to="/counseling" className="font-medium text-sky-800 underline">
              Chuyển sang kết nối chuyên viên
            </Link>
          </div>
        )}

        {/* Composer */}
        <form onSubmit={handleSend} className="flex gap-2 border-t border-slate-200 p-4">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Nhập chia sẻ của bạn (tối đa 2000 ký tự)..."
            maxLength={2000}
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-sky-800 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            <span>Gửi</span>
          </button>
        </form>
      </div>
    </div>
  );
}

export function AIChatPage() {
  return (
    <RoleGuard allowedRoles={['STUDENT']}>
      <ConsentGate requirePurpose="aiInitialSupport">
        <AIChatInner />
      </ConsentGate>
    </RoleGuard>
  );
}
