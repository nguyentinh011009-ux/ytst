import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MessageSquareHeart,
  LifeBuoy,
  BookOpen,
  ShieldCheck,
  ArrowRight,
  PhoneCall
} from 'lucide-react';
import { mindCareApi } from '../../services/api';
import { CalmArtwork } from '../../components/CalmArtwork';
import { useAuth } from '../../auth/AuthContext';
import type { Article } from '@shared/types';

export function HomePage() {
  const { session } = useAuth();
  const [featuredArticles, setFeaturedArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    mindCareApi
      .listArticles({ featured: true })
      .then((articlesRes) => {
        if (!active) return;
        setFeaturedArticles(articlesRes.articles.slice(0, 3));
        setLoadError(null);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Chưa thể tải bài viết.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      {/* Minimal Bold YTS Gradient Hero */}
      <section className="yts-hero-banner px-6 py-10 sm:px-12 sm:py-14">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-xs font-bold tracking-[0.18em] text-sky-100 uppercase">
            THPT Võ Thị Sáu · YTS MindCare
          </p>
          <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            Lắng nghe &amp; Đồng hành tâm lý
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-blue-50 sm:text-lg">
            Chia sẻ an toàn cùng AI, kết nối chuyên viên 1-1 hoặc gửi phiếu hỗ trợ riêng tư.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/support/chat"
              className="inline-flex items-center gap-2.5 rounded-xl bg-white px-7 py-3.5 font-display text-base font-bold text-[#0062ff] shadow-lg transition hover:-translate-y-0.5 hover:bg-blue-50"
            >
              <MessageSquareHeart className="h-5 w-5" />
              <span>Trò chuyện</span>
            </Link>
            <Link
              to="/support"
              className="inline-flex items-center gap-2 rounded-xl border border-white/40 bg-white/10 px-5 py-3.5 text-sm font-bold text-white backdrop-blur-xs transition hover:bg-white/20"
            >
              <LifeBuoy className="h-4 w-4" />
              <span>Trung tâm hỗ trợ</span>
            </Link>
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-blue-100">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4" />
              <span>Mã hóa tạm thời · Xóa sạch sau khi đóng</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <PhoneCall className="h-4 w-4" />
              <span>Khẩn cấp 24/7: 111 / 115</span>
            </span>
            {session?.role === 'STUDENT' && (
              <Link to="/support" className="font-bold text-white underline underline-offset-4">
                Tài khoản: {session.displayName}
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* 3 Clean Vibrant Entry Cards */}
      <section className="mt-8 grid gap-5 md:grid-cols-3">
        <Link
          to="/support/chat"
          className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition hover:-translate-y-0.5 hover:border-[#0062ff]/50 hover:shadow-md"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#0062ff]">
            <MessageSquareHeart className="h-5 w-5" />
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-[#1e293b]">
            Trò chuyện ngay
          </h2>
          <p className="mt-1.5 text-sm text-[#64748b]">
            AI lắng nghe trước, tự động điều phối chuyên viên 1-1 hoặc tạo phiếu khi cần.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-[#0062ff] group-hover:underline">
            <span>Bắt đầu</span>
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>

        <Link
          to="/support"
          className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition hover:-translate-y-0.5 hover:border-[#10b981]/50 hover:shadow-md"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <LifeBuoy className="h-5 w-5" />
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-[#1e293b]">
            Trung tâm hỗ trợ
          </h2>
          <p className="mt-1.5 text-sm text-[#64748b]">
            Theo dõi toàn bộ phiên 1-1, phiếu hỗ trợ và lịch sử xử lý tại một nơi.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-emerald-700 group-hover:underline">
            <span>Xem lịch sử &amp; trạng thái</span>
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>

        <Link
          to="/articles"
          className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition hover:-translate-y-0.5 hover:border-[#0ea5e9]/50 hover:shadow-md"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <BookOpen className="h-5 w-5" />
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-[#1e293b]">
            Thư viện tâm lý
          </h2>
          <p className="mt-1.5 text-sm text-[#64748b]">
            Bài viết ngắn gọn, đồng bộ từ Ban Y tế giúp bạn hiểu cảm xúc và cân bằng học tập.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-sky-700 group-hover:underline">
            <span>Đọc bài viết</span>
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>
      </section>

      {/* Featured Articles Showcase */}
      <section className="mt-12">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="flex items-center gap-3 font-display text-2xl font-bold text-[#1e293b]">
            <span
              aria-hidden="true"
              className="inline-block h-1.5 w-10 rounded-full"
              style={{ background: 'var(--yts-primary-grad)' }}
            />
            <span>Bài viết nổi bật</span>
          </h2>
          <Link
            to="/articles"
            className="inline-flex items-center gap-1 text-sm font-bold text-[#0062ff] hover:underline"
          >
            <span>Xem toàn bộ thư viện</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {loading ? (
          <div className="mt-5 grid gap-5 md:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-64 animate-pulse rounded-2xl bg-slate-200/70" />
            ))}
          </div>
        ) : loadError ? (
          <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            {loadError}
          </div>
        ) : (
          <div className="mt-5 grid gap-5 md:grid-cols-3">
            {featuredArticles.map((article) => (
              <Link
                key={article.id}
                to={`/articles/${article.id}`}
                className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition hover:-translate-y-0.5 hover:border-[#0062ff]/50 hover:shadow-md"
              >
                <div className="h-40 w-full overflow-hidden border-b border-slate-100 bg-slate-50">
                  {article.coverImageUrl ? (
                    <img
                      src={article.coverImageUrl}
                      alt={article.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <CalmArtwork variant={article.coverVariant} className="h-full w-full" />
                  )}
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <p className="text-xs text-slate-500">
                    <span className="font-bold text-[#0062ff]">{article.categoryName}</span>
                    {' · '}
                    <span className="font-mono tabular-nums">{article.readingTimeMinutes} phút</span>
                  </p>
                  <h3 className="mt-2 font-display text-base font-bold leading-snug text-[#1e293b] group-hover:text-[#0062ff]">
                    {article.title}
                  </h3>
                  <p className="mt-2 line-clamp-2 text-sm text-[#64748b]">
                    {article.summary}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
