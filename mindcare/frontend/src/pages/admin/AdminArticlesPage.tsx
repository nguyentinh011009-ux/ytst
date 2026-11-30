import React, { useCallback, useEffect, useState } from 'react';
import { Trash2, Plus, Edit3 } from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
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
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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

  const handleDelete = async (id: string, artTitle: string) => {
    setError(null);
    try {
      await mindCareApi.deleteArticle(id);
      setNotice(`Đã xóa bài viết "${artTitle}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa bài viết.');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            Quản lý bài viết tâm lý học đường
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Quản lý nội dung 8 chuyên mục, trạng thái nháp / xuất bản / ẩn và ghi chú giới hạn tham khảo.
          </p>
        </div>
        {editingId && (
          <button
            type="button"
            onClick={resetForm}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700"
          >
            <Plus className="h-4 w-4" />
            <span>Soạn bài mới</span>
          </button>
        )}
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-4 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm text-teal-900">
          {notice}
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="space-y-3.5 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-6"
        >
          <h2 className="font-display text-base font-semibold text-slate-900">
            {editingId ? 'Chỉnh sửa bài viết' : 'Thêm bài viết mới'}
          </h2>
          <div>
            <label htmlFor="art-title" className="block text-xs font-medium text-slate-700">
              Tiêu đề bài viết
            </label>
            <input
              id="art-title"
              type="text"
              required
              minLength={5}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="art-cat" className="block text-xs font-medium text-slate-700">
                Danh mục (8 chủ đề)
              </label>
              <select
                id="art-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="art-status" className="block text-xs font-medium text-slate-700">
                Trạng thái
              </label>
              <select
                id="art-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as ArticleStatus)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="published">Xuất bản</option>
                <option value="draft">Bản nháp</option>
                <option value="hidden">Tạm ẩn</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="art-minutes" className="block text-xs font-medium text-slate-700">
                Thời gian đọc (phút)
              </label>
              <input
                id="art-minutes"
                type="number"
                min={1}
                max={30}
                value={readingTimeMinutes}
                onChange={(e) => setReadingTimeMinutes(Number(e.target.value) || 4)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label htmlFor="art-cover" className="block text-xs font-medium text-slate-700">
                Minh họa đầu bài
              </label>
              <select
                id="art-cover"
                value={coverVariant}
                onChange={(e) => setCoverVariant(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="calm-wave">Sóng biển dịu êm</option>
                <option value="breath-rings">Nhịp thở cân bằng</option>
                <option value="horizon-bridge">Đường chân trời</option>
                <option value="lighthouse-calm">Ngọn hải đăng</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="art-summary" className="block text-xs font-medium text-slate-700">
              Tóm tắt ngắn
            </label>
            <textarea
              id="art-summary"
              rows={2}
              required
              minLength={10}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="art-content" className="block text-xs font-medium text-slate-700">
              Nội dung bài viết (tối thiểu 30 ký tự)
            </label>
            <textarea
              id="art-content"
              rows={6}
              required
              minLength={30}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="art-refs" className="block text-xs font-medium text-slate-700">
              Nguồn tham khảo (mỗi dòng 1 nguồn)
            </label>
            <textarea
              id="art-refs"
              rows={2}
              value={referencesText}
              onChange={(e) => setReferencesText(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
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
            className="w-full rounded-lg bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-50"
          >
            {saving ? 'Đang lưu...' : editingId ? 'Cập nhật bài viết' : 'Lưu & xuất bản bài viết'}
          </button>
        </form>

        <div className="space-y-3 lg:col-span-6">
          {articles.map((art) => (
            <div
              key={art.id}
              className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"
            >
              <div className="min-w-0">
                <p className="text-xs text-slate-500">
                  <span className="font-medium text-teal-800">{art.categoryName}</span>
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
                <h3 className="mt-1 font-display text-sm font-semibold text-slate-900">
                  {art.title}
                </h3>
                <p className="mt-1 line-clamp-2 text-xs text-slate-600">{art.summary}</p>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleEdit(art)}
                  aria-label={`Sửa bài ${art.title}`}
                  className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(art.id, art.title)}
                  aria-label={`Xóa bài ${art.title}`}
                  className="rounded-lg border border-rose-200 p-2 text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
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
