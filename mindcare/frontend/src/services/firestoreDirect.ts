import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import {
  getAllowedAdminEmails,
  getMindCareFirebaseAuth,
  getMindCareFirestore
} from '../config/firebase';
import {
  SEED_ADMIN_SETTINGS,
  SEED_ARTICLES,
  SEED_CATEGORIES,
  SEED_CONSENT_VERSION
} from '@shared/seedDefaults';
import {
  MIN_PENDING_EMAIL_THRESHOLD,
  MAX_PENDING_EMAIL_THRESHOLD
} from '@shared/constants';
import type {
  AIChatResponse,
  AIChatTurn,
  AdminSettings,
  Article,
  ArticleStatus,
  AuditLog,
  AuthSessionResponse,
  Category,
  ConsentVersion,
  CounselingSession,
  NotificationLog,
  PurgeStatus,
  SessionMessage,
  Specialist,
  SpecialistAvailability,
  SpecialistStatus,
  SupportTicket,
  TicketPriority,
  TicketStatus,
  UserRole
} from '@shared/types';
import {
  computeClientStudentPseudoId,
  decryptClientMessage,
  encryptClientMessage,
  evaluateClientSafety,
  generateClientSessionKey,
  maskEmail,
  stripDirectStudentPII
} from './firestoreCrypto';

export type PortalKind = 'student' | 'specialist' | 'admin';

const VTS_HEALTH_AI_WORKER_URL = 'https://vts-health-ai.yte-thptvothisaubrvt.workers.dev';

let seededAuthenticated = false;
let seededInFlight: Promise<void> | null = null;

function requireDb() {
  const db = getMindCareFirestore();
  if (!db) {
    throw new Error('Không thể khởi tạo kết nối Cloud Firestore từ cấu hình YTS (assets/config.js).');
  }
  return db;
}

function randomId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

function slugifyTitle(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

async function ensureSeeded(): Promise<void> {
  const auth = getMindCareFirebaseAuth();
  if (!auth?.currentUser) return;
  if (seededAuthenticated) return;
  if (seededInFlight) return seededInFlight;

  seededInFlight = (async () => {
    try {
      const db = requireDb();
      const [catSnap, artSnap, settingsSnap, consentSnap] = await Promise.all([
        getDocs(query(collection(db, 'mc_categories'), limit(1))),
        getDocs(query(collection(db, 'mc_articles'), limit(1))),
        getDoc(doc(db, 'mc_admin_settings', 'global')),
        getDoc(doc(db, 'mc_consent_versions', 'current'))
      ]);

      const batch = writeBatch(db);
      let hasWrites = false;

      if (catSnap.empty) {
        for (const cat of SEED_CATEGORIES) {
          batch.set(doc(db, 'mc_categories', cat.id), cat);
        }
        hasWrites = true;
      }

      if (artSnap.empty) {
        for (const art of SEED_ARTICLES) {
          batch.set(doc(db, 'mc_articles', art.id), art);
        }
        hasWrites = true;
      }

      if (!settingsSnap.exists()) {
        batch.set(doc(db, 'mc_admin_settings', 'global'), {
          ...SEED_ADMIN_SETTINGS,
          attachmentsEnabled: false
        });
        hasWrites = true;
      }

      if (!consentSnap.exists()) {
        batch.set(doc(db, 'mc_consent_versions', 'current'), SEED_CONSENT_VERSION);
        hasWrites = true;
      }

      if (hasWrites) {
        await batch.commit();
      }
      seededAuthenticated = true;
    } catch {
      // Firestore rules may allow read-only or role-scoped writes; UI falls back cleanly to seed defaults
    } finally {
      seededInFlight = null;
    }
  })();
  return seededInFlight;
}

async function findStudentByEmail(
  email: string
): Promise<{ id: string; displayName: string } | null> {
  const db = requireDb();
  const candidates = Array.from(new Set([email.trim(), email.trim().toLowerCase()])).filter(Boolean);
  for (const candidate of candidates) {
    const snap = await getDocs(
      query(collection(db, 'yt_students'), where('linkedEmail', '==', candidate), limit(1))
    );
    if (!snap.empty) {
      const docSnap = snap.docs[0];
      const data = docSnap.data() as { fullName?: string; name?: string };
      return {
        id: docSnap.id,
        displayName: data.fullName || data.name || 'Học sinh Y tế số'
      };
    }
  }
  return null;
}

async function findSpecialistByAuthUser(uid: string, email: string): Promise<Specialist | null> {
  const db = requireDb();
  const normalizedEmail = email.trim().toLowerCase();

  const uidSnap = await getDocs(
    query(collection(db, 'mc_specialists'), where('uid', '==', uid), limit(1))
  );
  if (!uidSnap.empty) {
    return uidSnap.docs[0].data() as Specialist;
  }

  if (normalizedEmail) {
    const emailSnap = await getDocs(
      query(collection(db, 'mc_specialists'), where('workEmail', '==', normalizedEmail), limit(1))
    );
    if (!emailSnap.empty) {
      return emailSnap.docs[0].data() as Specialist;
    }
  }

  return null;
}

async function getAdminSettingsDoc(): Promise<AdminSettings> {
  await ensureSeeded();
  try {
    const db = requireDb();
    const snap = await getDoc(doc(db, 'mc_admin_settings', 'global'));
    if (!snap.exists()) {
      return { ...SEED_ADMIN_SETTINGS, attachmentsEnabled: false };
    }
    return snap.data() as AdminSettings;
  } catch {
    return { ...SEED_ADMIN_SETTINGS, attachmentsEnabled: false };
  }
}

async function getConsentVersionDoc(): Promise<ConsentVersion> {
  await ensureSeeded();
  try {
    const db = requireDb();
    const snap = await getDoc(doc(db, 'mc_consent_versions', 'current'));
    return snap.exists() ? (snap.data() as ConsentVersion) : SEED_CONSENT_VERSION;
  } catch {
    return SEED_CONSENT_VERSION;
  }
}

async function addAuditLogEntry(entry: Omit<AuditLog, 'id' | 'createdAt'>): Promise<void> {
  const db = requireDb();
  const log: AuditLog = {
    id: randomId('log'),
    ...entry,
    createdAt: new Date().toISOString()
  };
  await setDoc(doc(db, 'mc_audit_logs', log.id), log);
}

async function ensureScopeKey(scopeType: 'session' | 'ticket', scopeId: string): Promise<string> {
  const db = requireDb();
  const scopeKey = `${scopeType}_${scopeId}`;
  const keyRef = doc(db, 'mc_session_keys', scopeKey);
  const existing = await getDoc(keyRef);
  if (existing.exists()) {
    const data = existing.data() as { wrappedKey: string };
    return data.wrappedKey;
  }
  const freshKey = generateClientSessionKey();
  await setDoc(keyRef, {
    scopeKey,
    wrappedKey: freshKey,
    createdAt: new Date().toISOString()
  });
  return freshKey;
}

async function saveEncryptedScopeMessage(params: {
  scopeType: 'session' | 'ticket';
  scopeId: string;
  senderRole: UserRole | 'SYSTEM';
  senderLabel: string;
  plaintext: string;
}): Promise<{ id: string; createdAt: string }> {
  const db = requireDb();
  const sessionKey = await ensureScopeKey(params.scopeType, params.scopeId);
  const ciphertext = await encryptClientMessage(params.plaintext, sessionKey);
  const id = randomId('msg');
  const createdAt = new Date().toISOString();

  await setDoc(doc(db, 'mc_session_messages', id), {
    id,
    scopeType: params.scopeType,
    scopeId: params.scopeId,
    senderRole: params.senderRole,
    senderLabel: params.senderLabel,
    ciphertext,
    createdAt
  });
  return { id, createdAt };
}

async function loadDecryptedScopeMessages(
  scopeType: 'session' | 'ticket',
  scopeId: string
): Promise<SessionMessage[]> {
  const db = requireDb();
  const scopeKey = `${scopeType}_${scopeId}`;
  const keySnap = await getDoc(doc(db, 'mc_session_keys', scopeKey));
  if (!keySnap.exists()) return [];
  const { wrappedKey } = keySnap.data() as { wrappedKey: string };

  const msgSnap = await getDocs(
    query(
      collection(db, 'mc_session_messages'),
      where('scopeType', '==', scopeType),
      where('scopeId', '==', scopeId)
    )
  );

  const rawDocs = msgSnap.docs
    .map(
      (d) =>
        d.data() as {
          id: string;
          scopeType: 'session' | 'ticket';
          scopeId: string;
          senderRole: UserRole | 'SYSTEM';
          senderLabel: string;
          ciphertext: string;
          createdAt: string;
        }
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return Promise.all(
    rawDocs.map(async (item) => ({
      id: item.id,
      scopeType: item.scopeType,
      scopeId: item.scopeId,
      senderRole: item.senderRole,
      senderLabel: item.senderLabel,
      content: await decryptClientMessage(item.ciphertext, wrappedKey),
      createdAt: item.createdAt
    }))
  );
}

async function purgeScopeNineSteps(params: {
  scopeType: 'session' | 'ticket';
  scopeId: string;
  actorRole: UserRole;
  actorId: string;
  finalTicketStatus?: TicketStatus;
}): Promise<{
  scopeType: 'session' | 'ticket';
  scopeId: string;
  purgeStatus: PurgeStatus;
  deletedMessagesCount: number;
  deletedAttachmentsCount: number;
  keyDeleted: boolean;
  purgedAt: string;
}> {
  const db = requireDb();
  const nowIso = new Date().toISOString();

  if (params.scopeType === 'session') {
    const sesRef = doc(db, 'mc_counseling_sessions', params.scopeId);
    const sesSnap = await getDoc(sesRef);
    if (!sesSnap.exists()) throw new Error('Không tìm thấy phiên tư vấn.');
    const session = sesSnap.data() as CounselingSession;

    await setDoc(sesRef, {
      ...session,
      isLocked: true,
      endedAt: session.endedAt || nowIso,
      status: 'ended'
    });

    const msgSnap = await getDocs(
      query(
        collection(db, 'mc_session_messages'),
        where('scopeType', '==', 'session'),
        where('scopeId', '==', params.scopeId)
      )
    );
    const attSnap = await getDocs(
      query(
        collection(db, 'mc_session_attachments'),
        where('scopeType', '==', 'session'),
        where('scopeId', '==', params.scopeId)
      )
    );

    const batch = writeBatch(db);
    msgSnap.docs.forEach((d) => batch.delete(d.ref));
    attSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'mc_session_keys', `session_${params.scopeId}`));
    await batch.commit();

    const startedMs = session.acceptedAt
      ? Date.parse(session.acceptedAt)
      : Date.parse(session.createdAt);
    const endedMs = Date.parse(session.endedAt || nowIso);

    const updated: CounselingSession = {
      ...session,
      isLocked: true,
      endedAt: session.endedAt || nowIso,
      status: 'purged',
      purgeStatus: 'purged',
      purgedAt: nowIso,
      deletedMessagesCount: msgSnap.size,
      deletedAttachmentsCount: attSnap.size,
      durationSeconds: Number.isFinite(startedMs)
        ? Math.max(0, Math.round((endedMs - startedMs) / 1000))
        : null
    };
    await setDoc(sesRef, updated);

    await addAuditLogEntry({
      actorRole: params.actorRole,
      actorId: params.actorId,
      action: 'SESSION_PURGED',
      targetType: 'mc_counseling_sessions',
      targetId: params.scopeId,
      summary: `Đóng phiên và xóa nội dung tạm (${msgSnap.size} tin nhắn, ${attSnap.size} tệp, đã hủy khóa phiên).`
    });

    return {
      scopeType: 'session',
      scopeId: params.scopeId,
      purgeStatus: 'purged',
      deletedMessagesCount: msgSnap.size,
      deletedAttachmentsCount: attSnap.size,
      keyDeleted: true,
      purgedAt: nowIso
    };
  }

  const tkRef = doc(db, 'mc_support_tickets', params.scopeId);
  const tkSnap = await getDoc(tkRef);
  if (!tkSnap.exists()) throw new Error('Không tìm thấy phiếu hỗ trợ.');
  const ticket = tkSnap.data() as SupportTicket;

  await setDoc(tkRef, {
    ...ticket,
    isLocked: true,
    closedAt: ticket.closedAt || nowIso,
    updatedAt: nowIso
  });

  const msgSnap = await getDocs(
    query(
      collection(db, 'mc_session_messages'),
      where('scopeType', '==', 'ticket'),
      where('scopeId', '==', params.scopeId)
    )
  );
  const attSnap = await getDocs(
    query(
      collection(db, 'mc_session_attachments'),
      where('scopeType', '==', 'ticket'),
      where('scopeId', '==', params.scopeId)
    )
  );

  const batch = writeBatch(db);
  msgSnap.docs.forEach((d) => batch.delete(d.ref));
  attSnap.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(db, 'mc_session_keys', `ticket_${params.scopeId}`));
  await batch.commit();

  const finalStatus = params.finalTicketStatus || 'closed';
  const updatedTicket: SupportTicket = {
    ...ticket,
    isLocked: true,
    closedAt: ticket.closedAt || nowIso,
    updatedAt: nowIso,
    deletedMessagesCount: msgSnap.size,
    deletedAttachmentsCount: attSnap.size,
    purgeStatus: 'purged',
    purgedAt: nowIso,
    status: finalStatus
  };
  await setDoc(tkRef, updatedTicket);

  await addAuditLogEntry({
    actorRole: params.actorRole,
    actorId: params.actorId,
    action: 'TICKET_PURGED',
    targetType: 'mc_support_tickets',
    targetId: params.scopeId,
    summary: `Kết thúc phiếu (${finalStatus}) và xóa nội dung tạm (${msgSnap.size} tin nhắn, ${attSnap.size} tệp, đã hủy khóa phiên).`
  });

  return {
    scopeType: 'ticket',
    scopeId: params.scopeId,
    purgeStatus: 'purged',
    deletedMessagesCount: msgSnap.size,
    deletedAttachmentsCount: attSnap.size,
    keyDeleted: true,
    purgedAt: nowIso
  };
}

export class DirectPortalAuthError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

async function requirePortalSession(portal: PortalKind): Promise<AuthSessionResponse> {
  const session = await firestoreDirect.resolveSessionByPortal(portal);
  if (!session) {
    throw new DirectPortalAuthError('Vui lòng đăng nhập để tiếp tục.', 'UNAUTHENTICATED');
  }
  return session;
}

export const firestoreDirect = {
  async resolveSessionByPortal(portal: PortalKind): Promise<AuthSessionResponse | null> {
    const auth = getMindCareFirebaseAuth();
    const user = auth?.currentUser;
    if (!user) return null;

    const email = (user.email || '').trim();
    const lowerEmail = email.toLowerCase();
    const [settings, consentVersion] = await Promise.all([
      getAdminSettingsDoc(),
      getConsentVersionDoc()
    ]);

    const capabilities = {
      firebaseConfigured: true,
      aiConfigured: Boolean(settings.aiEnabled),
      emailConfigured: false,
      attachmentsEnabled: false,
      maxAttachmentSizeMb: settings.maxAttachmentSizeMb
    };

    if (portal === 'admin') {
      const allowedAdmins = getAllowedAdminEmails();
      if (!lowerEmail || !allowedAdmins.includes(lowerEmail)) {
        throw new DirectPortalAuthError(
          `Tài khoản ${email || user.uid} không nằm trong danh sách Quản trị viên YTS (ALLOWED_ADMIN_EMAILS).`,
          'NOT_ADMIN'
        );
      }
      return {
        authenticated: true,
        mode: 'firebase',
        role: 'ADMIN',
        displayName: user.displayName || 'Quản trị viên YTS',
        emailMasked: email ? maskEmail(email) : undefined,
        consentRequired: false,
        currentConsentVersion: consentVersion.version,
        consentRecord: null,
        activeCapabilities: capabilities
      };
    }

    if (portal === 'specialist') {
      const specialist = await findSpecialistByAuthUser(user.uid, lowerEmail);
      if (!specialist) {
        throw new DirectPortalAuthError(
          `Tài khoản ${email || user.uid} chưa được Quản trị viên cấp quyền Chuyên viên Tâm lý MindCare.`,
          'NOT_SPECIALIST'
        );
      }
      if (specialist.status !== 'active') {
        throw new DirectPortalAuthError(
          'Tài khoản chuyên viên này hiện đang bị khóa hoặc ngừng hoạt động.',
          'SPECIALIST_LOCKED'
        );
      }
      const db = requireDb();
      if (!specialist.uid || specialist.uid !== user.uid) {
        await setDoc(
          doc(db, 'mc_specialists', specialist.id),
          {
            ...specialist,
            uid: user.uid,
            lastActiveAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          },
          { merge: true }
        );
      }
      return {
        authenticated: true,
        mode: 'firebase',
        role: 'SPECIALIST',
        displayName: specialist.fullName,
        emailMasked: email ? maskEmail(email) : undefined,
        specialistId: specialist.id,
        specialistStatus: specialist.status,
        consentRequired: false,
        currentConsentVersion: consentVersion.version,
        consentRecord: null,
        activeCapabilities: capabilities
      };
    }

    // Student portal strictly verifies yt_students linkedEmail
    const student = email ? await findStudentByEmail(email) : null;
    if (!student) {
      throw new DirectPortalAuthError(
        `Email Google (${email || 'không xác định'}) chưa được liên kết với hồ sơ học sinh Y tế số THPT Võ Thị Sáu.`,
        'STUDENT_NOT_LINKED'
      );
    }

    const studentPseudoId = await computeClientStudentPseudoId(student.id);
    const db = requireDb();
    const consentSnap = await getDoc(doc(db, 'mc_consents', studentPseudoId));
    const consentRecord = consentSnap.exists()
      ? (consentSnap.data() as AuthSessionResponse['consentRecord'])
      : null;

    const consentRequired =
      !consentRecord ||
      consentRecord.version !== consentVersion.version ||
      !consentRecord.purposes?.psychologicalDataProcessing;

    return {
      authenticated: true,
      mode: 'firebase',
      role: 'STUDENT',
      displayName: student.displayName,
      emailMasked: maskEmail(email),
      studentPseudoId,
      consentRequired,
      currentConsentVersion: consentVersion.version,
      consentRecord,
      activeCapabilities: capabilities
    };
  },

  async getConsentPolicy() {
    const [policy, settings] = await Promise.all([
      getConsentVersionDoc(),
      getAdminSettingsDoc()
    ]);
    return {
      policy,
      operatingHoursText: settings.operatingHoursText,
      afterHoursNotice: settings.afterHoursNotice,
      emergencyContacts: settings.emergencyContacts
    };
  },

  async submitConsent(purposes: {
    psychologicalDataProcessing: true;
    aiInitialSupport: boolean;
    specialistHandoff: boolean;
  }) {
    const session = await requirePortalSession('student');
    if (!session.studentPseudoId) throw new Error('Thiếu mã ẩn danh học sinh.');
    const db = requireDb();
    const policy = await getConsentVersionDoc();
    const nowIso = new Date().toISOString();
    await setDoc(doc(db, 'mc_consents', session.studentPseudoId), {
      id: session.studentPseudoId,
      studentPseudoId: session.studentPseudoId,
      version: policy.version,
      purposes,
      acceptedAt: session.consentRecord?.acceptedAt || nowIso,
      updatedAt: nowIso
    });
    return { ok: true as const };
  },

  async listCategories(): Promise<{ categories: Category[] }> {
    await ensureSeeded();
    try {
      const db = requireDb();
      const snap = await getDocs(collection(db, 'mc_categories'));
      const list = snap.empty
        ? SEED_CATEGORIES
        : snap.docs.map((d) => d.data() as Category).sort((a, b) => a.order - b.order);
      return { categories: list };
    } catch {
      return { categories: SEED_CATEGORIES };
    }
  },

  async listArticles(params?: { q?: string; categoryId?: string; featured?: boolean }): Promise<{
    articles: Article[];
  }> {
    await ensureSeeded();
    let articles: Article[] = SEED_ARTICLES;
    try {
      const db = requireDb();
      const snap = await getDocs(collection(db, 'mc_articles'));
      if (!snap.empty) {
        articles = snap.docs
          .map((d) => d.data() as Article)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      }
    } catch {
      articles = SEED_ARTICLES;
    }

    articles = articles.filter((a) => a.status === 'published');
    if (params?.categoryId) {
      articles = articles.filter((a) => a.categoryId === params.categoryId);
    }
    if (params?.featured) {
      articles = articles.filter((a) => a.featured);
    }
    if (params?.q) {
      const needle = params.q.trim().toLowerCase();
      articles = articles.filter(
        (a) =>
          a.title.toLowerCase().includes(needle) ||
          a.summary.toLowerCase().includes(needle) ||
          a.categoryName.toLowerCase().includes(needle)
      );
    }
    return { articles };
  },

  async getArticle(id: string): Promise<{ article: Article; related: Article[] }> {
    await ensureSeeded();
    let article: Article | undefined;
    try {
      const db = requireDb();
      const snap = await getDoc(doc(db, 'mc_articles', id));
      article = snap.exists() ? (snap.data() as Article) : undefined;
    } catch {
      article = undefined;
    }
    if (!article) {
      article = SEED_ARTICLES.find((a) => a.id === id);
    }
    if (!article || article.status !== 'published') {
      throw new Error('Không tìm thấy bài viết.');
    }
    const { articles } = await this.listArticles({ categoryId: article.categoryId });
    const related = articles.filter((a) => a.id !== article!.id).slice(0, 3);
    return { article, related };
  },

  async listAdminArticles(): Promise<{ articles: Article[] }> {
    await requirePortalSession('admin');
    await ensureSeeded();
    const db = requireDb();
    const snap = await getDocs(collection(db, 'mc_articles'));
    const articles = snap.empty
      ? SEED_ARTICLES
      : snap.docs
          .map((d) => d.data() as Article)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { articles };
  },

  async saveArticle(payload: {
    id?: string;
    title: string;
    categoryId: string;
    summary: string;
    content: string;
    readingTimeMinutes: number;
    featured: boolean;
    status: ArticleStatus;
    coverVariant: string;
    references: string[];
    disclaimer: string;
  }): Promise<{ article: Article }> {
    const admin = await requirePortalSession('admin');
    const db = requireDb();
    const { categories } = await this.listCategories();
    const category = categories.find((c) => c.id === payload.categoryId) || categories[0];
    const nowIso = new Date().toISOString();
    const id = payload.id || randomId('art');
    const existingSnap = payload.id ? await getDoc(doc(db, 'mc_articles', id)) : null;
    const createdAt = existingSnap?.exists()
      ? (existingSnap.data() as Article).createdAt
      : nowIso;

    const article: Article = {
      id,
      title: payload.title.trim(),
      slug: slugifyTitle(payload.title) || id,
      categoryId: category.id,
      categoryName: category.name,
      summary: payload.summary.trim(),
      content: payload.content.trim(),
      readingTimeMinutes: Math.max(1, Math.min(30, Number(payload.readingTimeMinutes) || 4)),
      featured: Boolean(payload.featured),
      status: payload.status,
      coverVariant: payload.coverVariant || 'calm-wave',
      references: payload.references,
      disclaimer: payload.disclaimer.trim(),
      authorDisplay: 'Ban Biên tập YTS MindCare',
      createdAt,
      updatedAt: nowIso
    };

    await setDoc(doc(db, 'mc_articles', id), article);
    await addAuditLogEntry({
      actorRole: 'ADMIN',
      actorId: admin.emailMasked || 'admin',
      action: payload.id ? 'ARTICLE_UPDATED' : 'ARTICLE_CREATED',
      targetType: 'mc_articles',
      targetId: id,
      summary: `Lưu bài viết "${article.title}" (${article.status}).`
    });
    return { article };
  },

  async deleteArticle(id: string): Promise<{ ok: true }> {
    const admin = await requirePortalSession('admin');
    const db = requireDb();
    await deleteDoc(doc(db, 'mc_articles', id));
    await addAuditLogEntry({
      actorRole: 'ADMIN',
      actorId: admin.emailMasked || 'admin',
      action: 'ARTICLE_DELETED',
      targetType: 'mc_articles',
      targetId: id,
      summary: `Xóa bài viết ${id}.`
    });
    return { ok: true };
  },

  async sendAIChat(message: string, history: AIChatTurn[]): Promise<AIChatResponse> {
    const session = await requirePortalSession('student');
    if (session.consentRequired || !session.consentRecord?.purposes?.aiInitialSupport) {
      throw new Error('Bạn cần xác nhận đồng ý mục Hỗ trợ ban đầu qua AI trước khi trò chuyện.');
    }

    const [settings, { articles }] = await Promise.all([
      getAdminSettingsDoc(),
      this.listArticles()
    ]);

    const safety = evaluateClientSafety(message, history);
    if (safety.riskLevel === 'critical') {
      const emergencyArticles = articles
        .filter((a) => a.categoryId === 'cat-help' || a.categoryId === 'cat-mental-health')
        .slice(0, 2)
        .map((a) => ({
          id: a.id,
          title: a.title,
          categoryName: a.categoryName,
          readingTimeMinutes: a.readingTimeMinutes
        }));

      return {
        reply:
          'Mình nghe thấy bạn đang trải qua cảm xúc rất nặng nề hoặc tình huống có nguy cơ mất an toàn. Trong lúc này, bạn không nên ở một mình. Hãy chia sẻ ngay với cha mẹ, thầy cô chủ nhiệm, người lớn bạn tin cậy hoặc nhân viên y tế nhà trường để được hỗ trợ trực tiếp ngay lập tức.',
        intent: 'emergency_safety',
        riskLevel: 'critical',
        shouldEscalate: true,
        reasonCode: safety.reasonCode,
        suggestedArticles: emergencyArticles,
        escalationOptions: ['wait_specialist', 'create_ticket', 'end_chat'],
        emergencyContacts: settings.emergencyContacts,
        operatingHoursNotice: `${settings.operatingHoursText}. ${settings.afterHoursNotice}`
      };
    }

    if (!settings.aiEnabled) {
      throw new Error(
        'Tính năng Trò chuyện AI tạm thời đang tắt bởi quản trị viên. Bạn có thể kết nối chuyên viên hoặc tạo phiếu hỗ trợ.'
      );
    }

    const sanitizedHistory = history
      .slice(-6)
      .map((t) => `${t.role === 'user' ? 'Học sinh' : 'Trợ lý'}: ${stripDirectStudentPII(t.content)}`)
      .join('\n');
    const sanitizedMessage = stripDirectStudentPII(message);
    const articleHints = articles
      .slice(0, 8)
      .map((a) => `[${a.id}] ${a.title} (${a.categoryName})`)
      .join('\n');

    const fullPrompt = `Bạn là trợ lý lắng nghe tâm lý học đường ban đầu của YTS MindCare (Trường THPT Võ Thị Sáu).
Nguyên tắc:
- Không chẩn đoán bệnh tâm thần, không kê đơn thuốc, không phán xét.
- Không giữ học sinh lại nếu muốn gặp chuyên viên.
- Trả lời tiếng Việt ấm áp, bình tĩnh, ngắn gọn (3-5 câu), xưng "mình" và "bạn".
- Hướng dẫn quản trị viên: ${settings.aiSystemGuidance}
- Bài viết tham khảo hiện có:\n${articleHints}

Lịch sử gần đây:\n${sanitizedHistory}
Học sinh: ${sanitizedMessage}`;

    const res = await fetch(VTS_HEALTH_AI_WORKER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: fullPrompt }] }]
      })
    });

    if (!res.ok) {
      throw new Error('Dịch vụ AI tạm thời gián đoạn. Bạn có thể kết nối chuyên viên 1-1 hoặc gửi phiếu hỗ trợ.');
    }

    const raw = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      choices?: Array<{ message?: { content?: string } }>;
      reply?: string;
    };
    const replyText =
      raw?.candidates?.[0]?.content?.parts?.[0]?.text ||
      raw?.choices?.[0]?.message?.content ||
      raw?.reply ||
      '';

    if (!replyText.trim()) {
      throw new Error('Không nhận được phản hồi hợp lệ từ AI. Vui lòng thử kết nối chuyên viên.');
    }

    const lowerMsg = message.toLowerCase();
    const suggestedArticles = articles
      .filter(
        (a) =>
          lowerMsg.includes('thi') && a.categoryId === 'cat-study' ||
          lowerMsg.includes('ngủ') && a.categoryId === 'cat-mental-health' ||
          lowerMsg.includes('gia đình') && a.categoryId === 'cat-family'
      )
      .slice(0, 2);
    const fallbackSuggested =
      suggestedArticles.length > 0 ? suggestedArticles : articles.slice(0, 2);

    return {
      reply: replyText.trim(),
      intent: safety.shouldEscalate ? 'escalate_specialist' : 'support',
      riskLevel: safety.riskLevel,
      shouldEscalate: safety.shouldEscalate,
      reasonCode: safety.reasonCode,
      suggestedArticles: fallbackSuggested.map((a) => ({
        id: a.id,
        title: a.title,
        categoryName: a.categoryName,
        readingTimeMinutes: a.readingTimeMinutes
      })),
      escalationOptions: safety.shouldEscalate
        ? ['wait_specialist', 'create_ticket', 'end_chat']
        : [],
      operatingHoursNotice: `${settings.operatingHoursText}. ${settings.afterHoursNotice}`
    };
  },

  async getAvailability() {
    await ensureSeeded();
    const db = requireDb();
    const [specSnap, settings] = await Promise.all([
      getDocs(collection(db, 'mc_specialists')),
      getAdminSettingsDoc()
    ]);
    const activeSpecs = specSnap.docs
      .map((d) => d.data() as Specialist)
      .filter((s) => s.status === 'active');

    return {
      onlineCount: activeSpecs.filter((s) => s.availability === 'online').length,
      busyCount: activeSpecs.filter((s) => s.availability === 'busy').length,
      totalActiveCount: activeSpecs.length,
      attachmentsEnabled: false,
      maxAttachmentSizeMb: settings.maxAttachmentSizeMb,
      operatingHoursText: settings.operatingHoursText,
      afterHoursNotice: settings.afterHoursNotice,
      emergencyContacts: settings.emergencyContacts
    };
  },

  async createSession(payload: {
    topic: string;
    priority: TicketPriority;
    source?: 'direct' | 'ai_escalation' | 'emergency_escalation';
    initialNote?: string;
  }) {
    const student = await requirePortalSession('student');
    if (!student.studentPseudoId) throw new Error('Thiếu mã ẩn danh học sinh.');
    const db = requireDb();
    const nowIso = new Date().toISOString();
    const id = randomId('ses');
    const session: CounselingSession = {
      id,
      sessionCode: `MC-11-${Math.floor(1000 + Math.random() * 9000)}`,
      studentPseudoId: student.studentPseudoId,
      specialistId: null,
      specialistName: null,
      topic: payload.topic.trim(),
      priority: payload.priority,
      status: 'waiting_specialist',
      isLocked: false,
      purgeStatus: 'active_encrypted',
      createdAt: nowIso,
      acceptedAt: null,
      endedAt: null,
      purgedAt: null,
      durationSeconds: null,
      deletedMessagesCount: 0,
      deletedAttachmentsCount: 0,
      source: payload.source || 'direct'
    };

    await setDoc(doc(db, 'mc_counseling_sessions', id), session);
    if (payload.initialNote?.trim()) {
      await saveEncryptedScopeMessage({
        scopeType: 'session',
        scopeId: id,
        senderRole: 'STUDENT',
        senderLabel: 'Học sinh',
        plaintext: payload.initialNote.trim()
      });
    }
    const avail = await this.getAvailability();
    return { session, onlineSpecialistsCount: avail.onlineCount };
  },

  async listMySessions(): Promise<{ sessions: CounselingSession[] }> {
    const student = await requirePortalSession('student');
    const db = requireDb();
    const snap = await getDocs(
      query(
        collection(db, 'mc_counseling_sessions'),
        where('studentPseudoId', '==', student.studentPseudoId || '')
      )
    );
    const sessions = snap.docs
      .map((d) => d.data() as CounselingSession)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { sessions };
  },

  async getSessionDetail(
    id: string,
    portalHint: PortalKind = 'student'
  ): Promise<{ session: CounselingSession; messages: SessionMessage[] }> {
    const actor = await requirePortalSession(portalHint);
    const db = requireDb();
    const snap = await getDoc(doc(db, 'mc_counseling_sessions', id));
    if (!snap.exists()) throw new Error('Không tìm thấy phiên tư vấn.');
    const session = snap.data() as CounselingSession;

    if (actor.role === 'STUDENT' && session.studentPseudoId !== actor.studentPseudoId) {
      throw new Error('Bạn không có quyền truy cập phiên tư vấn này.');
    }
    if (
      actor.role === 'SPECIALIST' &&
      session.specialistId !== null &&
      session.specialistId !== actor.specialistId
    ) {
      throw new Error('Phiên tư vấn này thuộc chuyên viên khác phụ trách.');
    }

    const messages =
      session.purgeStatus === 'purged' || session.isLocked
        ? []
        : await loadDecryptedScopeMessages('session', id);
    return { session, messages };
  },

  async acceptSession(id: string): Promise<{ session: CounselingSession }> {
    const specialist = await requirePortalSession('specialist');
    const db = requireDb();
    const sesRef = doc(db, 'mc_counseling_sessions', id);
    const snap = await getDoc(sesRef);
    if (!snap.exists()) throw new Error('Không tìm thấy phiên tư vấn.');
    const session = snap.data() as CounselingSession;
    if (session.isLocked || session.status !== 'waiting_specialist') {
      throw new Error('Phiên này đã được tiếp nhận hoặc đã kết thúc.');
    }
    const updated: CounselingSession = {
      ...session,
      specialistId: specialist.specialistId || null,
      specialistName: specialist.displayName,
      status: 'active',
      acceptedAt: new Date().toISOString()
    };
    await setDoc(sesRef, updated);
    await saveEncryptedScopeMessage({
      scopeType: 'session',
      scopeId: id,
      senderRole: 'SYSTEM',
      senderLabel: 'Hệ thống',
      plaintext: `${specialist.displayName} đã tham gia phòng tư vấn 1-1.`
    });
    return { session: updated };
  },

  async transferSession(id: string, targetSpecialistId: string): Promise<{ session: CounselingSession }> {
    const current = await requirePortalSession('specialist');
    const db = requireDb();
    const [sesSnap, targetSnap] = await Promise.all([
      getDoc(doc(db, 'mc_counseling_sessions', id)),
      getDoc(doc(db, 'mc_specialists', targetSpecialistId))
    ]);
    if (!sesSnap.exists()) throw new Error('Không tìm thấy phiên tư vấn.');
    if (!targetSnap.exists()) throw new Error('Không tìm thấy chuyên viên được chuyển tiếp.');
    const session = sesSnap.data() as CounselingSession;
    const target = targetSnap.data() as Specialist;
    if (session.specialistId !== current.specialistId || session.isLocked) {
      throw new Error('Bạn không có quyền chuyển tiếp phiên này.');
    }
    const updated: CounselingSession = {
      ...session,
      specialistId: target.id,
      specialistName: target.fullName
    };
    await setDoc(doc(db, 'mc_counseling_sessions', id), updated);
    await saveEncryptedScopeMessage({
      scopeType: 'session',
      scopeId: id,
      senderRole: 'SYSTEM',
      senderLabel: 'Hệ thống',
      plaintext: `Phiên đã được chuyển tiếp sang ${target.fullName}.`
    });
    return { session: updated };
  },

  async sendSessionMessage(
    id: string,
    content: string,
    portalHint: PortalKind = 'student'
  ): Promise<{ ok: true; id: string; createdAt: string }> {
    const actor = await requirePortalSession(portalHint);
    const db = requireDb();
    const sesSnap = await getDoc(doc(db, 'mc_counseling_sessions', id));
    if (!sesSnap.exists()) throw new Error('Không tìm thấy phiên tư vấn.');
    const session = sesSnap.data() as CounselingSession;
    if (session.isLocked || session.purgeStatus === 'purged') {
      throw new Error('Phiên tư vấn đã kết thúc và khóa.');
    }
    if (actor.role === 'STUDENT' && session.studentPseudoId !== actor.studentPseudoId) {
      throw new Error('Không có quyền gửi tin nhắn vào phiên này.');
    }
    if (actor.role === 'SPECIALIST' && session.specialistId !== actor.specialistId) {
      throw new Error('Bạn chưa tiếp nhận phiên này.');
    }
    const res = await saveEncryptedScopeMessage({
      scopeType: 'session',
      scopeId: id,
      senderRole: actor.role,
      senderLabel: actor.role === 'SPECIALIST' ? actor.displayName : 'Học sinh',
      plaintext: content
    });
    return { ok: true, ...res };
  },

  async endSession(id: string, portalHint: PortalKind = 'student') {
    const actor = await requirePortalSession(portalHint);
    const db = requireDb();
    const sesSnap = await getDoc(doc(db, 'mc_counseling_sessions', id));
    if (!sesSnap.exists()) throw new Error('Không tìm thấy phiên tư vấn.');
    const session = sesSnap.data() as CounselingSession;
    if (actor.role === 'STUDENT' && session.studentPseudoId !== actor.studentPseudoId) {
      throw new Error('Không có quyền kết thúc phiên này.');
    }
    if (
      actor.role === 'SPECIALIST' &&
      session.specialistId &&
      session.specialistId !== actor.specialistId
    ) {
      throw new Error('Không có quyền kết thúc phiên này.');
    }

    const purgeResult = await purgeScopeNineSteps({
      scopeType: 'session',
      scopeId: id,
      actorRole: actor.role,
      actorId: actor.studentPseudoId || actor.specialistId || 'user'
    });

    const updatedSnap = await getDoc(doc(db, 'mc_counseling_sessions', id));
    return {
      session: updatedSnap.data() as CounselingSession,
      purgeResult
    };
  },

  async createTicket(payload: { topic: string; priority: TicketPriority; message: string }) {
    const student = await requirePortalSession('student');
    if (!student.studentPseudoId) throw new Error('Thiếu mã ẩn danh học sinh.');
    const db = requireDb();
    const nowIso = new Date().toISOString();
    const id = randomId('tk');
    const ticket: SupportTicket = {
      id,
      ticketCode: `MC-TK-${Math.floor(1000 + Math.random() * 9000)}`,
      studentPseudoId: student.studentPseudoId,
      topic: payload.topic.trim(),
      priority: payload.priority,
      status: 'pending',
      assignedSpecialistId: null,
      assignedSpecialistName: null,
      isLocked: false,
      purgeStatus: 'active_encrypted',
      createdAt: nowIso,
      updatedAt: nowIso,
      acceptedAt: null,
      closedAt: null,
      purgedAt: null,
      deletedMessagesCount: 0,
      deletedAttachmentsCount: 0
    };
    await setDoc(doc(db, 'mc_support_tickets', id), ticket);
    await saveEncryptedScopeMessage({
      scopeType: 'ticket',
      scopeId: id,
      senderRole: 'STUDENT',
      senderLabel: 'Học sinh',
      plaintext: payload.message.trim()
    });
    return { ticket, reminderTriggered: false };
  },

  async listMyTickets(): Promise<{ tickets: SupportTicket[] }> {
    const student = await requirePortalSession('student');
    const db = requireDb();
    const snap = await getDocs(
      query(
        collection(db, 'mc_support_tickets'),
        where('studentPseudoId', '==', student.studentPseudoId || '')
      )
    );
    const tickets = snap.docs
      .map((d) => d.data() as SupportTicket)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { tickets };
  },

  async getTicketDetail(
    id: string,
    portalHint: PortalKind = 'student'
  ): Promise<{ ticket: SupportTicket; messages: SessionMessage[] }> {
    const actor = await requirePortalSession(portalHint);
    const db = requireDb();
    const snap = await getDoc(doc(db, 'mc_support_tickets', id));
    if (!snap.exists()) throw new Error('Không tìm thấy phiếu hỗ trợ.');
    const ticket = snap.data() as SupportTicket;

    if (actor.role === 'STUDENT' && ticket.studentPseudoId !== actor.studentPseudoId) {
      throw new Error('Bạn không có quyền truy cập phiếu này.');
    }
    if (
      actor.role === 'SPECIALIST' &&
      ticket.assignedSpecialistId !== actor.specialistId &&
      !(ticket.status === 'pending' && ticket.assignedSpecialistId === null)
    ) {
      throw new Error('Phiếu này đang thuộc chuyên viên khác phụ trách.');
    }

    const messages =
      ticket.purgeStatus === 'purged' || ticket.isLocked
        ? []
        : await loadDecryptedScopeMessages('ticket', id);
    return { ticket, messages };
  },

  async sendTicketMessage(
    id: string,
    content: string,
    portalHint: PortalKind = 'student'
  ): Promise<{ ok: true; id: string; createdAt: string }> {
    const actor = await requirePortalSession(portalHint);
    const db = requireDb();
    const snap = await getDoc(doc(db, 'mc_support_tickets', id));
    if (!snap.exists()) throw new Error('Không tìm thấy phiếu hỗ trợ.');
    const ticket = snap.data() as SupportTicket;
    if (ticket.isLocked || ticket.purgeStatus === 'purged') {
      throw new Error('Phiếu đã kết thúc và khóa.');
    }
    if (actor.role === 'STUDENT' && ticket.studentPseudoId !== actor.studentPseudoId) {
      throw new Error('Không có quyền nhắn tin vào phiếu này.');
    }
    if (actor.role === 'SPECIALIST' && ticket.assignedSpecialistId !== actor.specialistId) {
      throw new Error('Cần tiếp nhận phiếu trước khi phản hồi.');
    }

    const res = await saveEncryptedScopeMessage({
      scopeType: 'ticket',
      scopeId: id,
      senderRole: actor.role,
      senderLabel: actor.role === 'SPECIALIST' ? actor.displayName : 'Học sinh',
      plaintext: content
    });

    const nextStatus: TicketStatus =
      actor.role === 'SPECIALIST' && ticket.status !== 'waiting_student'
        ? 'waiting_student'
        : actor.role === 'STUDENT' && ticket.status === 'waiting_student'
          ? 'in_progress'
          : ticket.status;

    await setDoc(doc(db, 'mc_support_tickets', id), {
      ...ticket,
      status: nextStatus,
      updatedAt: new Date().toISOString()
    });
    return { ok: true, ...res };
  },

  async updateTicketStatus(
    id: string,
    status: TicketStatus,
    portalHint: PortalKind = 'specialist'
  ) {
    const actor = await requirePortalSession(portalHint);
    const db = requireDb();
    const snap = await getDoc(doc(db, 'mc_support_tickets', id));
    if (!snap.exists()) throw new Error('Không tìm thấy phiếu hỗ trợ.');
    const ticket = snap.data() as SupportTicket;

    if (actor.role === 'STUDENT') {
      if (ticket.studentPseudoId !== actor.studentPseudoId) {
        throw new Error('Không có quyền thay đổi phiếu này.');
      }
      if (status !== 'closed' && status !== 'cancelled') {
        throw new Error('Học sinh chỉ có thể đóng hoặc hủy phiếu của mình.');
      }
    }

    if (status === 'resolved' || status === 'closed' || status === 'cancelled') {
      const purgeResult = await purgeScopeNineSteps({
        scopeType: 'ticket',
        scopeId: id,
        actorRole: actor.role,
        actorId: actor.specialistId || actor.studentPseudoId || 'user',
        finalTicketStatus: status
      });
      const updated = (await getDoc(doc(db, 'mc_support_tickets', id))).data() as SupportTicket;
      return { ticket: updated, purgeResult };
    }

    const updated: SupportTicket = {
      ...ticket,
      status,
      assignedSpecialistId:
        actor.role === 'SPECIALIST' && !ticket.assignedSpecialistId
          ? actor.specialistId || null
          : ticket.assignedSpecialistId,
      assignedSpecialistName:
        actor.role === 'SPECIALIST' && !ticket.assignedSpecialistName
          ? actor.displayName
          : ticket.assignedSpecialistName,
      acceptedAt: ticket.acceptedAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    await setDoc(doc(db, 'mc_support_tickets', id), updated);
    return { ticket: updated };
  },

  async transferTicket(id: string, targetSpecialistId: string) {
    const current = await requirePortalSession('specialist');
    const db = requireDb();
    const [tkSnap, specSnap] = await Promise.all([
      getDoc(doc(db, 'mc_support_tickets', id)),
      getDoc(doc(db, 'mc_specialists', targetSpecialistId))
    ]);
    if (!tkSnap.exists()) throw new Error('Không tìm thấy phiếu.');
    if (!specSnap.exists()) throw new Error('Không tìm thấy chuyên viên.');
    const ticket = tkSnap.data() as SupportTicket;
    const target = specSnap.data() as Specialist;
    if (ticket.assignedSpecialistId !== current.specialistId || ticket.isLocked) {
      throw new Error('Không có quyền chuyển tiếp phiếu này.');
    }
    const updated: SupportTicket = {
      ...ticket,
      assignedSpecialistId: target.id,
      assignedSpecialistName: target.fullName,
      status: 'assigned',
      updatedAt: new Date().toISOString()
    };
    await setDoc(doc(db, 'mc_support_tickets', id), updated);
    return { ticket: updated };
  },

  async submitFeedback(payload: {
    scopeType: 'session' | 'ticket';
    scopeId: string;
    rating: number;
    comment: string;
  }) {
    await requirePortalSession('student');
    const db = requireDb();
    const id = randomId('fb');
    await setDoc(doc(db, 'mc_session_feedbacks', id), {
      id,
      scopeType: payload.scopeType,
      scopeId: payload.scopeId,
      rating: Math.max(1, Math.min(5, Math.round(payload.rating))),
      comment: payload.comment.trim().slice(0, 500),
      createdAt: new Date().toISOString()
    });
    return { ok: true as const };
  },

  // Specialist Portal
  async getSpecialistOverview() {
    const actor = await requirePortalSession('specialist');
    const db = requireDb();
    const [specSnap, tkSnap, sesSnap] = await Promise.all([
      getDocs(collection(db, 'mc_specialists')),
      getDocs(collection(db, 'mc_support_tickets')),
      getDocs(collection(db, 'mc_counseling_sessions'))
    ]);
    const allSpecs = specSnap.docs.map((d) => d.data() as Specialist);
    const me = allSpecs.find((s) => s.id === actor.specialistId);
    if (!me) throw new Error('Không tìm thấy hồ sơ chuyên viên.');

    const queueTickets = tkSnap.docs
      .map((d) => d.data() as SupportTicket)
      .filter((t) => t.status === 'pending' || t.assignedSpecialistId === me.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const sessions = sesSnap.docs
      .map((d) => d.data() as CounselingSession)
      .filter((s) => s.status === 'waiting_specialist' || s.specialistId === me.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const colleagues = allSpecs
      .filter((s) => s.status === 'active' && s.id !== me.id)
      .map((s) => ({
        id: s.id,
        fullName: s.fullName,
        title: s.title,
        availability: s.availability
      }));

    return { specialist: me, queueTickets, sessions, colleagues };
  },

  async setSpecialistAvailability(availability: SpecialistAvailability) {
    const actor = await requirePortalSession('specialist');
    const db = requireDb();
    const ref = doc(db, 'mc_specialists', actor.specialistId!);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('Không tìm thấy hồ sơ chuyên viên.');
    const updated: Specialist = {
      ...(snap.data() as Specialist),
      availability,
      lastActiveAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    await setDoc(ref, updated);
    return { specialist: updated };
  },

  // Admin Portal (metadata-only)
  async getAdminOverview() {
    await requirePortalSession('admin');
    const db = requireDb();
    const [tkSnap, sesSnap, specSnap, artSnap, fbSnap, settings] = await Promise.all([
      getDocs(collection(db, 'mc_support_tickets')),
      getDocs(collection(db, 'mc_counseling_sessions')),
      getDocs(collection(db, 'mc_specialists')),
      getDocs(collection(db, 'mc_articles')),
      getDocs(collection(db, 'mc_session_feedbacks')),
      getAdminSettingsDoc()
    ]);

    const tickets = tkSnap.docs.map((d) => d.data() as SupportTicket);
    const sessions = sesSnap.docs.map((d) => d.data() as CounselingSession);
    const specialists = specSnap.docs.map((d) => d.data() as Specialist);
    const articles = artSnap.empty ? SEED_ARTICLES : artSnap.docs.map((d) => d.data() as Article);
    const feedbacks = fbSnap.docs.map((d) => d.data() as { rating: number });
    const avgRating =
      feedbacks.length > 0
        ? Math.round((feedbacks.reduce((s, f) => s + f.rating, 0) / feedbacks.length) * 10) / 10
        : null;

    return {
      stats: {
        totalTickets: tickets.length,
        pendingTickets: tickets.filter((t) => t.status === 'pending').length,
        activeTickets: tickets.filter((t) =>
          ['assigned', 'in_progress', 'waiting_student'].includes(t.status)
        ).length,
        purgedTickets: tickets.filter((t) => t.purgeStatus === 'purged').length,
        totalSessions: sessions.length,
        purgedSessions: sessions.filter((s) => s.purgeStatus === 'purged').length,
        activeSpecialists: specialists.filter((s) => s.status === 'active').length,
        onlineSpecialists: specialists.filter(
          (s) => s.status === 'active' && s.availability === 'online'
        ).length,
        publishedArticles: articles.filter((a) => a.status === 'published').length,
        avgRating,
        feedbackCount: feedbacks.length
      },
      pendingThreshold: settings.pendingThreshold
    };
  },

  async listAdminSpecialists(): Promise<{ specialists: Specialist[] }> {
    await requirePortalSession('admin');
    const db = requireDb();
    const snap = await getDocs(collection(db, 'mc_specialists'));
    const specialists = snap.docs
      .map((d) => d.data() as Specialist)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { specialists };
  },

  async createSpecialist(payload: {
    fullName: string;
    workEmail: string;
    title: string;
    specialty: string;
  }): Promise<{
    specialist: Specialist;
    inviteMethod: 'preview_mode' | 'password_reset_email' | 'password_reset_link_manual';
    inviteNotice: string;
    setupLink?: string;
  }> {
    const admin = await requirePortalSession('admin');
    const db = requireDb();
    const email = payload.workEmail.trim().toLowerCase();
    const existingSnap = await getDocs(
      query(collection(db, 'mc_specialists'), where('workEmail', '==', email), limit(1))
    );
    if (!existingSnap.empty) {
      throw new Error('Email công việc này đã tồn tại trong danh sách chuyên viên.');
    }

    const nowIso = new Date().toISOString();
    const specialist: Specialist = {
      id: randomId('spec'),
      uid: '',
      fullName: payload.fullName.trim(),
      workEmail: email,
      title: payload.title.trim(),
      specialty: payload.specialty.trim(),
      role: 'SPECIALIST',
      status: 'active',
      availability: 'offline',
      canHandleTickets: true,
      createdAt: nowIso,
      createdBy: admin.emailMasked || 'admin',
      updatedAt: nowIso
    };

    await setDoc(doc(db, 'mc_specialists', specialist.id), specialist);
    await addAuditLogEntry({
      actorRole: 'ADMIN',
      actorId: admin.emailMasked || 'admin',
      action: 'SPECIALIST_CREATED',
      targetType: 'mc_specialists',
      targetId: specialist.id,
      summary: `Cấp quyền chuyên viên cho ${specialist.fullName} (${maskEmail(email)}).`
    });

    return {
      specialist,
      inviteMethod: 'preview_mode',
      inviteNotice: `Đã lưu chuyên viên ${specialist.fullName} trực tiếp lên Firestore. Chuyên viên có thể đăng nhập ngay bằng Google (${email}) tại cổng /mindcare/chuyen-vien hoặc sử dụng chức năng đặt lại mật khẩu tại đó.`
    };
  },

  async updateSpecialistStatus(
    id: string,
    payload: { status: SpecialistStatus; canHandleTickets?: boolean }
  ) {
    const admin = await requirePortalSession('admin');
    const db = requireDb();
    const ref = doc(db, 'mc_specialists', id);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('Không tìm thấy chuyên viên.');
    const prev = snap.data() as Specialist;
    const updated: Specialist = {
      ...prev,
      status: payload.status,
      canHandleTickets:
        payload.canHandleTickets !== undefined
          ? payload.canHandleTickets
          : payload.status === 'active',
      updatedAt: new Date().toISOString()
    };
    await setDoc(ref, updated);
    await addAuditLogEntry({
      actorRole: 'ADMIN',
      actorId: admin.emailMasked || 'admin',
      action: 'SPECIALIST_STATUS_UPDATED',
      targetType: 'mc_specialists',
      targetId: id,
      summary: `Đổi trạng thái chuyên viên ${prev.fullName} sang ${payload.status}.`
    });
    return { specialist: updated };
  },

  async listAdminTickets(): Promise<{ tickets: SupportTicket[] }> {
    await requirePortalSession('admin');
    const db = requireDb();
    const snap = await getDocs(collection(db, 'mc_support_tickets'));
    const tickets = snap.docs
      .map((d) => d.data() as SupportTicket)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { tickets };
  },

  async assignAdminTicket(ticketId: string, specialistId: string) {
    const admin = await requirePortalSession('admin');
    const db = requireDb();
    const [tkSnap, specSnap] = await Promise.all([
      getDoc(doc(db, 'mc_support_tickets', ticketId)),
      getDoc(doc(db, 'mc_specialists', specialistId))
    ]);
    if (!tkSnap.exists()) throw new Error('Không tìm thấy phiếu.');
    if (!specSnap.exists()) throw new Error('Không tìm thấy chuyên viên.');
    const ticket = tkSnap.data() as SupportTicket;
    const specialist = specSnap.data() as Specialist;
    if (ticket.isLocked) throw new Error('Phiếu đã kết thúc và khóa.');

    const updated: SupportTicket = {
      ...ticket,
      assignedSpecialistId: specialist.id,
      assignedSpecialistName: specialist.fullName,
      status: ticket.status === 'pending' ? 'assigned' : ticket.status,
      acceptedAt: ticket.acceptedAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    await setDoc(doc(db, 'mc_support_tickets', ticketId), updated);
    await addAuditLogEntry({
      actorRole: 'ADMIN',
      actorId: admin.emailMasked || 'admin',
      action: 'TICKET_ASSIGNED',
      targetType: 'mc_support_tickets',
      targetId: ticketId,
      summary: `Phân công phiếu ${ticket.ticketCode} cho ${specialist.fullName}.`
    });
    return { ticket: updated };
  },

  async getAdminSettings() {
    await requirePortalSession('admin');
    const [settings, consentVersion] = await Promise.all([
      getAdminSettingsDoc(),
      getConsentVersionDoc()
    ]);
    return { settings, consentVersion };
  },

  async saveAdminSettings(payload: Omit<AdminSettings, 'updatedAt' | 'updatedBy'>) {
    const admin = await requirePortalSession('admin');
    const db = requireDb();
    const next: AdminSettings = {
      ...payload,
      pendingThreshold: Math.max(
        MIN_PENDING_EMAIL_THRESHOLD,
        Math.min(MAX_PENDING_EMAIL_THRESHOLD, Number(payload.pendingThreshold) || 5)
      ),
      attachmentsEnabled: false,
      updatedAt: new Date().toISOString(),
      updatedBy: admin.emailMasked || 'admin'
    };
    await setDoc(doc(db, 'mc_admin_settings', 'global'), next);
    await addAuditLogEntry({
      actorRole: 'ADMIN',
      actorId: admin.emailMasked || 'admin',
      action: 'SETTINGS_UPDATED',
      targetType: 'mc_admin_settings',
      targetId: 'global',
      summary: `Cập nhật cấu hình vận hành (ngưỡng nhắc ${next.pendingThreshold} phiếu, AI=${next.aiEnabled}).`
    });
    return { settings: next };
  },

  async saveConsentVersion(payload: {
    version: string;
    title: string;
    summary: string;
    aiDataFlowNotice: string;
    retentionNotice: string;
    backupLimitationNotice: string;
    emergencyExceptionNotice: string;
  }) {
    const admin = await requirePortalSession('admin');
    const db = requireDb();
    const next: ConsentVersion = {
      ...payload,
      effectiveFrom: new Date().toISOString(),
      updatedBy: admin.emailMasked || 'admin'
    };
    await setDoc(doc(db, 'mc_consent_versions', 'current'), next);
    await addAuditLogEntry({
      actorRole: 'ADMIN',
      actorId: admin.emailMasked || 'admin',
      action: 'CONSENT_VERSION_UPDATED',
      targetType: 'mc_consent_versions',
      targetId: 'current',
      summary: `Phát hành điều khoản đồng ý phiên bản ${next.version}.`
    });
    return { consentVersion: next };
  },

  async getAdminLogs() {
    await requirePortalSession('admin');
    const db = requireDb();
    const [auditSnap, notiSnap] = await Promise.all([
      getDocs(collection(db, 'mc_audit_logs')),
      getDocs(collection(db, 'mc_notification_logs'))
    ]);
    const auditLogs = auditSnap.docs
      .map((d) => d.data() as AuditLog)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 100);
    const notificationLogs = notiSnap.docs
      .map((d) => d.data() as NotificationLog)
      .sort((a, b) => b.triggeredAt.localeCompare(a.triggeredAt))
      .slice(0, 50);
    return { auditLogs, notificationLogs };
  }
};
