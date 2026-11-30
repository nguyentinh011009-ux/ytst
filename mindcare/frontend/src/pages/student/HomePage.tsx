import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  MessageSquareHeart,
  Users,
  FileText,
  ArrowRight,
  ShieldCheck,
  PhoneCall
} from 'lucide-react';
import { mindCareApi } from '../../services/api';
import { CalmArtwork } from '../../components/CalmArtwork';
import { useAuth } from '../../auth/AuthContext';
import type { Article, Category } from '@shared/types';

export function HomePage() {
  const { session } = useAuth();
  const [featuredArticles, setFeaturedArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      mindCareApi.listArticles({ featured: true }),
      mindCareApi.listCategories()
    ])
      .then(([articlesRes, catsRes]) => {
        if (!active) return;
        setFeaturedArticles(articlesRes.articles.slice(0, 3));
        setCategories(catsRes.categories);
        setLoadError(null);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Chưa thể tải thư viện bài viết.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-10">
      {/* YTS Synchronized Hero Card */}
      <section className="yts-form-card grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <p className="text-xs font-bold tracking-wider text-[#0062ff] uppercase">
            Trường THPT Võ Thị Sáu · Hỗ trợ tâm lý học đường
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-[#1e293b] sm:text-4xl">
            Không gian lắng nghe an toàn cho học sinh
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#475569]">
            Khi áp lực học tập, cảm xúc hay các mối quan hệ trở nên nặng nề, bạn có thể đọc kiến thức chọn lọc, trò chuyện hỗ trợ ban đầu cùng AI, hoặc kết nối riêng 1-1 với chuyên viên tâm lý học đường.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/chat"
              className="yts-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm"
            >
              <MessageSquareHeart className="h-4 w-4" />
              <span>Trò chuyện ban đầu với AI</span>
            </Link>
            <Link
              to="/counseling"
              className="inline-flex items-center gap-2 rounded-[10px] border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
            >
              <Users className="h-4 w-4 text-teal-700" />
              <span>Kết nối chuyên viên 1-1</span>
            </Link>
            <Link
              to="/articles"
              className="inline-flex items-center gap-2 rounded-[10px] px-4 py-2.5 text-sm font-semibold text-[#0062ff] transition hover:bg-blue-50"
            >
              <BookOpen className="h-4 w-4" />
              <span>Đọc bài viết tâm lý</span>
            </Link>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-4 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-teal-700" />
              <span>Nội dung trao đổi được mã hóa tạm thời và xóa khi kết thúc</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <PhoneCall className="h-4 w-4 text-rose-700" />
              <span>Khẩn cấp 24/7: gọi 111 hoặc 115</span>
            </span>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
            <CalmArtwork variant="calm-wave" className="h-56 w-full" />
          </div>
          {session?.role === 'STUDENT' && (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
              <span>
                Đang đăng nhập: <strong className="text-slate-900">{session.displayName}</strong>
              </span>
              <Link to="/tickets" className="font-semibold text-[#0062ff] hover:underline">
                Phiếu hỗ trợ của tôi
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* Direct Support Paths (Student-only) */}
      <section className="mt-8 grid gap-5 md:grid-cols-3">
        <Link
          to="/articles"
          className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition hover:border-[#0062ff]/50"
        >
          <BookOpen className="h-5 w-5 text-[#0062ff]" />
          <h2 className="mt-3 font-display text-base font-bold text-[#1e293b]">
            Thư viện 8 chủ đề tâm lý
          </h2>
          <p className="mt-1.5 text-sm text-[#64748b]">
            Bài viết ngắn gọn, dễ hiểu dành riêng cho học sinh THPT về áp lực thi cử, giấc ngủ và các mối quan hệ.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-[#0062ff] group-hover:underline">
            <span>Khám phá bài viết</span>
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>

        <Link
          to="/chat"
          className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition hover:border-[#0062ff]/50"
        >
          <MessageSquareHeart className="h-5 w-5 text-teal-700" />
          <h2 className="mt-3 font-display text-base font-bold text-[#1e293b]">
            AI lắng nghe & gợi ý ban đầu
          </h2>
          <p className="mt-1.5 text-sm text-[#64748b]">
            Không chẩn đoán bệnh hay kê đơn. Giúp bạn gọi tên cảm xúc, thực hành thở chậm và gợi ý kết nối chuyên viên khi cần.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-[#0062ff] group-hover:underline">
            <span>Bắt đầu trò chuyện</span>
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>

        <Link
          to="/tickets"
          className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition hover:border-[#0062ff]/50"
        >
          <FileText className="h-5 w-5 text-[#0062ff]" />
          <h2 className="mt-3 font-display text-base font-bold text-[#1e293b]">
            Phiếu hỗ trợ riêng với chuyên viên
          </h2>
          <p className="mt-1.5 text-sm text-[#64748b]">
            Gửi vấn đề cần trao đổi khi ngoài giờ hoặc cần thời gian sắp xếp suy nghĩ. Theo dõi xử lý minh bạch.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-[#0062ff] group-hover:underline">
            <span>Tạo hoặc xem phiếu</span>
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>
      </section>

      {/* Featured Articles matching YTS section divider accent */}
      <section className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-3 font-display text-xl font-bold text-[#1e293b]">
              <span
                aria-hidden="true"
                className="inline-block h-1 w-10 rounded-full"
                style={{ background: 'var(--yts-primary-grad)' }}
              />
              <span>Bài viết nên đọc</span>
            </h2>
            <p className="mt-1 text-sm text-[#64748b]">
              Được chọn lọc và ghi chú rõ giới hạn tham khảo bởi Phòng Y tế & Tổ Tư vấn Tâm lý.
            </p>
          </div>
          <Link
            to="/articles"
            className="shrink-0 text-sm font-semibold text-[#0062ff] hover:underline"
          >
            Xem tất cả
          </Link>
        </div>

        {loading ? (
          <div className="mt-4 grid gap-5 md:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-60 animate-pulse rounded-2xl bg-slate-200/70" />
            ))}
          </div>
        ) : loadError ? (
          <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            {loadError}
          </div>
        ) : (
          <div className="mt-4 grid gap-5 md:grid-cols-3">
            {featuredArticles.map((article) => (
              <Link
                key={article.id}
                to={`/articles/${article.id}`}
                className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition hover:border-[#0062ff]/50"
              >
                <div className="h-36 w-full border-b border-slate-100 bg-slate-50">
                  <CalmArtwork variant={article.coverVariant} className="h-full w-full" />
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <p className="text-xs text-slate-500">
                    <span className="font-semibold text-teal-800">{article.categoryName}</span>
                    {' · '}
                    <span className="font-mono tabular-nums">{article.readingTimeMinutes} phút đọc</span>
                  </p>
                  <h3 className="mt-1.5 font-display text-base font-bold leading-snug text-[#1e293b]">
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

      {/* 8 Categories */}
      {categories.length > 0 && (
        <section className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="font-display text-lg font-bold text-[#1e293b]">
            8 chủ đề đồng hành cùng học sinh THPT
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {categories.map((cat) => (
              <Link
                key={cat.id}
                to={`/articles?category=${encodeURIComponent(cat.id)}`}
                className="rounded-xl border border-slate-200 p-3.5 transition hover:border-[#0062ff]/50 hover:bg-blue-50/40"
              >
                <div className="font-display text-sm font-bold text-[#1e293b]">
                  {cat.name}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#64748b]">
                  {cat.description}
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
