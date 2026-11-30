import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Send, Paperclip, Lock, ArrowRightLeft } from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { PriorityText, TicketStatusText } from '../../components/StatusText';
import { AttachmentViewer } from '../../components/AttachmentViewer';
import { mindCareApi } from '../../services/api';
import { useAuth } from '../../auth/AuthContext';
import type {
  SessionMessage,
  SpecialistAvailability,
  SupportTicket,
  TicketStatus
} from '@shared/types';

function SpecialistTicketsInner() {
  const [searchParams] = useSearchParams();
  const { session: authSession } = useAuth();
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [colleagues, setColleagues] = useState<
    Array<{ id: string; fullName: string; title: string; availability: SpecialistAvailability }>
  >([]);
  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get('ticketId'));
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<SessionMessage[]>([]);
  const [reply, setReply] = useState('');
  const [transferTarget, setTransferTarget] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    try {
      const res = await mindCareApi.getSpecialistOverview();
      setTickets(res.queueTickets);
      setColleagues(res.colleagues);
      if (!selectedId && res.queueTickets.length > 0) {
        setSelectedId(res.queueTickets[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách phiếu.');
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  const loadDetail = useCallback(async (id: string) => {
    try {
      const res = await mindCareApi.getTicketDetail(id, 'specialist');
      setSelectedTicket(res.ticket);
      setMessages(res.messages);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải nội dung phiếu.');
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    if (selectedId) {
      void loadDetail(selectedId);
    }
  }, [selectedId, loadDetail]);

  const handleStatusChange = async (nextStatus: TicketStatus) => {
    if (!selectedId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await mindCareApi.updateTicketStatus(selectedId, nextStatus, 'specialist');
      setSelectedTicket(res.ticket);
      if (res.purgeResult) {
        setMessages([]);
        setNotice(
          `Đã hoàn tất phiếu (${nextStatus}) và xóa ${res.purgeResult.deletedMessagesCount} tin nhắn, ${res.purgeResult.deletedAttachmentsCount} tệp đính kèm cùng khóa phiên.`
        );
      } else {
        setNotice(`Đã cập nhật trạng thái phiếu sang "${nextStatus}".`);
        await loadDetail(selectedId);
      }
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái phiếu.');
    } finally {
      setBusy(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !reply.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await mindCareApi.sendTicketMessage(selectedId, reply.trim(), 'specialist');
      setReply('');
      await loadDetail(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi phản hồi.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedId) return;
    setBusy(true);
    setError(null);
    try {
      await mindCareApi.uploadAttachment('ticket', selectedId, file);
      await loadDetail(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải tệp lên.');
    } finally {
      setBusy(false);
    }
  };

  const handleTransfer = async () => {
    if (!selectedId || !transferTarget) return;
    setBusy(true);
    setError(null);
    try {
      const res = await mindCareApi.transferTicket(selectedId, transferTarget);
      setSelectedTicket(res.ticket);
      setNotice('Đã chuyển tiếp phiếu cho chuyên viên khác.');
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể chuyển tiếp phiếu.');
    } finally {
      setBusy(false);
    }
  };

  const isAssignedToMe =
    selectedTicket?.assignedSpecialistId === authSession?.specialistId;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="font-display text-2xl font-semibold text-slate-900">
        Xử lý phiếu hỗ trợ học sinh
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        Chỉ chuyên viên tiếp nhận hoặc được phân công mới đọc được nội dung trao đổi trong phiếu. Phiếu đóng/hoàn tất sẽ tự động xóa nội dung.
      </p>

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

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Queue list */}
        <div className="space-y-2.5 lg:col-span-5">
          {loading ? (
            <div className="h-44 animate-pulse rounded-xl bg-slate-200/70" />
          ) : tickets.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
              Hàng chờ phiếu hiện đang trống.
            </div>
          ) : (
            tickets.map((tk) => (
              <button
                key={tk.id}
                type="button"
                onClick={() => setSelectedId(tk.id)}
                className={`w-full rounded-xl border p-4 text-left transition ${
                  selectedId === tk.id
                    ? 'border-sky-600 bg-sky-50/40'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {tk.ticketCode}
                  </span>
                  <TicketStatusText status={tk.status} />
                </div>
                <p className="mt-1 font-display text-sm font-semibold text-slate-900">
                  {tk.topic}
                </p>
                <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                  <PriorityText priority={tk.priority} />
                  <span>{tk.assignedSpecialistName || 'Chưa có người nhận'}</span>
                </div>
              </button>
            ))
          )}
        </div>

        {/* Detail & actions */}
        <div className="lg:col-span-7">
          {selectedTicket ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <p className="font-mono text-xs text-slate-500 tabular-nums">
                    {selectedTicket.ticketCode} · Mã ẩn danh {selectedTicket.studentPseudoId}
                  </p>
                  <h2 className="mt-1 font-display text-lg font-semibold text-slate-900">
                    {selectedTicket.topic}
                  </h2>
                </div>
                <TicketStatusText status={selectedTicket.status} />
              </div>

              {/* Action bar for specialist */}
              {!selectedTicket.isLocked && (
                <div className="mt-4 flex flex-wrap items-center gap-2 border-b border-slate-100 pb-4">
                  {selectedTicket.status === 'pending' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleStatusChange('in_progress')}
                      className="rounded-lg bg-sky-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-50"
                    >
                      Tiếp nhận xử lý phiếu này
                    </button>
                  )}
                  {isAssignedToMe && selectedTicket.status !== 'waiting_student' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleStatusChange('waiting_student')}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Chuyển sang Chờ học sinh
                    </button>
                  )}
                  {isAssignedToMe && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleStatusChange('resolved')}
                        className="rounded-lg border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-100"
                      >
                        Đánh dấu Đã xử lý & Xóa nội dung
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleStatusChange('closed')}
                        className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100"
                      >
                        Đóng phiếu & Xóa nội dung
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Transfer specialist */}
              {isAssignedToMe && !selectedTicket.isLocked && colleagues.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-b border-slate-100 pb-3 text-xs">
                  <ArrowRightLeft className="h-3.5 w-3.5 text-slate-500" />
                  <span className="text-slate-600">Chuyển tiếp đồng nghiệp:</span>
                  <select
                    value={transferTarget}
                    onChange={(e) => setTransferTarget(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                  >
                    <option value="">Chọn chuyên viên...</option>
                    {colleagues.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName} ({c.availability})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy || !transferTarget}
                    onClick={() => void handleTransfer()}
                    className="rounded border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Chuyển tiếp
                  </button>
                </div>
              )}

              {/* Thread */}
              {selectedTicket.purgeStatus === 'purged' || selectedTicket.isLocked ? (
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                  <div className="flex items-start gap-2.5">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                    <div>
                      <p className="font-medium text-slate-900">
                        Nội dung phiếu đã được xóa vĩnh viễn sau khi kết thúc
                      </p>
                      <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                        Đã xóa {selectedTicket.deletedMessagesCount} tin nhắn ·{' '}
                        {selectedTicket.deletedAttachmentsCount} tệp ·{' '}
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
                      const isMine = msg.senderRole === 'SPECIALIST';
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

                  {isAssignedToMe ? (
                    <form
                      onSubmit={handleReply}
                      className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4"
                    >
                      {authSession?.activeCapabilities.attachmentsEnabled && (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                          <Paperclip className="h-4 w-4" />
                          <span>Ảnh/Video</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                            onChange={handleUpload}
                            disabled={busy}
                            className="hidden"
                          />
                        </label>
                      )}
                      <input
                        type="text"
                        value={reply}
                        onChange={(e) => setReply(e.target.value)}
                        placeholder="Nhập phản hồi gửi học sinh..."
                        className="min-w-[180px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <button
                        type="submit"
                        disabled={busy || !reply.trim()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-50"
                      >
                        <Send className="h-4 w-4" />
                        <span>Gửi</span>
                      </button>
                    </form>
                  ) : (
                    <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                      Nhấn "Tiếp nhận xử lý phiếu này" để bắt đầu trả lời học sinh.
                    </p>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Chọn một phiếu để xem nội dung và xử lý.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function SpecialistTicketsPage() {
  return (
    <RoleGuard allowedRoles={['SPECIALIST']}>
      <SpecialistTicketsInner />
    </RoleGuard>
  );
}
