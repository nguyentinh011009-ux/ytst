import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  FileText,
  MessageCircle,
  PhoneCall,
  Trash2,
  ShieldAlert,
  AlertTriangle,
  Radio
} from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { ConfirmModal } from '../../components/ConfirmModal';
import { PriorityText, SessionStatusText, TicketStatusText } from '../../components/StatusText';
import { mindCareApi } from '../../services/api';
import { computeVoiceCallQueueInfo } from '../../utils/voiceCallDispatch';
import type {
  AdminSettings,
  CounselingSession,
  Specialist,
  SupportTicket,
  VoiceCallRecord
} from '@shared/types';

type AdminTab = 'tickets' | 'sessions' | 'calls';

type ConfirmTarget =
  | { kind: 'close_ticket'; item: SupportTicket }
  | { kind: 'delete_ticket'; item: SupportTicket }
  | { kind: 'close_session'; item: CounselingSession }
  | { kind: 'delete_session'; item: CounselingSession };

function getVoiceCallStatusLabel(status: VoiceCallRecord['status']): string {
  if (status === 'ringing') return 'Đang đổ chuông';
  if (status === 'connected') return 'Đang kết nối';
  if (status === 'declined') return 'Chuyên viên từ chối';
  if (status === 'missed') return 'Không trả lời';
  if (status === 'cancelled') return 'Học sinh hủy';
  return 'Đã kết thúc';
}

function AdminTicketsInner() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as AdminTab) || 'tickets';
  const [activeTab, setActiveTab] = useState<AdminTab>(
    initialTab === 'sessions' || initialTab === 'calls' ? initialTab : 'tickets'
  );

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [sessions, setSessions] = useState<CounselingSession[]>([]);
  const [voiceCalls, setVoiceCalls] = useState<VoiceCallRecord[]>([]);
  const [liveActiveCalls, setLiveActiveCalls] = useState<VoiceCallRecord[]>([]);
  const [specialists, setSpecialists] = useState<Specialist[]>([]);
  const [adminSettings, setAdminSettings] = useState<AdminSettings | null>(null);
  const [savingAutoDispatch, setSavingAutoDispatch] = useState(false);
  const [alertsOnly, setAlertsOnly] = useState(false);

  const [selectedTicketSpec, setSelectedTicketSpec] = useState<Record<string, string>>({});
  const [selectedSessionSpec, setSelectedSessionSpec] = useState<Record<string, string>>({});
  const [selectedCallSpec, setSelectedCallSpec] = useState<Record<string, string>>({});
  const [confirmTarget, setConfirmTarget] = useState<ConfirmTarget | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [tkRes, sesRes, callRes, spRes, cfgRes] = await Promise.all([
        mindCareApi.listAdminTickets(),
        mindCareApi.listAdminSessions(),
        mindCareApi.listAdminVoiceCalls(),
        mindCareApi.listAdminSpecialists(),
        mindCareApi.getAdminSettings()
      ]);
      setTickets(tkRes.tickets);
      setSessions(sesRes.sessions);
      setVoiceCalls(callRes.calls);
      setSpecialists(spRes.specialists.filter((s) => s.status === 'active'));
      setAdminSettings(cfgRes.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu điều phối.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const unsubscribe = mindCareApi.subscribeActiveVoiceCalls((calls) => {
      setLiveActiveCalls(calls);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab === 'sessions' || paramTab === 'calls' || paramTab === 'tickets') {
      setActiveTab(paramTab);
    }
  }, [searchParams]);

  const switchTab = (tab: AdminTab) => {
    setActiveTab(tab);
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const handleAssignTicket = async (ticketId: string) => {
    const specId = selectedTicketSpec[ticketId];
    if (!specId) return;
    setError(null);
    setNotice(null);
    try {
      const res = await mindCareApi.assignAdminTicket(ticketId, specId);
      const emailDetail = res.emailStatus?.detail ? ` (${res.emailStatus.detail})` : '';
      setNotice(
        `Đã phân công phiếu ${res.ticket.ticketCode} cho ${res.ticket.assignedSpecialistName}${emailDetail}.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể phân công phiếu.');
    }
  };

  const handleAssignSession = async (sessionId: string) => {
    const specId = selectedSessionSpec[sessionId];
    if (!specId) return;
    setError(null);
    setNotice(null);
    try {
      const res = await mindCareApi.assignAdminSession(sessionId, specId);
      setNotice(
        `Đã điều phối phiên 1-1 ${res.session.sessionCode} cho ${res.session.specialistName}.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể phân công phiên 1-1.');
    }
  };

  const handleDispatchVoiceCall = async (callId: string) => {
    const specId = selectedCallSpec[callId];
    if (!specId) return;
    setError(null);
    setNotice(null);
    try {
      const res = await mindCareApi.dispatchAdminVoiceCall(callId, specId);
      setNotice(
        `Đã điều phối cuộc gọi ${res.call.callCode} tới ${res.call.targetSpecialistName || 'chuyên viên'}.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể điều phối cuộc gọi thoại.');
    }
  };

  const handleToggleAutoDispatch = async () => {
    if (!adminSettings || savingAutoDispatch) return;
    setSavingAutoDispatch(true);
    setError(null);
    setNotice(null);
    try {
      const nextValue = !(adminSettings.autoDispatchVoiceCalls ?? true);
      const res = await mindCareApi.saveAdminSettings({
        ...adminSettings,
        autoDispatchVoiceCalls: nextValue
      });
      setAdminSettings(res.settings);
      setNotice(
        nextValue
          ? 'Đã bật chế độ: Admin bận · Hệ thống tự động điều phối hàng đợi cuộc gọi.'
          : 'Đã tắt tự động điều phối mặc định — Admin có thể điều phối thủ công từng cuộc gọi.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật chế độ điều phối.');
    } finally {
      setSavingAutoDispatch(false);
    }
  };

  const onlineSpecialistsCount = useMemo(
    () => specialists.filter((s) => s.availability === 'online').length,
    [specialists]
  );

  const urgentTicketsCount = useMemo(
    () =>
      tickets.filter(
        (t) => !t.isLocked && (t.isEmergencyAlert || t.priority === 'urgent')
      ).length,
    [tickets]
  );

  const displayedTickets = useMemo(() => {
    if (!alertsOnly) return tickets;
    return tickets.filter((t) => t.isEmergencyAlert || t.priority === 'urgent');
  }, [tickets, alertsOnly]);

  const mergedVoiceCalls = useMemo(() => {
    const map = new Map<string, VoiceCallRecord>();
    liveActiveCalls.forEach((c) => map.set(c.id, c));
    voiceCalls.forEach((c) => {
      if (!map.has(c.id)) map.set(c.id, c);
    });
    return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [liveActiveCalls, voiceCalls]);

  const executeConfirmAction = async () => {
    if (!confirmTarget) return;
    setActionBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (confirmTarget.kind === 'close_ticket') {
        const res = await mindCareApi.updateTicketStatus(confirmTarget.item.id, 'closed', 'admin');
        setNotice(
          `Đã đóng phiếu ${confirmTarget.item.ticketCode} và xóa ${res.purgeResult?.deletedMessagesCount ?? 0} tin nhắn, ${res.purgeResult?.deletedAttachmentsCount ?? 0} tệp/media.`
        );
      } else if (confirmTarget.kind === 'delete_ticket') {
        await mindCareApi.deleteTicketPermanently(confirmTarget.item.id, 'admin');
        setNotice(`Đã xóa vĩnh viễn phiếu ${confirmTarget.item.ticketCode} và dữ liệu liên quan.`);
      } else if (confirmTarget.kind === 'close_session') {
        const res = await mindCareApi.endSession(confirmTarget.item.id, 'admin');
        setNotice(
          `Đã kết thúc phiên ${confirmTarget.item.sessionCode} và xóa ${res.purgeResult?.deletedMessagesCount ?? 0} tin nhắn, ${res.purgeResult?.deletedAttachmentsCount ?? 0} tệp/media.`
        );
      } else if (confirmTarget.kind === 'delete_session') {
        await mindCareApi.deleteSessionPermanently(confirmTarget.item.id, 'admin');
        setNotice(`Đã xóa vĩnh viễn phiên ${confirmTarget.item.sessionCode} và dữ liệu liên quan.`);
      }
      setConfirmTarget(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thực hiện thao tác quản trị.');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div>
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-bold tracking-wider text-[#0062ff] uppercase">
          Giám sát &amp; Điều phối vận hành
        </p>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-[#1e293b] sm:text-3xl">
          Điều phối phiếu, phiên 1-1 &amp; cuộc gọi (Chỉ Metadata)
        </h1>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
          <ShieldAlert className="h-4 w-4 shrink-0 text-[#0062ff]" />
          <span>
            Quản trị viên xem trạng thái, điều phối chuyên viên, đóng xóa tạm hoặc xóa vĩnh viễn; tuyệt đối không thể mở xem nội dung chi tiết hay tệp đa phương tiện của học sinh.
          </span>
        </p>
      </div>

      {/* Tabs */}
      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => switchTab('tickets')}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition ${
            activeTab === 'tickets'
              ? 'border-[#0062ff] bg-[#0062ff] text-white shadow-xs'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <FileText className="h-4 w-4" />
          <span>Phiếu hỗ trợ ({tickets.length})</span>
        </button>

        <button
          type="button"
          onClick={() => switchTab('sessions')}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition ${
            activeTab === 'sessions'
              ? 'border-[#0062ff] bg-[#0062ff] text-white shadow-xs'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <MessageCircle className="h-4 w-4" />
          <span>Phiên trò chuyện 1-1 ({sessions.length})</span>
        </button>

        <button
          type="button"
          onClick={() => switchTab('calls')}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition ${
            activeTab === 'calls'
              ? 'border-[#0062ff] bg-[#0062ff] text-white shadow-xs'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <PhoneCall className="h-4 w-4" />
          <span>
            Cuộc gọi thoại ({mergedVoiceCalls.length}
            {liveActiveCalls.filter((c) => c.status === 'ringing').length > 0
              ? ` · ${liveActiveCalls.filter((c) => c.status === 'ringing').length} đang chờ`
              : ''}
            )
          </span>
        </button>

        {activeTab === 'tickets' && (
          <button
            type="button"
            onClick={() => setAlertsOnly((prev) => !prev)}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
              alertsOnly
                ? 'border-rose-600 bg-rose-600 text-white'
                : urgentTicketsCount > 0
                  ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <AlertTriangle className="h-4 w-4" />
            <span>Chỉ cảnh báo khẩn ({urgentTicketsCount})</span>
          </button>
        )}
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

      {loading ? (
        <div className="mt-6 h-48 animate-pulse rounded-xl bg-slate-200/70" />
      ) : activeTab === 'tickets' ? (
        displayedTickets.length === 0 ? (
          <div className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            {alertsOnly
              ? 'Không có phiếu cảnh báo khẩn cấp nào.'
              : 'Chưa có phiếu hỗ trợ nào trong hệ thống.'}
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {/* Mobile cards */}
            <div className="space-y-3 md:hidden">
              {displayedTickets.map((tk) => (
                <div key={`m-tk-${tk.id}`} className="yts-form-card space-y-3 p-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-slate-700">
                        {tk.ticketCode}
                      </span>
                      {(tk.isEmergencyAlert || tk.priority === 'urgent') && (
                        <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white uppercase">
                          Cảnh báo
                        </span>
                      )}
                    </div>
                    <TicketStatusText status={tk.status} />
                  </div>
                  <p className="font-display font-bold text-slate-900">{tk.topic}</p>
                  <div className="flex flex-wrap gap-2 text-xs text-slate-500">
                    <PriorityText priority={tk.priority} />
                    <span>·</span>
                    <span>
                      {tk.identityMode === 'public' && tk.studentPublicLabel
                        ? tk.studentPublicLabel
                        : 'Học sinh ẩn danh'}
                    </span>
                    <span>·</span>
                    <span>{tk.assignedSpecialistName || 'Chưa phân công'}</span>
                  </div>
                  {!tk.isLocked && (
                    <div className="flex flex-wrap gap-2">
                      <select
                        value={selectedTicketSpec[tk.id] || ''}
                        onChange={(e) =>
                          setSelectedTicketSpec((prev) => ({ ...prev, [tk.id]: e.target.value }))
                        }
                        className="min-h-[40px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                      >
                        <option value="">Chọn chuyên viên...</option>
                        {specialists.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.fullName}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!selectedTicketSpec[tk.id]}
                        onClick={() => void handleAssignTicket(tk.id)}
                        className="yts-btn-primary min-h-[40px] px-3 text-xs disabled:opacity-50"
                      >
                        Giao
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {!tk.isLocked && (
                      <button
                        type="button"
                        onClick={() => setConfirmTarget({ kind: 'close_ticket', item: tk })}
                        className="min-h-[38px] rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900"
                      >
                        Đóng &amp; xóa tạm
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirmTarget({ kind: 'delete_ticket', item: tk })}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-3 text-xs font-semibold text-rose-800"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Xóa vĩnh viễn</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs md:block">
              <table className="yts-admin-table min-w-[860px] text-sm">
                <thead>
                  <tr>
                    <th>Mã phiếu</th>
                    <th>Chủ đề &amp; Ưu tiên</th>
                    <th>Trạng thái</th>
                    <th>Chuyên viên</th>
                    <th>Phân công</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedTickets.map((tk) => (
                    <tr key={tk.id}>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums">
                        <div className="flex items-center gap-1.5">
                          <span>{tk.ticketCode}</span>
                          {(tk.isEmergencyAlert || tk.priority === 'urgent') && (
                            <span className="rounded bg-rose-600 px-1.5 py-0.5 font-sans text-[10px] font-bold text-white uppercase">
                              Cảnh báo
                            </span>
                          )}
                        </div>
                        <div className="font-sans text-[11px] text-slate-500">
                          {tk.identityMode === 'public' && tk.studentPublicLabel
                            ? tk.studentPublicLabel
                            : 'Học sinh ẩn danh'}
                        </div>
                        <div className="font-sans text-[11px] text-slate-400">
                          {tk.purgeStatus === 'purged' ? 'Đã xóa nội dung' : 'Đang lưu tạm bảo mật'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{tk.topic}</div>
                        <PriorityText priority={tk.priority} />
                      </td>
                      <td className="px-4 py-3">
                        <TicketStatusText status={tk.status} />
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {tk.assignedSpecialistName || 'Chưa phân công'}
                      </td>
                      <td className="px-4 py-3">
                        {tk.isLocked ? (
                          <span className="text-xs text-slate-400">Đã khóa</span>
                        ) : (
                          <div className="flex items-center gap-2">
                            <select
                              value={selectedTicketSpec[tk.id] || ''}
                              onChange={(e) =>
                                setSelectedTicketSpec((prev) => ({
                                  ...prev,
                                  [tk.id]: e.target.value
                                }))
                              }
                              aria-label={`Chọn chuyên viên cho phiếu ${tk.ticketCode}`}
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            >
                              <option value="">Chọn...</option>
                              {specialists.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.fullName}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!selectedTicketSpec[tk.id]}
                              onClick={() => void handleAssignTicket(tk.id)}
                              className="rounded bg-sky-700 px-3 py-1 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-50"
                            >
                              Giao
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {!tk.isLocked && (
                            <button
                              type="button"
                              onClick={() => setConfirmTarget({ kind: 'close_ticket', item: tk })}
                              className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                            >
                              Đóng &amp; Xóa
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmTarget({ kind: 'delete_ticket', item: tk })}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Xóa hẳn</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : activeTab === 'sessions' ? (
        sessions.length === 0 ? (
          <div className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Chưa có phiên trò chuyện 1-1 nào trong hệ thống.
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {/* Mobile session cards */}
            <div className="space-y-3 md:hidden">
              {sessions.map((ses) => (
                <div key={`m-ses-${ses.id}`} className="yts-form-card space-y-3 p-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-slate-700">
                      {ses.sessionCode}
                    </span>
                    <SessionStatusText status={ses.status} />
                  </div>
                  <p className="font-display font-bold text-slate-900">{ses.topic}</p>
                  <div className="flex flex-wrap gap-2 text-xs text-slate-500">
                    <PriorityText priority={ses.priority} />
                    <span>·</span>
                    <span>
                      {ses.identityMode === 'public' && ses.studentPublicLabel
                        ? ses.studentPublicLabel
                        : 'Học sinh ẩn danh'}
                    </span>
                    <span>·</span>
                    <span>{ses.specialistName || 'Chưa nhận'}</span>
                  </div>
                  {!ses.isLocked && (
                    <div className="flex flex-wrap gap-2">
                      <select
                        value={selectedSessionSpec[ses.id] || ''}
                        onChange={(e) =>
                          setSelectedSessionSpec((prev) => ({
                            ...prev,
                            [ses.id]: e.target.value
                          }))
                        }
                        className="min-h-[40px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                      >
                        <option value="">Chọn chuyên viên...</option>
                        {specialists.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.fullName}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!selectedSessionSpec[ses.id]}
                        onClick={() => void handleAssignSession(ses.id)}
                        className="yts-btn-primary min-h-[40px] px-3 text-xs disabled:opacity-50"
                      >
                        Giao
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {!ses.isLocked && (
                      <button
                        type="button"
                        onClick={() => setConfirmTarget({ kind: 'close_session', item: ses })}
                        className="min-h-[38px] rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900"
                      >
                        Kết thúc &amp; Xóa
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirmTarget({ kind: 'delete_session', item: ses })}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-3 text-xs font-semibold text-rose-800"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Xóa vĩnh viễn</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop session table */}
            <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs md:block">
              <table className="yts-admin-table min-w-[860px] text-sm">
                <thead>
                  <tr>
                    <th>Mã phiên</th>
                    <th>Chủ đề &amp; Ưu tiên</th>
                    <th>Trạng thái</th>
                    <th>Chuyên viên</th>
                    <th>Điều phối</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sessions.map((ses) => (
                    <tr key={ses.id}>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums">
                        {ses.sessionCode}
                        <div className="font-sans text-[11px] text-slate-500">
                          {ses.identityMode === 'public' && ses.studentPublicLabel
                            ? ses.studentPublicLabel
                            : 'Học sinh ẩn danh'}
                        </div>
                        <div className="font-sans text-[11px] text-slate-400">
                          {ses.purgeStatus === 'purged'
                            ? `Đã xóa (${ses.deletedMessagesCount} tin, ${ses.deletedAttachmentsCount} tệp)`
                            : 'Đang lưu tạm bảo mật'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{ses.topic}</div>
                        <PriorityText priority={ses.priority} />
                      </td>
                      <td className="px-4 py-3">
                        <SessionStatusText status={ses.status} />
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {ses.specialistName || 'Chưa có người nhận'}
                      </td>
                      <td className="px-4 py-3">
                        {ses.isLocked ? (
                          <span className="text-xs text-slate-400">Đã khóa</span>
                        ) : (
                          <div className="flex items-center gap-2">
                            <select
                              value={selectedSessionSpec[ses.id] || ''}
                              onChange={(e) =>
                                setSelectedSessionSpec((prev) => ({
                                  ...prev,
                                  [ses.id]: e.target.value
                                }))
                              }
                              aria-label={`Chọn chuyên viên cho phiên ${ses.sessionCode}`}
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            >
                              <option value="">Chọn...</option>
                              {specialists.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.fullName}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!selectedSessionSpec[ses.id]}
                              onClick={() => void handleAssignSession(ses.id)}
                              className="rounded bg-sky-700 px-3 py-1 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-50"
                            >
                              Giao
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {!ses.isLocked && (
                            <button
                              type="button"
                              onClick={() => setConfirmTarget({ kind: 'close_session', item: ses })}
                              className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                            >
                              Kết thúc &amp; Xóa
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmTarget({ kind: 'delete_session', item: ses })}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Xóa hẳn</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        <div className="mt-6 space-y-5">
          {/* Live Voice Call Dispatch Console */}
          <div className="yts-form-card flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
            <div>
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-[#0062ff]" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Điều phối hàng đợi cuộc gọi thoại
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Khi có nhiều cuộc gọi cùng lúc, Admin có thể phân công trực tiếp chuyên viên hoặc bật chế độ tự động xếp hàng đợi &amp; ước tính thời gian chờ.
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
                {specialists.map((sp) => (
                  <span
                    key={sp.id}
                    className={`rounded-lg border px-2 py-0.5 font-semibold ${
                      sp.availability === 'online'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : sp.availability === 'busy'
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    {sp.fullName} ({sp.availability})
                  </span>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={savingAutoDispatch || !adminSettings}
              onClick={() => void handleToggleAutoDispatch()}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition disabled:opacity-50 ${
                (adminSettings?.autoDispatchVoiceCalls ?? true)
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>
                {(adminSettings?.autoDispatchVoiceCalls ?? true)
                  ? 'Admin bận · Đang bật tự động điều phối'
                  : 'Đang tắt tự động điều phối'}
              </span>
            </button>
          </div>

          {mergedVoiceCalls.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Chưa có cuộc gọi thoại nào được ghi nhận.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
              <table className="yts-admin-table min-w-[920px] text-sm">
                <thead>
                  <tr>
                    <th>Mã &amp; Hàng đợi</th>
                    <th>Chủ đề &amp; Học sinh</th>
                    <th>Trạng thái</th>
                    <th>Chuyên viên / Đổ chuông</th>
                    <th>Điều phối nhanh</th>
                    <th>Thời gian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {mergedVoiceCalls.map((call) => {
                    const qInfo =
                      call.status === 'ringing'
                        ? computeVoiceCallQueueInfo(call, liveActiveCalls, onlineSpecialistsCount)
                        : null;
                    return (
                      <tr key={call.id}>
                        <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums">
                          <div>{call.callCode}</div>
                          {qInfo && (
                            <div className="mt-0.5 font-sans text-[11px] font-bold text-[#0062ff]">
                              STT #{qInfo.queuePosition} · Chờ ~{qInfo.estimatedWaitMinutes} phút
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5 font-medium text-slate-900">
                            <span>{call.topic}</span>
                            {(call.isEmergency || call.priority === 'urgent') && (
                              <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white uppercase">
                                Khẩn
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500">
                            {call.identityMode === 'public' && call.studentPublicLabel
                              ? call.studentPublicLabel
                              : 'Học sinh ẩn danh'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold text-slate-800">
                          {getVoiceCallStatusLabel(call.status)}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700">
                          {call.specialistName
                            ? call.specialistName
                            : call.targetSpecialistName
                              ? `Đổ chuông: ${call.targetSpecialistName}`
                              : 'Chưa tiếp nhận'}
                        </td>
                        <td className="px-4 py-3">
                          {call.status === 'ringing' ? (
                            <div className="flex items-center gap-2">
                              <select
                                value={selectedCallSpec[call.id] || ''}
                                onChange={(e) =>
                                  setSelectedCallSpec((prev) => ({
                                    ...prev,
                                    [call.id]: e.target.value
                                  }))
                                }
                                aria-label={`Chọn chuyên viên cho cuộc gọi ${call.callCode}`}
                                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                              >
                                <option value="">Chọn...</option>
                                {specialists.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.fullName} ({s.availability})
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={!selectedCallSpec[call.id]}
                                onClick={() => void handleDispatchVoiceCall(call.id)}
                                className="rounded bg-sky-700 px-3 py-1 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-50"
                              >
                                Điều phối
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums">
                          {new Date(call.createdAt).toLocaleString('vi-VN')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={confirmTarget !== null}
        tone="danger"
        title={
          confirmTarget?.kind === 'close_ticket'
            ? `Đóng & xóa dữ liệu phiếu ${confirmTarget.item.ticketCode}?`
            : confirmTarget?.kind === 'delete_ticket'
              ? `Xóa vĩnh viễn phiếu ${confirmTarget.item.ticketCode}?`
              : confirmTarget?.kind === 'close_session'
                ? `Kết thúc & xóa dữ liệu phiên ${confirmTarget.item.sessionCode}?`
                : confirmTarget?.kind === 'delete_session'
                  ? `Xóa vĩnh viễn phiên ${confirmTarget.item.sessionCode}?`
                  : ''
        }
        description="Toàn bộ tin nhắn mã hóa, khóa giải mã và hình ảnh/video/âm thanh trên Cloudinary sẽ bị xóa vĩnh viễn và không thể khôi phục."
        confirmLabel={
          confirmTarget?.kind.startsWith('delete') ? 'Xóa vĩnh viễn' : 'Xác nhận đóng & xóa'
        }
        busy={actionBusy}
        onConfirm={() => void executeConfirmAction()}
        onCancel={() => setConfirmTarget(null)}
      />
    </div>
  );
}

export function AdminTicketsPage() {
  return (
    <RoleGuard allowedRoles={['ADMIN']}>
      <AdminTicketsInner />
    </RoleGuard>
  );
}
