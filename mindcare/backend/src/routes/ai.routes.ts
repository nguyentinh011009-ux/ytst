import { Router } from 'express';
import { z } from 'zod';
import { getDataStore } from '../storage/dataStore.js';
import {
  createRateLimiter,
  requireRole,
  requireValidStudentConsent,
  verifyAuthBridge
} from '../middleware/authMiddleware.js';
import { generateInitialSupportReply } from '../services/aiService.js';

export const aiRouter = Router();

const chatInputSchema = z.object({
  message: z.string().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(3000),
        timestamp: z.string()
      })
    )
    .max(20)
    .default([])
});

aiRouter.post(
  '/chat',
  verifyAuthBridge,
  requireRole('STUDENT'),
  requireValidStudentConsent,
  createRateLimiter(20, 60_000),
  async (req, res) => {
    const parsed = chatInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Nội dung tin nhắn không hợp lệ hoặc quá dài.' });
    }

    const store = getDataStore();
    const consent = req.actor!.studentPseudoId
      ? await store.getConsentByPseudoId(req.actor!.studentPseudoId)
      : null;

    if (!consent?.purposes.aiInitialSupport) {
      return res.status(403).json({
        error: 'Bạn chưa bật đồng ý xử lý dữ liệu qua AI hỗ trợ ban đầu. Vui lòng cập nhật trong mục Quyền riêng tư.',
        code: 'AI_CONSENT_REQUIRED'
      });
    }

    const result = await generateInitialSupportReply({
      store,
      message: parsed.data.message,
      history: parsed.data.history
    });

    if (!result.ok) {
      return res.status(result.statusCode).json({
        error: result.message,
        code: result.errorCode
      });
    }

    return res.json(result.data);
  }
);
