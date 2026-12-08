import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  MessageSquareHeart,
  Clock,
  Send,
  Paperclip,
  Lock,
  Plus,
  ArrowRight,
  FileText,
  MessageCircle,
  LifeBuoy,
  ShieldCheck
} from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { ConsentGate } from '../../components/ConsentGate';
import { ConfirmModal } from '../../components/ConfirmModal';
import { PriorityText, SessionStatusText, TicketStatusText } from '../../components/StatusText';
import { AttachmentViewer } from '../../components/AttachmentViewer';
import { mindCareApi } from '../../services/api';
import { useAuth } from '../../auth/AuthContext';
import { formatStudentPublicLabel } from '../../utils/aiSupportFlow';
import { PSYCHOLOGY_PORTAL_SHORT_NAME, SUPPORT_TOPICS } from '@shared/constants';
import type {
  CounselingSession,
  IdentityMode,
  SessionMessage,
  SupportTicket,
  TicketPriority
} from '@shared/types';

type HubItem =
  | { kind: 'session'; id: string; sortDate: string; data: CounselingSession }
  | { kind: 'ticket'; id: string; sortDate: string; data: SupportTicket };

function SupportHubInner() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { session: authSession } = useAuth();

  const [operatingHoursText, setOperatingHoursText] = useState<string>('');
  const [sessions, setSessions] = useState<CounselingSession[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [filterKind, setFilterKind] = useState<'all' | 'session' | 'ticket'>('all');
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

  const loadHub = useCallback(async () => {
    try {
      const [availRes, sesRes, tkRes] = await Promise.all([
        mindCareApi.getAvailability(),
        mindCareApi.listMySessions(),
        mindCareApi.listMyTickets()
      ]);
      setOperatingHoursText(availRes.operatingHoursText);
      setSessions(sesRes.sessions);
      setTickets(tkRes.tickets);

      const urlTicketId = searchParams.get('ticket');
      if (urlTicketId && tkRes.tickets.some((t) => t.id === urlTicketId)) {
        setSelectedTicketId(urlTicketId);
      } else if (!selectedTicketId && tkRes.tickets.length > 0) {
        setSelectedTicketId(tkRes.tickets[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải trung tâm hỗ trợ.');
    } finally {
      setLoading(false);
    }
  }, [searchParams, selectedTicketId]);

  const loadTicketDetail = useCallback(async (id: string) => {
    try {
      const res = await mindCareApi.getTicketDetail(id);
      setSelectedTicket(res.ticket);
      setTicketMessages(res.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải chi tiết phiếu hỗ trợ.');
    }
  }, []);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  useEffect(() => {
    if (selectedTicketId) {
      void loadTicketDetail(selectedTicketId);
    } else {
      setSelectedTicket(null);
      setTicketMessages([]);
    }
  }, [selectedTicketId, loadTicketDetail]);

  const unifiedItems = useMemo<HubItem[]>(() => {
    const merged: HubItem[] = [
      ...sessions.map((s) => ({
        kind: 'session' as const,
        id: s.id,
        sortDate: s.createdAt,
        data: s
      })),
      ...tickets.map((t) => ({
        kind: 'ticket' as const,
        id: t.id,
        sortDate: t.updatedAt || t.createdAt,
        data: t
      }))
    ];
    merged.sort((a, b) => b.sortDate.localeCompare(a.sortDate));
    if (filterKind === 'all') return merged;
    return merged.filter((item) => item.kind === filterKind);
  }, [sessions, tickets, filterKind]);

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
      await loadHub();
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
      await mindCareApi.sendTicketMessage(selectedTicketId, replyText.trim());
      setReplyText('');
      await loadTicketDetail(selectedTicketId);
      await loadHub();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi phản hồi.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedTicketId) return;
    setUploading(true);
    setError(null);
    try {
      await mindCareApi.uploadAttachment('ticket', selectedTicketId, file);
      await loadTicketDetail(selectedTicketId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải tệp lên.');
    } finally {
      setUploading(false);
    }
  };

  const executeTicketStatusUpdate = async () => {
    if (!selectedTicketId || !confirmAction) return;
    setActionBusy(true);
    setError(null);
    try {
      const res = await mindCareApi.updateTicketStatus(selectedTicketId, confirmAction);
      setSelectedTicket(res.ticket);
      setTicketMessages([]);
      setNotice(
        `Đã ${confirmAction === 'closed' ? 'đóng' : 'hủy'} phiếu và xóa ${
          res.purgeResult?.deletedMessagesCount ?? 0
        } tin nhắn tạm thời.`
      );
      setConfirmAction(null);
      await loadHub();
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

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* Top Action Header — Strictly two student entry actions: Tạo phiếu hỗ trợ & Trò chuyện */}
      <div className="yts-form-card flex flex-col justify-between gap-5 p-6 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-bold tracking-wider text-[#0062ff] uppercase">
            {PSYCHOLOGY_PORTAL_SHORT_NAME}
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-[#1e293b] sm:text-3xl">
            Trung tâm hỗ trợ
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>AI lắng nghe &amp; điều phối phù hợp khi bạn bắt đầu trò chuyện</span>
            </span>
            {operatingHoursText && (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[#0062ff]" />
                <span>{operatingHoursText}</span>
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
          >
            <Plus className="h-4 w-4" />
            <span>{showCreateForm ? 'Đóng biểu mẫu' : 'Tạo phiếu hỗ trợ'}</span>
          </button>
          <Link
            to="/support/chat"
            className="yts-btn-primary inline-flex items-center gap-2 px-6 py-3 text-sm"
          >
            <MessageSquareHeart className="h-4 w-4" />
            <span>Trò chuyện</span>
          </Link>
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
        <form onSubmit={handleCreateTicket} className="yts-form-card mt-5 p-6">
          <h2 className="font-display text-lg font-bold text-[#1e293b]">
            Tạo phiếu hỗ trợ mới
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="hub-tk-topic" className="block text-xs font-bold text-slate-700 uppercase">
                Chủ đề
              </label>
              <select
                id="hub-tk-topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              >
                {SUPPORT_TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="hub-tk-priority" className="block text-xs font-bold text-slate-700 uppercase">
                Mức độ ưu tiên
              </label>
              <select
                id="hub-tk-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              >
                <option value="normal">Thông thường</option>
                <option value="priority">Ưu tiên</option>
                <option value="urgent">Khẩn cấp</option>
              </select>
            </div>
            <div>
              <span className="block text-xs font-bold text-slate-700 uppercase">
                Chế độ hiển thị danh tính
              </span>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIdentityMode('anonymous')}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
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
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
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
            <label htmlFor="hub-tk-msg" className="block text-xs font-bold text-slate-700 uppercase">
              Nội dung chia sẻ
            </label>
            <textarea
              id="hub-tk-msg"
              rows={3}
              value={initialMessage}
              onChange={(e) => setInitialMessage(e.target.value)}
              maxLength={3000}
              placeholder="Mô tả ngắn vấn đề bạn đang gặp phải. Chỉ bạn và chuyên viên phụ trách mới đọc được..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <Link
              to="/support/chat?intake=ticket"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Hoặc để AI hỏi &amp; tạo giúp
            </Link>
            <button
              type="submit"
              disabled={creating}
              className="yts-btn-primary px-5 py-2.5 text-sm disabled:opacity-50"
            >
              {creating ? 'Đang gửi phiếu...' : 'Gửi phiếu hỗ trợ'}
            </button>
          </div>
        </form>
      )}

      {/* Unified Sessions + Tickets Split View */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Left: Unified History List */}
        <div className="space-y-3 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-slate-900">
              Lịch sử phiên &amp; phiếu ({unifiedItems.length})
            </h2>
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 text-xs font-semibold">
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 'session', label: 'Trò chuyện' },
                  { id: 'ticket', label: 'Phiếu' }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterKind(tab.id)}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    filterKind === tab.id
                      ? 'bg-[#0062ff] text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="h-44 animate-pulse rounded-2xl bg-slate-200/70" />
          ) : unifiedItems.length === 0 ? (
            <div className="yts-form-card p-7 text-center">
              <p className="text-sm text-slate-600">
                Bạn chưa có phiên trò chuyện hoặc phiếu hỗ trợ nào.
              </p>
              <Link
                to="/support/chat"
                className="yts-btn-primary mt-4 inline-flex items-center gap-2 px-5 py-2.5 text-sm"
              >
                <MessageSquareHeart className="h-4 w-4" />
                <span>Trò chuyện ngay</span>
              </Link>
            </div>
          ) : (
            unifiedItems.map((item) => {
              if (item.kind === 'session') {
                const ses = item.data;
                return (
                  <div
                    key={`ses-${ses.id}`}
                    className="yts-form-card p-4 transition hover:border-[#0062ff]/50"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0062ff]">
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>Phiên 1-1 ·</span>
                        <span className="font-mono text-slate-500 tabular-nums">{ses.sessionCode}</span>
                      </span>
                      <SessionStatusText status={ses.status} />
                    </div>
                    <p className="mt-1.5 font-display text-sm font-bold text-slate-900">
                      {ses.topic}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span>
                        <PriorityText priority={ses.priority} />
                        {' · '}
                        {ses.identityMode === 'public' ? 'Công khai' : 'Ẩn danh'}
                        {' · '}
                        {ses.specialistName || 'Chờ chuyên viên'}
                      </span>
                      {ses.convertedTicketId ? (
                        <button
                          type="button"
                          onClick={() => handleSelectTicket(ses.convertedTicketId!)}
                          className="inline-flex items-center gap-1 font-bold text-[#0062ff] hover:underline"
                        >
                          <span>Mở phiếu đã chuyển</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <Link
                          to={`/session/${ses.id}`}
                          className="inline-flex items-center gap-1 font-bold text-[#0062ff] hover:underline"
                        >
                          <span>Mở phòng</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                );
              }

              const tk = item.data;
              const isSelected = selectedTicketId === tk.id;
              return (
                <button
                  key={`tk-${tk.id}`}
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
                      <span>Phiếu ·</span>
                      <span className="font-mono text-slate-500 tabular-nums">{tk.ticketCode}</span>
                    </span>
                    <TicketStatusText status={tk.status} />
                  </div>
                  <p className="mt-1.5 font-display text-sm font-bold text-slate-900">
                    {tk.topic}
                  </p>
                  <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500">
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

        {/* Right: Active Ticket Thread Workspace */}
        <div className="lg:col-span-7">
          {selectedTicket ? (
            <div className="yts-form-card p-6">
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
                          className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Hủy phiếu
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setConfirmAction('closed')}
                        className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100"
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
                        Phiếu đã kết thúc và xóa sạch nội dung nhạy cảm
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
                  <div className="mt-4 max-h-[380px] space-y-3 overflow-y-auto pr-1">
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
                    className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4"
                  >
                    {authSession?.activeCapabilities.attachmentsEnabled && (
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                        <Paperclip className="h-4 w-4" />
                        <span>{uploading ? 'Đang tải...' : 'Ảnh/Video'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                          onChange={handleUpload}
                          disabled={uploading}
                          className="hidden"
                        />
                      </label>
                    )}
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Nhập phản hồi gửi chuyên viên..."
                      className="min-w-[180px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={sendingReply || !replyText.trim()}
                      className="yts-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-sm disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                      <span>Gửi</span>
                    </button>
                  </form>
                </>
              )}
            </div>
          ) : (
            <div className="yts-form-card flex h-full min-h-[300px] flex-col items-center justify-center p-8 text-center">
              <LifeBuoy className="h-9 w-9 text-[#0062ff]/50" />
              <p className="mt-3 font-display text-base font-bold text-slate-900">
                Chọn phiếu bên trái hoặc bắt đầu Trò chuyện
              </p>
              <p className="mt-1 max-w-sm text-sm text-slate-500">
                Khi vào mục Trò chuyện, AI sẽ lắng nghe trước và tự động điều phối chuyên viên hoặc tạo phiếu từng bước cho bạn.
              </p>
              <Link
                to="/support/chat"
                className="yts-btn-primary mt-5 inline-flex items-center gap-2 px-5 py-2.5 text-sm"
              >
                <MessageSquareHeart className="h-4 w-4" />
                <span>Trò chuyện ngay</span>
              </Link>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={confirmAction !== null}
        title={confirmAction === 'closed' ? 'Đóng & xóa dữ liệu phiếu?' : 'Hủy phiếu hỗ trợ?'}
        description="Toàn bộ tin nhắn mã hóa trong phiếu sẽ bị xóa vĩnh viễn theo quy trình bảo mật 9 bước và không thể khôi phục."
        confirmLabel={confirmAction === 'closed' ? 'Xác nhận đóng & xóa' : 'Xác nhận hủy phiếu'}
        busy={actionBusy}
        onConfirm={() => void executeTicketStatusUpdate()}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}

export function SupportHubPage() {
  return (
    <RoleGuard allowedRoles={['STUDENT']}>
      <ConsentGate requirePurpose="specialistHandoff">
        <SupportHubInner />
      </ConsentGate>
    </RoleGuard>
  );
}
