import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Users, Clock, MessageCircle, FileText, ArrowRight } from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { ConsentGate } from '../../components/ConsentGate';
import { SessionStatusText } from '../../components/StatusText';
import { mindCareApi } from '../../services/api';
import { SUPPORT_TOPICS } from '@shared/constants';
import type { AdminSettings, CounselingSession, TicketPriority } from '@shared/types';

function CounselingHubInner() {
  const navigate = useNavigate();
  const [availability, setAvailability] = useState<{
    onlineCount: number;
    busyCount: number;
    totalActiveCount: number;
    operatingHoursText: string;
    afterHoursNotice: string;
    emergencyContacts: AdminSettings['emergencyContacts'];
  } | null>(null);
  const [mySessions, setMySessions] = useState<CounselingSession[]>([]);
  const [topic, setTopic] = useState(SUPPORT_TOPICS[0]);
  const [priority, setPriority] = useState<TicketPriority>('normal');
  const [initialNote, setInitialNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([mindCareApi.getAvailability(), mindCareApi.listMySessions()])
      .then(([avail, ses]) => {
        setAvailability(avail);
        setMySessions(ses.sessions);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Không thể tải trạng thái chuyên viên.');
      });
  }, []);

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const { session } = await mindCareApi.createSession({
        topic,
        priority,
        source: 'direct',
        initialNote: initialNote.trim() || undefined
      });
      navigate(`/session/${session.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể mở phiên tư vấn.');
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="font-display text-2xl font-semibold text-slate-900">
        Kết nối chuyên viên tâm lý học đường 1-1
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        Phiên tư vấn riêng tư giữa bạn và chuyên viên. Nội dung được mã hóa tạm thời và tự động xóa khi kết thúc phiên.
      </p>

      {/* Live Availability Summary */}
      {availability && (
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Users className="h-4 w-4 text-teal-700" />
              <span>Chuyên viên đang trực tuyến</span>
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {availability.onlineCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {availability.busyCount > 0
                ? `${availability.busyCount} chuyên viên đang bận phiên khác`
                : 'Sẵn sàng tiếp nhận phiên mới'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 sm:col-span-2">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Clock className="h-4 w-4 text-sky-700" />
              <span>Khung giờ hỗ trợ trực tiếp của trường</span>
            </div>
            <p className="mt-2 text-sm font-medium text-slate-900">
              {availability.operatingHoursText}
            </p>
            <p className="mt-1 text-xs text-slate-600">{availability.afterHoursNotice}</p>
          </div>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Start 1-1 session form */}
        <form
          onSubmit={handleCreateSession}
          className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7"
        >
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Mở phiên trò chuyện riêng 1-1
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Nếu chưa có chuyên viên trực tuyến ngay lúc này, bạn vẫn có thể gửi phiếu hỗ trợ để được phản hồi sớm nhất.
          </p>

          <div className="mt-5 space-y-4">
            <div>
              <label htmlFor="session-topic" className="block text-sm font-medium text-slate-700">
                Chủ đề bạn muốn trao đổi
              </label>
              <select
                id="session-topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {SUPPORT_TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="session-priority" className="block text-sm font-medium text-slate-700">
                Mức độ mong muốn hỗ trợ
              </label>
              <select
                id="session-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="normal">Thông thường</option>
                <option value="priority">Ưu tiên (cần trao đổi sớm trong ngày)</option>
                <option value="urgent">Khẩn cấp (đang rất căng thẳng)</option>
              </select>
            </div>

            <div>
              <label htmlFor="session-note" className="block text-sm font-medium text-slate-700">
                Lời mở đầu ngắn gửi chuyên viên (tùy chọn)
              </label>
              <textarea
                id="session-note"
                rows={3}
                value={initialNote}
                onChange={(e) => setInitialNote(e.target.value)}
                maxLength={1500}
                placeholder="Bạn có thể viết vài dòng về điều muốn chia sẻ..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
              />
            </div>

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm text-rose-800">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-50"
              >
                <MessageCircle className="h-4 w-4" />
                <span>{submitting ? 'Đang tạo phiên...' : 'Bắt đầu chờ chuyên viên'}</span>
              </button>
              <Link
                to="/tickets"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileText className="h-4 w-4" />
                <span>Chuyển sang gửi phiếu hỗ trợ</span>
              </Link>
            </div>
          </div>
        </form>

        {/* Recent Sessions History (Metadata only after purge) */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Phiên tư vấn của bạn
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Các phiên đã kết thúc chỉ lưu lại thông tin thống kê thời điểm xóa dữ liệu, không lưu nội dung tin nhắn.
          </p>

          {mySessions.length === 0 ? (
            <p className="mt-6 text-sm text-slate-500">Bạn chưa có phiên tư vấn nào.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {mySessions.map((ses) => (
                <Link
                  key={ses.id}
                  to={`/session/${ses.id}`}
                  className="block rounded-xl border border-slate-200 p-3.5 transition hover:border-sky-300"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-medium text-slate-500 tabular-nums">
                      {ses.sessionCode}
                    </span>
                    <SessionStatusText status={ses.status} />
                  </div>
                  <p className="mt-1 text-sm font-medium text-slate-900">{ses.topic}</p>
                  <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                    <span>
                      {ses.specialistName ? `Chuyên viên: ${ses.specialistName}` : 'Đang chờ phân công'}
                    </span>
                    <span className="inline-flex items-center gap-1 text-sky-700">
                      <span>Mở</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function CounselingHubPage() {
  return (
    <RoleGuard allowedRoles={['STUDENT']}>
      <ConsentGate requirePurpose="specialistHandoff">
        <CounselingHubInner />
      </ConsentGate>
    </RoleGuard>
  );
}
