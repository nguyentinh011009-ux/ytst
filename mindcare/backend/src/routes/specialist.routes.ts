import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDataStore } from '../storage/dataStore.js';
import { requireRole, verifyAuthBridge } from '../middleware/authMiddleware.js';

export const specialistRouter = Router();

specialistRouter.use(verifyAuthBridge, requireRole('SPECIALIST'));

specialistRouter.get('/overview', async (req, res) => {
  const store = getDataStore();
  const specialistId = req.actor!.specialistId!;
  const [specialist, tickets, sessions] = await Promise.all([
    store.getSpecialistById(specialistId),
    store.listTickets(),
    store.listSessions()
  ]);

  const queueTickets = tickets.filter(
    (t) =>
      t.status === 'pending' ||
      t.assignedSpecialistId === specialistId
  );

  const visibleSessions = sessions.filter(
    (s) =>
      s.status === 'waiting_specialist' ||
      s.specialistId === specialistId
  );

  const onlineSpecialists = (await store.listSpecialists()).filter(
    (s) => s.status === 'active' && s.id !== specialistId
  );

  res.json({
    specialist,
    queueTickets,
    sessions: visibleSessions,
    colleagues: onlineSpecialists.map((c) => ({
      id: c.id,
      fullName: c.fullName,
      title: c.title,
      availability: c.availability
    }))
  });
});

const availabilitySchema = z.object({
  availability: z.enum(['online', 'busy', 'offline'])
});

specialistRouter.patch('/availability', async (req, res) => {
  const parsed = availabilitySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Trạng thái không hợp lệ.' });
  }
  const store = getDataStore();
  const spec = await store.getSpecialistById(req.actor!.specialistId!);
  if (!spec) {
    return res.status(404).json({ error: 'Không tìm thấy hồ sơ chuyên viên.' });
  }
  spec.availability = parsed.data.availability;
  spec.lastActiveAt = new Date().toISOString();
  spec.updatedAt = spec.lastActiveAt;
  await store.saveSpecialist(spec);

  await store.addAuditLog({
    id: `log_${crypto.randomUUID()}`,
    actorRole: 'SPECIALIST',
    actorId: spec.id,
    actorDisplay: spec.fullName,
    action: 'SPECIALIST_AVAILABILITY_CHANGED',
    targetType: 'mc_specialists',
    targetId: spec.id,
    summary: `Chuyên viên ${spec.fullName} đổi trạng thái sẵn sàng sang ${spec.availability}.`,
    createdAt: spec.updatedAt
  });

  res.json({ specialist: spec });
});

specialistRouter.get('/notifications', async (req, res) => {
  const store = getDataStore();
  const notifications = await store.listPortalNotifications({
    role: 'SPECIALIST',
    specialistId: req.actor!.specialistId!,
    limit: 40
  });
  res.json({ notifications });
});

specialistRouter.patch('/notifications/:id/read', async (req, res) => {
  const store = getDataStore();
  await store.markPortalNotificationRead(String(req.params.id));
  res.json({ ok: true });
});

specialistRouter.post('/notifications/read-all', async (req, res) => {
  const store = getDataStore();
  await store.markAllPortalNotificationsRead({
    role: 'SPECIALIST',
    specialistId: req.actor!.specialistId!
  });
  res.json({ ok: true });
});
