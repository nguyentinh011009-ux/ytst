import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MessageSquareHeart,
  LifeBuoy,
  BookOpen,
  ShieldCheck,
  ArrowRight,
  PhoneCall,
  FileText
} from 'lucide-react';
import { mindCareApi } from '../../services/api';
import { CalmArtwork } from '../../components/CalmArtwork';
import { useAuth } from '../../auth/AuthContext';
import { PSYCHOLOGY_PORTAL_FULL_NAME } from '@shared/constants';
import { SEED_ARTICLES } from '@shared/seedDefaults';
import type { Article } from '@shared/types';

const INITIAL_FEATURED = SEED_ARTICLES.filter((a) => a.featured).slice(0, 3);

export function HomePage() {
  const { session } = useAuth();
  const [featuredArticles, setFeaturedArticles] = useState<Article[]>(INITIAL_FEATURED);
  const [loading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    mindCareApi
      .listArticles({ featured: true })
      .then((articlesRes) => {
        if (!active) return;
        if (articlesRes.articles.length > 0) {
          setFeaturedArticles(articlesRes.articles.slice(0, 3));
        }
        setLoadError(null);
      })
      .catch(() => {
        if (!active) return;
        // Keep seeded featured articles silently when offline
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      {/* Minimalist Hero over Subtle Sanctuary Backdrop */}
      <section className="yts-form-card overflow-hidden px-5 py-7 sm:p-12">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-[11px] font-bold tracking-[0.12em] leading-relaxed text-[#0062ff] uppercase sm:text-xs">
            {PSYCHOLOGY_PORTAL_FULL_NAME}
          </p>
          <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-[#0f172a] sm:text-5xl">
            Không gian lắng nghe &amp; sẻ chia an toàn
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
            Trò chuyện cùng trợ lý AI để được lắng nghe, đánh giá và điều phối hỗ trợ phù hợp hoặc tạo phiếu gửi chuyên viên tâm lý nhà trường.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
            <Link
              to="/support/chat"
              className="yts-btn-primary inline-flex items-center gap-2.5 px-7 py-3.5 font-display text-sm shadow-md sm:text-base"
            >
              <MessageSquareHeart className="h-5 w-5" />
              <span>Trò chuyện hỗ trợ</span>
            </Link>
            <Link
              to="/support?newTicket=1"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white/95 px-6 py-3.5 text-sm font-bold text-slate-800 shadow-xs transition hover:border-[#0062ff]/50 hover:bg-blue-50/50"
            >
              <FileText className="h-4 w-4 text-[#0062ff]" />
              <span>Tạo phiếu hỗ trợ</span>
            </Link>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-slate-200/80 pt-5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>Mã hóa tạm thời · Xóa sạch khi kết thúc</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <PhoneCall className="h-4 w-4 text-rose-600" />
              <span>Khẩn cấp 24/7: 111 / 115</span>
            </span>
            {session?.role === 'STUDENT' && (
              <Link to="/support" className="font-bold text-[#0062ff] underline underline-offset-4">
                Tài khoản: {session.displayName}
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* 3 Minimal Action Cards */}
      <section className="mt-7 grid gap-5 md:grid-cols-3">
        <Link
          to="/support/chat"
          className="yts-form-card group p-6 transition hover:-translate-y-0.5 hover:border-[#0062ff]/50 hover:shadow-md"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#0062ff]">
            <MessageSquareHeart className="h-5 w-5" />
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-[#1e293b]">
            Trò chuyện
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#64748b]">
            AI lắng nghe trước, đánh giá nhu cầu và tự động điều phối chuyên viên hoặc lập phiếu hỗ trợ.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-[#0062ff] group-hover:underline">
            <span>Bắt đầu ngay</span>
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>

        <Link
          to="/support"
          className="yts-form-card group p-6 transition hover:-translate-y-0.5 hover:border-[#10b981]/50 hover:shadow-md"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <LifeBuoy className="h-5 w-5" />
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-[#1e293b]">
            Trung tâm hỗ trợ
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#64748b]">
            Tạo phiếu hỗ trợ, theo dõi trạng thái xử lý và lịch sử trao đổi của riêng bạn.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-emerald-700 group-hover:underline">
            <span>Mở trung tâm hỗ trợ</span>
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>

        <Link
          to="/articles"
          className="yts-form-card group p-6 transition hover:-translate-y-0.5 hover:border-[#0ea5e9]/50 hover:shadow-md"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <BookOpen className="h-5 w-5" />
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-[#1e293b]">
            Thư viện tâm lý
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#64748b]">
            Kiến thức cân bằng cảm xúc, giấc ngủ và áp lực học đường đồng bộ từ Phòng Y tế.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-sky-700 group-hover:underline">
            <span>Đọc bài viết</span>
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>
      </section>

      {/* Featured Articles */}
      <section className="mt-12">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="flex items-center gap-3 font-display text-xl font-bold text-[#1e293b] sm:text-2xl">
            <span
              aria-hidden="true"
              className="inline-block h-1.5 w-8 rounded-full"
              style={{ background: 'var(--yts-primary-grad)' }}
            />
            <span>Bài viết nổi bật</span>
          </h2>
          <Link
            to="/articles"
            className="inline-flex items-center gap-1 text-sm font-bold text-[#0062ff] hover:underline"
          >
            <span>Xem thư viện</span>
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
          <div className="yts-form-card mt-5 p-6 text-sm text-slate-600">{loadError}</div>
        ) : (
          <div className="mt-5 grid gap-5 md:grid-cols-3">
            {featuredArticles.map((article) => (
              <Link
                key={article.id}
                to={`/articles/${article.id}`}
                className="yts-form-card group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:border-[#0062ff]/50 hover:shadow-md"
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
                  <p className="mt-2 line-clamp-2 text-sm text-[#64748b]">{article.summary}</p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
