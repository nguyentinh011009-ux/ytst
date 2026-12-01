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
    <div>
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-bold tracking-wider text-[#0062ff] uppercase">
          Cổng Quản trị YTS MindCare
        </p>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-[#1e293b] sm:text-3xl">
          Bảng điều khiển (Chỉ Metadata)
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Quản trị chuyên viên, điều phối phiếu theo metadata và đồng bộ bài viết. Nội dung chat của học sinh luôn được bảo mật tuyệt đối.
        </p>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {data && (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="yts-form-card p-5">
            <p className="text-xs font-bold text-slate-500 uppercase">Phiếu đang chờ</p>
            <p className="mt-2 font-display text-3xl font-extrabold text-slate-900 tabular-nums">
              {data.stats.pendingTickets}{' '}
              <span className="font-mono text-xs font-medium text-slate-500">
                / ngưỡng {data.pendingThreshold}
              </span>
            </p>
            <p className="mt-1.5 text-xs text-slate-500">
              Đang xử lý: {data.stats.activeTickets} · Đã xóa: {data.stats.purgedTickets}
            </p>
          </div>

          <div className="yts-form-card p-5">
            <p className="text-xs font-bold text-slate-500 uppercase">Chuyên viên hoạt động</p>
            <p className="mt-2 font-display text-3xl font-extrabold text-slate-900 tabular-nums">
              {data.stats.activeSpecialists}
            </p>
            <p className="mt-1.5 text-xs text-slate-500">
              Đang trực tuyến: {data.stats.onlineSpecialists}
            </p>
          </div>

          <div className="yts-form-card p-5">
            <p className="text-xs font-bold text-slate-500 uppercase">Phiên 1-1 đã purge</p>
            <p className="mt-2 font-display text-3xl font-extrabold text-slate-900 tabular-nums">
              {data.stats.purgedSessions} / {data.stats.totalSessions}
            </p>
            <p className="mt-1.5 text-xs text-slate-500">Hoàn tất xóa 9 bước</p>
          </div>

          <div className="yts-form-card p-5">
            <p className="text-xs font-bold text-slate-500 uppercase">Bài viết &amp; đánh giá</p>
            <p className="mt-2 font-display text-3xl font-extrabold text-slate-900 tabular-nums">
              {data.stats.publishedArticles} bài
            </p>
            <p className="mt-1.5 text-xs text-slate-500">
              {data.stats.avgRating !== null
                ? `Điểm TB: ${data.stats.avgRating}/5 (${data.stats.feedbackCount} lượt)`
                : 'Chưa có lượt đánh giá'}
            </p>
          </div>
        </div>
      )}

      <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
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
            title: 'Bài viết đồng bộ YTS',
            desc: 'Quản lý vị trí hiển thị (Trang chủ / MindCare / Cả hai) và bài viết 8 chủ đề.'
          },
          {
            to: '/admin/settings',
            icon: Settings,
            title: 'Ngưỡng nhắc email (5–7) & AI',
            desc: 'Cấu hình ngưỡng gửi email nhắc nhở, giờ hỗ trợ, hotline và điều khoản.'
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
            className="group yts-form-card p-6 transition hover:-translate-y-0.5 hover:border-[#0062ff]/50"
          >
            <card.icon className="h-5 w-5 text-[#0062ff]" />
            <h2 className="mt-3 font-display text-base font-bold text-slate-900 group-hover:text-[#0062ff]">
              {card.title}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">{card.desc}</p>
            <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-[#0062ff] group-hover:underline">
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
