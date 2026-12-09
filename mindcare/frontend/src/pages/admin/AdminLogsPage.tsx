import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { mindCareApi } from '../../services/api';
import { filterAuditLogs, normalizeAuditActorLabel } from '../../utils/mindcareHelpers';
import type { AuditLog, NotificationLog, UserRole } from '@shared/types';

function AdminLogsInner() {
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [notificationLogs, setNotificationLogs] = useState<NotificationLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [actorQuery, setActorQuery] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  useEffect(() => {
    mindCareApi
      .getAdminLogs()
      .then((res) => {
        setAuditLogs(res.auditLogs);
        setNotificationLogs(res.notificationLogs);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Không thể tải nhật ký.'))
      .finally(() => setLoading(false));
  }, []);

  const actorOptions = useMemo(() => {
    const names = new Set<string>();
    auditLogs.forEach((log) => {
      const display = (log.actorDisplay || '').trim();
      if (display) names.add(display);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [auditLogs]);

  const actionOptions = useMemo(() => {
    const actions = new Set<string>();
    auditLogs.forEach((log) => {
      if (log.action) actions.add(log.action);
    });
    return Array.from(actions).sort();
  }, [auditLogs]);

  const filteredLogs = useMemo(
    () =>
      filterAuditLogs(auditLogs, {
        roleFilter,
        actorQuery,
        actionFilter,
        search
      }),
    [auditLogs, roleFilter, actorQuery, actionFilter, search]
  );

  return (
    <div>
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-bold tracking-wider text-[#0062ff] uppercase">
          Giám sát minh bạch
        </p>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-[#1e293b] sm:text-3xl">
          Nhật ký vận hành &amp; thao tác chuyên viên
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Ghi nhận rõ người thực hiện (Chuyên viên / Quản trị viên) trên từng thao tác quản trị, tiếp nhận, phản hồi và xóa dữ liệu; tuyệt đối không ghi nội dung tâm lý.
        </p>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-6 h-48 animate-pulse rounded-xl bg-slate-200/70" />
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Nhật ký gửi email nhắc phiếu chờ
            </h2>
            {notificationLogs.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">Chưa có đợt kích hoạt email nào.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {notificationLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-slate-200 p-3.5 text-xs text-slate-700"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-medium text-slate-900">{log.status}</span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {new Date(log.triggeredAt).toLocaleString('vi-VN')}
                      </span>
                    </div>
                    <p className="mt-1">
                      Phiếu chờ: {log.pendingCountAtTrigger} / ngưỡng {log.thresholdUsed} · Người nhận (đã che):{' '}
                      {log.recipientEmailsMasked.join(', ') || 'Không có'}
                    </p>
                    <p className="mt-1 text-slate-500">{log.detail}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Audit Log hệ thống ({filteredLogs.length})
              </h2>
            </div>

            {/* Filter Toolbar */}
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as 'ALL' | UserRole)}
                aria-label="Lọc theo vai trò"
                className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-medium"
              >
                <option value="ALL">Tất cả vai trò</option>
                <option value="SPECIALIST">Chuyên viên</option>
                <option value="ADMIN">Quản trị viên</option>
                <option value="STUDENT">Học sinh</option>
              </select>

              <select
                value={actorQuery}
                onChange={(e) => setActorQuery(e.target.value)}
                aria-label="Lọc theo tên chuyên viên / người thực hiện"
                className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-medium"
              >
                <option value="">Tất cả người thực hiện</option>
                {actorOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>

              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                aria-label="Lọc theo hành động"
                className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-medium"
              >
                <option value="ALL">Tất cả hành động</option>
                {actionOptions.map((act) => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
              </select>

              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm mã, tóm tắt..."
                  aria-label="Tìm kiếm trong nhật ký"
                  className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white pr-2.5 pl-8 text-xs"
                />
              </div>
            </div>

            {filteredLogs.length === 0 ? (
              <p className="mt-6 text-center text-sm text-slate-500">
                Không có bản ghi kiểm toán nào khớp bộ lọc.
              </p>
            ) : (
              <div className="mt-4 max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
                {filteredLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-slate-200 p-3.5 text-xs text-slate-700"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-sky-800">{log.action}</span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {new Date(log.createdAt).toLocaleString('vi-VN')}
                      </span>
                    </div>
                    <p className="mt-1 font-medium text-slate-900">{log.summary}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                      <span className="font-semibold text-[#0062ff]">
                        {normalizeAuditActorLabel(log)}
                      </span>
                      <span>·</span>
                      <span className="font-mono">{log.targetType}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export function AdminLogsPage() {
  return (
    <RoleGuard allowedRoles={['ADMIN']}>
      <AdminLogsInner />
    </RoleGuard>
  );
}
