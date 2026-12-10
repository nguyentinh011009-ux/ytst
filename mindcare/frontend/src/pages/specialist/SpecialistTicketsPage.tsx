import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Send, Paperclip, Lock, ArrowRightLeft, Trash2, AlertTriangle } from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { ConfirmModal } from '../../components/ConfirmModal';
import { PriorityText, TicketStatusText } from '../../components/StatusText';
import { AttachmentViewer } from '../../components/AttachmentViewer';
import { VoiceRecorderControl } from '../../components/VoiceRecorderControl';
import { StudentProfileCard } from '../../components/StudentProfileCard';
import { mindCareApi } from '../../services/api';
import { useAuth } from '../../auth/AuthContext';
import type {
  SessionMessage,
  SpecialistAvailability,
  SupportTicket,
  TicketStatus
} from '@shared/types';

type TicketFilterTab = 'all' | 'alerts' | 'pending' | 'mine';

function isAlertTicket(tk: SupportTicket): boolean {
  return Boolean(tk.isEmergencyAlert || tk.priority === 'urgent' || tk.source === 'ai_emergency_alert');
}

function SpecialistTicketsInner() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { session: authSession } = useAuth();
  const initialTabParam = searchParams.get('tab');
  const [filterTab, setFilterTab] = useState<TicketFilterTab>(
    initialTabParam === 'alerts' || initialTabParam === 'pending' || initialTabParam === 'mine'
      ? initialTabParam
      : 'all'
  );
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [colleagues, setColleagues] = useState<
    Array<{ id: string; fullName: string; title: string; availability: SpecialistAvailability }>
  >([]);
  const initialTicketId = searchParams.get('ticketId') || searchParams.get('ticket');
  const [selectedId, setSelectedId] = useState<string | null>(initialTicketId);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<SessionMessage[]>([]);
  const [reply, setReply] = useState('');
  const [transferTarget, setTransferTarget] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SupportTicket | null>(null);
  const [deleting, setDeleting] = useState(false);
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
    const paramId = searchParams.get('ticketId') || searchParams.get('ticket');
    if (paramId && paramId !== selectedId) {
      setSelectedId(paramId);
    }
    const paramTab = searchParams.get('tab');
    if (
      paramTab === 'alerts' ||
      paramTab === 'pending' ||
      paramTab === 'mine' ||
      paramTab === 'all'
    ) {
      setFilterTab(paramTab);
    }
  }, [searchParams, selectedId]);

  const alertCount = useMemo(
    () => tickets.filter((t) => isAlertTicket(t) && !t.isLocked).length,
    [tickets]
  );
  const pendingCount = useMemo(
    () => tickets.filter((t) => t.status === 'pending').length,
    [tickets]
  );
  const mineCount = useMemo(
    () =>
      tickets.filter(
        (t) => t.assignedSpecialistId === authSession?.specialistId && !t.isLocked
      ).length,
    [tickets, authSession?.specialistId]
  );

  const visibleTickets = useMemo(() => {
    if (filterTab === 'alerts') return tickets.filter((t) => isAlertTicket(t));
    if (filterTab === 'pending') return tickets.filter((t) => t.status === 'pending');
    if (filterTab === 'mine') {
      return tickets.filter((t) => t.assignedSpecialistId === authSession?.specialistId);
    }
    return tickets;
  }, [tickets, filterTab, authSession?.specialistId]);

  const switchFilterTab = (tab: TicketFilterTab) => {
    setFilterTab(tab);
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    if (selectedId) {
      void loadDetail(selectedId);
    } else {
      setSelectedTicket(null);
      setMessages([]);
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
          `Đã hoàn tất phiếu và xóa ${res.purgeResult.deletedMessagesCount} tin nhắn, ${res.purgeResult.deletedAttachmentsCount} tệp đính kèm.`
        );
      } else {
        setNotice('Đã cập nhật trạng thái phiếu.');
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

  const handleUploadFile = async (file: File, durationSeconds?: number) => {
    if (!selectedId) return;
    setBusy(true);
    setError(null);
    try {
      await mindCareApi.uploadAttachment('ticket', selectedId, file, {
        portalHint: 'specialist',
        durationSeconds
      });
      await loadDetail(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải tệp lên.');
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedId) return;
    try {
      await handleUploadFile(file);
    } catch {
      // Handled in handleUploadFile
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

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await mindCareApi.deleteTicketPermanently(deleteTarget.id, 'specialist');
      setNotice(`Đã xóa vĩnh viễn phiếu ${deleteTarget.ticketCode}.`);
      if (selectedId === deleteTarget.id) {
        setSelectedId(null);
        setSelectedTicket(null);
        setMessages([]);
      }
      setDeleteTarget(null);
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa vĩnh viễn phiếu.');
    } finally {
      setDeleting(false);
    }
  };

  const isAssignedToMe =
    selectedTicket?.assignedSpecialistId === authSession?.specialistId;

  return (
    <div>
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-bold tracking-wider text-[#0062ff] uppercase">
          Hàng chờ &amp; Theo dõi chuyên môn
        </p>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-[#1e293b] sm:text-3xl">
          Xử lý phiếu hỗ trợ học sinh
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Chuyên viên có thể tiếp nhận, trao đổi hoặc xóa vĩnh viễn phiếu khi cần thiết.
        </p>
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

      {/* Filter Tabs including Cảnh báo */}
      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => switchFilterTab('all')}
          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
            filterTab === 'all'
              ? 'border-[#0062ff] bg-[#0062ff] text-white'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <span>Tất cả ({tickets.length})</span>
        </button>

        <button
          type="button"
          onClick={() => switchFilterTab('alerts')}
          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
            filterTab === 'alerts'
              ? 'border-rose-600 bg-rose-600 text-white'
              : alertCount > 0
                ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          <span>Cảnh báo khẩn ({alertCount})</span>
        </button>

        <button
          type="button"
          onClick={() => switchFilterTab('pending')}
          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
            filterTab === 'pending'
              ? 'border-[#0062ff] bg-[#0062ff] text-white'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <span>Đang chờ ({pendingCount})</span>
        </button>

        <button
          type="button"
          onClick={() => switchFilterTab('mine')}
          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
            filterTab === 'mine'
              ? 'border-[#0062ff] bg-[#0062ff] text-white'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <span>Của tôi ({mineCount})</span>
        </button>
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-12">
        {/* Queue list */}
        <div className="space-y-3 lg:col-span-5">
          {loading ? (
            <div className="h-44 animate-pulse rounded-2xl bg-slate-200/70" />
          ) : visibleTickets.length === 0 ? (
            <div className="yts-form-card p-6 text-sm text-slate-500">
              Không có phiếu nào trong mục lọc này.
            </div>
          ) : (
            visibleTickets.map((tk) => {
              const urgentFlag = isAlertTicket(tk);
              return (
                <button
                  key={tk.id}
                  type="button"
                  onClick={() => setSelectedId(tk.id)}
                  className={`w-full rounded-2xl border p-4 text-left shadow-xs transition ${
                    selectedId === tk.id
                      ? urgentFlag
                        ? 'border-rose-500 bg-rose-50/50'
                        : 'border-[#0062ff] bg-blue-50/40'
                      : urgentFlag
                        ? 'border-rose-200 bg-rose-50/25 hover:border-rose-300'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-slate-600 tabular-nums">
                        {tk.ticketCode}
                      </span>
                      {urgentFlag && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white uppercase">
                          <AlertTriangle className="h-2.5 w-2.5" />
                          Cảnh báo
                        </span>
                      )}
                    </div>
                    <TicketStatusText status={tk.status} />
                  </div>
                  <p className="mt-1.5 font-display text-sm font-bold text-slate-900">
                    {tk.topic}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-xs text-slate-500">
                    <PriorityText priority={tk.priority} />
                    <span>
                      {(tk.identityMode === 'public' || urgentFlag) && tk.studentPublicLabel
                        ? tk.studentPublicLabel
                        : urgentFlag && tk.studentProfile?.fullName
                          ? `${tk.studentProfile.fullName}${tk.studentProfile.className ? ` (${tk.studentProfile.className})` : ''}`
                          : 'Học sinh ẩn danh'}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Phụ trách: {tk.assignedSpecialistName || 'Chưa có người nhận'}
                  </p>
                </button>
              );
            })
          )}
        </div>

        {/* Detail & actions */}
        <div className="lg:col-span-7">
          {selectedTicket ? (
            <div className="yts-form-card p-6">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <p className="font-mono text-xs text-slate-500 tabular-nums">
                    {selectedTicket.ticketCode} ·{' '}
                    {selectedTicket.identityMode === 'public' && selectedTicket.studentPublicLabel
                      ? `Công khai: ${selectedTicket.studentPublicLabel}`
                      : `Ẩn danh (${selectedTicket.studentPseudoId})`}
                  </p>
                  <h2 className="mt-1 font-display text-xl font-bold text-slate-900">
                    {selectedTicket.topic}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <TicketStatusText status={selectedTicket.status} />
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(selectedTicket)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Xóa vĩnh viễn</span>
                  </button>
                </div>
              </div>

              <div className="mt-4">
                <StudentProfileCard
                  profile={selectedTicket.studentProfile}
                  identityMode={selectedTicket.identityMode}
                  isEmergency={isAlertTicket(selectedTicket)}
                />
              </div>

              {!selectedTicket.isLocked && (
                <div className="mt-4 flex flex-wrap items-center gap-2 border-b border-slate-100 pb-4">
                  {selectedTicket.status === 'pending' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleStatusChange('in_progress')}
                      className="yts-btn-primary px-4 py-2 text-xs disabled:opacity-50"
                    >
                      Tiếp nhận xử lý phiếu này
                    </button>
                  )}
                  {isAssignedToMe && selectedTicket.status !== 'waiting_student' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleStatusChange('waiting_student')}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Chờ học sinh
                    </button>
                  )}
                  {isAssignedToMe && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleStatusChange('resolved')}
                        className="rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100"
                      >
                        Hoàn tất &amp; Xóa nội dung
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleStatusChange('closed')}
                        className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        Đóng phiếu &amp; Xóa nội dung
                      </button>
                    </>
                  )}
                </div>
              )}

              {isAssignedToMe && !selectedTicket.isLocked && colleagues.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-b border-slate-100 pb-3 text-xs">
                  <ArrowRightLeft className="h-3.5 w-3.5 text-slate-500" />
                  <span className="font-medium text-slate-600">Chuyển tiếp đồng nghiệp:</span>
                  <select
                    value={transferTarget}
                    onChange={(e) => setTransferTarget(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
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
                    className="rounded-lg border border-slate-300 px-3 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Chuyển tiếp
                  </button>
                </div>
              )}

              {selectedTicket.purgeStatus === 'purged' || selectedTicket.isLocked ? (
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                  <div className="flex items-start gap-2.5">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                    <div>
                      <p className="font-bold text-slate-900">
                        Nội dung phiếu đã được xóa sau khi kết thúc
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
                  <div className="mt-4 max-h-[380px] space-y-3 overflow-y-auto pr-1">
                    {messages.map((msg) => {
                      const isMine = msg.senderRole === 'SPECIALIST';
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

                  {isAssignedToMe ? (
                    <form
                      onSubmit={handleReply}
                      className="mt-4 space-y-2.5 border-t border-slate-100 pt-4"
                    >
                      {authSession?.activeCapabilities.attachmentsEnabled !== false && (
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                            <Paperclip className="h-4 w-4 text-[#0062ff]" />
                            <span>Ảnh/Video</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                              onChange={handleUpload}
                              disabled={busy}
                              className="hidden"
                            />
                          </label>
                          <VoiceRecorderControl
                            disabled={busy}
                            busy={busy}
                            onSendAudio={async (file, durationSeconds) => {
                              await handleUploadFile(file, durationSeconds);
                            }}
                          />
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={reply}
                          onChange={(e) => setReply(e.target.value)}
                          placeholder="Nhập phản hồi gửi học sinh..."
                          className="min-h-[44px] min-w-[180px] flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                        />
                        <button
                          type="submit"
                          disabled={busy || !reply.trim()}
                          className="yts-btn-primary inline-flex min-h-[44px] items-center gap-1.5 px-5 py-2.5 text-sm disabled:opacity-50"
                        >
                          <Send className="h-4 w-4" />
                          <span>Gửi</span>
                        </button>
                      </div>
                    </form>
                  ) : (
                    <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                      Nhấn &ldquo;Tiếp nhận xử lý phiếu này&rdquo; để bắt đầu trả lời học sinh.
                    </p>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="yts-form-card p-8 text-center text-sm text-slate-500">
              Chọn một phiếu để xem nội dung và xử lý.
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={deleteTarget !== null}
        title={`Xóa vĩnh viễn phiếu ${deleteTarget?.ticketCode || ''}?`}
        description="Phiếu hỗ trợ, toàn bộ tin nhắn mã hóa và khóa giải mã sẽ bị xóa vĩnh viễn khỏi cơ sở dữ liệu và không thể hoàn tác."
        confirmLabel="Xóa vĩnh viễn"
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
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
