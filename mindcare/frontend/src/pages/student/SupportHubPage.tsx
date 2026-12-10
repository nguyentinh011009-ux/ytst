import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MessageSquareHeart,
  Clock,
  ArrowRight,
  FileText,
  MessageCircle,
  ShieldCheck,
  PhoneCall,
  Radio
} from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { ConsentGate } from '../../components/ConsentGate';
import { PriorityText, SessionStatusText } from '../../components/StatusText';
import { VoiceCallModal } from '../../components/VoiceCallModal';
import { mindCareApi } from '../../services/api';
import { useAuth } from '../../auth/AuthContext';
import { formatStudentPublicLabel } from '../../utils/aiSupportFlow';
import { PSYCHOLOGY_PORTAL_SHORT_NAME } from '@shared/constants';
import type { CounselingSession, SupportTicket } from '@shared/types';

function SupportHubInner() {
  const { session: authSession } = useAuth();

  const [operatingHoursText, setOperatingHoursText] = useState<string>('');
  const [onlineCount, setOnlineCount] = useState<number>(0);
  const [totalActiveCount, setTotalActiveCount] = useState<number>(0);
  const [sessions, setSessions] = useState<CounselingSession[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);

  const loadHub = useCallback(async () => {
    try {
      const [availRes, sesRes, tkRes] = await Promise.all([
        mindCareApi.getAvailability(),
        mindCareApi.listMySessions(),
        mindCareApi.listMyTickets()
      ]);
      setOperatingHoursText(availRes.operatingHoursText);
      setOnlineCount(availRes.onlineCount || 0);
      setTotalActiveCount(availRes.totalActiveCount ?? availRes.onlineCount ?? 0);
      setSessions(sesRes.sessions);
      setTickets(tkRes.tickets);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải trung tâm hỗ trợ.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const activeTicketsCount = tickets.filter((t) => !t.isLocked).length;
  const publicLabel = formatStudentPublicLabel(
    authSession?.displayName || 'Học sinh',
    authSession?.studentClassName
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Top Action Header */}
      <div className="yts-form-card mc-animate-in flex flex-col justify-between gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
        <div>
          <p className="text-xs font-bold tracking-wider text-[#0062ff] uppercase">
            {PSYCHOLOGY_PORTAL_SHORT_NAME}
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-[#1e293b] sm:text-3xl">
            Trung tâm hỗ trợ
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>AI lắng nghe &amp; điều phối phù hợp khi bạn bắt đầu trò chuyện</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Radio
                className={`h-3.5 w-3.5 ${onlineCount > 0 ? 'text-emerald-600' : 'text-slate-400'}`}
              />
              <span>
                {onlineCount > 0
                  ? `${onlineCount} chuyên viên đang Online`
                  : totalActiveCount > 0
                    ? `Tự động đổ chuông (${totalActiveCount} chuyên viên khả dụng)`
                    : 'Hiện chưa có chuyên viên Online'}
              </span>
            </span>
            {operatingHoursText && (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[#0062ff]" />
                <span>{operatingHoursText}</span>
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setVoiceModalOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-800 transition hover:bg-emerald-100"
          >
            <PhoneCall className="h-4 w-4" />
            <span>Gọi thoại</span>
          </button>

          <Link
            to="/tickets"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
          >
            <FileText className="h-4 w-4 text-[#0062ff]" />
            <span>Phiếu hỗ trợ ({tickets.length})</span>
          </Link>

          <Link
            to="/support/chat"
            className="yts-btn-primary inline-flex min-h-[44px] items-center gap-2 px-5 py-2.5 text-sm"
          >
            <MessageSquareHeart className="h-4 w-4" />
            <span>Trò chuyện</span>
          </Link>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Left: 1-1 Session History */}
        <section className="space-y-3 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900">
              Lịch sử phiên trò chuyện 1-1 ({sessions.length})
            </h2>
            <Link
              to="/support/chat"
              className="text-xs font-bold text-[#0062ff] hover:underline"
            >
              + Trò chuyện mới
            </Link>
          </div>

          {loading ? (
            <div className="h-44 animate-pulse rounded-2xl bg-slate-200/70" />
          ) : sessions.length === 0 ? (
            <div className="yts-form-card p-7 text-center">
              <MessageCircle className="mx-auto h-8 w-8 text-[#0062ff]/40" />
              <p className="mt-2 text-sm text-slate-600">
                Bạn chưa có phiên trò chuyện 1-1 nào với chuyên viên.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Khi trò chuyện cùng AI, hệ thống sẽ tự động kết nối chuyên viên nếu cần thiết.
              </p>
              <Link
                to="/support/chat"
                className="yts-btn-primary mt-4 inline-flex min-h-[44px] items-center gap-2 px-5 py-2.5 text-sm"
              >
                <MessageSquareHeart className="h-4 w-4" />
                <span>Bắt đầu trò chuyện</span>
              </Link>
            </div>
          ) : (
            sessions.map((ses) => (
              <div
                key={ses.id}
                className="yts-form-card p-4 transition hover:border-[#0062ff]/50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0062ff]">
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Phiên 1-1 ·</span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {ses.sessionCode}
                    </span>
                  </span>
                  <SessionStatusText status={ses.status} />
                </div>

                <p className="mt-1.5 font-display text-sm font-bold text-slate-900">
                  {ses.topic}
                </p>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>
                    <PriorityText priority={ses.priority} />
                    {' · '}
                    {ses.identityMode === 'public' ? 'Công khai' : 'Ẩn danh'}
                    {' · '}
                    {ses.specialistName || 'Chờ chuyên viên'}
                  </span>
                  {ses.convertedTicketId ? (
                    <Link
                      to={`/tickets?ticket=${encodeURIComponent(ses.convertedTicketId)}`}
                      className="inline-flex min-h-[36px] items-center gap-1 font-bold text-[#0062ff] hover:underline"
                    >
                      <span>Mở phiếu đã chuyển</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  ) : (
                    <Link
                      to={`/session/${ses.id}`}
                      className="inline-flex min-h-[36px] items-center gap-1 font-bold text-[#0062ff] hover:underline"
                    >
                      <span>Mở phòng</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
              </div>
            ))
          )}
        </section>

        {/* Right: Quick Links to Separated Tickets Module & Voice Call */}
        <aside className="space-y-4 lg:col-span-5">
          <div className="yts-form-card p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Module Phiếu hỗ trợ riêng
                  </h2>
                  <p className="text-xs text-slate-500">
                    {activeTicketsCount} phiếu đang xử lý · {tickets.length} tổng số phiếu
                  </p>
                </div>
              </div>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Phiếu hỗ trợ được quản lý tại trang riêng, cho phép đính kèm hình ảnh, video, ghi âm thoại và tự động báo về Email cũng như Hộp thư Y tế số khi chuyên viên phản hồi.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                to="/tickets"
                className="yts-btn-primary inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold"
              >
                <span>Mở danh sách phiếu</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                to="/tickets?newTicket=1"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                + Tạo phiếu mới
              </Link>
            </div>
          </div>

          <div className="yts-form-card p-5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <PhoneCall className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Gọi thoại với chuyên viên
                </h2>
                <p className="text-xs text-slate-500">
                  {onlineCount > 0
                    ? `${onlineCount} chuyên viên sẵn sàng nghe máy`
                    : totalActiveCount > 0
                      ? 'Tự động đổ chuông tới ứng dụng chuyên viên (60s/180s)'
                      : 'Chưa có chuyên viên Online lúc này'}
                </p>
              </div>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Khi bấm gọi, hệ thống xếp hàng đợi theo mức độ ưu tiên và tự động đổ chuông tới chuyên viên (luân chuyển mỗi 60s, tối đa 180s nếu không có ai trực online).
            </p>
            <button
              type="button"
              onClick={() => setVoiceModalOpen(true)}
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900 transition hover:bg-emerald-100"
            >
              <PhoneCall className="h-4 w-4" />
              <span>Bắt đầu gọi thoại</span>
            </button>
          </div>
        </aside>
      </div>

      <VoiceCallModal
        open={voiceModalOpen}
        studentPublicLabel={publicLabel}
        onClose={() => setVoiceModalOpen(false)}
      />
    </div>
  );
}

export function SupportHubPage() {
  return (
    <RoleGuard allowedRoles={['STUDENT']}>
      <ConsentGate requirePurpose="specialistHandoff">
        <SupportHubInner />
      </ConsentGate>
    </RoleGuard>
  );
}
