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
  const { session, apiReachable } = useAuth();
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
        setLoadError(err instanceof Error ? err.message : 'Chưa thể kết nối tới thư viện bài viết.');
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
      {/* Calm Hero */}
      <section className="grid items-center gap-8 rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <p className="text-xs font-medium tracking-wide text-sky-700 uppercase">
            Trường THPT Võ Thị Sáu · Hỗ trợ tâm lý học đường
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
            Không gian lắng nghe an toàn cho học sinh
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-600">
            Khi áp lực học tập, cảm xúc hay các mối quan hệ trở nên nặng nề, bạn có thể đọc kiến thức chọn lọc, trò chuyện hỗ trợ ban đầu cùng AI, hoặc kết nối riêng 1-1 với chuyên viên tâm lý học đường.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/chat"
              className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-sky-800"
            >
              <MessageSquareHeart className="h-4 w-4" />
              <span>Trò chuyện ban đầu với AI</span>
            </Link>
            <Link
              to="/counseling"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50"
            >
              <Users className="h-4 w-4 text-teal-700" />
              <span>Kết nối chuyên viên 1-1</span>
            </Link>
            <Link
              to="/articles"
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-sky-700 transition hover:bg-sky-50"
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
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
            <CalmArtwork variant="calm-wave" className="h-56 w-full" />
          </div>
          {session && (
            <div className="mt-3 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              <span>
                Đang đăng nhập: <strong className="text-slate-900">{session.displayName}</strong>
              </span>
              {session.role === 'SPECIALIST' ? (
                <Link to="/specialist" className="font-medium text-sky-700 hover:underline">
                  Vào trang Chuyên viên
                </Link>
              ) : session.role === 'ADMIN' ? (
                <Link to="/admin" className="font-medium text-sky-700 hover:underline">
                  Vào trang Quản trị
                </Link>
              ) : (
                <Link to="/tickets" className="font-medium text-sky-700 hover:underline">
                  Phiếu hỗ trợ của tôi
                </Link>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Direct Support Paths */}
      <section className="mt-8 grid gap-4 md:grid-cols-3">
        <Link
          to="/articles"
          className="group rounded-xl border border-slate-200 bg-white p-5 transition hover:border-sky-300"
        >
          <BookOpen className="h-5 w-5 text-sky-700" />
          <h2 className="mt-3 font-display text-base font-semibold text-slate-900">
            Thư viện 8 chủ đề tâm lý
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Bài viết ngắn gọn, dễ hiểu dành riêng cho học sinh THPT về áp lực thi cử, giấc ngủ và các mối quan hệ.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-sky-700 group-hover:underline">
            <span>Khám phá bài viết</span>
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>

        <Link
          to="/chat"
          className="group rounded-xl border border-slate-200 bg-white p-5 transition hover:border-sky-300"
        >
          <MessageSquareHeart className="h-5 w-5 text-teal-700" />
          <h2 className="mt-3 font-display text-base font-semibold text-slate-900">
            AI lắng nghe & gợi ý ban đầu
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Không chẩn đoán bệnh hay kê đơn. Giúp bạn gọi tên cảm xúc, thực hành thở chậm và gợi ý kết nối người hỗ trợ khi cần.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-sky-700 group-hover:underline">
            <span>Bắt đầu trò chuyện</span>
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>

        <Link
          to="/tickets"
          className="group rounded-xl border border-slate-200 bg-white p-5 transition hover:border-sky-300"
        >
          <FileText className="h-5 w-5 text-sky-700" />
          <h2 className="mt-3 font-display text-base font-semibold text-slate-900">
            Phiếu hỗ trợ riêng với chuyên viên
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Gửi vấn đề cần trao đổi khi ngoài giờ hoặc cần thời gian sắp xếp suy nghĩ. Theo dõi xử lý minh bạch.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-sky-700 group-hover:underline">
            <span>Tạo hoặc xem phiếu</span>
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>
      </section>

      {/* Featured Articles */}
      <section className="mt-10">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Bài viết nên đọc
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Được chọn lọc và ghi chú rõ giới hạn tham khảo bởi Phòng Y tế & Tổ Tư vấn Tâm lý.
            </p>
          </div>
          <Link
            to="/articles"
            className="shrink-0 text-sm font-medium text-sky-700 hover:underline"
          >
            Xem tất cả
          </Link>
        </div>

        {loading ? (
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-60 animate-pulse rounded-xl bg-slate-200/70" />
            ))}
          </div>
        ) : loadError || !apiReachable ? (
          <div className="mt-4 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            {loadError || 'Chưa kết nối được máy chủ API MindCare để tải danh sách bài viết.'}
          </div>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {featuredArticles.map((article) => (
              <Link
                key={article.id}
                to={`/articles/${article.id}`}
                className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-sky-300"
              >
                <div className="h-36 w-full border-b border-slate-100 bg-slate-50">
                  <CalmArtwork variant={article.coverVariant} className="h-full w-full" />
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <p className="text-xs text-slate-500">
                    <span className="font-medium text-teal-800">{article.categoryName}</span>
                    {' · '}
                    <span className="font-mono tabular-nums">{article.readingTimeMinutes} phút đọc</span>
                  </p>
                  <h3 className="mt-1.5 font-display text-base font-semibold leading-snug text-slate-900">
                    {article.title}
                  </h3>
                  <p className="mt-2 line-clamp-2 text-sm text-slate-600">
                    {article.summary}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* 8 Categories quick links */}
      {categories.length > 0 && (
        <section className="mt-10 rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            8 chủ đề đồng hành cùng học sinh THPT
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {categories.map((cat) => (
              <Link
                key={cat.id}
                to={`/articles?category=${encodeURIComponent(cat.id)}`}
                className="rounded-lg border border-slate-200 p-3.5 transition hover:border-sky-300 hover:bg-sky-50/40"
              >
                <div className="font-display text-sm font-semibold text-slate-900">
                  {cat.name}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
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
