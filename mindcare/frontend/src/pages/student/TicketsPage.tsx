import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  FileText,
  Plus,
  Send,
  Paperclip,
  Lock,
  ArrowLeft,
  MessageSquareHeart,
  ShieldCheck
} from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { ConsentGate } from '../../components/ConsentGate';
import { ConfirmModal } from '../../components/ConfirmModal';
import { PriorityText, TicketStatusText } from '../../components/StatusText';
import { AttachmentViewer } from '../../components/AttachmentViewer';
import { VoiceRecorderControl } from '../../components/VoiceRecorderControl';
import { mindCareApi } from '../../services/api';
import { useAuth } from '../../auth/AuthContext';
import { formatStudentPublicLabel } from '../../utils/aiSupportFlow';
import { PSYCHOLOGY_PORTAL_SHORT_NAME, SUPPORT_TOPICS } from '@shared/constants';
import type { IdentityMode, SessionMessage, SupportTicket, TicketPriority } from '@shared/types';

function TicketsPageInner() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { session: authSession } = useAuth();

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(
    searchParams.get('ticket') || null
  );
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [ticketMessages, setTicketMessages] = useState<SessionMessage[]>([]);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [showCreateForm, setShowCreateForm] = useState(searchParams.get('newTicket') === '1');
  const [topic, setTopic] = useState(SUPPORT_TOPICS[0]);
  const [priority, setPriority] = useState<TicketPriority>(
    searchParams.get('priority') === 'urgent' ? 'urgent' : 'normal'
  );
  const [identityMode, setIdentityMode] = useState<IdentityMode>('anonymous');
  const [initialMessage, setInitialMessage] = useState('');
  const [creating, setCreating] = useState(false);

  const [confirmAction, setConfirmAction] = useState<'closed' | 'cancelled' | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadTickets = useCallback(async () => {
    try {
      const tkRes = await mindCareApi.listMyTickets();
      setTickets(tkRes.tickets);

      const urlTicketId = searchParams.get('ticket');
      if (urlTicketId && tkRes.tickets.some((t) => t.id === urlTicketId)) {
        setSelectedTicketId(urlTicketId);
      } else if (!selectedTicketId && tkRes.tickets.length > 0) {
        setSelectedTicketId(tkRes.tickets[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách phiếu hỗ trợ.');
    } finally {
      setLoading(false);
    }
  }, [searchParams, selectedTicketId]);

  const loadTicketDetail = useCallback(async (id: string) => {
    try {
      const res = await mindCareApi.getTicketDetail(id, 'student');
      setSelectedTicket(res.ticket);
      setTicketMessages(res.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải chi tiết phiếu hỗ trợ.');
    }
  }, []);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    if (selectedTicketId) {
      void loadTicketDetail(selectedTicketId);
    } else {
      setSelectedTicket(null);
      setTicketMessages([]);
    }
  }, [selectedTicketId, loadTicketDetail]);

  const handleSelectTicket = (ticketId: string) => {
    setSelectedTicketId(ticketId);
    const next = new URLSearchParams(searchParams);
    next.set('ticket', ticketId);
    setSearchParams(next, { replace: true });
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (initialMessage.trim().length < 5) {
      setError('Vui lòng nhập nội dung chia sẻ tối thiểu 5 ký tự.');
      return;
    }
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await mindCareApi.createTicket({
        topic,
        priority,
        identityMode,
        message: initialMessage.trim()
      });
      setInitialMessage('');
      setShowCreateForm(false);
      setNotice(`Đã tạo phiếu hỗ trợ ${res.ticket.ticketCode}.`);
      handleSelectTicket(res.ticket.id);
      await loadTickets();
      await loadTicketDetail(res.ticket.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo phiếu hỗ trợ.');
    } finally {
      setCreating(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId || !replyText.trim()) return;
    setSendingReply(true);
    setError(null);
    try {
      await mindCareApi.sendTicketMessage(selectedTicketId, replyText.trim(), 'student');
      setReplyText('');
      await loadTicketDetail(selectedTicketId);
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi phản hồi.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleUploadFile = async (file: File, durationSeconds?: number) => {
    if (!selectedTicketId) return;
    setUploading(true);
    setError(null);
    try {
      await mindCareApi.uploadAttachment('ticket', selectedTicketId, file, {
        portalHint: 'student',
        durationSeconds
      });
      await loadTicketDetail(selectedTicketId);
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải tệp lên.');
      throw err;
    } finally {
      setUploading(false);
    }
  };

  const handleUploadInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await handleUploadFile(file);
    } catch {
      // Handled in handleUploadFile
    }
  };

  const executeTicketStatusUpdate = async () => {
    if (!selectedTicketId || !confirmAction) return;
    setActionBusy(true);
    setError(null);
    try {
      const res = await mindCareApi.updateTicketStatus(selectedTicketId, confirmAction, 'student');
      setSelectedTicket(res.ticket);
      setTicketMessages([]);
      setNotice(
        `Đã ${confirmAction === 'closed' ? 'đóng' : 'hủy'} phiếu và xóa sạch ${
          res.purgeResult?.deletedMessagesCount ?? 0
        } tin nhắn, ${res.purgeResult?.deletedAttachmentsCount ?? 0} tệp/ảnh/video/thoại.`
      );
      setConfirmAction(null);
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái phiếu.');
    } finally {
      setActionBusy(false);
    }
  };

  const publicPreviewLabel = formatStudentPublicLabel(
    authSession?.displayName || 'Học sinh',
    authSession?.studentClassName
  );
  const attachmentsAllowed = authSession?.activeCapabilities.attachmentsEnabled !== false;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Header */}
      <div className="yts-form-card mc-animate-in flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
        <div>
          <div className="flex items-center gap-2">
            <Link
              to="/support"
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Trung tâm hỗ trợ</span>
            </Link>
            <span className="text-xs font-bold tracking-wider text-[#0062ff] uppercase">
              {PSYCHOLOGY_PORTAL_SHORT_NAME}
            </span>
          </div>
          <h1 className="mt-2 font-display text-2xl font-extrabold text-[#1e293b] sm:text-3xl">
            Phiếu hỗ trợ tâm lý
          </h1>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              Tách biệt hoàn toàn khỏi luồng chat trực tiếp · Hỗ trợ ảnh, video, thoại và thông báo qua Email/Hộp thư không lộ nội dung.
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/support/chat?intake=ticket"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
          >
            <MessageSquareHeart className="h-4 w-4 text-[#0062ff]" />
            <span>AI hướng dẫn lập phiếu</span>
          </Link>
          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="yts-btn-primary inline-flex min-h-[44px] items-center gap-1.5 px-5 py-2.5 text-sm"
          >
            <Plus className="h-4 w-4" />
            <span>{showCreateForm ? 'Đóng biểu mẫu' : 'Tạo phiếu mới'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
          {notice}
        </div>
      )}

      {/* Create Ticket Form */}
      {showCreateForm && (
        <form onSubmit={handleCreateTicket} className="yts-form-card mc-animate-in mt-5 p-5 sm:p-6">
          <h2 className="font-display text-lg font-bold text-[#1e293b]">
            Tạo phiếu hỗ trợ mới
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="tk-topic" className="block text-xs font-bold text-slate-700 uppercase">
                Chủ đề
              </label>
              <select
                id="tk-topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {SUPPORT_TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tk-priority" className="block text-xs font-bold text-slate-700 uppercase">
                Mức độ ưu tiên
              </label>
              <select
                id="tk-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="normal">Thông thường</option>
                <option value="priority">Ưu tiên</option>
                <option value="urgent">Khẩn cấp</option>
              </select>
            </div>
            <div>
              <span className="block text-xs font-bold text-slate-700 uppercase">
                Chế độ danh tính
              </span>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIdentityMode('anonymous')}
                  className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    identityMode === 'anonymous'
                      ? 'border-[#0062ff] bg-blue-50 text-[#0062ff]'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  Ẩn danh
                </button>
                <button
                  type="button"
                  onClick={() => setIdentityMode('public')}
                  className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    identityMode === 'public'
                      ? 'border-[#0062ff] bg-blue-50 text-[#0062ff]'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  Công khai
                </button>
              </div>
            </div>
          </div>

          <p className="mt-2 text-xs text-slate-500">
            {identityMode === 'public'
              ? `Chuyên viên tiếp nhận sẽ thấy tên hiển thị: ${publicPreviewLabel}.`
              : 'Danh tính của bạn được giữ ẩn danh bằng mã bảo mật.'}
          </p>

          <div className="mt-4">
            <label htmlFor="tk-msg" className="block text-xs font-bold text-slate-700 uppercase">
              Nội dung chia sẻ
            </label>
            <textarea
              id="tk-msg"
              rows={3}
              value={initialMessage}
              onChange={(e) => setInitialMessage(e.target.value)}
              maxLength={3000}
              placeholder="Mô tả ngắn vấn đề bạn đang gặp phải. Chỉ bạn và chuyên viên phụ trách mới đọc được..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={creating}
              className="yts-btn-primary min-h-[44px] px-5 py-2 text-sm disabled:opacity-50"
            >
              {creating ? 'Đang gửi phiếu...' : 'Gửi phiếu hỗ trợ'}
            </button>
          </div>
        </form>
      )}

      {/* Tickets Split View */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-5">
          <h2 className="font-display text-base font-bold text-slate-900">
            Danh sách phiếu của bạn ({tickets.length})
          </h2>

          {loading ? (
            <div className="h-44 animate-pulse rounded-2xl bg-slate-200/70" />
          ) : tickets.length === 0 ? (
            <div className="yts-form-card p-7 text-center">
              <FileText className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm text-slate-600">
                Bạn chưa tạo phiếu hỗ trợ nào.
              </p>
              <button
                type="button"
                onClick={() => setShowCreateForm(true)}
                className="yts-btn-primary mt-4 inline-flex min-h-[44px] items-center gap-2 px-5 py-2.5 text-sm"
              >
                <Plus className="h-4 w-4" />
                <span>Tạo phiếu đầu tiên</span>
              </button>
            </div>
          ) : (
            tickets.map((tk) => {
              const isSelected = selectedTicketId === tk.id;
              return (
                <button
                  key={tk.id}
                  type="button"
                  onClick={() => handleSelectTicket(tk.id)}
                  className={`yts-form-card w-full p-4 text-left transition ${
                    isSelected
                      ? 'border-[#0062ff] bg-blue-50/70'
                      : 'hover:border-slate-300'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                      <FileText className="h-3.5 w-3.5" />
                      <span className="font-mono text-slate-600 tabular-nums">{tk.ticketCode}</span>
                    </span>
                    <TicketStatusText status={tk.status} />
                  </div>
                  <p className="mt-1.5 font-display text-sm font-bold text-slate-900">
                    {tk.topic}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                    <span>
                      <PriorityText priority={tk.priority} />
                      {' · '}
                      {tk.identityMode === 'public' ? 'Công khai' : 'Ẩn danh'}
                    </span>
                    <span>{tk.assignedSpecialistName || 'Chờ tiếp nhận'}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-7">
          {selectedTicket ? (
            <div className="yts-form-card p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-bold text-slate-700 tabular-nums">
                      {selectedTicket.ticketCode}
                    </span>
                    <span>·</span>
                    <PriorityText priority={selectedTicket.priority} />
                    <span>·</span>
                    <span>
                      {selectedTicket.identityMode === 'public'
                        ? `Công khai (${selectedTicket.studentPublicLabel || authSession?.displayName})`
                        : 'Ẩn danh'}
                    </span>
                  </div>
                  <h2 className="mt-1 font-display text-xl font-bold text-slate-900">
                    {selectedTicket.topic}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {selectedTicket.assignedSpecialistName
                      ? `Chuyên viên phụ trách: ${selectedTicket.assignedSpecialistName}`
                      : 'Phiếu đang ở hàng chờ chuyên viên'}
                  </p>
                </div>

                <div className="flex flex-col items-end gap-2">
                  <TicketStatusText status={selectedTicket.status} />
                  {!selectedTicket.isLocked && (
                    <div className="flex flex-wrap gap-2">
                      {selectedTicket.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => setConfirmAction('cancelled')}
                          className="min-h-[38px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Hủy phiếu
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setConfirmAction('closed')}
                        className="min-h-[38px] rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                      >
                        Đóng &amp; xóa dữ liệu
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {selectedTicket.purgeStatus === 'purged' || selectedTicket.isLocked ? (
                <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-sm text-slate-700">
                  <div className="flex items-start gap-2.5">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-teal-800" />
                    <div>
                      <p className="font-bold text-slate-900">
                        Phiếu đã kết thúc và xóa sạch nội dung + media Cloudinary
                      </p>
                      <p className="mt-1 font-mono text-xs text-slate-600 tabular-nums">
                        Đã xóa {selectedTicket.deletedMessagesCount} tin nhắn ·{' '}
                        {selectedTicket.deletedAttachmentsCount} tệp đính kèm
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mt-4 max-h-[400px] space-y-3 overflow-y-auto pr-1">
                    {ticketMessages.map((msg) => {
                      const isMine = msg.senderRole === 'STUDENT';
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
                          className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
                              isMine
                                ? 'bg-[#0062ff] text-white'
                                : 'border border-slate-200 bg-slate-50 text-slate-900'
                            }`}
                          >
                            <div
                              className={`mb-1 text-[11px] ${
                                isMine ? 'text-blue-100' : 'text-slate-500'
                              }`}
                            >
                              {msg.senderLabel} ·{' '}
                              {new Date(msg.createdAt).toLocaleTimeString('vi-VN', {
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </div>
                            <p className="whitespace-pre-line leading-relaxed">{msg.content}</p>
                            {msg.attachmentMeta && <AttachmentViewer meta={msg.attachmentMeta} />}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <form
                    onSubmit={handleReply}
                    className="mt-4 space-y-2.5 border-t border-slate-100 pt-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {attachmentsAllowed && (
                        <>
                          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                            <Paperclip className="h-4 w-4 text-[#0062ff]" />
                            <span>{uploading ? 'Đang tải...' : 'Ảnh/Video'}</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                              onChange={handleUploadInput}
                              disabled={uploading || sendingReply}
                              className="hidden"
                            />
                          </label>
                          <VoiceRecorderControl
                            disabled={uploading || sendingReply}
                            busy={uploading}
                            onSendAudio={async (file, durationSeconds) => {
                              await handleUploadFile(file, durationSeconds);
                            }}
                          />
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Nhập phản hồi gửi chuyên viên..."
                        className="min-h-[44px] min-w-[180px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
                      />
                      <button
                        type="submit"
                        disabled={sendingReply || !replyText.trim()}
                        className="yts-btn-primary inline-flex min-h-[44px] items-center gap-1.5 px-5 py-2.5 text-sm disabled:opacity-50"
                      >
                        <Send className="h-4 w-4" />
                        <span>Gửi</span>
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          ) : (
            <div className="yts-form-card flex h-full min-h-[280px] flex-col items-center justify-center p-8 text-center">
              <FileText className="h-9 w-9 text-[#0062ff]/50" />
              <p className="mt-3 font-display text-base font-bold text-slate-900">
                Chọn phiếu bên trái để xem nội dung trao đổi
              </p>
              <p className="mt-1 max-w-sm text-sm text-slate-500">
                Bạn có thể tạo phiếu mới trực tiếp hoặc nhờ Trợ lý AI hỏi từng bước và lập giúp.
              </p>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={confirmAction !== null}
        title={confirmAction === 'closed' ? 'Đóng & xóa dữ liệu phiếu?' : 'Hủy phiếu hỗ trợ?'}
        description="Toàn bộ tin nhắn mã hóa và ảnh/video/âm thanh trên Cloudinary trong phiếu sẽ bị xóa vĩnh viễn và không thể khôi phục."
        confirmLabel={confirmAction === 'closed' ? 'Xác nhận đóng & xóa' : 'Xác nhận hủy phiếu'}
        busy={actionBusy}
        onConfirm={() => void executeTicketStatusUpdate()}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}

export function TicketsPage() {
  return (
    <RoleGuard allowedRoles={['STUDENT']}>
      <ConsentGate requirePurpose="specialistHandoff">
        <TicketsPageInner />
      </ConsentGate>
    </RoleGuard>
  );
}
