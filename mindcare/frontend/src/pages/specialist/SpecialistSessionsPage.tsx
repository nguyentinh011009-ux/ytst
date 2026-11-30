import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MessageSquare, ArrowRightLeft } from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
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
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể chuyển tiếp phiên.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="font-display text-2xl font-semibold text-slate-900">
        Phiên tư vấn trực tiếp 1-1
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        Tiếp nhận phiên đang chờ từ học sinh, trao đổi riêng hoặc chuyển tiếp cho đồng nghiệp khi cần.
      </p>

      {error && (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-6 h-48 animate-pulse rounded-2xl bg-slate-200/70" />
      ) : sessions.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Chưa có phiên 1-1 nào đang chờ hoặc thuộc phụ trách của bạn.
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {sessions.map((ses) => {
            const isMine = ses.specialistId === authSession?.specialistId;
            return (
              <div
                key={ses.id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      {ses.sessionCode}
                    </span>
                    <span>·</span>
                    <PriorityText priority={ses.priority} />
                    <span>·</span>
                    <SessionStatusText status={ses.status} />
                  </div>
                  <h2 className="mt-1 font-display text-base font-semibold text-slate-900">
                    {ses.topic}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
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
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-50"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>Tiếp nhận ngay</span>
                    </button>
                  )}

                  {isMine && ses.status === 'active' && (
                    <>
                      <Link
                        to={`/chuyen-vien/session/${ses.id}`}
                        className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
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
                            className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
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
                            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            <ArrowRightLeft className="h-3.5 w-3.5" />
                            <span>Chuyển</span>
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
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
