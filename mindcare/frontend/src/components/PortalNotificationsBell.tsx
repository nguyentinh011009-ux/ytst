import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  FileText,
  Inbox,
  MessageSquare,
  PhoneCall,
  UserCheck
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { mindCareApi } from '../services/api';
import { playInboxNotificationSound, showOpsSystemNotification } from '../utils/notificationSound';
import type { PortalNotification } from '@shared/types';

interface PortalNotificationsBellProps {
  role: 'ADMIN' | 'SPECIALIST' | 'STUDENT';
  tone?: 'light' | 'dark';
}

function getKindLabel(kind: PortalNotification['kind']) {
  if (kind === 'emergency_alert') return 'Cảnh báo khẩn cấp';
  if (kind === 'session') return 'Yêu cầu chat 1-1';
  if (kind === 'voice_call') return 'Cuộc gọi thoại';
  if (kind === 'ticket_assigned') return 'Phiếu được điều phối';
  if (kind === 'ticket_reply') return 'Phản hồi phiếu hỗ trợ';
  return 'Phiếu hỗ trợ mới';
}

function getPriorityLabel(priority: PortalNotification['priority']) {
  if (priority === 'urgent') return 'Khẩn cấp';
  if (priority === 'priority') return 'Ưu tiên';
  return 'Thường';
}

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit'
    });
  } catch {
    return '';
  }
}

export function PortalNotificationsBell({
  role,
  tone = 'light'
}: PortalNotificationsBellProps) {
  const navigate = useNavigate();
  const { session } = useAuth();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<PortalNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);

  const hydratedRef = useRef(false);
  const knownIdsRef = useRef<Set<string>>(new Set());

  const processIncomingSnapshot = useCallback(
    (nextList: PortalNotification[]) => {
      if (!hydratedRef.current) {
        nextList.forEach((n) => knownIdsRef.current.add(n.id));
        hydratedRef.current = true;
        setNotifications(nextList);
        setLoading(false);
        return;
      }

      const newlyArrivedUnread = nextList.filter(
        (n) => !n.read && !knownIdsRef.current.has(n.id)
      );
      nextList.forEach((n) => knownIdsRef.current.add(n.id));
      setNotifications(nextList);
      setLoading(false);

      // Audio chime & OS notifications are strictly for Specialist & Admin portals
      if (newlyArrivedUnread.length > 0 && (role === 'SPECIALIST' || role === 'ADMIN')) {
        const hasUrgent = newlyArrivedUnread.some(
          (n) => n.priority === 'urgent' || n.kind === 'emergency_alert'
        );
        playInboxNotificationSound(hasUrgent);

        const latest = newlyArrivedUnread[0];
        const portalSlug = role === 'ADMIN' ? 'admin' : 'specialist';
        const targetUrl =
          role === 'ADMIN' ? '/mindcare/?portal=admin' : '/mindcare/?portal=chuyen-vien';
        void showOpsSystemNotification({
          portal: portalSlug,
          title: latest.title,
          body: latest.message,
          url: targetUrl,
          tag:
            latest.kind === 'voice_call' && latest.refId
              ? `mc-call-${latest.refId}`
              : `mc-inbox-${latest.id}`,
          requireInteraction: hasUrgent
        });
      }
    },
    [role]
  );

  const loadNotifications = useCallback(async () => {
    try {
      const res = await mindCareApi.listPortalNotifications(role);
      processIncomingSnapshot(res.notifications || []);
    } catch {
      setLoading(false);
    }
  }, [role, processIncomingSnapshot]);

  useEffect(() => {
    hydratedRef.current = false;
    knownIdsRef.current.clear();

    const unsub = mindCareApi.subscribePortalNotifications(
      role,
      {
        specialistId: session?.specialistId,
        studentPseudoId: session?.studentPseudoId
      },
      (items) => {
        processIncomingSnapshot(items);
      }
    );

    void loadNotifications();
    const timer = window.setInterval(() => {
      void loadNotifications();
    }, 30000);

    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, [
    role,
    session?.specialistId,
    session?.studentPseudoId,
    loadNotifications,
    processIncomingSnapshot
  ]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const unreadCount = notifications.filter((item) => !item.read).length;

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await mindCareApi.markAllPortalNotificationsRead(role);
      setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
    } finally {
      setMarkingAll(false);
    }
  };

  const handleItemClick = async (item: PortalNotification) => {
    if (!item.read) {
      setNotifications((prev) =>
        prev.map((entry) => (entry.id === item.id ? { ...entry, read: true } : entry))
      );
      void mindCareApi.markPortalNotificationRead(item.id, role);
    }
    setOpen(false);

    if (role === 'STUDENT') {
      if (item.kind === 'session') {
        navigate(item.refId ? `/session/${encodeURIComponent(item.refId)}` : '/support');
      } else {
        navigate(item.refId ? `/tickets?ticket=${encodeURIComponent(item.refId)}` : '/tickets');
      }
      return;
    }

    if (role === 'ADMIN') {
      if (item.kind === 'voice_call') {
        navigate('/admin/tickets?tab=calls');
      } else if (item.kind === 'session') {
        navigate('/admin/tickets?tab=sessions');
      } else {
        navigate('/admin/tickets');
      }
      return;
    }

    if (item.kind === 'voice_call') {
      navigate('/chuyen-vien/sessions');
      return;
    }

    if (item.kind === 'session') {
      navigate(
        item.refId
          ? `/chuyen-vien/session/${encodeURIComponent(item.refId)}`
          : '/chuyen-vien/sessions'
      );
      return;
    }

    if (item.kind === 'emergency_alert') {
      navigate(
        item.refId
          ? `/chuyen-vien/tickets?tab=alerts&ticketId=${encodeURIComponent(item.refId)}`
          : '/chuyen-vien/tickets?tab=alerts'
      );
      return;
    }

    navigate(
      item.refId
        ? `/chuyen-vien/tickets?ticketId=${encodeURIComponent(item.refId)}`
        : '/chuyen-vien/tickets'
    );
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadNotifications();
        }}
        aria-expanded={open}
        aria-label={`Hộp thư thông báo (${unreadCount} chưa đọc)`}
        className={`relative inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
          tone === 'dark'
            ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
            : 'border-slate-200 bg-white text-slate-700 shadow-xs hover:border-slate-300 hover:bg-slate-50'
        }`}
      >
        <Bell className="h-4 w-4" />
        <span className="hidden sm:inline">Hộp thư</span>
        {unreadCount > 0 && (
          <span className="inline-flex min-w-5 items-center justify-center rounded-md bg-rose-600 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Hộp thư thông báo"
          className="absolute right-0 z-50 mt-2 w-[min(92vw,390px)] overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-xl"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3">
            <div className="flex items-center gap-2">
              <Inbox className="h-4 w-4 text-[#0062ff]" />
              <span className="font-display text-sm font-bold text-slate-900">
                Hộp thư thông báo
              </span>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                ({unreadCount} mới)
              </span>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={() => void handleMarkAllRead()}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-[#0062ff] transition hover:bg-blue-50 disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Đọc tất cả</span>
              </button>
            )}
          </div>

          <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-500">Đang tải thông báo...</div>
            ) : notifications.length === 0 ? (
              <div className="p-8 text-center">
                <Inbox className="mx-auto h-7 w-7 text-slate-300" />
                <p className="mt-2 text-xs font-medium text-slate-500">
                  Chưa có thông báo mới nào trong hộp thư.
                </p>
              </div>
            ) : (
              notifications.map((item) => {
                const Icon =
                  item.kind === 'emergency_alert'
                    ? AlertTriangle
                    : item.kind === 'voice_call'
                      ? PhoneCall
                      : item.kind === 'session'
                        ? MessageSquare
                        : item.kind === 'ticket_assigned'
                          ? UserCheck
                          : FileText;
                const identityText =
                  item.identityMode === 'public' && item.studentPublicLabel
                    ? item.studentPublicLabel
                    : 'Học sinh ẩn danh';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleItemClick(item)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-slate-50 ${
                      !item.read
                        ? item.kind === 'emergency_alert'
                          ? 'bg-rose-50/75'
                          : 'bg-blue-50/45'
                        : 'bg-white'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                        item.priority === 'urgent' ||
                        item.kind === 'voice_call' ||
                        item.kind === 'emergency_alert'
                          ? 'bg-rose-100 text-rose-700'
                          : !item.read
                            ? 'bg-blue-100 text-[#0062ff]'
                            : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[11px] font-bold tracking-wide uppercase ${
                            item.kind === 'emergency_alert' ? 'text-rose-700' : 'text-[#0062ff]'
                          }`}
                        >
                          {getKindLabel(item.kind)}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {formatTime(item.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs font-bold text-slate-900">{item.title}</p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{item.message}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                        <span className="font-mono font-semibold text-slate-700 tabular-nums">
                          {item.code}
                        </span>
                        <span>·</span>
                        <span
                          className={
                            item.priority === 'urgent'
                              ? 'font-bold text-rose-700'
                              : item.priority === 'priority'
                                ? 'font-semibold text-amber-700'
                                : ''
                          }
                        >
                          {getPriorityLabel(item.priority)}
                        </span>
                        {role !== 'STUDENT' && (
                          <>
                            <span>·</span>
                            <span className="truncate">{identityText}</span>
                          </>
                        )}
                      </div>
                    </div>
                    {!item.read && (
                      <span
                        aria-hidden="true"
                        className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#0062ff]"
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
