import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MessageSquare, ArrowRightLeft, FilePlus2, Trash2 } from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { ConfirmModal } from '../../components/ConfirmModal';
import { PriorityText, SessionStatusText } from '../../components/StatusText';
import { mindCareApi } from '../../services/api';
import { useAuth } from '../../auth/AuthContext';
import type {
  CounselingSession,
  SpecialistAvailability
} from '@shared/types';

function SpecialistSessionsInner() {
  const navigate = useNavigate();
  const { session: authSession } = useAuth();
  const [sessions, setSessions] = useState<CounselingSession[]>([]);
  const [colleagues, setColleagues] = useState<
    Array<{ id: string; fullName: string; title: string; availability: SpecialistAvailability }>
  >([]);
  const [transferTargets, setTransferTargets] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [pendingAction, setPendingAction] = useState<
    { type: 'convert' | 'delete'; session: CounselingSession } | null
  >(null);
  const [modalBusy, setModalBusy] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const res = await mindCareApi.getSpecialistOverview();
      setSessions(res.sessions);
      setColleagues(res.colleagues);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách phiên 1-1.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAccept = async (sessionId: string) => {
    setBusyId(sessionId);
    setError(null);
    try {
      await mindCareApi.acceptSession(sessionId);
      navigate(`/chuyen-vien/session/${sessionId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tiếp nhận phiên.');
      setBusyId(null);
    }
  };

  const handleTransfer = async (sessionId: string) => {
    const targetId = transferTargets[sessionId];
    if (!targetId) return;
    setBusyId(sessionId);
    setError(null);
    try {
      await mindCareApi.transferSession(sessionId, targetId);
      setNotice('Đã chuyển tiếp phiên cho chuyên viên được chọn.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể chuyển tiếp phiên.');
    } finally {
      setBusyId(null);
    }
  };

  const executeModalAction = async () => {
    if (!pendingAction) return;
    setModalBusy(true);
    setError(null);
    try {
      if (pendingAction.type === 'convert') {
        const res = await mindCareApi.convertSessionToTicket(pendingAction.session.id);
        setPendingAction(null);
        navigate(`/chuyen-vien/tickets?ticketId=${encodeURIComponent(res.ticket.id)}`);
        return;
      }
      await mindCareApi.deleteSessionPermanently(pendingAction.session.id, 'specialist');
      setNotice(`Đã xóa vĩnh viễn phiên ${pendingAction.session.sessionCode}.`);
      setPendingAction(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thực hiện thao tác.');
    } finally {
      setModalBusy(false);
    }
  };

  return (
    <div>
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-bold tracking-wider text-[#0062ff] uppercase">
          Điều phối chuyên môn
        </p>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-[#1e293b] sm:text-3xl">
          Phiên tư vấn trực tiếp 1-1
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Tiếp nhận phiên đang chờ, lưu cuộc trò chuyện thành Phiếu hỗ trợ nếu cần theo dõi tiếp, hoặc xóa vĩnh viễn phiên.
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

      {loading ? (
        <div className="mt-6 h-48 animate-pulse rounded-2xl bg-slate-200/70" />
      ) : sessions.length === 0 ? (
        <div className="yts-form-card mt-6 p-8 text-center text-sm text-slate-500">
          Chưa có phiên 1-1 nào đang chờ hoặc thuộc phụ trách của bạn.
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {sessions.map((ses) => {
            const isMine = ses.specialistId === authSession?.specialistId;
            return (
              <div
                key={ses.id}
                className="yts-form-card flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-600 tabular-nums">
                      {ses.sessionCode}
                    </span>
                    <span className="text-slate-300">·</span>
                    <PriorityText priority={ses.priority} />
                    <span className="text-slate-300">·</span>
                    <SessionStatusText status={ses.status} />
                  </div>
                  <h2 className="mt-1.5 font-display text-base font-bold text-slate-900">
                    {ses.topic}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {ses.identityMode === 'public' && ses.studentPublicLabel
                      ? `Công khai: ${ses.studentPublicLabel}`
                      : 'Học sinh ẩn danh'}{' '}
                    ·{' '}
                    {ses.purgeStatus === 'purged'
                      ? `Đã xóa ${ses.deletedMessagesCount} tin nhắn và ${ses.deletedAttachmentsCount} tệp`
                      : `Khởi tạo lúc ${new Date(ses.createdAt).toLocaleString('vi-VN')}`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {ses.status === 'waiting_specialist' && (
                    <button
                      type="button"
                      disabled={busyId === ses.id}
                      onClick={() => void handleAccept(ses.id)}
                      className="yts-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-50"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>Tiếp nhận ngay</span>
                    </button>
                  )}

                  {isMine && ses.status === 'active' && (
                    <>
                      <Link
                        to={`/chuyen-vien/session/${ses.id}`}
                        className="yts-btn-success inline-flex items-center px-4 py-2 text-xs"
                      >
                        Vào phòng trò chuyện
                      </Link>
                      {colleagues.length > 0 && (
                        <div className="flex items-center gap-1.5">
                          <select
                            value={transferTargets[ses.id] || ''}
                            onChange={(e) =>
                              setTransferTargets((prev) => ({
                                ...prev,
                                [ses.id]: e.target.value
                              }))
                            }
                            aria-label="Chọn chuyên viên chuyển tiếp"
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <option value="">Chuyển tiếp...</option>
                            {colleagues.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.fullName}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!transferTargets[ses.id] || busyId === ses.id}
                            onClick={() => void handleTransfer(ses.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            <ArrowRightLeft className="h-3.5 w-3.5" />
                            <span>Chuyển</span>
                          </button>
                        </div>
                      )}
                    </>
                  )}

                  {!ses.isLocked && (isMine || ses.status === 'waiting_specialist') && (
                    <button
                      type="button"
                      onClick={() => setPendingAction({ type: 'convert', session: ses })}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#0062ff]/40 bg-blue-50 px-3 py-2 text-xs font-bold text-[#0062ff] hover:bg-blue-100"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" />
                      <span>Lưu thành Phiếu</span>
                    </button>
                  )}

                  {ses.convertedTicketId && (
                    <Link
                      to={`/chuyen-vien/tickets?ticketId=${encodeURIComponent(ses.convertedTicketId)}`}
                      className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-bold text-[#0062ff] hover:bg-blue-100"
                    >
                      Xem phiếu đã chuyển
                    </Link>
                  )}

                  <button
                    type="button"
                    onClick={() => setPendingAction({ type: 'delete', session: ses })}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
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

      <ConfirmModal
        open={pendingAction !== null}
        tone={pendingAction?.type === 'convert' ? 'primary' : 'danger'}
        title={
          pendingAction?.type === 'convert'
            ? `Lưu phiên ${pendingAction.session.sessionCode} thành Phiếu hỗ trợ?`
            : `Xóa vĩnh viễn phiên ${pendingAction?.session.sessionCode || ''}?`
        }
        description={
          pendingAction?.type === 'convert'
            ? 'Nội dung tin nhắn hiện có sẽ được chuyển sang Phiếu hỗ trợ mới ở trạng thái Đang xử lý và khóa phiên 1-1.'
            : 'Phiên chat cùng toàn bộ tin nhắn mã hóa và khóa giải mã sẽ bị xóa vĩnh viễn.'
        }
        confirmLabel={pendingAction?.type === 'convert' ? 'Lưu thành Phiếu' : 'Xóa vĩnh viễn'}
        busy={modalBusy}
        onConfirm={() => void executeModalAction()}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}

export function SpecialistSessionsPage() {
  return (
    <RoleGuard allowedRoles={['SPECIALIST']}>
      <SpecialistSessionsInner />
    </RoleGuard>
  );
}
