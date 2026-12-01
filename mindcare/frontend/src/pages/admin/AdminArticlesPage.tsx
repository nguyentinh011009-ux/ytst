import React, { useCallback, useEffect, useState } from 'react';
import { Trash2, Plus, Edit3, ExternalLink } from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { ConfirmModal } from '../../components/ConfirmModal';
import { resolveYtsRootPath } from '../../config/runtime';
import { mindCareApi } from '../../services/api';
import type { Article, ArticleStatus, Category } from '@shared/types';

function AdminArticlesInner() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('cat-self');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [readingTimeMinutes, setReadingTimeMinutes] = useState(4);
  const [featured, setFeatured] = useState(false);
  const [status, setStatus] = useState<ArticleStatus>('published');
  const [coverVariant, setCoverVariant] = useState('calm-wave');
  const [referencesText, setReferencesText] = useState(
    'Tài liệu giáo dục sức khỏe tâm thần học đường Bộ GD&ĐT'
  );
  const [disclaimer, setDisclaimer] = useState(
    'Bài viết chỉ mang tính chất giáo dục tâm lý học đường, không thay thế chẩn đoán hay điều trị y khoa.'
  );
  const [saving, setSaving] = useState(false);
  const [updatingTargetId, setUpdatingTargetId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Article | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const ytsEditorHref = `${resolveYtsRootPath()}admin/admin.html`;

  const loadData = useCallback(async () => {
    try {
      const [artRes, catRes] = await Promise.all([
        mindCareApi.listAdminArticles(),
        mindCareApi.listCategories()
      ]);
      setArticles(artRes.articles);
      setCategories(catRes.categories);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách bài viết.');
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const resetForm = () => {
    setEditingId(undefined);
    setTitle('');
    setCategoryId('cat-self');
    setSummary('');
    setContent('');
    setReadingTimeMinutes(4);
    setFeatured(false);
    setStatus('published');
    setCoverVariant('calm-wave');
  };

  const handleEdit = (art: Article) => {
    setEditingId(art.id);
    setTitle(art.title);
    setCategoryId(art.categoryId);
    setSummary(art.summary);
    setContent(art.content);
    setReadingTimeMinutes(art.readingTimeMinutes);
    setFeatured(art.featured);
    setStatus(art.status);
    setCoverVariant(art.coverVariant);
    setReferencesText(art.references.join('\n'));
    setDisclaimer(art.disclaimer);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const refs = referencesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await mindCareApi.saveArticle({
        id: editingId,
        title,
        categoryId,
        summary,
        content,
        readingTimeMinutes,
        featured,
        status,
        coverVariant,
        references: refs.length > 0 ? refs : ['Phòng Y tế THPT Võ Thị Sáu'],
        disclaimer
      });
      setNotice(`Đã lưu bài viết "${res.article.title}" (${res.article.status}).`);
      resetForm();
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu bài viết.');
    } finally {
      setSaving(false);
    }
  };

  const handleTargetChange = async (
    art: Article,
    nextTarget: 'home' | 'mindcare' | 'both'
  ) => {
    setUpdatingTargetId(art.id);
    setError(null);
    setNotice(null);
    try {
      await mindCareApi.updateSharedPostTarget(art.id, nextTarget, art.categoryId);
      setNotice(
        `Đã cập nhật vị trí hiển thị "${art.title}" sang "${
          nextTarget === 'both'
            ? 'Trang chủ & MindCare'
            : nextTarget === 'mindcare'
              ? 'Chuyên trang MindCare'
              : 'Chỉ Trang chủ Y tế số'
        }".`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật vị trí hiển thị.');
    } finally {
      setUpdatingTargetId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await mindCareApi.deleteArticle(deleteTarget.id);
      setNotice(`Đã xóa bài viết "${deleteTarget.title}".`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa bài viết.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-bold tracking-wider text-[#0062ff] uppercase">
            Đồng bộ hệ thống bài viết YTS
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-[#1e293b] sm:text-3xl">
            Quản lý bài viết tâm lý học đường
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Sử dụng chung trình soạn thảo Tiptap tại Quản trị Y tế số và chọn vị trí hiển thị: Trang chủ, Chuyên trang Tâm lý hoặc Cả hai.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700"
            >
              <Plus className="h-4 w-4" />
              <span>Soạn mới nhanh</span>
            </button>
          )}
          <a
            href={ytsEditorHref}
            className="yts-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs"
          >
            <ExternalLink className="h-4 w-4" />
            <span>Mở Trình soạn thảo YTS (Tiptap)</span>
          </a>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
          {notice}
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="yts-form-card space-y-3.5 p-6 lg:col-span-5"
        >
          <h2 className="font-display text-base font-bold text-slate-900">
            {editingId ? 'Chỉnh sửa nhanh bài viết' : 'Thêm bài viết MindCare nhanh'}
          </h2>
          <div>
            <label htmlFor="art-title" className="block text-xs font-bold text-slate-700 uppercase">
              Tiêu đề bài viết
            </label>
            <input
              id="art-title"
              type="text"
              required
              minLength={5}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="art-cat" className="block text-xs font-bold text-slate-700 uppercase">
                Danh mục
              </label>
              <select
                id="art-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="art-status" className="block text-xs font-bold text-slate-700 uppercase">
                Trạng thái
              </label>
              <select
                id="art-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as ArticleStatus)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="published">Xuất bản</option>
                <option value="draft">Bản nháp</option>
                <option value="hidden">Tạm ẩn</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="art-minutes" className="block text-xs font-bold text-slate-700 uppercase">
                Thời gian đọc (phút)
              </label>
              <input
                id="art-minutes"
                type="number"
                min={1}
                max={30}
                value={readingTimeMinutes}
                onChange={(e) => setReadingTimeMinutes(Number(e.target.value) || 4)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label htmlFor="art-cover" className="block text-xs font-bold text-slate-700 uppercase">
                Minh họa đầu bài
              </label>
              <select
                id="art-cover"
                value={coverVariant}
                onChange={(e) => setCoverVariant(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="calm-wave">Sóng biển dịu êm</option>
                <option value="breath-rings">Nhịp thở cân bằng</option>
                <option value="horizon-bridge">Đường chân trời</option>
                <option value="lighthouse-calm">Ngọn hải đăng</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="art-summary" className="block text-xs font-bold text-slate-700 uppercase">
              Tóm tắt ngắn
            </label>
            <textarea
              id="art-summary"
              rows={2}
              required
              minLength={10}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="art-content" className="block text-xs font-bold text-slate-700 uppercase">
              Nội dung bài viết
            </label>
            <textarea
              id="art-content"
              rows={5}
              required
              minLength={30}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="art-refs" className="block text-xs font-bold text-slate-700 uppercase">
              Nguồn tham khảo
            </label>
            <textarea
              id="art-refs"
              rows={2}
              value={referencesText}
              onChange={(e) => setReferencesText(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={featured}
              onChange={(e) => setFeatured(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            <span>Ghim bài viết nổi bật trên trang chủ MindCare</span>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="yts-btn-primary w-full px-4 py-2.5 text-sm disabled:opacity-50"
          >
            {saving ? 'Đang lưu...' : editingId ? 'Cập nhật bài viết' : 'Lưu & xuất bản bài viết'}
          </button>
        </form>

        <div className="space-y-3 lg:col-span-7">
          {articles.map((art) => {
            const isShared = art.sourceCollection === 'posts';
            return (
              <div
                key={art.id}
                className="yts-form-card flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-start"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-slate-500">
                    <span className="font-bold text-[#0062ff]">
                      {isShared ? 'Bài dùng chung YTS' : 'Bài MindCare'}
                    </span>
                    {' · '}
                    <span className="font-semibold text-teal-800">{art.categoryName}</span>
                    {' · '}
                    <span>
                      {art.status === 'published'
                        ? 'Đã xuất bản'
                        : art.status === 'draft'
                          ? 'Nháp'
                          : 'Đang ẩn'}
                    </span>
                    {art.featured ? ' · Nổi bật' : ''}
                  </p>
                  <h3 className="mt-1 font-display text-base font-bold text-slate-900">
                    {art.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-600">{art.summary}</p>

                  {isShared && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-600">Vị trí hiển thị:</span>
                      <select
                        value={art.publishTarget || 'mindcare'}
                        disabled={updatingTargetId === art.id}
                        onChange={(e) =>
                          void handleTargetChange(
                            art,
                            e.target.value as 'home' | 'mindcare' | 'both'
                          )
                        }
                        aria-label={`Chọn vị trí hiển thị cho ${art.title}`}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
                      >
                        <option value="home">Chỉ Trang chủ Y tế số</option>
                        <option value="mindcare">Chuyên trang MindCare</option>
                        <option value="both">Cả hai (Trang chủ &amp; MindCare)</option>
                      </select>
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleEdit(art)}
                    aria-label={`Sửa bài ${art.title}`}
                    className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(art)}
                    aria-label={`Xóa bài ${art.title}`}
                    className="rounded-xl border border-rose-200 p-2 text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <ConfirmModal
        open={deleteTarget !== null}
        title={`Xóa bài viết "${deleteTarget?.title || ''}"?`}
        description="Bài viết sẽ bị xóa vĩnh viễn khỏi danh sách hiển thị."
        confirmLabel="Xóa bài viết"
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export function AdminArticlesPage() {
  return (
    <RoleGuard allowedRoles={['ADMIN']}>
      <AdminArticlesInner />
    </RoleGuard>
  );
}
