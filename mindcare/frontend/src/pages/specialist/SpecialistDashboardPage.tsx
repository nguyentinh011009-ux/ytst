import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Users, MessageSquare, FileText, ArrowRight, FilePlus2, Trash2 } from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { ConfirmModal } from '../../components/ConfirmModal';
import { SessionStatusText, TicketStatusText, PriorityText } from '../../components/StatusText';
import { mindCareApi } from '../../services/api';
import { useAuth } from '../../auth/AuthContext';
import type {
  CounselingSession,
  Specialist,
  SpecialistAvailability,
  SupportTicket
} from '@shared/types';

function SpecialistDashboardInner() {
  const navigate = useNavigate();
  const { session: authSession } = useAuth();
  const [specialist, setSpecialist] = useState<Specialist | null>(null);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [sessions, setSessions] = useState<CounselingSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingAvail, setUpdatingAvail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [pendingAction, setPendingAction] = useState<
    | { type: 'convert_session'; id: string; code: string }
    | { type: 'delete_session'; id: string; code: string }
    | { type: 'delete_ticket'; id: string; code: string }
    | null
  >(null);
  const [actionBusy, setActionBusy] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const res = await mindCareApi.getSpecialistOverview();
      setSpecialist(res.specialist);
      setTickets(res.queueTickets);
      setSessions(res.sessions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải bảng điều phối chuyên viên.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const changeAvailability = async (availability: SpecialistAvailability) => {
    setUpdatingAvail(true);
    try {
      const res = await mindCareApi.setSpecialistAvailability(availability);
      setSpecialist(res.specialist);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái.');
    } finally {
      setUpdatingAvail(false);
    }
  };

  const executePendingAction = async () => {
    if (!pendingAction) return;
    setActionBusy(true);
    setError(null);
    try {
      if (pendingAction.type === 'convert_session') {
        const res = await mindCareApi.convertSessionToTicket(pendingAction.id);
        setPendingAction(null);
        navigate(`/chuyen-vien/tickets?ticketId=${encodeURIComponent(res.ticket.id)}`);
        return;
      }
      if (pendingAction.type === 'delete_session') {
        await mindCareApi.deleteSessionPermanently(pendingAction.id, 'specialist');
        setNotice(`Đã xóa vĩnh viễn phiên ${pendingAction.code}.`);
      } else {
        await mindCareApi.deleteTicketPermanently(pendingAction.id, 'specialist');
        setNotice(`Đã xóa vĩnh viễn phiếu ${pendingAction.code}.`);
      }
      setPendingAction(null);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thực hiện thao tác.');
    } finally {
      setActionBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl bg-slate-200/70" />
        <div className="h-48 animate-pulse rounded-2xl bg-slate-200/70" />
      </div>
    );
  }

  const waitingSessions = sessions.filter((s) => s.status === 'waiting_specialist');
  const activeSessions = sessions.filter((s) => s.status === 'active');
  const pendingTickets = tickets.filter((t) => t.status === 'pending');
  const myActiveTickets = tickets.filter((t) =>
    ['assigned', 'in_progress', 'waiting_student'].includes(t.status)
  );

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <p className="text-xs font-bold tracking-wider text-[#0062ff] uppercase">
            Cổng Chuyên viên Tâm lý
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-[#1e293b] sm:text-3xl">
            Bảng điều phối chuyên viên
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {specialist?.fullName} · {specialist?.title}
          </p>
        </div>

        {specialist && (
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs">
            {(
              [
                { value: 'online', label: 'Trực tuyến' },
                { value: 'busy', label: 'Đang bận' },
                { value: 'offline', label: 'Ngoại tuyến' }
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={updatingAvail}
                onClick={() => void changeAvailability(opt.value)}
                className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                  specialist.availability === opt.value
                    ? opt.value === 'online'
                      ? 'yts-btn-success'
                      : opt.value === 'busy'
                        ? 'bg-amber-600 text-white'
                        : 'bg-slate-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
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

      {/* Full-width KPI Grid */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="yts-form-card p-5">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
            <Users className="h-4 w-4 text-amber-600" />
            <span>Phiên 1-1 chờ nhận</span>
          </div>
          <p className="mt-2 font-display text-3xl font-extrabold text-slate-900 tabular-nums">
            {waitingSessions.length}
          </p>
        </div>
        <div className="yts-form-card p-5">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
            <MessageSquare className="h-4 w-4 text-emerald-600" />
            <span>Phiên 1-1 đang mở</span>
          </div>
          <p className="mt-2 font-display text-3xl font-extrabold text-slate-900 tabular-nums">
            {activeSessions.length}
          </p>
        </div>
        <div className="yts-form-card p-5">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
            <FileText className="h-4 w-4 text-amber-600" />
            <span>Phiếu đang chờ nhận</span>
          </div>
          <p className="mt-2 font-display text-3xl font-extrabold text-slate-900 tabular-nums">
            {pendingTickets.length}
          </p>
        </div>
        <div className="yts-form-card p-5">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase">
            <FileText className="h-4 w-4 text-[#0062ff]" />
            <span>Phiếu tôi phụ trách</span>
          </div>
          <p className="mt-2 font-display text-3xl font-extrabold text-slate-900 tabular-nums">
            {myActiveTickets.length}
          </p>
        </div>
      </div>

      {/* Expanded 1440px Split Queues */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="yts-form-card p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Phiên 1-1 gần đây
            </h2>
            <Link to="/chuyen-vien/sessions" className="text-xs font-bold text-[#0062ff] hover:underline">
              Quản lý tất cả
            </Link>
          </div>
          {sessions.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">Chưa có phiên tư vấn nào.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {sessions.slice(0, 6).map((ses) => {
                const isMine = ses.specialistId === authSession?.specialistId;
                return (
                  <div
                    key={ses.id}
                    className="rounded-xl border border-slate-200 p-4 transition hover:border-[#0062ff]/40"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-slate-600 tabular-nums">
                        {ses.sessionCode}
                      </span>
                      <SessionStatusText status={ses.status} />
                    </div>
                    <p className="mt-1.5 font-display text-sm font-bold text-slate-900">
                      {ses.topic}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Link
                        to={`/chuyen-vien/session/${ses.id}`}
                        className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-bold text-[#0062ff] hover:bg-blue-100"
                      >
                        Mở phòng
                      </Link>
                      {!ses.isLocked && (isMine || ses.status === 'waiting_specialist') && (
                        <button
                          type="button"
                          onClick={() =>
                            setPendingAction({
                              type: 'convert_session',
                              id: ses.id,
                              code: ses.sessionCode
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <FilePlus2 className="h-3.5 w-3.5" />
                          <span>Lưu thành phiếu</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setPendingAction({
                            type: 'delete_session',
                            id: ses.id,
                            code: ses.sessionCode
                          })
                        }
                        className="ml-auto inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Xóa vĩnh viễn</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="yts-form-card p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Phiếu hỗ trợ cần chú ý
            </h2>
            <Link
              to="/chuyen-vien/tickets"
              className="inline-flex items-center gap-1 text-xs font-bold text-[#0062ff] hover:underline"
            >
              <span>Mở danh sách phiếu</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {tickets.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">Chưa có phiếu hỗ trợ trong hàng chờ.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {tickets.slice(0, 6).map((tk) => (
                <div
                  key={tk.id}
                  className="rounded-xl border border-slate-200 p-4 transition hover:border-[#0062ff]/40"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-600 tabular-nums">
                        {tk.ticketCode}
                      </span>
                      <PriorityText priority={tk.priority} />
                    </div>
                    <TicketStatusText status={tk.status} />
                  </div>
                  <p className="mt-1.5 font-display text-sm font-bold text-slate-900">
                    {tk.topic}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Link
                      to={`/chuyen-vien/tickets?ticketId=${encodeURIComponent(tk.id)}`}
                      className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-bold text-[#0062ff] hover:bg-blue-100"
                    >
                      Mở phiếu
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAction({
                          type: 'delete_ticket',
                          id: tk.id,
                          code: tk.ticketCode
                        })
                      }
                      className="ml-auto inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Xóa vĩnh viễn</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <ConfirmModal
        open={pendingAction !== null}
        tone={pendingAction?.type === 'convert_session' ? 'primary' : 'danger'}
        title={
          pendingAction?.type === 'convert_session'
            ? `Lưu phiên ${pendingAction.code} thành Phiếu hỗ trợ?`
            : `Xóa vĩnh viễn ${pendingAction?.code || ''}?`
        }
        description={
          pendingAction?.type === 'convert_session'
            ? 'Nội dung tin nhắn hiện có sẽ được chuyển sang Phiếu hỗ trợ mới ở trạng thái Đang xử lý.'
            : 'Bản ghi cùng toàn bộ tin nhắn mã hóa và khóa giải mã sẽ bị xóa vĩnh viễn khỏi cơ sở dữ liệu.'
        }
        confirmLabel={pendingAction?.type === 'convert_session' ? 'Lưu thành Phiếu' : 'Xóa vĩnh viễn'}
        busy={actionBusy}
        onConfirm={() => void executePendingAction()}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}

export function SpecialistDashboardPage() {
  return (
    <RoleGuard allowedRoles={['SPECIALIST']}>
      <SpecialistDashboardInner />
    </RoleGuard>
  );
}
