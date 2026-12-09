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

  useEffect(() => {
    let active = true;
    mindCareApi
      .listArticles({ featured: true })
      .then((articlesRes) => {
        if (!active) return;
        if (articlesRes.articles.length > 0) {
          setFeaturedArticles(articlesRes.articles.slice(0, 3));
        }
      })
      .catch(() => {
        // Keep seeded featured articles silently when offline
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      {/* Compact Portal Title Strip (Hero card removed per design update) */}
      <div className="mc-animate-in flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4">
        <div>
          <p className="text-[11px] font-bold tracking-[0.12em] text-[#0062ff] uppercase sm:text-xs">
            {PSYCHOLOGY_PORTAL_FULL_NAME}
          </p>
          <h1 className="mt-1 font-display text-xl font-extrabold text-[#0f172a] sm:text-2xl">
            Chuyên trang Tâm lý học đường
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>Mã hóa tạm thời · Xóa sạch khi kết thúc</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-rose-700">
            <PhoneCall className="h-3.5 w-3.5" />
            <span>Khẩn cấp 24/7: 111 / 115</span>
          </span>
          {session?.role === 'STUDENT' && (
            <Link to="/support" className="font-bold text-[#0062ff] underline underline-offset-4">
              {session.displayName}
            </Link>
          )}
        </div>
      </div>

      {/* 4 Responsive Action Cards */}
      <section
        aria-label="Lối vào tính năng chuyên trang"
        className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <Link
          to="/support/chat"
          className="yts-form-card mc-animate-in group flex min-h-[44px] flex-col justify-between p-5 transition duration-200 hover:-translate-y-0.5 hover:border-[#0062ff]/50 hover:shadow-md"
        >
          <div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#0062ff]">
              <MessageSquareHeart className="h-5 w-5" />
            </div>
            <h2 className="mt-4 font-display text-base font-bold text-[#1e293b]">
              Trò chuyện hỗ trợ
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#64748b]">
              AI lắng nghe, đánh giá và điều phối chuyên viên 1-1 hoặc lập phiếu tự động.
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-[#0062ff] group-hover:underline">
            <span>Bắt đầu chat</span>
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>

        <Link
          to="/support"
          className="yts-form-card mc-animate-in group flex min-h-[44px] flex-col justify-between p-5 transition duration-200 hover:-translate-y-0.5 hover:border-[#10b981]/50 hover:shadow-md"
        >
          <div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <LifeBuoy className="h-5 w-5" />
            </div>
            <h2 className="mt-4 font-display text-base font-bold text-[#1e293b]">
              Trung tâm hỗ trợ
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#64748b]">
              Phiên trò chuyện 1-1 cùng chuyên viên và gọi thoại trực tiếp khi trực tuyến.
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-emerald-700 group-hover:underline">
            <span>Mở trung tâm</span>
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>

        <Link
          to="/tickets"
          className="yts-form-card mc-animate-in group flex min-h-[44px] flex-col justify-between p-5 transition duration-200 hover:-translate-y-0.5 hover:border-amber-400/70 hover:shadow-md"
        >
          <div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <FileText className="h-5 w-5" />
            </div>
            <h2 className="mt-4 font-display text-base font-bold text-[#1e293b]">
              Phiếu hỗ trợ
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#64748b]">
              Gửi phiếu ẩn danh hoặc công khai, đính kèm ảnh, video, thoại và nhận phản hồi.
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-amber-700 group-hover:underline">
            <span>Mở phiếu hỗ trợ</span>
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>

        <Link
          to="/articles"
          className="yts-form-card mc-animate-in group flex min-h-[44px] flex-col justify-between p-5 transition duration-200 hover:-translate-y-0.5 hover:border-[#0ea5e9]/50 hover:shadow-md"
        >
          <div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <BookOpen className="h-5 w-5" />
            </div>
            <h2 className="mt-4 font-display text-base font-bold text-[#1e293b]">
              Thư viện tâm lý
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#64748b]">
              Kiến thức cân bằng cảm xúc, giấc ngủ và áp lực học đường từ Phòng Y tế.
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-sky-700 group-hover:underline">
            <span>Đọc bài viết</span>
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>
      </section>

      {/* Featured Articles */}
      <section className="mc-animate-in mt-10">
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
            className="inline-flex min-h-[40px] items-center gap-1 text-sm font-bold text-[#0062ff] hover:underline"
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
        ) : (
          <div className="mt-5 grid gap-5 sm:grid-cols-2 md:grid-cols-3">
            {featuredArticles.map((article) => (
              <Link
                key={article.id}
                to={`/articles/${article.id}`}
                className="yts-form-card group flex flex-col overflow-hidden transition duration-200 hover:-translate-y-0.5 hover:border-[#0062ff]/50 hover:shadow-md"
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
