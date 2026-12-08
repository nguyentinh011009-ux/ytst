import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDataStore } from '../storage/dataStore.js';
import { requireRole, verifyAuthBridge } from '../middleware/authMiddleware.js';
import type { Article } from '../../../shared/types.js';

export const articlesRouter = Router();

articlesRouter.get('/categories', async (_req, res) => {
  const store = getDataStore();
  const categories = await store.listCategories();
  res.json({ categories });
});

articlesRouter.get('/', async (req, res) => {
  const store = getDataStore();
  const q = String(req.query.q || '').trim().toLowerCase();
  const categoryId = String(req.query.categoryId || '').trim();
  const featuredOnly = req.query.featured === 'true';

  let articles = await store.listArticles(false);
  if (categoryId) {
    articles = articles.filter((a) => a.categoryId === categoryId);
  }
  if (featuredOnly) {
    articles = articles.filter((a) => a.featured);
  }
  if (q) {
    articles = articles.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.content.toLowerCase().includes(q)
    );
  }

  res.json({ articles });
});

articlesRouter.get('/admin/all', verifyAuthBridge, requireRole('ADMIN'), async (_req, res) => {
  const store = getDataStore();
  const articles = await store.listArticles(true);
  res.json({ articles });
});

articlesRouter.get('/:id', async (req, res) => {
  const store = getDataStore();
  const article = await store.getArticle(String(req.params.id));
  if (!article || article.status !== 'published') {
    return res.status(404).json({ error: 'Không tìm thấy bài viết.' });
  }
  const all = await store.listArticles(false);
  const related = all
    .filter((a) => a.id !== article.id && a.categoryId === article.categoryId)
    .slice(0, 3);
  res.json({ article, related });
});

const articleInputSchema = z.object({
  id: z.string().optional(),
  title: z.string().min(5).max(180),
  categoryId: z.string().min(1),
  summary: z.string().min(10).max(500),
  content: z.string().min(30).max(20000),
  readingTimeMinutes: z.number().int().min(1).max(30),
  featured: z.boolean(),
  status: z.enum(['draft', 'published', 'hidden']),
  coverVariant: z.string().default('calm-wave'),
  references: z.array(z.string().min(3)).min(1),
  disclaimer: z.string().min(5).max(300)
});

articlesRouter.post('/', verifyAuthBridge, requireRole('ADMIN'), async (req, res) => {
  const parsed = articleInputSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Dữ liệu bài viết chưa đầy đủ hoặc không hợp lệ.' });
  }

  const store = getDataStore();
  const categories = await store.listCategories();
  const cat = categories.find((c) => c.id === parsed.data.categoryId);
  if (!cat) {
    return res.status(400).json({ error: 'Danh mục bài viết không tồn tại.' });
  }

  const nowIso = new Date().toISOString();
  const existing = parsed.data.id ? await store.getArticle(parsed.data.id) : null;
  const id = existing?.id || `art_${crypto.randomUUID().slice(0, 10)}`;
  const slug = parsed.data.title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

  const article: Article = {
    id,
    title: parsed.data.title.trim(),
    slug: slug || id,
    categoryId: cat.id,
    categoryName: cat.name,
    summary: parsed.data.summary.trim(),
    content: parsed.data.content.trim(),
    readingTimeMinutes: parsed.data.readingTimeMinutes,
    featured: parsed.data.featured,
    status: parsed.data.status,
    coverVariant: parsed.data.coverVariant,
    references: parsed.data.references.map((r) => r.trim()),
    disclaimer: parsed.data.disclaimer.trim(),
    authorDisplay: 'Ban Biên tập Tâm lý học đường · THPT Võ Thị Sáu',
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso
  };

  await store.saveArticle(article);
  await store.addAuditLog({
    id: `log_${crypto.randomUUID()}`,
    actorRole: 'ADMIN',
    actorId: req.actor!.uid,
    action: existing ? 'ARTICLE_UPDATED' : 'ARTICLE_CREATED',
    targetType: 'mc_articles',
    targetId: article.id,
    summary: `${existing ? 'Cập nhật' : 'Tạo'} bài viết "${article.title}" (${article.status}).`,
    createdAt: nowIso
  });

  res.json({ article });
});

articlesRouter.delete('/:id', verifyAuthBridge, requireRole('ADMIN'), async (req, res) => {
  const store = getDataStore();
  const id = String(req.params.id);
  const existing = await store.getArticle(id);
  if (!existing) {
    return res.status(404).json({ error: 'Không tìm thấy bài viết.' });
  }
  await store.deleteArticle(id);
  await store.addAuditLog({
    id: `log_${crypto.randomUUID()}`,
    actorRole: 'ADMIN',
    actorId: req.actor!.uid,
    action: 'ARTICLE_DELETED',
    targetType: 'mc_articles',
    targetId: id,
    summary: `Xóa bài viết "${existing.title}".`,
    createdAt: new Date().toISOString()
  });
  res.json({ ok: true });
});
