import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { mindCareApi } from '../../services/api';
import { CalmArtwork } from '../../components/CalmArtwork';
import type { Article, Category } from '@shared/types';

export function ArticlesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeCategory = searchParams.get('category') || '';
  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [categories, setCategories] = useState<Category[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    mindCareApi
      .listCategories()
      .then((res) => setCategories(res.categories))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    mindCareApi
      .listArticles({
        categoryId: activeCategory || undefined,
        q: query.trim() || undefined
      })
      .then((res) => {
        if (active) setArticles(res.articles);
      })
      .catch((err) => {
        if (active) {
          setArticles([]);
          setLoadError(err instanceof Error ? err.message : 'Chưa thể tải danh sách bài viết.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeCategory, query]);

  const setCategoryFilter = (catId: string) => {
    const next = new URLSearchParams(searchParams);
    if (catId) {
      next.set('category', catId);
    } else {
      next.delete('category');
    }
    setSearchParams(next);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            Thư viện bài viết tâm lý học đường
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Kiến thức tâm lý phổ thông, kỹ năng ứng phó căng thẳng và hướng dẫn kết nối chuyên viên.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo từ khóa..."
            aria-label="Tìm bài viết"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
          />
        </div>
      </div>

      {/* Category Filter Buttons */}
      <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Lọc theo chủ đề">
        <button
          type="button"
          onClick={() => setCategoryFilter('')}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
            activeCategory === ''
              ? 'bg-sky-700 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          Tất cả chủ đề
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategoryFilter(cat.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              activeCategory === cat.id
                ? 'bg-sky-700 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Article Grid */}
      {loading ? (
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-64 animate-pulse rounded-xl bg-slate-200/70" />
          ))}
        </div>
      ) : loadError ? (
        <div className="mt-8 rounded-xl border border-amber-200 bg-amber-50 p-6 text-center text-sm text-amber-950">
          {loadError}
        </div>
      ) : articles.length === 0 ? (
        <div className="mt-8 rounded-xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">
            Chưa tìm thấy bài viết phù hợp với từ khóa hoặc chủ đề đã chọn.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setCategoryFilter('');
            }}
            className="mt-3 rounded-lg border border-slate-300 px-4 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Xem toàn bộ bài viết
          </button>
        </div>
      ) : (
        <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {articles.map((article) => (
            <Link
              key={article.id}
              to={`/articles/${article.id}`}
              className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-sky-300"
            >
              <div className="h-36 w-full border-b border-slate-100 bg-slate-50">
                <CalmArtwork variant={article.coverVariant} className="h-full w-full" />
              </div>
              <div className="flex flex-1 flex-col p-5">
                <p className="text-xs text-slate-500">
                  <span className="font-medium text-teal-800">{article.categoryName}</span>
                  {' · '}
                  <span className="font-mono tabular-nums">{article.readingTimeMinutes} phút đọc</span>
                  {article.featured ? ' · Nổi bật' : ''}
                </p>
                <h2 className="mt-1.5 font-display text-base font-semibold leading-snug text-slate-900">
                  {article.title}
                </h2>
                <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600">
                  {article.summary}
                </p>
                <p className="mt-auto pt-4 text-xs text-slate-500">
                  {article.authorDisplay}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
