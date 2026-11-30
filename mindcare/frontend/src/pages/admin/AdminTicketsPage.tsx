import { useCallback, useEffect, useState } from 'react';
import { RoleGuard } from '../../components/RoleGuard';
import { PriorityText, TicketStatusText } from '../../components/StatusText';
import { mindCareApi } from '../../services/api';
import type { Specialist, SupportTicket } from '@shared/types';

function AdminTicketsInner() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [specialists, setSpecialists] = useState<Specialist[]>([]);
  const [selectedSpec, setSelectedSpec] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [tkRes, spRes] = await Promise.all([
        mindCareApi.listAdminTickets(),
        mindCareApi.listAdminSpecialists()
      ]);
      setTickets(tkRes.tickets);
      setSpecialists(spRes.specialists.filter((s) => s.status === 'active'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách phiếu.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAssign = async (ticketId: string) => {
    const specId = selectedSpec[ticketId];
    if (!specId) return;
    setError(null);
    setNotice(null);
    try {
      const res = await mindCareApi.assignAdminTicket(ticketId, specId);
      setNotice(`Đã phân công phiếu ${res.ticket.ticketCode} cho ${res.ticket.assignedSpecialistName}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể phân công phiếu.');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="font-display text-2xl font-semibold text-slate-900">
        Điều phối phiếu hỗ trợ (Chỉ Metadata)
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        Quản trị viên chỉ xem mã phiếu, chủ đề, trạng thái và chuyên viên phụ trách để điều phối; nội dung tin nhắn tâm lý luôn được giữ riêng tư.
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

      {loading ? (
        <div className="mt-6 h-48 animate-pulse rounded-xl bg-slate-200/70" />
      ) : tickets.length === 0 ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Chưa có phiếu hỗ trợ nào trong hệ thống.
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-3 font-medium">Mã phiếu</th>
                <th className="px-4 py-3 font-medium">Chủ đề & Ưu tiên</th>
                <th className="px-4 py-3 font-medium">Trạng thái</th>
                <th className="px-4 py-3 font-medium">Chuyên viên</th>
                <th className="px-4 py-3 font-medium">Phân công</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tickets.map((tk) => (
                <tr key={tk.id}>
                  <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums">
                    {tk.ticketCode}
                    <div className="text-[11px] text-slate-400">
                      {tk.purgeStatus === 'purged' ? 'Đã xóa nội dung' : 'Đang mã hóa tạm'}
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
                          value={selectedSpec[tk.id] || ''}
                          onChange={(e) =>
                            setSelectedSpec((prev) => ({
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
                          disabled={!selectedSpec[tk.id]}
                          onClick={() => void handleAssign(tk.id)}
                          className="rounded bg-sky-700 px-3 py-1 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-50"
                        >
                          Giao
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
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
