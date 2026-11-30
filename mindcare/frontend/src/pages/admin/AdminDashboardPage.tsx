import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Users, FileText, BookOpen, Settings, ArrowRight } from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { mindCareApi } from '../../services/api';

function AdminDashboardInner() {
  const [data, setData] = useState<{
    stats: {
      totalTickets: number;
      pendingTickets: number;
      activeTickets: number;
      purgedTickets: number;
      totalSessions: number;
      purgedSessions: number;
      activeSpecialists: number;
      onlineSpecialists: number;
      publishedArticles: number;
      avgRating: number | null;
      feedbackCount: number;
    };
    pendingThreshold: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    mindCareApi
      .getAdminOverview()
      .then((res) => setData(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Không thể tải thống kê.'));
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="font-display text-2xl font-semibold text-slate-900">
          Quản trị YTS MindCare (Chỉ thống kê tổng hợp)
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Quản trị viên quản lý chuyên viên, phân công phiếu theo metadata và cấu hình hệ thống. Nội dung tin nhắn tư vấn giữa học sinh và chuyên viên không hiển thị tại đây.
        </p>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
          {error}
        </div>
      )}

      {data && (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Phiếu đang chờ tiếp nhận</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {data.stats.pendingTickets}{' '}
              <span className="text-xs font-normal text-slate-500">
                / ngưỡng {data.pendingThreshold}
              </span>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Đang xử lý: {data.stats.activeTickets} · Đã xóa nội dung: {data.stats.purgedTickets}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Chuyên viên đang hoạt động</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {data.stats.activeSpecialists}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Đang trực tuyến: {data.stats.onlineSpecialists}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Phiên 1-1 & tỷ lệ xóa dữ liệu</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {data.stats.purgedSessions} / {data.stats.totalSessions}
            </p>
            <p className="mt-1 text-xs text-slate-500">Số phiên đã hoàn tất purge 9 bước</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Bài viết & đánh giá ẩn danh</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {data.stats.publishedArticles} bài
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {data.stats.avgRating !== null
                ? `Điểm TB: ${data.stats.avgRating}/5 (${data.stats.feedbackCount} lượt)`
                : 'Chưa có lượt đánh giá'}
            </p>
          </div>
        </div>
      )}

      <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {[
          {
            to: '/admin/specialists',
            icon: Users,
            title: 'Quản lý chuyên viên tâm lý',
            desc: 'Tạo tài khoản mời không mật khẩu, khóa khẩn cấp hoặc thu hồi phiên.'
          },
          {
            to: '/admin/tickets',
            icon: FileText,
            title: 'Phân công phiếu (Metadata)',
            desc: 'Theo dõi số lượng phiếu chờ và điều phối cho chuyên viên đang hoạt động.'
          },
          {
            to: '/admin/articles',
            icon: BookOpen,
            title: 'Quản trị bài viết 8 chủ đề',
            desc: 'Soạn mới, xuất bản, ẩn bài viết và cập nhật nguồn tham khảo.'
          },
          {
            to: '/admin/settings',
            icon: Settings,
            title: 'Ngưỡng nhắc email (5–7) & AI',
            desc: 'Cấu hình ngưỡng gửi email nhắc nhở, giờ hỗ trợ, hotline và phiên bản điều khoản.'
          },
          {
            to: '/admin/logs',
            icon: ShieldCheck,
            title: 'Nhật ký kiểm toán & email',
            desc: 'Xem audit log vận hành và nhật ký gửi email không chứa thông tin nhạy cảm.'
          }
        ].map((card) => (
          <Link
            key={card.to}
            to={card.to}
            className="group rounded-xl border border-slate-200 bg-white p-5 transition hover:border-sky-300"
          >
            <card.icon className="h-5 w-5 text-sky-700" />
            <h2 className="mt-3 font-display text-base font-semibold text-slate-900">
              {card.title}
            </h2>
            <p className="mt-1 text-sm text-slate-600">{card.desc}</p>
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-sky-700 group-hover:underline">
              <span>Mở mục này</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function AdminDashboardPage() {
  return (
    <RoleGuard allowedRoles={['ADMIN']}>
      <AdminDashboardInner />
    </RoleGuard>
  );
}
