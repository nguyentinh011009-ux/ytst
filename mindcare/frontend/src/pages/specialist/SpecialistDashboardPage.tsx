import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, MessageSquare, FileText, ArrowRight } from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { SessionStatusText, TicketStatusText, PriorityText } from '../../components/StatusText';
import { mindCareApi } from '../../services/api';
import type {
  CounselingSession,
  Specialist,
  SpecialistAvailability,
  SupportTicket
} from '@shared/types';

function SpecialistDashboardInner() {
  const [specialist, setSpecialist] = useState<Specialist | null>(null);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [sessions, setSessions] = useState<CounselingSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingAvail, setUpdatingAvail] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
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
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            Bảng điều phối chuyên viên tâm lý
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {specialist?.fullName} · {specialist?.title}
          </p>
        </div>

        {/* Availability segmented buttons */}
        {specialist && (
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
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
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  specialist.availability === opt.value
                    ? opt.value === 'online'
                      ? 'bg-teal-700 text-white'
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
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Key metrics */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Users className="h-4 w-4 text-amber-700" />
            <span>Phiên 1-1 đang chờ nhận</span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {waitingSessions.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <MessageSquare className="h-4 w-4 text-teal-700" />
            <span>Phiên 1-1 của tôi đang mở</span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {activeSessions.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <FileText className="h-4 w-4 text-amber-700" />
            <span>Phiếu đang chờ tiếp nhận</span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {pendingTickets.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <FileText className="h-4 w-4 text-sky-700" />
            <span>Phiếu tôi đang phụ trách</span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {myActiveTickets.length}
          </p>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
          {/* Waiting 1-1 Sessions */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900">
                Phiên 1-1 gần đây
              </h2>
              <Link to="/chuyen-vien/sessions" className="text-xs font-semibold text-[#0062ff] hover:underline">
                Quản lý phiên 1-1
              </Link>
            </div>
            {sessions.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">Chưa có phiên tư vấn nào.</p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {sessions.slice(0, 5).map((ses) => (
                  <Link
                    key={ses.id}
                    to="/chuyen-vien/sessions"
                    className="block rounded-xl border border-slate-200 p-3.5 hover:border-[#0062ff]/50"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs text-slate-500 tabular-nums">
                        {ses.sessionCode}
                      </span>
                      <SessionStatusText status={ses.status} />
                    </div>
                    <p className="mt-1 text-sm font-medium text-slate-900">{ses.topic}</p>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Queue Tickets */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900">
                Phiếu hỗ trợ cần chú ý
              </h2>
              <Link
                to="/chuyen-vien/tickets"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0062ff] hover:underline"
              >
                <span>Mở danh sách phiếu</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {tickets.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">Chưa có phiếu hỗ trợ trong hàng chờ.</p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {tickets.slice(0, 5).map((tk) => (
                  <Link
                    key={tk.id}
                    to={`/chuyen-vien/tickets?ticketId=${encodeURIComponent(tk.id)}`}
                    className="block rounded-xl border border-slate-200 p-3.5 hover:border-[#0062ff]/50"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-slate-500 tabular-nums">
                          {tk.ticketCode}
                        </span>
                        <PriorityText priority={tk.priority} />
                      </div>
                      <TicketStatusText status={tk.status} />
                    </div>
                    <p className="mt-1 text-sm font-medium text-slate-900">{tk.topic}</p>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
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
