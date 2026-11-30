import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileText, Send, Paperclip, Lock, Plus } from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { ConsentGate } from '../../components/ConsentGate';
import { PriorityText, TicketStatusText } from '../../components/StatusText';
import { AttachmentViewer } from '../../components/AttachmentViewer';
import { mindCareApi } from '../../services/api';
import { useAuth } from '../../auth/AuthContext';
import { SUPPORT_TOPICS } from '@shared/constants';
import type { SessionMessage, SupportTicket, TicketPriority } from '@shared/types';

function TicketsInner() {
  const [searchParams] = useSearchParams();
  const { session: authSession } = useAuth();
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<SessionMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const [topic, setTopic] = useState(SUPPORT_TOPICS[0]);
  const [priority, setPriority] = useState<TicketPriority>(
    searchParams.get('priority') === 'urgent' ? 'urgent' : 'normal'
  );
  const [initialMessage, setInitialMessage] = useState('');
  const [creating, setCreating] = useState(false);

  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadTickets = useCallback(async () => {
    try {
      const res = await mindCareApi.listMyTickets();
      setTickets(res.tickets);
      if (!selectedId && res.tickets.length > 0) {
        setSelectedId(res.tickets[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách phiếu.');
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  const loadTicketDetail = useCallback(async (id: string) => {
    try {
      const res = await mindCareApi.getTicketDetail(id);
      setSelectedTicket(res.ticket);
      setMessages(res.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải chi tiết phiếu.');
    }
  }, []);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    if (selectedId) {
      void loadTicketDetail(selectedId);
    }
  }, [selectedId, loadTicketDetail]);

  const handleCreate = async (e: React.FormEvent) => {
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
        message: initialMessage.trim()
      });
      setInitialMessage('');
      setShowCreateForm(false);
      setNotice(`Đã tạo phiếu hỗ trợ ${res.ticket.ticketCode}.`);
      setSelectedId(res.ticket.id);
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
    if (!selectedId || !replyText.trim()) return;
    setSendingReply(true);
    setError(null);
    try {
      await mindCareApi.sendTicketMessage(selectedId, replyText.trim());
      setReplyText('');
      await loadTicketDetail(selectedId);
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi phản hồi.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedId) return;
    setUploading(true);
    setError(null);
    try {
      await mindCareApi.uploadAttachment('ticket', selectedId, file);
      await loadTicketDetail(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải tệp lên.');
    } finally {
      setUploading(false);
    }
  };

  const handleCloseOrCancel = async (nextStatus: 'closed' | 'cancelled') => {
    if (!selectedId) return;
    setError(null);
    try {
      const res = await mindCareApi.updateTicketStatus(selectedId, nextStatus);
      setSelectedTicket(res.ticket);
      setMessages([]);
      setNotice(
        `Đã ${nextStatus === 'closed' ? 'đóng' : 'hủy'} phiếu và xóa ${res.purgeResult?.deletedMessagesCount ?? 0} tin nhắn, ${res.purgeResult?.deletedAttachmentsCount ?? 0} tệp đính kèm.`
      );
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái phiếu.');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            Phiếu hỗ trợ tâm lý
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Gửi yêu cầu riêng tới chuyên viên tâm lý và theo dõi tiến độ 7 trạng thái minh bạch.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800"
        >
          <Plus className="h-4 w-4" />
          <span>{showCreateForm ? 'Đóng biểu mẫu' : 'Tạo phiếu hỗ trợ mới'}</span>
        </button>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-4 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm text-teal-900">
          {notice}
        </div>
      )}

      {showCreateForm && (
        <form
          onSubmit={handleCreate}
          className="mt-5 rounded-2xl border border-slate-200 bg-white p-6"
        >
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Gửi phiếu hỗ trợ mới
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ticket-topic" className="block text-sm font-medium text-slate-700">
                Chủ đề
              </label>
              <select
                id="ticket-topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {SUPPORT_TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ticket-priority" className="block text-sm font-medium text-slate-700">
                Mức độ ưu tiên
              </label>
              <select
                id="ticket-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="normal">Thông thường</option>
                <option value="priority">Ưu tiên</option>
                <option value="urgent">Khẩn cấp</option>
              </select>
            </div>
          </div>

          <div className="mt-4">
            <label htmlFor="ticket-message" className="block text-sm font-medium text-slate-700">
              Nội dung muốn chia sẻ với chuyên viên
            </label>
            <textarea
              id="ticket-message"
              rows={4}
              value={initialMessage}
              onChange={(e) => setInitialMessage(e.target.value)}
              maxLength={3000}
              placeholder="Mô tả điều bạn đang gặp phải. Chỉ bạn và chuyên viên phụ trách mới đọc được nội dung này..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-sky-700 px-5 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-50"
            >
              {creating ? 'Đang gửi phiếu...' : 'Gửi phiếu hỗ trợ'}
            </button>
          </div>
        </form>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Ticket List */}
        <div className="space-y-2.5 lg:col-span-5">
          {loading ? (
            <div className="h-40 animate-pulse rounded-xl bg-slate-200/70" />
          ) : tickets.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
              Bạn chưa tạo phiếu hỗ trợ nào.
            </div>
          ) : (
            tickets.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedId(t.id)}
                className={`w-full rounded-xl border p-4 text-left transition ${
                  selectedId === t.id
                    ? 'border-sky-600 bg-sky-50/40'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-medium text-slate-500 tabular-nums">
                    {t.ticketCode}
                  </span>
                  <TicketStatusText status={t.status} />
                </div>
                <p className="mt-1.5 font-display text-sm font-semibold text-slate-900">
                  {t.topic}
                </p>
                <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                  <PriorityText priority={t.priority} />
                  <span>{t.assignedSpecialistName || 'Chờ chuyên viên nhận'}</span>
                </div>
              </button>
            ))
          )}
        </div>

        {/* Ticket Thread */}
        <div className="lg:col-span-7">
          {selectedTicket ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono tabular-nums">{selectedTicket.ticketCode}</span>
                    <span>·</span>
                    <PriorityText priority={selectedTicket.priority} />
                  </div>
                  <h2 className="mt-1 font-display text-lg font-semibold text-slate-900">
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
                    <div className="flex gap-2">
                      {selectedTicket.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void handleCloseOrCancel('cancelled')}
                          className="rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
                        >
                          Hủy phiếu
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleCloseOrCancel('closed')}
                        className="rounded border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-800 hover:bg-rose-100"
                      >
                        Đóng & xóa dữ liệu
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {selectedTicket.purgeStatus === 'purged' || selectedTicket.isLocked ? (
                <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50/60 p-4 text-sm text-slate-700">
                  <div className="flex items-start gap-2.5">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-teal-800" />
                    <div>
                      <p className="font-medium text-slate-900">
                        Phiếu đã kết thúc và xóa toàn bộ nội dung nhạy cảm
                      </p>
                      <p className="mt-1 font-mono text-xs text-slate-600 tabular-nums">
                        Đã xóa {selectedTicket.deletedMessagesCount} tin nhắn và{' '}
                        {selectedTicket.deletedAttachmentsCount} tệp đính kèm ·{' '}
                        {selectedTicket.purgedAt
                          ? new Date(selectedTicket.purgedAt).toLocaleString('vi-VN')
                          : ''}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mt-4 max-h-80 space-y-3 overflow-y-auto pr-1">
                    {messages.map((msg) => {
                      const isMine = msg.senderRole === 'STUDENT';
                      return (
                        <div
                          key={msg.id}
                          className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm ${
                              isMine
                                ? 'bg-sky-700 text-white'
                                : 'border border-slate-200 bg-slate-50 text-slate-900'
                            }`}
                          >
                            <div
                              className={`mb-1 text-[11px] ${
                                isMine ? 'text-sky-100' : 'text-slate-500'
                              }`}
                            >
                              {msg.senderLabel} ·{' '}
                              {new Date(msg.createdAt).toLocaleTimeString('vi-VN', {
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </div>
                            <p className="whitespace-pre-line">{msg.content}</p>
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
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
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
                      placeholder="Nhập phản hồi..."
                      className="min-w-[180px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={sendingReply || !replyText.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                      <span>Gửi</span>
                    </button>
                  </form>
                </>
              )}
            </div>
          ) : (
            <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 text-center">
              <FileText className="h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm text-slate-500">
                Chọn một phiếu bên trái để xem trao đổi hoặc tạo phiếu hỗ trợ mới.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function TicketsPage() {
  return (
    <RoleGuard allowedRoles={['STUDENT']}>
      <ConsentGate requirePurpose="specialistHandoff">
        <TicketsInner />
      </ConsentGate>
    </RoleGuard>
  );
}
