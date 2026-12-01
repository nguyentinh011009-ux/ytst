import { useEffect, useState } from 'react';
import { RoleGuard } from '../../components/RoleGuard';
import { mindCareApi } from '../../services/api';
import type { AuditLog, NotificationLog } from '@shared/types';

function AdminLogsInner() {
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [notificationLogs, setNotificationLogs] = useState<NotificationLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div>
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-bold tracking-wider text-[#0062ff] uppercase">
          Giám sát minh bạch
        </p>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-[#1e293b] sm:text-3xl">
          Nhật ký vận hành &amp; nhắc nhở email
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Chỉ ghi nhận hành động quản trị và thống kê gửi email (không bao giờ ghi nội dung tâm lý của học sinh).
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
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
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

          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Audit Log hệ thống
            </h2>
            {auditLogs.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">Chưa có bản ghi kiểm toán.</p>
            ) : (
              <div className="mt-4 max-h-[520px] space-y-2.5 overflow-y-auto pr-1">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-slate-200 p-3 text-xs text-slate-700"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-medium text-sky-800">{log.action}</span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {new Date(log.createdAt).toLocaleString('vi-VN')}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-800">{log.summary}</p>
                    <p className="mt-0.5 text-slate-400">
                      {log.actorRole} · {log.targetType}
                    </p>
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
