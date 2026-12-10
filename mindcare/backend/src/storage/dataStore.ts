import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getFirestoreDb } from '../config/firebaseAdmin.js';
import {
  dispatchWebPushToTargets,
  isWebPushConfigured
} from '../services/webPushService.js';
import type {
  AdminSettings,
  Article,
  AuditLog,
  Category,
  ConsentRecord,
  ConsentVersion,
  CounselingSession,
  NotificationLog,
  PortalNotification,
  SessionAttachmentMeta,
  SessionFeedback,
  Specialist,
  SupportTicket
} from '../../../shared/types.js';
import {
  PREVIEW_SEED_SPECIALISTS,
  SEED_ADMIN_SETTINGS,
  SEED_ARTICLES,
  SEED_CATEGORIES,
  SEED_CONSENT_VERSION
} from './seedData.js';

export interface EncryptedMessageDoc {
  id: string;
  scopeType: 'session' | 'ticket';
  scopeId: string;
  senderRole: 'STUDENT' | 'SPECIALIST' | 'ADMIN' | 'SYSTEM';
  senderLabel: string;
  ciphertext: string;
  attachmentId?: string;
  createdAt: string;
}

export interface EncryptedAttachmentDoc extends SessionAttachmentMeta {
  storagePath: string;
}

export interface SessionKeyDoc {
  scopeKey: string; // e.g. "session:<id>" or "ticket:<id>"
  wrappedKey: string;
  createdAt: string;
}

export interface ReminderLockState {
  lockUntil: number;
  lastTriggeredAt: number;
  lastWaveTicketIds: string[];
  dailyCountDate: string;
  dailyCount: number;
}

// Local encrypted attachment directory strictly inside mindcare/backend/.tmp-attachments (or os.tmpdir on serverless)
function getAttachmentsDir(): string {
  if (process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), 'mindcare-attachments');
  }
  const cwd = process.cwd();
  if (cwd.endsWith(`${path.sep}mindcare`) || cwd.endsWith('/mindcare')) {
    return path.resolve(cwd, 'backend/.tmp-attachments');
  }
  return path.resolve(cwd, 'mindcare/backend/.tmp-attachments');
}

export interface MindCareDataStore {
  mode: 'firestore' | 'preview';
  // YTS read-only lookup
  findStudentByLinkedEmail(email: string): Promise<{ id: string } | null>;
  // Categories & Articles
  listCategories(): Promise<Category[]>;
  listArticles(includeHidden?: boolean): Promise<Article[]>;
  getArticle(id: string): Promise<Article | null>;
  saveArticle(article: Article): Promise<void>;
  deleteArticle(id: string): Promise<void>;
  // Consents
  getCurrentConsentVersion(): Promise<ConsentVersion>;
  saveConsentVersion(version: ConsentVersion): Promise<void>;
  getConsentByPseudoId(studentPseudoId: string): Promise<ConsentRecord | null>;
  saveConsent(record: ConsentRecord): Promise<void>;
  // Specialists
  listSpecialists(): Promise<Specialist[]>;
  getSpecialistById(id: string): Promise<Specialist | null>;
  getSpecialistByEmail(email: string): Promise<Specialist | null>;
  getSpecialistByUid(uid: string): Promise<Specialist | null>;
  saveSpecialist(specialist: Specialist): Promise<void>;
  // Counseling Sessions
  listSessions(): Promise<CounselingSession[]>;
  getSession(id: string): Promise<CounselingSession | null>;
  saveSession(session: CounselingSession): Promise<void>;
  deleteSession(id: string): Promise<void>;
  // Support Tickets
  listTickets(): Promise<SupportTicket[]>;
  getTicket(id: string): Promise<SupportTicket | null>;
  saveTicket(ticket: SupportTicket): Promise<void>;
  deleteTicket(id: string): Promise<void>;
  // Per-session keys & temporary encrypted messages/attachments
  getSessionKey(scopeKey: string): Promise<SessionKeyDoc | null>;
  saveSessionKey(doc: SessionKeyDoc): Promise<void>;
  deleteSessionKey(scopeKey: string): Promise<void>;
  listEncryptedMessages(scopeType: 'session' | 'ticket', scopeId: string): Promise<EncryptedMessageDoc[]>;
  saveEncryptedMessage(msg: EncryptedMessageDoc): Promise<void>;
  deleteEncryptedMessages(scopeType: 'session' | 'ticket', scopeId: string): Promise<number>;
  listAttachments(scopeType: 'session' | 'ticket', scopeId: string): Promise<EncryptedAttachmentDoc[]>;
  getAttachment(id: string): Promise<EncryptedAttachmentDoc | null>;
  saveAttachment(meta: EncryptedAttachmentDoc, encryptedBytes: Buffer): Promise<void>;
  readAttachmentBytes(meta: EncryptedAttachmentDoc): Promise<Buffer | null>;
  deleteAttachments(scopeType: 'session' | 'ticket', scopeId: string): Promise<number>;
  // Settings, Reminder Lock & Logs
  getAdminSettings(): Promise<AdminSettings>;
  saveAdminSettings(settings: AdminSettings): Promise<void>;
  tryAcquireReminderLock(params: {
    nowMs: number;
    cooldownMs: number;
    maxPerDay: number;
    pendingTicketIds: string[];
  }): Promise<{ acquired: boolean; reason?: string }>;
  listNotificationLogs(limit?: number): Promise<NotificationLog[]>;
  addNotificationLog(log: NotificationLog): Promise<void>;
  listAuditLogs(limit?: number): Promise<AuditLog[]>;
  addAuditLog(log: AuditLog): Promise<void>;
  listPortalNotifications(params: {
    role: 'ADMIN' | 'SPECIALIST';
    specialistId?: string;
    limit?: number;
  }): Promise<PortalNotification[]>;
  addPortalNotification(notification: PortalNotification): Promise<void>;
  markPortalNotificationRead(id: string): Promise<void>;
  markAllPortalNotificationsRead(params: {
    role: 'ADMIN' | 'SPECIALIST';
    specialistId?: string;
  }): Promise<void>;
  saveFeedback(feedback: SessionFeedback): Promise<void>;
  listFeedbacks(): Promise<SessionFeedback[]>;
}

class LocalPreviewStore implements MindCareDataStore {
  mode: 'preview' = 'preview';
  private categories: Category[] = [...SEED_CATEGORIES];
  private articles = new Map<string, Article>(SEED_ARTICLES.map((a) => [a.id, a]));
  private consentVersion: ConsentVersion = { ...SEED_CONSENT_VERSION };
  private consents = new Map<string, ConsentRecord>();
  private specialists = new Map<string, Specialist>(
    PREVIEW_SEED_SPECIALISTS.map((s) => [s.id, s])
  );
  private sessions = new Map<string, CounselingSession>();
  private tickets = new Map<string, SupportTicket>();
  private sessionKeys = new Map<string, SessionKeyDoc>();
  private messages = new Map<string, EncryptedMessageDoc>();
  private attachments = new Map<string, EncryptedAttachmentDoc>();
  private attachmentBuffers = new Map<string, Buffer>();
  private settings: AdminSettings = { ...SEED_ADMIN_SETTINGS };
  private reminderLock: ReminderLockState = {
    lockUntil: 0,
    lastTriggeredAt: 0,
    lastWaveTicketIds: [],
    dailyCountDate: '',
    dailyCount: 0
  };
  private notificationLogs: NotificationLog[] = [];
  private auditLogs: AuditLog[] = [];
  private portalNotifications = new Map<string, PortalNotification>();
  private feedbacks: SessionFeedback[] = [];

  async findStudentByLinkedEmail(email: string): Promise<{ id: string } | null> {
    if (email.endsWith('@vts-mindcare.local') || email.includes('student')) {
      return { id: `PREVIEW-${email.split('@')[0]}` };
    }
    return null;
  }

  async listCategories(): Promise<Category[]> {
    return [...this.categories].sort((a, b) => a.order - b.order);
  }

  async listArticles(includeHidden = false): Promise<Article[]> {
    return Array.from(this.articles.values())
      .filter((a) => includeHidden || a.status === 'published')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getArticle(id: string): Promise<Article | null> {
    return this.articles.get(id) ?? null;
  }

  async saveArticle(article: Article): Promise<void> {
    this.articles.set(article.id, article);
  }

  async deleteArticle(id: string): Promise<void> {
    this.articles.delete(id);
  }

  async getCurrentConsentVersion(): Promise<ConsentVersion> {
    return this.consentVersion;
  }

  async saveConsentVersion(version: ConsentVersion): Promise<void> {
    this.consentVersion = version;
  }

  async getConsentByPseudoId(studentPseudoId: string): Promise<ConsentRecord | null> {
    return this.consents.get(studentPseudoId) ?? null;
  }

  async saveConsent(record: ConsentRecord): Promise<void> {
    this.consents.set(record.studentPseudoId, record);
  }

  async listSpecialists(): Promise<Specialist[]> {
    return Array.from(this.specialists.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }

  async getSpecialistById(id: string): Promise<Specialist | null> {
    return this.specialists.get(id) ?? null;
  }

  async getSpecialistByEmail(email: string): Promise<Specialist | null> {
    const clean = email.trim().toLowerCase();
    return (
      Array.from(this.specialists.values()).find(
        (s) => s.workEmail.toLowerCase() === clean
      ) ?? null
    );
  }

  async getSpecialistByUid(uid: string): Promise<Specialist | null> {
    return Array.from(this.specialists.values()).find((s) => s.uid === uid) ?? null;
  }

  async saveSpecialist(specialist: Specialist): Promise<void> {
    this.specialists.set(specialist.id, specialist);
  }

  async listSessions(): Promise<CounselingSession[]> {
    return Array.from(this.sessions.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }

  async getSession(id: string): Promise<CounselingSession | null> {
    return this.sessions.get(id) ?? null;
  }

  async saveSession(session: CounselingSession): Promise<void> {
    this.sessions.set(session.id, session);
  }

  async deleteSession(id: string): Promise<void> {
    this.sessions.delete(id);
  }

  async listTickets(): Promise<SupportTicket[]> {
    return Array.from(this.tickets.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }

  async getTicket(id: string): Promise<SupportTicket | null> {
    return this.tickets.get(id) ?? null;
  }

  async saveTicket(ticket: SupportTicket): Promise<void> {
    this.tickets.set(ticket.id, ticket);
  }

  async deleteTicket(id: string): Promise<void> {
    this.tickets.delete(id);
  }

  async getSessionKey(scopeKey: string): Promise<SessionKeyDoc | null> {
    return this.sessionKeys.get(scopeKey) ?? null;
  }

  async saveSessionKey(doc: SessionKeyDoc): Promise<void> {
    this.sessionKeys.set(doc.scopeKey, doc);
  }

  async deleteSessionKey(scopeKey: string): Promise<void> {
    this.sessionKeys.delete(scopeKey);
  }

  async listEncryptedMessages(
    scopeType: 'session' | 'ticket',
    scopeId: string
  ): Promise<EncryptedMessageDoc[]> {
    return Array.from(this.messages.values())
      .filter((m) => m.scopeType === scopeType && m.scopeId === scopeId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async saveEncryptedMessage(msg: EncryptedMessageDoc): Promise<void> {
    this.messages.set(msg.id, msg);
  }

  async deleteEncryptedMessages(
    scopeType: 'session' | 'ticket',
    scopeId: string
  ): Promise<number> {
    let count = 0;
    for (const [id, msg] of this.messages.entries()) {
      if (msg.scopeType === scopeType && msg.scopeId === scopeId) {
        this.messages.delete(id);
        count++;
      }
    }
    return count;
  }

  async listAttachments(
    scopeType: 'session' | 'ticket',
    scopeId: string
  ): Promise<EncryptedAttachmentDoc[]> {
    return Array.from(this.attachments.values()).filter(
      (a) => a.scopeType === scopeType && a.scopeId === scopeId
    );
  }

  async getAttachment(id: string): Promise<EncryptedAttachmentDoc | null> {
    return this.attachments.get(id) ?? null;
  }

  async saveAttachment(meta: EncryptedAttachmentDoc, encryptedBytes: Buffer): Promise<void> {
    this.attachments.set(meta.id, meta);
    this.attachmentBuffers.set(meta.id, encryptedBytes);
  }

  async readAttachmentBytes(meta: EncryptedAttachmentDoc): Promise<Buffer | null> {
    return this.attachmentBuffers.get(meta.id) ?? null;
  }

  async deleteAttachments(scopeType: 'session' | 'ticket', scopeId: string): Promise<number> {
    let count = 0;
    for (const [id, att] of this.attachments.entries()) {
      if (att.scopeType === scopeType && att.scopeId === scopeId) {
        this.attachments.delete(id);
        this.attachmentBuffers.delete(id);
        count++;
      }
    }
    return count;
  }

  async getAdminSettings(): Promise<AdminSettings> {
    return this.settings;
  }

  async saveAdminSettings(settings: AdminSettings): Promise<void> {
    this.settings = settings;
  }

  async tryAcquireReminderLock(params: {
    nowMs: number;
    cooldownMs: number;
    maxPerDay: number;
    pendingTicketIds: string[];
  }): Promise<{ acquired: boolean; reason?: string }> {
    const today = new Date(params.nowMs).toISOString().slice(0, 10);
    if (this.reminderLock.dailyCountDate !== today) {
      this.reminderLock.dailyCountDate = today;
      this.reminderLock.dailyCount = 0;
    }
    if (this.reminderLock.lockUntil > params.nowMs) {
      return { acquired: false, reason: 'concurrent_lock' };
    }
    if (this.reminderLock.dailyCount >= params.maxPerDay) {
      return { acquired: false, reason: 'daily_limit' };
    }
    const sortedNew = [...params.pendingTicketIds].sort();
    const sortedPrev = [...this.reminderLock.lastWaveTicketIds].sort();
    const sameWave =
      sortedNew.length === sortedPrev.length &&
      sortedNew.every((v, idx) => v === sortedPrev[idx]);

    if (
      sameWave ||
      (this.reminderLock.lastTriggeredAt > 0 &&
        params.nowMs - this.reminderLock.lastTriggeredAt < params.cooldownMs)
    ) {
      return { acquired: false, reason: 'cooldown_or_duplicate_wave' };
    }

    this.reminderLock.lockUntil = params.nowMs + 30_000;
    this.reminderLock.lastTriggeredAt = params.nowMs;
    this.reminderLock.lastWaveTicketIds = sortedNew;
    this.reminderLock.dailyCount += 1;
    return { acquired: true };
  }

  async listNotificationLogs(limit = 50): Promise<NotificationLog[]> {
    return this.notificationLogs.slice(0, limit);
  }

  async addNotificationLog(log: NotificationLog): Promise<void> {
    this.notificationLogs.unshift(log);
  }

  async listAuditLogs(limit = 100): Promise<AuditLog[]> {
    return this.auditLogs.slice(0, limit);
  }

  async addAuditLog(log: AuditLog): Promise<void> {
    this.auditLogs.unshift(log);
  }

  async listPortalNotifications(params: {
    role: 'ADMIN' | 'SPECIALIST';
    specialistId?: string;
    limit?: number;
  }): Promise<PortalNotification[]> {
    return Array.from(this.portalNotifications.values())
      .filter((n) => {
        if (params.role === 'ADMIN') return n.recipientRole === 'ADMIN';
        return (
          n.recipientRole === 'SPECIALIST' &&
          (!n.recipientSpecialistId || n.recipientSpecialistId === params.specialistId)
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, params.limit || 40);
  }

  async addPortalNotification(notification: PortalNotification): Promise<void> {
    this.portalNotifications.set(notification.id, notification);
  }

  async markPortalNotificationRead(id: string): Promise<void> {
    const existing = this.portalNotifications.get(id);
    if (existing) {
      this.portalNotifications.set(id, { ...existing, read: true });
    }
  }

  async markAllPortalNotificationsRead(params: {
    role: 'ADMIN' | 'SPECIALIST';
    specialistId?: string;
  }): Promise<void> {
    for (const [id, n] of this.portalNotifications.entries()) {
      const matches =
        params.role === 'ADMIN'
          ? n.recipientRole === 'ADMIN'
          : n.recipientRole === 'SPECIALIST' &&
            (!n.recipientSpecialistId || n.recipientSpecialistId === params.specialistId);
      if (matches && !n.read) {
        this.portalNotifications.set(id, { ...n, read: true });
      }
    }
  }

  async saveFeedback(feedback: SessionFeedback): Promise<void> {
    this.feedbacks.unshift(feedback);
  }

  async listFeedbacks(): Promise<SessionFeedback[]> {
    return this.feedbacks;
  }
}

class FirestoreDataStore implements MindCareDataStore {
  mode: 'firestore' = 'firestore';
  private db: FirebaseFirestore.Firestore;
  private seeded = false;

  constructor(db: FirebaseFirestore.Firestore) {
    this.db = db;
  }

  private async ensureSeeded(): Promise<void> {
    if (this.seeded) return;
    this.seeded = true;

    const catSnap = await this.db.collection('mc_categories').limit(1).get();
    if (catSnap.empty) {
      const batch = this.db.batch();
      for (const cat of SEED_CATEGORIES) {
        batch.set(this.db.collection('mc_categories').doc(cat.id), cat);
      }
      for (const art of SEED_ARTICLES) {
        batch.set(this.db.collection('mc_articles').doc(art.id), art);
      }
      batch.set(
        this.db.collection('mc_consent_versions').doc('current'),
        SEED_CONSENT_VERSION
      );
      batch.set(this.db.collection('mc_admin_settings').doc('global'), SEED_ADMIN_SETTINGS);
      await batch.commit();
    }
  }

  async findStudentByLinkedEmail(email: string): Promise<{ id: string } | null> {
    const snap = await this.db
      .collection('yt_students')
      .where('linkedEmail', '==', email)
      .limit(1)
      .get();
    if (snap.empty) return null;
    return { id: snap.docs[0].id };
  }

  async listCategories(): Promise<Category[]> {
    await this.ensureSeeded();
    const snap = await this.db.collection('mc_categories').orderBy('order', 'asc').get();
    return snap.docs.map((d) => d.data() as Category);
  }

  async listArticles(includeHidden = false): Promise<Article[]> {
    await this.ensureSeeded();
    const snap = await this.db.collection('mc_articles').get();
    return snap.docs
      .map((d) => d.data() as Article)
      .filter((a) => includeHidden || a.status === 'published')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getArticle(id: string): Promise<Article | null> {
    await this.ensureSeeded();
    const doc = await this.db.collection('mc_articles').doc(id).get();
    return doc.exists ? (doc.data() as Article) : null;
  }

  async saveArticle(article: Article): Promise<void> {
    await this.db.collection('mc_articles').doc(article.id).set(article);
  }

  async deleteArticle(id: string): Promise<void> {
    await this.db.collection('mc_articles').doc(id).delete();
  }

  async getCurrentConsentVersion(): Promise<ConsentVersion> {
    await this.ensureSeeded();
    const doc = await this.db.collection('mc_consent_versions').doc('current').get();
    return doc.exists ? (doc.data() as ConsentVersion) : SEED_CONSENT_VERSION;
  }

  async saveConsentVersion(version: ConsentVersion): Promise<void> {
    await this.db.collection('mc_consent_versions').doc('current').set(version);
  }

  async getConsentByPseudoId(studentPseudoId: string): Promise<ConsentRecord | null> {
    const doc = await this.db.collection('mc_consents').doc(studentPseudoId).get();
    return doc.exists ? (doc.data() as ConsentRecord) : null;
  }

  async saveConsent(record: ConsentRecord): Promise<void> {
    await this.db.collection('mc_consents').doc(record.studentPseudoId).set(record);
  }

  async listSpecialists(): Promise<Specialist[]> {
    const snap = await this.db.collection('mc_specialists').get();
    return snap.docs
      .map((d) => d.data() as Specialist)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getSpecialistById(id: string): Promise<Specialist | null> {
    const doc = await this.db.collection('mc_specialists').doc(id).get();
    return doc.exists ? (doc.data() as Specialist) : null;
  }

  async getSpecialistByEmail(email: string): Promise<Specialist | null> {
    const snap = await this.db
      .collection('mc_specialists')
      .where('workEmail', '==', email.trim().toLowerCase())
      .limit(1)
      .get();
    return snap.empty ? null : (snap.docs[0].data() as Specialist);
  }

  async getSpecialistByUid(uid: string): Promise<Specialist | null> {
    const snap = await this.db
      .collection('mc_specialists')
      .where('uid', '==', uid)
      .limit(1)
      .get();
    return snap.empty ? null : (snap.docs[0].data() as Specialist);
  }

  async saveSpecialist(specialist: Specialist): Promise<void> {
    await this.db.collection('mc_specialists').doc(specialist.id).set(specialist);
  }

  async listSessions(): Promise<CounselingSession[]> {
    const snap = await this.db.collection('mc_counseling_sessions').get();
    return snap.docs
      .map((d) => d.data() as CounselingSession)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getSession(id: string): Promise<CounselingSession | null> {
    const doc = await this.db.collection('mc_counseling_sessions').doc(id).get();
    return doc.exists ? (doc.data() as CounselingSession) : null;
  }

  async saveSession(session: CounselingSession): Promise<void> {
    await this.db.collection('mc_counseling_sessions').doc(session.id).set(session);
  }

  async deleteSession(id: string): Promise<void> {
    await this.db.collection('mc_counseling_sessions').doc(id).delete();
  }

  async listTickets(): Promise<SupportTicket[]> {
    const snap = await this.db.collection('mc_support_tickets').get();
    return snap.docs
      .map((d) => d.data() as SupportTicket)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getTicket(id: string): Promise<SupportTicket | null> {
    const doc = await this.db.collection('mc_support_tickets').doc(id).get();
    return doc.exists ? (doc.data() as SupportTicket) : null;
  }

  async saveTicket(ticket: SupportTicket): Promise<void> {
    await this.db.collection('mc_support_tickets').doc(ticket.id).set(ticket);
  }

  async deleteTicket(id: string): Promise<void> {
    await this.db.collection('mc_support_tickets').doc(id).delete();
  }

  async getSessionKey(scopeKey: string): Promise<SessionKeyDoc | null> {
    const doc = await this.db.collection('mc_session_keys').doc(scopeKey).get();
    return doc.exists ? (doc.data() as SessionKeyDoc) : null;
  }

  async saveSessionKey(doc: SessionKeyDoc): Promise<void> {
    await this.db.collection('mc_session_keys').doc(doc.scopeKey).set(doc);
  }

  async deleteSessionKey(scopeKey: string): Promise<void> {
    await this.db.collection('mc_session_keys').doc(scopeKey).delete();
  }

  async listEncryptedMessages(
    scopeType: 'session' | 'ticket',
    scopeId: string
  ): Promise<EncryptedMessageDoc[]> {
    const snap = await this.db
      .collection('mc_session_messages')
      .where('scopeType', '==', scopeType)
      .where('scopeId', '==', scopeId)
      .get();
    return snap.docs
      .map((d) => d.data() as EncryptedMessageDoc)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async saveEncryptedMessage(msg: EncryptedMessageDoc): Promise<void> {
    await this.db.collection('mc_session_messages').doc(msg.id).set(msg);
  }

  async deleteEncryptedMessages(
    scopeType: 'session' | 'ticket',
    scopeId: string
  ): Promise<number> {
    const snap = await this.db
      .collection('mc_session_messages')
      .where('scopeType', '==', scopeType)
      .where('scopeId', '==', scopeId)
      .get();
    if (snap.empty) return 0;
    const batch = this.db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    return snap.size;
  }

  async listAttachments(
    scopeType: 'session' | 'ticket',
    scopeId: string
  ): Promise<EncryptedAttachmentDoc[]> {
    const snap = await this.db
      .collection('mc_session_attachments')
      .where('scopeType', '==', scopeType)
      .where('scopeId', '==', scopeId)
      .get();
    return snap.docs.map((d) => d.data() as EncryptedAttachmentDoc);
  }

  async getAttachment(id: string): Promise<EncryptedAttachmentDoc | null> {
    const doc = await this.db.collection('mc_session_attachments').doc(id).get();
    return doc.exists ? (doc.data() as EncryptedAttachmentDoc) : null;
  }

  async saveAttachment(meta: EncryptedAttachmentDoc, encryptedBytes: Buffer): Promise<void> {
    const baseDir = getAttachmentsDir();
    await fs.mkdir(baseDir, { recursive: true });
    const safeName = `${meta.id.replace(/[^a-zA-Z0-9_-]/g, '')}.enc`;
    const resolvedPath = path.resolve(baseDir, safeName);
    if (!resolvedPath.startsWith(baseDir + path.sep)) {
      throw new Error('Invalid attachment storage path');
    }
    await fs.writeFile(resolvedPath, encryptedBytes);
    await this.db.collection('mc_session_attachments').doc(meta.id).set({
      ...meta,
      storagePath: resolvedPath
    });
  }

  async readAttachmentBytes(meta: EncryptedAttachmentDoc): Promise<Buffer | null> {
    const baseDir = getAttachmentsDir();
    const resolvedPath = path.resolve(meta.storagePath);
    if (!resolvedPath.startsWith(baseDir + path.sep)) {
      return null;
    }
    try {
      return await fs.readFile(resolvedPath);
    } catch {
      return null;
    }
  }

  async deleteAttachments(scopeType: 'session' | 'ticket', scopeId: string): Promise<number> {
    const snap = await this.db
      .collection('mc_session_attachments')
      .where('scopeType', '==', scopeType)
      .where('scopeId', '==', scopeId)
      .get();
    if (snap.empty) return 0;
    const baseDir = getAttachmentsDir();
    const batch = this.db.batch();
    for (const d of snap.docs) {
      const att = d.data() as EncryptedAttachmentDoc;
      if (att.storagePath) {
        const resolved = path.resolve(att.storagePath);
        if (resolved.startsWith(baseDir + path.sep)) {
          await fs.unlink(resolved).catch(() => undefined);
        }
      }
      batch.delete(d.ref);
    }
    await batch.commit();
    return snap.size;
  }

  async getAdminSettings(): Promise<AdminSettings> {
    await this.ensureSeeded();
    const doc = await this.db.collection('mc_admin_settings').doc('global').get();
    return doc.exists ? (doc.data() as AdminSettings) : SEED_ADMIN_SETTINGS;
  }

  async saveAdminSettings(settings: AdminSettings): Promise<void> {
    await this.db.collection('mc_admin_settings').doc('global').set(settings);
  }

  async tryAcquireReminderLock(params: {
    nowMs: number;
    cooldownMs: number;
    maxPerDay: number;
    pendingTicketIds: string[];
  }): Promise<{ acquired: boolean; reason?: string }> {
    const lockRef = this.db.collection('mc_admin_settings').doc('reminder_lock');
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(lockRef);
      const state: ReminderLockState = snap.exists
        ? (snap.data() as ReminderLockState)
        : {
            lockUntil: 0,
            lastTriggeredAt: 0,
            lastWaveTicketIds: [],
            dailyCountDate: '',
            dailyCount: 0
          };

      const today = new Date(params.nowMs).toISOString().slice(0, 10);
      if (state.dailyCountDate !== today) {
        state.dailyCountDate = today;
        state.dailyCount = 0;
      }

      if (state.lockUntil > params.nowMs) {
        return { acquired: false, reason: 'concurrent_lock' };
      }
      if (state.dailyCount >= params.maxPerDay) {
        return { acquired: false, reason: 'daily_limit' };
      }

      const sortedNew = [...params.pendingTicketIds].sort();
      const sortedPrev = [...(state.lastWaveTicketIds || [])].sort();
      const sameWave =
        sortedNew.length === sortedPrev.length &&
        sortedNew.every((v, idx) => v === sortedPrev[idx]);

      if (
        sameWave ||
        (state.lastTriggeredAt > 0 &&
          params.nowMs - state.lastTriggeredAt < params.cooldownMs)
      ) {
        return { acquired: false, reason: 'cooldown_or_duplicate_wave' };
      }

      tx.set(lockRef, {
        lockUntil: params.nowMs + 30_000,
        lastTriggeredAt: params.nowMs,
        lastWaveTicketIds: sortedNew,
        dailyCountDate: today,
        dailyCount: state.dailyCount + 1
      });
      return { acquired: true };
    });
  }

  async listNotificationLogs(limit = 50): Promise<NotificationLog[]> {
    const snap = await this.db
      .collection('mc_notification_logs')
      .orderBy('triggeredAt', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as NotificationLog);
  }

  async addNotificationLog(log: NotificationLog): Promise<void> {
    await this.db.collection('mc_notification_logs').doc(log.id).set(log);
  }

  async listAuditLogs(limit = 100): Promise<AuditLog[]> {
    const snap = await this.db
      .collection('mc_audit_logs')
      .orderBy('createdAt', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as AuditLog);
  }

  async addAuditLog(log: AuditLog): Promise<void> {
    await this.db.collection('mc_audit_logs').doc(log.id).set(log);
  }

  async listPortalNotifications(params: {
    role: 'ADMIN' | 'SPECIALIST';
    specialistId?: string;
    limit?: number;
  }): Promise<PortalNotification[]> {
    const snap = await this.db
      .collection('mc_notifications')
      .where('recipientRole', '==', params.role)
      .get();
    return snap.docs
      .map((d) => d.data() as PortalNotification)
      .filter((n) => {
        if (params.role === 'ADMIN') return true;
        return !n.recipientSpecialistId || n.recipientSpecialistId === params.specialistId;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, params.limit || 40);
  }

  async addPortalNotification(notification: PortalNotification): Promise<void> {
    await this.db.collection('mc_notifications').doc(notification.id).set(notification);
    if (
      isWebPushConfigured() &&
      (notification.recipientRole === 'ADMIN' || notification.recipientRole === 'SPECIALIST')
    ) {
      const targetUrl =
        notification.recipientRole === 'ADMIN'
          ? notification.kind === 'session'
            ? '/mindcare/#/admin/tickets?tab=sessions'
            : '/mindcare/?portal=admin'
          : notification.kind === 'emergency_alert'
            ? '/mindcare/#/chuyen-vien/tickets?tab=alerts'
            : notification.kind === 'session'
              ? '/mindcare/#/chuyen-vien/sessions'
              : '/mindcare/?portal=chuyen-vien';
      const isUrgent = Boolean(
        notification.priority === 'urgent' ||
          notification.kind === 'voice_call' ||
          notification.kind === 'emergency_alert'
      );
      void dispatchWebPushToTargets({
        payload: {
          recipientRole: notification.recipientRole,
          recipientSpecialistId: notification.recipientSpecialistId ?? null,
          kind: notification.kind,
          title: notification.title,
          body: notification.message,
          url: targetUrl,
          tag:
            notification.kind === 'voice_call' && notification.refId
              ? `mc-call-${notification.refId}`
              : `mc-inbox-${notification.id}`,
          urgent: isUrgent,
          requireInteraction: isUrgent
        }
      });
    }
  }

  async markPortalNotificationRead(id: string): Promise<void> {
    await this.db.collection('mc_notifications').doc(id).set({ read: true }, { merge: true });
  }

  async markAllPortalNotificationsRead(params: {
    role: 'ADMIN' | 'SPECIALIST';
    specialistId?: string;
  }): Promise<void> {
    const list = await this.listPortalNotifications({ ...params, limit: 100 });
    const unread = list.filter((n) => !n.read);
    if (unread.length === 0) return;
    const batch = this.db.batch();
    for (const item of unread) {
      batch.set(this.db.collection('mc_notifications').doc(item.id), { read: true }, { merge: true });
    }
    await batch.commit();
  }

  async saveFeedback(feedback: SessionFeedback): Promise<void> {
    await this.db.collection('mc_session_feedbacks').doc(feedback.id).set(feedback);
  }

  async listFeedbacks(): Promise<SessionFeedback[]> {
    const snap = await this.db
      .collection('mc_session_feedbacks')
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();
    return snap.docs.map((d) => d.data() as SessionFeedback);
  }
}

let cachedStore: MindCareDataStore | null = null;

export function getDataStore(): MindCareDataStore {
  if (cachedStore) return cachedStore;
  const db = getFirestoreDb();
  if (db) {
    cachedStore = new FirestoreDataStore(db);
  } else {
    cachedStore = new LocalPreviewStore();
  }
  return cachedStore;
}

export function createTestStore(): MindCareDataStore {
  return new LocalPreviewStore();
}
