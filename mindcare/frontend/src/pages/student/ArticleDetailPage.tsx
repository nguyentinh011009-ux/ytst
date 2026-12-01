import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, BookOpen, MessageSquareHeart, LifeBuoy } from 'lucide-react';
import { mindCareApi } from '../../services/api';
import { CalmArtwork } from '../../components/CalmArtwork';
import { sanitizePostHtml } from '../../utils/sanitizeHtml';
import type { Article } from '@shared/types';

export function ArticleDetailPage() {
  const { id = '' } = useParams();
  const [article, setArticle] = useState<Article | null>(null);
  const [related, setRelated] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    mindCareApi
      .getArticle(id)
      .then((res) => {
        if (!active) return;
        setArticle(res.article);
        setRelated(res.related);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Không tìm thấy bài viết.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  const safeHtml = useMemo(() => {
    if (!article?.contentHtml) return null;
    return sanitizePostHtml(article.contentHtml);
  }, [article?.contentHtml]);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <div className="h-8 w-40 animate-pulse rounded bg-slate-200" />
        <div className="mt-4 h-64 animate-pulse rounded-2xl bg-slate-100" />
      </div>
    );
  }

  if (error || !article) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="yts-form-card p-6">
          <p className="text-sm text-rose-700">{error || 'Không tìm thấy bài viết.'}</p>
          <Link
            to="/articles"
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0062ff] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Quay lại thư viện tâm lý</span>
          </Link>
        </div>
      </div>
    );
  }

  const paragraphs = article.content.split(/\n\n+/);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Link
        to="/articles"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-[#0062ff]"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Thư viện tâm lý</span>
      </Link>

      <article className="yts-form-card mt-5 overflow-hidden">
        <div className="h-56 w-full overflow-hidden border-b border-slate-100 bg-slate-50 sm:h-64">
          {article.coverImageUrl ? (
            <img
              src={article.coverImageUrl}
              alt={article.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <CalmArtwork variant={article.coverVariant} className="h-full w-full" />
          )}
        </div>

        <div className="p-6 sm:p-10">
          <p className="text-xs text-slate-500">
            <span className="font-bold text-[#0062ff]">{article.categoryName}</span>
            {' · '}
            <span className="font-mono tabular-nums">{article.readingTimeMinutes} phút đọc</span>
            {' · '}
            <span>{article.authorDisplay}</span>
          </p>

          <h1 className="mt-2 font-display text-2xl font-extrabold leading-snug text-[#1e293b] sm:text-3xl">
            {article.title}
          </h1>

          {article.summary && (
            <p className="mt-3 text-base leading-relaxed text-slate-600">{article.summary}</p>
          )}

          <div className="mt-6 border-t border-slate-100 pt-6">
            {safeHtml ? (
              <div
                className="yts-prose-html"
                dangerouslySetInnerHTML={{ __html: safeHtml }}
              />
            ) : (
              <div className="space-y-4 text-base leading-relaxed text-slate-800">
                {paragraphs.map((para, index) => (
                  <p key={index} className="whitespace-pre-line">
                    {para}
                  </p>
                ))}
              </div>
            )}
          </div>

          <div className="mt-8 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs leading-relaxed text-amber-950">
            <strong className="font-semibold">Lưu ý phạm vi hỗ trợ: </strong>
            {article.disclaimer}
          </div>

          {article.references.length > 0 && (
            <div className="mt-6 border-t border-slate-100 pt-5">
              <h2 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                <BookOpen className="h-4 w-4 text-[#0062ff]" />
                <span>Nguồn tham khảo</span>
              </h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-600">
                {article.references.map((ref, idx) => (
                  <li key={idx}>{ref}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-8 flex flex-wrap gap-3 border-t border-slate-100 pt-6">
            <Link
              to="/support/chat"
              className="yts-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm"
            >
              <MessageSquareHeart className="h-4 w-4" />
              <span>Trò chuyện ngay</span>
            </Link>
            <Link
              to="/support"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <LifeBuoy className="h-4 w-4 text-emerald-600" />
              <span>Trung tâm hỗ trợ</span>
            </Link>
          </div>
        </div>
      </article>

      {related.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Bài viết cùng chủ đề
          </h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {related.map((item) => (
              <Link
                key={item.id}
                to={`/articles/${item.id}`}
                className="rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-[#0062ff]/50"
              >
                <p className="text-xs text-slate-500">
                  <span className="font-semibold text-[#0062ff]">{item.categoryName}</span>
                  {' · '}
                  <span>{item.readingTimeMinutes} phút đọc</span>
                </p>
                <h3 className="mt-1 font-display text-sm font-bold text-slate-900">
                  {item.title}
                </h3>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
