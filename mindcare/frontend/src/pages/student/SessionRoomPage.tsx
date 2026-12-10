import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Send,
  Paperclip,
  Lock,
  CheckCircle2,
  FilePlus2,
  Trash2,
  ArrowRight,
  Loader2,
  Radio,
  PhoneCall
} from 'lucide-react';
import { SpecialistGuard, StudentGuard } from '../../components/RoleGuard';
import { ConfirmModal } from '../../components/ConfirmModal';
import { SessionStatusText } from '../../components/StatusText';
import { AttachmentViewer } from '../../components/AttachmentViewer';
import { VoiceRecorderControl } from '../../components/VoiceRecorderControl';
import { VoiceCallModal } from '../../components/VoiceCallModal';
import { StudentProfileCard } from '../../components/StudentProfileCard';
import { mindCareApi, type PurgeSummaryResponse } from '../../services/api';
import { useAuth } from '../../auth/AuthContext';
import { formatStudentPublicLabel } from '../../utils/aiSupportFlow';
import type { CounselingSession, SessionMessage } from '@shared/types';
import type { PortalKind } from '../../services/firestoreDirect';

function SessionRoomInner({ portal }: { portal: PortalKind }) {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { session: authSession } = useAuth();
  const [session, setSession] = useState<CounselingSession | null>(null);
  const [messages, setMessages] = useState<SessionMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [ending, setEnding] = useState(false);
  const [purgeSummary, setPurgeSummary] = useState<PurgeSummaryResponse | null>(null);

  const [confirmMode, setConfirmMode] = useState<'convert' | 'delete' | null>(null);
  const [modalBusy, setModalBusy] = useState(false);

  const [rating, setRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [waitSeconds, setWaitSeconds] = useState(0);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);

  const loadRoom = useCallback(async () => {
    try {
      const data = await mindCareApi.getSessionDetail(id, portal);
      setSession(data.session);
      setMessages(data.messages);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải phòng tư vấn.');
    } finally {
      setLoading(false);
    }
  }, [id, portal]);

  useEffect(() => {
    void loadRoom();
  }, [loadRoom]);

  useEffect(() => {
    if (!session || session.isLocked || session.purgeStatus === 'purged') return;
    const timer = window.setInterval(() => {
      void loadRoom();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [session, loadRoom]);

  useEffect(() => {
    if (!session || session.status !== 'waiting_specialist' || session.isLocked) {
      return;
    }
    const updateElapsed = () => {
      const createdMs = Date.parse(session.createdAt);
      if (Number.isFinite(createdMs)) {
        setWaitSeconds(Math.max(0, Math.floor((Date.now() - createdMs) / 1000)));
      } else {
        setWaitSeconds((prev) => prev + 1);
      }
    };
    updateElapsed();
    const ticker = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(ticker);
  }, [session]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      await mindCareApi.sendSessionMessage(id, text.trim(), portal);
      setText('');
      await loadRoom();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi tin nhắn.');
    } finally {
      setSending(false);
    }
  };

  const handleUploadFile = async (file: File, durationSeconds?: number) => {
    setUploading(true);
    setError(null);
    try {
      await mindCareApi.uploadAttachment('session', id, file, {
        portalHint: portal,
        durationSeconds
      });
      await loadRoom();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải tệp đính kèm.');
      throw err;
    } finally {
      setUploading(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await handleUploadFile(file);
    } catch {
      // Handled in handleUploadFile
    }
  };

  const handleEndSession = async () => {
    setEnding(true);
    setError(null);
    try {
      const res = await mindCareApi.endSession(id, portal);
      setSession(res.session);
      setMessages([]);
      setPurgeSummary(res.purgeResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể kết thúc phiên.');
    } finally {
      setEnding(false);
    }
  };

  const handleConfirmModal = async () => {
    if (!confirmMode) return;
    setModalBusy(true);
    setError(null);
    try {
      if (confirmMode === 'convert') {
        const res = await mindCareApi.convertSessionToTicket(id);
        setConfirmMode(null);
        navigate(`/chuyen-vien/tickets?ticketId=${encodeURIComponent(res.ticket.id)}`);
      } else {
        await mindCareApi.deleteSessionPermanently(id, portal);
        setConfirmMode(null);
        navigate('/chuyen-vien/sessions', { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thực hiện thao tác.');
      setModalBusy(false);
      setConfirmMode(null);
    }
  };

  const handleSendFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await mindCareApi.submitFeedback({
        scopeType: 'session',
        scopeId: id,
        rating,
        comment: feedbackComment
      });
      setFeedbackSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi đánh giá.');
    }
  };

  const backPath = portal === 'specialist' ? '/chuyen-vien/sessions' : '/support';

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="h-72 animate-pulse rounded-2xl bg-slate-200/70" />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <div className="yts-form-card p-6">
          <p className="text-sm text-rose-700">{error || 'Không tìm thấy phiên tư vấn.'}</p>
          <Link to={backPath} className="mt-3 inline-block text-sm font-semibold text-[#0062ff] underline">
            Quay lại
          </Link>
        </div>
      </div>
    );
  }

  const isPurged = session.purgeStatus === 'purged' || session.isLocked;
  const isConverted = session.status === 'converted_to_ticket' && Boolean(session.convertedTicketId);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={backPath}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Quay lại</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {portal === 'student' && !isPurged && !isConverted && (
            <button
              type="button"
              onClick={() => setVoiceModalOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              <span>Gọi thoại chuyên viên</span>
            </button>
          )}
          {portal === 'specialist' && !isPurged && (
            <button
              type="button"
              onClick={() => setConfirmMode('convert')}
              className="yts-btn-primary inline-flex min-h-[40px] items-center gap-1.5 px-4 py-2 text-xs"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>Lưu thành Phiếu hỗ trợ</span>
            </button>
          )}
          {!isPurged && (
            <button
              type="button"
              disabled={ending}
              onClick={() => void handleEndSession()}
              className="min-h-[40px] rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              {ending ? 'Đang xóa dữ liệu...' : 'Kết thúc & xóa nội dung'}
            </button>
          )}
          {portal === 'specialist' && (
            <button
              type="button"
              onClick={() => setConfirmMode('delete')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa vĩnh viễn</span>
            </button>
          )}
        </div>
      </div>

      <div className="yts-form-card mt-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            Mã phiên: {session.sessionCode} ·{' '}
            {session.identityMode === 'public' && session.studentPublicLabel
              ? `Công khai: ${session.studentPublicLabel}`
              : 'Chế độ ẩn danh'}
          </span>
          <SessionStatusText status={session.status} />
        </div>
        <h1 className="mt-1.5 font-display text-xl font-bold text-slate-900">
          {session.topic}
        </h1>
        <p className="mt-1 text-xs text-slate-600">
          {session.specialistName
            ? `Chuyên viên phụ trách: ${session.specialistName}`
            : 'Yêu cầu kết nối đã được chuyển tới hàng chờ chuyên viên đang trực.'}
        </p>

        {portal === 'specialist' && (
          <div className="mt-3">
            <StudentProfileCard
              compact
              profile={session.studentProfile}
              identityMode={session.identityMode}
              isEmergency={
                session.priority === 'urgent' || session.source === 'emergency_escalation'
              }
            />
          </div>
        )}
      </div>

      {/* Live Waiting / Connected Status Bar inside 1-1 Session */}
      {!isPurged && !isConverted && (
        <div
          data-testid="session-connection-bar"
          className={`mt-4 rounded-2xl border px-5 py-3.5 ${
            session.status === 'waiting_specialist'
              ? 'border-blue-200 bg-blue-50/95 text-[#1e3a8a]'
              : 'border-emerald-200 bg-emerald-50/95 text-emerald-950'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-semibold">
            <div className="flex items-center gap-2.5">
              {session.status === 'waiting_specialist' ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#0062ff]" />
              ) : (
                <Radio className="h-4 w-4 shrink-0 animate-pulse text-emerald-600" />
              )}
              <span>
                {session.status === 'waiting_specialist'
                  ? 'Đang chờ chuyên viên tâm lý vào phòng trò chuyện 1-1 · Tự động đồng bộ mỗi 3 giây'
                  : `Đã kết nối trực tiếp với ${session.specialistName || 'chuyên viên tư vấn'}`}
              </span>
            </div>

            {session.status === 'waiting_specialist' && (
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-[11px] text-blue-800 tabular-nums">
                  Đã chờ: {String(Math.floor(waitSeconds / 60)).padStart(2, '0')}:
                  {String(waitSeconds % 60).padStart(2, '0')}
                </span>
                {portal === 'student' && (
                  <Link
                    to="/support/chat?intake=ticket"
                    className="font-bold text-[#0062ff] underline hover:text-blue-900"
                  >
                    Chuyển sang lập Phiếu hỗ trợ
                  </Link>
                )}
              </div>
            )}
          </div>

          {session.status === 'waiting_specialist' && (
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-blue-200/80">
              <div className="h-full w-2/3 animate-pulse rounded-full bg-[#0062ff]" />
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
          {error}
        </div>
      )}

      {isConverted ? (
        <div className="mt-5 rounded-2xl border border-blue-200 bg-blue-50/70 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Cuộc trò chuyện này đã được lưu thành Phiếu hỗ trợ để tiếp tục theo dõi
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Toàn bộ nội dung đã được chuyển an toàn sang phiếu mới để bạn và chuyên viên tiếp tục trao đổi.
              </p>
            </div>
            <Link
              to={
                portal === 'specialist'
                  ? `/chuyen-vien/tickets?ticketId=${encodeURIComponent(session.convertedTicketId!)}`
                  : `/tickets?ticket=${encodeURIComponent(session.convertedTicketId!)}`
              }
              className="yts-btn-primary inline-flex min-h-[44px] items-center gap-1.5 px-4 py-2.5 text-xs"
            >
              <span>Mở Phiếu hỗ trợ</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      ) : isPurged ? (
        <div className="mt-5 space-y-5">
          <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-6">
            <div className="flex items-start gap-3">
              <Lock className="mt-0.5 h-5 w-5 shrink-0 text-teal-800" />
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Phiên tư vấn đã kết thúc và xóa sạch nội dung tạm thời
                </h2>
                <p className="mt-1 text-sm text-slate-700">
                  Hệ thống đã khóa phiên, xóa toàn bộ tin nhắn mã hóa và hủy khóa giải mã phiên.
                </p>
                <p className="mt-2 font-mono text-xs text-slate-600 tabular-nums">
                  Đã xóa: {purgeSummary?.deletedMessagesCount ?? session.deletedMessagesCount} tin nhắn ·{' '}
                  {purgeSummary?.deletedAttachmentsCount ?? session.deletedAttachmentsCount} tệp ·{' '}
                  {session.purgedAt ? new Date(session.purgedAt).toLocaleString('vi-VN') : 'Vừa xong'}
                </p>
              </div>
            </div>
          </div>

          {portal === 'student' && !feedbackSent && (
            <form onSubmit={handleSendFeedback} className="yts-form-card p-6">
              <h3 className="font-display text-base font-bold text-slate-900">
                Đánh giá mức độ hữu ích (tùy chọn, không gắn nội dung chat)
              </h3>
              <div className="mt-3 flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className={`rounded-lg border px-3 py-1.5 font-mono text-sm tabular-nums ${
                      rating === star
                        ? 'border-[#0062ff] bg-[#0062ff] text-white'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {star} ★
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={feedbackComment}
                onChange={(e) => setFeedbackComment(e.target.value)}
                placeholder="Góp ý ngắn cho dịch vụ tư vấn..."
                className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <button type="submit" className="yts-btn-primary mt-3 px-4 py-2 text-sm">
                Gửi đánh giá
              </button>
            </form>
          )}

          {feedbackSent && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              <CheckCircle2 className="h-4 w-4" />
              <span>Cảm ơn bạn đã gửi đánh giá ẩn danh.</span>
            </div>
          )}
        </div>
      ) : (
        <div className="yts-form-card mt-5 overflow-hidden">
          <div className="max-h-[460px] min-h-[280px] space-y-3 overflow-y-auto p-5">
            {messages.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                Chưa có tin nhắn. Nội dung trao đổi trong phòng này được mã hóa tạm thời theo khóa riêng của phiên.
              </p>
            ) : (
              messages.map((msg) => {
                const isSelf =
                  (portal === 'student' && msg.senderRole === 'STUDENT') ||
                  (portal === 'specialist' && msg.senderRole === 'SPECIALIST');

                if (msg.senderRole === 'SYSTEM') {
                  return (
                    <div key={msg.id} className="text-center text-xs text-slate-500">
                      {msg.content}
                    </div>
                  );
                }

                return (
                  <div
                    key={msg.id}
                    className={`flex ${isSelf ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm ${
                        isSelf
                          ? 'bg-[#0062ff] text-white'
                          : 'border border-slate-200 bg-slate-50 text-slate-900'
                      }`}
                    >
                      <div
                        className={`mb-1 text-[11px] ${
                          isSelf ? 'text-blue-100' : 'text-slate-500'
                        }`}
                      >
                        {msg.senderLabel} ·{' '}
                        <span className="font-mono tabular-nums">
                          {new Date(msg.createdAt).toLocaleTimeString('vi-VN', {
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </span>
                      </div>
                      <p className="whitespace-pre-line leading-relaxed">{msg.content}</p>
                      {msg.attachmentMeta && (
                        <AttachmentViewer meta={msg.attachmentMeta} isPurged={isPurged} />
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <form
            onSubmit={handleSend}
            className="space-y-2.5 border-t border-slate-200 p-3.5 sm:p-4"
          >
            {authSession?.activeCapabilities.attachmentsEnabled !== false && (
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <Paperclip className="h-4 w-4 text-[#0062ff]" />
                  <span>{uploading ? 'Đang tải...' : 'Ảnh/Video'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                    onChange={handleUpload}
                    disabled={uploading || sending}
                    className="hidden"
                  />
                </label>
                <VoiceRecorderControl
                  disabled={uploading || sending}
                  busy={uploading}
                  onSendAudio={async (file, durationSeconds) => {
                    await handleUploadFile(file, durationSeconds);
                  }}
                />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Nhập tin nhắn trao đổi 1-1..."
                maxLength={3000}
                className="min-h-[44px] min-w-[200px] flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
              />
              <button
                type="submit"
                disabled={sending || !text.trim()}
                className="yts-btn-primary inline-flex min-h-[44px] items-center gap-1.5 px-5 py-2.5 text-sm disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                <span>Gửi</span>
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={confirmMode !== null}
        tone={confirmMode === 'convert' ? 'primary' : 'danger'}
        title={
          confirmMode === 'convert'
            ? 'Lưu cuộc trò chuyện thành Phiếu hỗ trợ?'
            : 'Xóa vĩnh viễn phiên trò chuyện này?'
        }
        description={
          confirmMode === 'convert'
            ? 'Hệ thống sẽ sao chép các tin nhắn hiện tại sang Phiếu hỗ trợ mới ở trạng thái Đang xử lý và khóa phiên chat 1-1 này.'
            : 'Phiên tư vấn, toàn bộ tin nhắn mã hóa và ảnh/video/âm thanh trên Cloudinary sẽ bị xóa vĩnh viễn.'
        }
        confirmLabel={confirmMode === 'convert' ? 'Lưu thành Phiếu' : 'Xóa vĩnh viễn'}
        busy={modalBusy}
        onConfirm={() => void handleConfirmModal()}
        onCancel={() => setConfirmMode(null)}
      />

      {portal === 'student' && (
        <VoiceCallModal
          open={voiceModalOpen}
          defaultTopic={session.topic}
          defaultIdentityMode={session.identityMode || 'anonymous'}
          studentPublicLabel={
            session.studentPublicLabel ||
            formatStudentPublicLabel(
              authSession?.displayName || 'Học sinh',
              authSession?.studentClassName
            )
          }
          onClose={() => setVoiceModalOpen(false)}
        />
      )}
    </div>
  );
}

export function SessionRoomPage({ portal = 'student' }: { portal?: 'student' | 'specialist' }) {
  if (portal === 'specialist') {
    return (
      <SpecialistGuard>
        <SessionRoomInner portal="specialist" />
      </SpecialistGuard>
    );
  }
  return (
    <StudentGuard>
      <SessionRoomInner portal="student" />
    </StudentGuard>
  );
}
