import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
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
  SEED_AI_TRAINING_DATA,
  SEED_ARTICLES,
  SEED_CATEGORIES,
  SEED_CONSENT_VERSION
} from '@shared/seedDefaults';
import {
  MIN_PENDING_EMAIL_THRESHOLD,
  MAX_PENDING_EMAIL_THRESHOLD,
  PSYCHOLOGY_PORTAL_FULL_NAME,
  PSYCHOLOGY_PORTAL_SHORT_NAME,
  SUPPORT_TOPICS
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
  IdentityMode,
  NotificationLog,
  PortalNotification,
  PurgeStatus,
  SessionAttachmentMeta,
  SessionMessage,
  Specialist,
  SpecialistAvailability,
  SpecialistStatus,
  StudentProfileSnapshot,
  SupportTicket,
  TicketPriority,
  TicketStatus,
  UserRole,
  VoiceCallIceCandidate,
  VoiceCallRecord,
  VoiceCallStatus
} from '@shared/types';
import {
  buildSpecialistAssignmentEmailPayload,
  buildStudentTicketReplyEmailPayload,
  dispatchEmailViaGasFailover
} from './emailDispatcher';
import {
  computeClientStudentPseudoId,
  decryptClientMessage,
  decryptYtsField,
  encryptClientMessage,
  ensureYtsMasterKey,
  evaluateClientSafety,
  generateClientSessionKey,
  maskEmail,
  stripDirectStudentPII
} from './firestoreCrypto';
import {
  detectStudentHandoffIntent,
  parseAiTriageDirective
} from '../utils/aiSupportFlow';
import {
  buildContentFreeStudentInboxPayload,
  classifyMediaFile,
  extractCloudinaryTargets,
  resolveVoiceCallStartRouting
} from '../utils/mindcareHelpers';
import { buildSilentEmergencyTicketContent } from '../utils/emergencyTicketHelper';
import {
  computeVoiceCallQueueInfo,
  pickRandomSpecialistTarget
} from '../utils/voiceCallDispatch';
import {
  destroyCloudinaryAssets,
  uploadMediaToCloudinary
} from './cloudinaryService';
import { dispatchOpsWebPush } from './webPushClient';
import { buildSanitizedIceCandidate } from '../utils/webrtcAudio';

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

function stripHtmlToText(html: string): string {
  if (!html) return '';
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseTimestampIso(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null) {
    const maybeTs = value as { seconds?: number; toDate?: () => Date };
    if (typeof maybeTs.toDate === 'function') return maybeTs.toDate().toISOString();
    if (typeof maybeTs.seconds === 'number') return new Date(maybeTs.seconds * 1000).toISOString();
  }
  return new Date().toISOString();
}

interface RawSharedPost {
  title?: string;
  cover?: string;
  content?: string;
  isPinned?: boolean;
  publishTarget?: 'home' | 'mindcare' | 'both';
  mindcareCategoryId?: string;
  mindcareCategoryName?: string;
  createdAt?: unknown;
}

function normalizeSharedPostToArticle(id: string, data: RawSharedPost): Article {
  const title = (data.title || 'Bài viết Phòng Y tế').trim();
  const contentHtml = data.content || '';
  const plainText = stripHtmlToText(contentHtml);
  const categoryId = data.mindcareCategoryId || 'cat-mental-health';
  const matchedCat = SEED_CATEGORIES.find((c) => c.id === categoryId) || SEED_CATEGORIES[1];
  const createdIso = parseTimestampIso(data.createdAt);
  const wordCount = plainText ? plainText.split(/\s+/).length : 120;

  return {
    id: `post_${id}`,
    title,
    slug: slugifyTitle(title) || `post-${id}`,
    categoryId: matchedCat.id,
    categoryName: data.mindcareCategoryName || matchedCat.name,
    summary: plainText.slice(0, 175) + (plainText.length > 175 ? '...' : ''),
    content: plainText || 'Nội dung bài viết từ Ban Biên tập Y tế số THPT Võ Thị Sáu.',
    contentHtml,
    coverImageUrl: data.cover || undefined,
    publishTarget: data.publishTarget || 'home',
    sourceCollection: 'posts',
    readingTimeMinutes: Math.max(2, Math.min(20, Math.round(wordCount / 180))),
    featured: Boolean(data.isPinned),
    status: 'published',
    coverVariant: 'calm-wave',
    references: ['Ban Biên tập Phòng Y tế số · THPT Võ Thị Sáu'],
    disclaimer:
      'Bài viết tuyên truyền và hỗ trợ thông tin sức khỏe học đường tại THPT Võ Thị Sáu, không thay thế chẩn đoán y khoa.',
    authorDisplay: 'Ban Biên tập Y tế số THPT Võ Thị Sáu',
    createdAt: createdIso,
    updatedAt: createdIso
  };
}

function normalizeLegacyArticleBrand(article: Article): Article {
  if (!article.authorDisplay || /mindcare/i.test(article.authorDisplay)) {
    return {
      ...article,
      authorDisplay: `Ban Biên tập ${PSYCHOLOGY_PORTAL_SHORT_NAME}`
    };
  }
  return article;
}

async function fetchSharedMindCarePosts(includeAllTargets = false): Promise<Article[]> {
  try {
    const db = requireDb();
    const snap = await getDocs(collection(db, 'posts'));
    const shared: Article[] = [];
    snap.docs.forEach((d) => {
      const raw = d.data() as RawSharedPost;
      const target = raw.publishTarget || 'home';
      if (includeAllTargets || target === 'mindcare' || target === 'both') {
        shared.push(normalizeSharedPostToArticle(d.id, raw));
      }
    });
    return shared;
  } catch {
    return [];
  }
}

function resolveSpecialistPortalUrl(): string {
  if (typeof window === 'undefined') return 'https://ytesovts.netlify.app/mindcare/?portal=chuyen-vien';
  const origin = window.location.origin;
  const pathname = window.location.pathname;
  const idx = pathname.indexOf('/mindcare');
  const basePath = idx >= 0 ? pathname.slice(0, idx + '/mindcare'.length) : '/mindcare';
  return `${origin}${basePath}/?portal=chuyen-vien`;
}

function formatPublicStudentLabel(displayName: string, className?: string): string {
  const cleanName = displayName.trim() || 'Học sinh Y tế số';
  const cleanClass = (className || '').trim();
  return cleanClass ? `${cleanName} (${cleanClass})` : cleanName;
}

async function emitPortalNotifications(
  entries: Array<Omit<PortalNotification, 'id' | 'read' | 'createdAt'>>
): Promise<void> {
  try {
    const db = requireDb();
    const nowIso = new Date().toISOString();
    const batch = writeBatch(db);
    const createdItems: PortalNotification[] = [];
    for (const item of entries) {
      const id = randomId('pnoti');
      const docData: PortalNotification = {
        id,
        ...item,
        read: false,
        createdAt: nowIso
      };
      createdItems.push(docData);
      batch.set(doc(db, 'mc_notifications', id), docData);
    }
    await batch.commit();
    void dispatchOpsWebPush(createdItems);
  } catch {
    // Non-blocking notification persistence
  }
}

function resolveStudentTicketsUrl(): string {
  if (typeof window === 'undefined') return 'https://ytesovts.netlify.app/mindcare/#/tickets';
  const origin = window.location.origin;
  const pathname = window.location.pathname;
  const idx = pathname.indexOf('/mindcare');
  const basePath = idx >= 0 ? pathname.slice(0, idx + '/mindcare'.length) : '/mindcare';
  return `${origin}${basePath}/#/tickets`;
}

async function getCurrentFirebaseIdToken(): Promise<string | null> {
  const auth = getMindCareFirebaseAuth();
  if (!auth?.currentUser) return null;
  try {
    return await auth.currentUser.getIdToken();
  } catch {
    return null;
  }
}

async function notifyStudentTicketActivity(params: {
  ticket: SupportTicket;
  eventLabel: string;
}): Promise<void> {
  try {
    const db = requireDb();
    const { ticket, eventLabel } = params;
    const inboxPayload = buildContentFreeStudentInboxPayload({
      ticketCode: ticket.ticketCode,
      eventLabel
    });

    // 1. Always push content-free notification into MindCare student bell inbox
    await emitPortalNotifications([
      {
        recipientRole: 'STUDENT',
        recipientSpecialistId: null,
        recipientStudentPseudoId: ticket.studentPseudoId,
        kind: 'ticket_reply',
        refId: ticket.id,
        code: ticket.ticketCode,
        topic: ticket.topic,
        priority: ticket.priority,
        identityMode: ticket.identityMode,
        studentPublicLabel: ticket.studentPublicLabel,
        title: inboxPayload.title,
        message: inboxPayload.content
      }
    ]);

    // 2. Locate student doc in yt_students to push into YTS Student Portal inbox & linkedEmail
    const studentsSnap = await getDocs(collection(db, 'yt_students'));
    let matchedStudentDocId: string | null = null;
    let matchedLinkedEmail = '';
    for (const d of studentsSnap.docs) {
      const pseudo = await computeClientStudentPseudoId(d.id);
      if (pseudo === ticket.studentPseudoId) {
        matchedStudentDocId = d.id;
        const raw = d.data() as { linkedEmail?: string; email?: string };
        matchedLinkedEmail = (raw.linkedEmail || raw.email || '').trim();
        break;
      }
    }

    if (matchedStudentDocId) {
      await addDoc(collection(db, 'yt_notifications'), {
        sender: PSYCHOLOGY_PORTAL_SHORT_NAME,
        targetType: 'student',
        targetValue: matchedStudentDocId,
        type: 'mindcare_ticket_reply',
        priority: ticket.priority,
        mindcareCode: ticket.ticketCode,
        mindcareTicketId: ticket.id,
        title: inboxPayload.title,
        content: inboxPayload.content,
        timestamp: serverTimestamp(),
        readBy: []
      });
    }

    if (matchedLinkedEmail) {
      const emailPayload = buildStudentTicketReplyEmailPayload({
        ticketCode: ticket.ticketCode,
        eventLabel,
        ticketPortalUrl: resolveStudentTicketsUrl()
      });
      await dispatchEmailViaGasFailover({
        toEmail: matchedLinkedEmail,
        subject: emailPayload.subject,
        htmlBody: emailPayload.htmlBody
      });
    }
  } catch {
    // Non-blocking notification flow
  }
}

async function notifyMainYtsAdmin(params: {
  kind: 'session' | 'ticket' | 'voice_call';
  code: string;
  topic: string;
  priority: TicketPriority;
  note?: string;
}): Promise<void> {
  try {
    const db = requireDb();
    const priorityText =
      params.priority === 'urgent'
        ? 'KHẨN CẤP'
        : params.priority === 'priority'
          ? 'Ưu tiên'
          : 'Thông thường';
    const kindLabel =
      params.kind === 'voice_call'
        ? 'Cuộc gọi thoại đến chuyên viên'
        : params.kind === 'session'
          ? 'Yêu cầu trò chuyện 1-1'
          : 'Phiếu hỗ trợ tâm lý';

    await addDoc(collection(db, 'yt_notifications'), {
      sender: PSYCHOLOGY_PORTAL_SHORT_NAME,
      targetType: 'admin_only',
      type: 'mindcare_alert',
      priority: params.priority,
      mindcareCode: params.code,
      mindcareKind: params.kind,
      title:
        params.priority === 'urgent'
          ? `[Tâm lý · KHẨN] ${kindLabel} (${params.code})`
          : `[Tâm lý học đường] ${kindLabel} (${params.code})`,
      content: `Mã xử lý: ${params.code}\nLoại: ${kindLabel}\nChủ đề: ${params.topic}\nMức độ: ${priorityText}${params.note ? `\nGhi chú: ${params.note}` : ''}\n\nVui lòng mở Cổng Chuyên viên Tâm lý học đường để tiếp nhận (nội dung chi tiết được mã hóa riêng tư giữa học sinh và chuyên viên).`,
      timestamp: serverTimestamp()
    });
  } catch {
    // Non-blocking notification write so student flow stays smooth
  }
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
          attachmentsEnabled: true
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
  email: string,
  getIdToken?: () => Promise<string | null>,
  fallbackDisplayName?: string | null
): Promise<{
  id: string;
  displayName: string;
  className?: string;
  profile: StudentProfileSnapshot;
} | null> {
  const db = requireDb();
  const candidates = Array.from(new Set([email.trim(), email.trim().toLowerCase()])).filter(Boolean);
  for (const candidate of candidates) {
    const snap = await getDocs(
      query(collection(db, 'yt_students'), where('linkedEmail', '==', candidate), limit(1))
    );
    if (!snap.empty) {
      const docSnap = snap.docs[0];
      const data = docSnap.data() as {
        fullName?: string;
        name?: string;
        className?: string;
        class?: string;
        lop?: string;
        studentCode?: string;
        dob?: string;
        gender?: string;
        phone?: string;
        parentPhone?: string;
        street?: string;
        ward?: string;
        city?: string;
        height?: string | number;
        weight?: string | number;
        linkedEmail?: string;
      };
      const rawName = (data.fullName || data.name || '').trim();
      const rawClass = (data.className || data.class || data.lop || '').trim();
      const rawPhone = (data.phone || '').trim();
      const rawParentPhone = (data.parentPhone || '').trim();
      const rawStreet = (data.street || '').trim();
      const rawDob = (data.dob || '').trim();
      const needsKey = [rawName, rawClass, rawPhone, rawParentPhone, rawStreet, rawDob].some((v) =>
        v.startsWith('U2FsdGVkX1')
      );
      const masterKey = needsKey ? await ensureYtsMasterKey(getIdToken) : null;

      const safeFallbackName =
        fallbackDisplayName && !fallbackDisplayName.trim().startsWith('U2FsdGVkX1')
          ? fallbackDisplayName.trim()
          : 'Học sinh THPT Võ Thị Sáu';

      const displayName = decryptYtsField(rawName, masterKey, safeFallbackName);
      const className = decryptYtsField(rawClass, masterKey, '');
      const studentCode = decryptYtsField(data.studentCode || '', masterKey, '');
      const dob = decryptYtsField(rawDob, masterKey, '');
      const gender = decryptYtsField(data.gender || '', masterKey, '');
      const phone = decryptYtsField(rawPhone, masterKey, '');
      const parentPhone = decryptYtsField(rawParentPhone, masterKey, '');
      const street = decryptYtsField(rawStreet, masterKey, '');
      const ward = decryptYtsField(data.ward || '', masterKey, '');
      const city = decryptYtsField(data.city || '', masterKey, '');
      const addressParts = [street, ward, city].filter((part) => Boolean(part && part.trim()));
      const address = addressParts.length > 0 ? addressParts.join(', ') : null;

      const hNum = parseFloat(String(data.height || ''));
      const wNum = parseFloat(String(data.weight || ''));
      const bmi =
        Number.isFinite(hNum) && Number.isFinite(wNum) && hNum > 0 && wNum > 0
          ? (wNum / Math.pow(hNum / 100, 2)).toFixed(1)
          : null;

      const profile: StudentProfileSnapshot = {
        studentDocId: docSnap.id,
        studentCode: studentCode || null,
        fullName: displayName,
        className: className || null,
        dob: dob || null,
        gender: gender || null,
        phone: phone || null,
        parentPhone: parentPhone || null,
        address,
        height: Number.isFinite(hNum) && hNum > 0 ? String(hNum) : null,
        weight: Number.isFinite(wNum) && wNum > 0 ? String(wNum) : null,
        bmi,
        linkedEmail: data.linkedEmail || candidate
      };

      return {
        id: docSnap.id,
        displayName,
        className: className || undefined,
        profile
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
      return { ...SEED_ADMIN_SETTINGS, attachmentsEnabled: true };
    }
    const raw = snap.data() as AdminSettings;
    return {
      ...raw,
      attachmentsEnabled: raw.attachmentsEnabled ?? true
    };
  } catch {
    return { ...SEED_ADMIN_SETTINGS, attachmentsEnabled: true };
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
  attachmentId?: string;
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
    ...(params.attachmentId ? { attachmentId: params.attachmentId } : {}),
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

  const [msgSnap, attSnap] = await Promise.all([
    getDocs(
      query(
        collection(db, 'mc_session_messages'),
        where('scopeType', '==', scopeType),
        where('scopeId', '==', scopeId)
      )
    ),
    getDocs(
      query(
        collection(db, 'mc_session_attachments'),
        where('scopeType', '==', scopeType),
        where('scopeId', '==', scopeId)
      )
    )
  ]);

  const attMap = new Map<string, SessionAttachmentMeta>();
  attSnap.docs.forEach((d) => {
    const att = d.data() as SessionAttachmentMeta;
    attMap.set(att.id, att);
  });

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
          attachmentId?: string;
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
      attachmentId: item.attachmentId,
      attachmentMeta: item.attachmentId ? attMap.get(item.attachmentId) : undefined,
      createdAt: item.createdAt
    }))
  );
}

async function destroyCloudinaryTargetsForScope(
  scopeType: 'session' | 'ticket',
  scopeId: string
): Promise<void> {
  try {
    const db = requireDb();
    const attSnap = await getDocs(
      query(
        collection(db, 'mc_session_attachments'),
        where('scopeType', '==', scopeType),
        where('scopeId', '==', scopeId)
      )
    );
    const attDocs = attSnap.docs.map((d) => d.data() as SessionAttachmentMeta);
    const targets = extractCloudinaryTargets(attDocs, []);
    if (targets.length > 0) {
      await destroyCloudinaryAssets(targets);
    }
  } catch {
    // Non-blocking fallback so purge still proceeds; server destroy also runs if available
  }
}

async function purgeScopeNineSteps(params: {
  scopeType: 'session' | 'ticket';
  scopeId: string;
  actorRole: UserRole;
  actorId: string;
  actorDisplay?: string;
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

    await destroyCloudinaryTargetsForScope('session', params.scopeId);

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
      actorDisplay: params.actorDisplay,
      action: 'SESSION_PURGED',
      targetType: 'mc_counseling_sessions',
      targetId: params.scopeId,
      summary: `Đóng phiên ${session.sessionCode} và xóa nội dung + tệp Cloudinary (${msgSnap.size} tin nhắn, ${attSnap.size} tệp, đã hủy khóa phiên).`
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

  await destroyCloudinaryTargetsForScope('ticket', params.scopeId);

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
    actorDisplay: params.actorDisplay,
    action: 'TICKET_PURGED',
    targetType: 'mc_support_tickets',
    targetId: params.scopeId,
    summary: `Kết thúc phiếu ${ticket.ticketCode} (${finalStatus}) và xóa nội dung + tệp Cloudinary (${msgSnap.size} tin nhắn, ${attSnap.size} tệp, đã hủy khóa phiên).`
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
      emailConfigured: true,
      attachmentsEnabled: settings.attachmentsEnabled ?? true,
      maxAttachmentSizeMb: settings.maxAttachmentSizeMb || 25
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
          `Tài khoản ${email || user.uid} chưa được Quản trị viên cấp quyền Chuyên viên Tâm lý học đường.`,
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

    // Student portal strictly verifies yt_students linkedEmail and decrypts U2FsdGVkX1 fields
    const student = email
      ? await findStudentByEmail(email, () => user.getIdToken(true), user.displayName)
      : null;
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
      studentClassName: student.className,
      studentProfile: student.profile,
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
    let mcArticles: Article[] = SEED_ARTICLES;
    try {
      const db = requireDb();
      const snap = await getDocs(collection(db, 'mc_articles'));
      if (!snap.empty) {
        mcArticles = snap.docs.map((d) =>
          normalizeLegacyArticleBrand({
            ...(d.data() as Article),
            sourceCollection: 'mc_articles'
          })
        );
      }
    } catch {
      mcArticles = SEED_ARTICLES;
    }

    const sharedPosts = await fetchSharedMindCarePosts(false);
    let articles = [...sharedPosts, ...mcArticles]
      .filter((a) => a.status === 'published')
      .sort((a, b) => {
        if (a.featured !== b.featured) return a.featured ? -1 : 1;
        return b.createdAt.localeCompare(a.createdAt);
      });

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
    if (id.startsWith('post_')) {
      const realPostId = id.slice(5);
      try {
        const db = requireDb();
        const postSnap = await getDoc(doc(db, 'posts', realPostId));
        if (postSnap.exists()) {
          const raw = postSnap.data() as RawSharedPost;
          if (raw.publishTarget === 'mindcare' || raw.publishTarget === 'both') {
            article = normalizeSharedPostToArticle(postSnap.id, raw);
          }
        }
      } catch {
        article = undefined;
      }
    } else {
      try {
        const db = requireDb();
        const snap = await getDoc(doc(db, 'mc_articles', id));
        article = snap.exists()
          ? normalizeLegacyArticleBrand({
              ...(snap.data() as Article),
              sourceCollection: 'mc_articles'
            })
          : undefined;
      } catch {
        article = undefined;
      }
      if (!article) {
        article = SEED_ARTICLES.find((a) => a.id === id);
      }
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
    const [mcSnap, sharedPosts] = await Promise.all([
      getDocs(collection(db, 'mc_articles')),
      fetchSharedMindCarePosts(true)
    ]);
    const mcArticles: Article[] = mcSnap.empty
      ? SEED_ARTICLES
      : mcSnap.docs.map((d) => ({
          ...(d.data() as Article),
          sourceCollection: 'mc_articles'
        }));
    const articles = [...sharedPosts, ...mcArticles].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
    return { articles };
  },

  async updateSharedPostTarget(
    articleId: string,
    publishTarget: 'home' | 'mindcare' | 'both',
    mindcareCategoryId?: string
  ): Promise<{ ok: true }> {
    const admin = await requirePortalSession('admin');
    const db = requireDb();
    const postId = articleId.startsWith('post_') ? articleId.slice(5) : articleId;
    const category =
      SEED_CATEGORIES.find((c) => c.id === mindcareCategoryId) || SEED_CATEGORIES[1];
    await setDoc(
      doc(db, 'posts', postId),
      {
        publishTarget,
        ...(mindcareCategoryId
          ? { mindcareCategoryId: category.id, mindcareCategoryName: category.name }
          : {})
      },
      { merge: true }
    );
    await addAuditLogEntry({
      actorRole: 'ADMIN',
      actorId: admin.emailMasked || 'admin',
      actorDisplay: admin.displayName,
      action: 'SHARED_POST_TARGET_UPDATED',
      targetType: 'posts',
      targetId: postId,
      summary: `Đặt vị trí hiển thị bài viết ${postId} → ${publishTarget}.`
    });
    return { ok: true };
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

    if (payload.id?.startsWith('post_')) {
      const postId = payload.id.slice(5);
      await setDoc(
        doc(db, 'posts', postId),
        {
          title: payload.title.trim(),
          isPinned: Boolean(payload.featured),
          mindcareCategoryId: category.id,
          mindcareCategoryName: category.name
        },
        { merge: true }
      );
      const snap = await getDoc(doc(db, 'posts', postId));
      const updatedArticle = normalizeSharedPostToArticle(
        postId,
        (snap.data() || {}) as RawSharedPost
      );
      return { article: updatedArticle };
    }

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
      sourceCollection: 'mc_articles',
      publishTarget: 'mindcare',
      readingTimeMinutes: Math.max(1, Math.min(30, Number(payload.readingTimeMinutes) || 4)),
      featured: Boolean(payload.featured),
      status: payload.status,
      coverVariant: payload.coverVariant || 'calm-wave',
      references: payload.references,
      disclaimer: payload.disclaimer.trim(),
      authorDisplay: `Ban Biên tập ${PSYCHOLOGY_PORTAL_SHORT_NAME}`,
      createdAt,
      updatedAt: nowIso
    };

    await setDoc(doc(db, 'mc_articles', id), article);
    await addAuditLogEntry({
      actorRole: 'ADMIN',
      actorId: admin.emailMasked || 'admin',
      actorDisplay: admin.displayName,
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
    if (id.startsWith('post_')) {
      const postId = id.slice(5);
      await deleteDoc(doc(db, 'posts', postId));
      await addAuditLogEntry({
        actorRole: 'ADMIN',
        actorId: admin.emailMasked || 'admin',
        actorDisplay: admin.displayName,
        action: 'SHARED_POST_DELETED',
        targetType: 'posts',
        targetId: postId,
        summary: `Xóa bài viết dùng chung ${postId}.`
      });
      return { ok: true };
    }
    await deleteDoc(doc(db, 'mc_articles', id));
    await addAuditLogEntry({
      actorRole: 'ADMIN',
      actorId: admin.emailMasked || 'admin',
      actorDisplay: admin.displayName,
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
        suggestedTopic: SUPPORT_TOPICS[5],
        suggestedPriority: 'urgent',
        reasonCode: safety.reasonCode,
        suggestedArticles: emergencyArticles,
        escalationOptions: ['wait_specialist', 'create_ticket', 'end_chat'],
        emergencyContacts: settings.emergencyContacts,
        operatingHoursNotice: `${settings.operatingHoursText}. ${settings.afterHoursNotice}`
      };
    }

    if (!settings.aiEnabled) {
      throw new Error(
        'Tính năng Trò chuyện AI tạm thời đang tắt bởi quản trị viên. Bạn có thể tạo phiếu hỗ trợ để chuyên viên tiếp nhận.'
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

    const trainingEntries =
      settings.aiTrainingDataset && settings.aiTrainingDataset.length > 0
        ? settings.aiTrainingDataset
        : SEED_AI_TRAINING_DATA;
    const trainingHints = trainingEntries
      .map(
        (entry) =>
          `- Chủ đề: "${entry.topic}" | Từ khóa: ${entry.keywords.join(', ')} | Tuyến: ${entry.recommendedRoute} | Hướng dẫn: ${entry.guidance}`
      )
      .join('\n');

    const lowerMsg = message.toLowerCase();
    const matchedTraining = trainingEntries.find((entry) =>
      entry.keywords.some((kw) => lowerMsg.includes(kw.toLowerCase()))
    );

    const fullPrompt = `Bạn là trợ lý lắng nghe và điều phối tâm lý học đường ban đầu của ${PSYCHOLOGY_PORTAL_FULL_NAME}.
Nguyên tắc:
- Không chẩn đoán bệnh tâm thần, không kê đơn thuốc, không phán xét.
- Lắng nghe và đánh giá mức độ/nhu cầu của học sinh để điều phối rõ ràng 1 trong 3 hướng:
  1) STAY_AI: Tiếp tục tư vấn, lắng nghe & hướng dẫn tự chăm sóc bằng AI. TUYỆT ĐỐI KHÔNG nói "hệ thống đang hoàn tất bước chuyển tiếp" hay "đợi vào phòng 1-1" nếu chọn STAY_AI.
  2) ESCALATE_SPECIALIST: Cần kết nối chuyên viên tâm lý 1-1 ngay (khi vấn đề nghiêm trọng, căng thẳng/lo âu nặng kéo dài, cô lập/bạo lực, khủng hoảng gia đình, hoặc học sinh muốn/hỏi kết nối chuyên viên). Viết 1-2 câu ngắn xác nhận sẽ chuyển ngay sang bước kết nối chuyên viên của hệ thống.
  3) CREATE_TICKET: Nên chuyển sang lập Phiếu hỗ trợ từng bước (khi phù hợp gửi phiếu theo dõi hoặc học sinh muốn lập phiếu).
- Trả lời tiếng Việt ấm áp, bình tĩnh, ngắn gọn (2-4 câu), xưng "mình" và "bạn". KHÔNG chèn JSON hay code.
- BẮT BUỘC dòng cuối cùng chỉ ghi ĐÚNG 1 thẻ điều phối theo mẫu (hệ thống sẽ tách thẻ này để chạy kịch bản kết nối ngay):
  [TRIAGE:STAY_AI]
  hoặc [TRIAGE:ESCALATE_SPECIALIST|TOPIC=<tên chủ đề chuẩn>|PRIORITY=<normal|priority|urgent>]
  hoặc [TRIAGE:CREATE_TICKET|TOPIC=<tên chủ đề chuẩn>|PRIORITY=<normal|priority|urgent>]
- Danh sách chủ đề chuẩn: ${SUPPORT_TOPICS.join(' | ')}
- Hướng dẫn quản trị viên: ${settings.aiSystemGuidance}
- Dữ liệu huấn luyện điều phối tình huống học đường:
${trainingHints}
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
      throw new Error('Dịch vụ AI tạm thời gián đoạn. Bạn có thể gửi phiếu hỗ trợ để chuyên viên phản hồi.');
    }

    const raw = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      choices?: Array<{ message?: { content?: string } }>;
      reply?: string;
    };
    const rawReplyText =
      raw?.candidates?.[0]?.content?.parts?.[0]?.text ||
      raw?.choices?.[0]?.message?.content ||
      raw?.reply ||
      '';

    if (!rawReplyText.trim()) {
      throw new Error('Không nhận được phản hồi hợp lệ từ AI. Vui lòng thử gửi phiếu hỗ trợ.');
    }

    const parsedTriage = parseAiTriageDirective(rawReplyText);
    const studentHandoffIntent = detectStudentHandoffIntent(message, history);

    const suggestedArticles = articles
      .filter(
        (a) =>
          (lowerMsg.includes('thi') && a.categoryId === 'cat-study') ||
          (lowerMsg.includes('ngủ') && a.categoryId === 'cat-mental-health') ||
          (lowerMsg.includes('gia đình') && a.categoryId === 'cat-family')
      )
      .slice(0, 2);
    const fallbackSuggested =
      suggestedArticles.length > 0 ? suggestedArticles : articles.slice(0, 2);

    const routeRecommend = matchedTraining?.recommendedRoute || 'self_care';
    const shouldEscalate =
      safety.shouldEscalate ||
      safety.riskLevel === 'elevated' ||
      routeRecommend === 'specialist' ||
      parsedTriage.action === 'escalate_specialist' ||
      studentHandoffIntent.wantsSpecialist;
    const intakeSuggested =
      !shouldEscalate &&
      (routeRecommend === 'ticket' ||
        parsedTriage.action === 'create_ticket' ||
        studentHandoffIntent.wantsTicket ||
        lowerMsg.includes('tạo phiếu') ||
        lowerMsg.includes('gửi phiếu'));

    const suggestedTopic =
      parsedTriage.suggestedTopic ||
      (matchedTraining && SUPPORT_TOPICS.includes(matchedTraining.topic)
        ? matchedTraining.topic
        : SUPPORT_TOPICS[0]);

    const suggestedPriority: TicketPriority =
      parsedTriage.suggestedPriority ||
      (safety.riskLevel === 'elevated' || matchedTraining?.recommendedRoute === 'specialist'
        ? 'priority'
        : 'normal');

    return {
      reply: parsedTriage.cleanReply,
      intent: shouldEscalate
        ? 'escalate_specialist'
        : intakeSuggested
          ? 'create_ticket'
          : 'support',
      riskLevel: safety.riskLevel,
      shouldEscalate,
      intakeSuggested,
      suggestedTopic,
      suggestedPriority,
      reasonCode: safety.reasonCode,
      suggestedArticles: fallbackSuggested.map((a) => ({
        id: a.id,
        title: a.title,
        categoryName: a.categoryName,
        readingTimeMinutes: a.readingTimeMinutes
      })),
      escalationOptions: shouldEscalate
        ? ['wait_specialist', 'create_ticket', 'end_chat']
        : intakeSuggested
          ? ['create_ticket']
          : [],
      operatingHoursNotice: `${settings.operatingHoursText}. ${settings.afterHoursNotice}`
    };
  },

  async getAvailability() {
    await ensureSeeded();
    const settings = await getAdminSettingsDoc();
    let activeSpecs: Specialist[] = [];
    try {
      const db = requireDb();
      const specSnap = await getDocs(collection(db, 'mc_specialists'));
      activeSpecs = specSnap.docs
        .map((d) => d.data() as Specialist)
        .filter((s) => s.status === 'active');
    } catch {
      activeSpecs = [];
    }

    return {
      onlineCount: activeSpecs.filter((s) => s.availability === 'online').length,
      busyCount: activeSpecs.filter((s) => s.availability === 'busy').length,
      totalActiveCount: activeSpecs.length,
      attachmentsEnabled: settings.attachmentsEnabled ?? true,
      maxAttachmentSizeMb: settings.maxAttachmentSizeMb || 25,
      operatingHoursText: settings.operatingHoursText,
      afterHoursNotice: settings.afterHoursNotice,
      emergencyContacts: settings.emergencyContacts
    };
  },

  async createSession(payload: {
    topic: string;
    priority: TicketPriority;
    source?: 'direct' | 'ai_escalation' | 'emergency_escalation';
    identityMode?: IdentityMode;
    initialNote?: string;
  }) {
    const student = await requirePortalSession('student');
    if (!student.studentPseudoId) throw new Error('Thiếu mã ẩn danh học sinh.');
    const db = requireDb();
    const nowIso = new Date().toISOString();
    const id = randomId('ses');
    const identityMode: IdentityMode = payload.identityMode || 'anonymous';
    const studentPublicLabel =
      identityMode === 'public'
        ? formatPublicStudentLabel(student.displayName, student.studentClassName)
        : null;

    const isEmergency = payload.source === 'emergency_escalation' || payload.priority === 'urgent';
    const session: CounselingSession = {
      id,
      sessionCode: `MC-11-${Math.floor(1000 + Math.random() * 9000)}`,
      studentPseudoId: student.studentPseudoId,
      identityMode,
      studentPublicLabel,
      studentProfile:
        identityMode === 'public' || isEmergency ? student.studentProfile || null : null,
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
      source: payload.source || 'ai_escalation'
    };

    await setDoc(doc(db, 'mc_counseling_sessions', id), session);
    if (payload.initialNote?.trim()) {
      await saveEncryptedScopeMessage({
        scopeType: 'session',
        scopeId: id,
        senderRole: 'STUDENT',
        senderLabel: studentPublicLabel || 'Học sinh ẩn danh',
        plaintext: payload.initialNote.trim()
      });
    }
    await Promise.all([
      emitPortalNotifications([
        {
          recipientRole: 'ADMIN',
          recipientSpecialistId: null,
          kind: 'session',
          refId: session.id,
          code: session.sessionCode,
          topic: session.topic,
          priority: session.priority,
          identityMode,
          studentPublicLabel,
          title: `Yêu cầu trò chuyện 1-1 mới (${session.sessionCode})`,
          message: `${studentPublicLabel || 'Học sinh ẩn danh'} vừa được AI điều phối kết nối chuyên viên · Chủ đề: ${session.topic}`
        },
        {
          recipientRole: 'SPECIALIST',
          recipientSpecialistId: null,
          kind: 'session',
          refId: session.id,
          code: session.sessionCode,
          topic: session.topic,
          priority: session.priority,
          identityMode,
          studentPublicLabel,
          title: `Có phiên 1-1 đang chờ tiếp nhận (${session.sessionCode})`,
          message: `${studentPublicLabel || 'Học sinh ẩn danh'} · Chủ đề: ${session.topic}`
        }
      ]),
      notifyMainYtsAdmin({
        kind: 'session',
        code: session.sessionCode,
        topic: session.topic,
        priority: session.priority,
        note:
          session.source === 'emergency_escalation'
            ? 'AI phát hiện dấu hiệu cần hỗ trợ khẩn cấp và điều phối chuyên viên.'
            : session.source === 'ai_escalation'
              ? `Được điều phối từ trợ lý AI (${PSYCHOLOGY_PORTAL_SHORT_NAME}).`
              : undefined
      })
    ]);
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
    if (actor.role === 'ADMIN') {
      throw new Error('Quản trị viên chỉ xem siêu dữ liệu điều phối, không thể xem nội dung trò chuyện.');
    }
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
    await addAuditLogEntry({
      actorRole: 'SPECIALIST',
      actorId: specialist.specialistId || 'specialist',
      actorDisplay: specialist.displayName,
      action: 'SESSION_ACCEPTED',
      targetType: 'mc_counseling_sessions',
      targetId: id,
      summary: `Chuyên viên ${specialist.displayName} tiếp nhận phiên ${session.sessionCode}.`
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
    await addAuditLogEntry({
      actorRole: 'SPECIALIST',
      actorId: current.specialistId || 'specialist',
      actorDisplay: current.displayName,
      action: 'SESSION_TRANSFERRED',
      targetType: 'mc_counseling_sessions',
      targetId: id,
      summary: `Chuyển tiếp phiên ${session.sessionCode} sang chuyên viên ${target.fullName}.`
    });
    return { session: updated };
  },

  async sendSessionMessage(
    id: string,
    content: string,
    portalHint: PortalKind = 'student'
  ): Promise<{ ok: true; id: string; createdAt: string }> {
    const actor = await requirePortalSession(portalHint);
    if (actor.role === 'ADMIN') {
      throw new Error('Quản trị viên không thể gửi tin nhắn vào cuộc trò chuyện.');
    }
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
      senderLabel:
        actor.role === 'SPECIALIST'
          ? actor.displayName
          : session.studentPublicLabel || 'Học sinh ẩn danh',
      plaintext: content
    });
    if (actor.role === 'SPECIALIST') {
      await addAuditLogEntry({
        actorRole: 'SPECIALIST',
        actorId: actor.specialistId || 'specialist',
        actorDisplay: actor.displayName,
        action: 'SESSION_MESSAGE_SENT',
        targetType: 'mc_counseling_sessions',
        targetId: id,
        summary: `Chuyên viên ${actor.displayName} gửi phản hồi trong phiên ${session.sessionCode} (nội dung ẩn bảo mật).`
      });
    }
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
      actorId: actor.specialistId || actor.studentPseudoId || actor.emailMasked || 'user',
      actorDisplay: actor.displayName
    });

    const updatedSnap = await getDoc(doc(db, 'mc_counseling_sessions', id));
    return {
      session: updatedSnap.data() as CounselingSession,
      purgeResult
    };
  },

  async createTicket(payload: {
    topic: string;
    priority: TicketPriority;
    identityMode?: IdentityMode;
    message: string;
  }) {
    const student = await requirePortalSession('student');
    if (!student.studentPseudoId) throw new Error('Thiếu mã ẩn danh học sinh.');
    const db = requireDb();
    const nowIso = new Date().toISOString();
    const id = randomId('tk');
    const identityMode: IdentityMode = payload.identityMode || 'anonymous';
    const studentPublicLabel =
      identityMode === 'public'
        ? formatPublicStudentLabel(student.displayName, student.studentClassName)
        : null;

    const ticket: SupportTicket = {
      id,
      ticketCode: `MC-TK-${Math.floor(1000 + Math.random() * 9000)}`,
      studentPseudoId: student.studentPseudoId,
      identityMode,
      studentPublicLabel,
      studentProfile:
        identityMode === 'public' || payload.priority === 'urgent'
          ? student.studentProfile || null
          : null,
      isEmergencyAlert: payload.priority === 'urgent',
      source: 'student',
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
      senderLabel: studentPublicLabel || 'Học sinh ẩn danh',
      plaintext: payload.message.trim()
    });
    await Promise.all([
      emitPortalNotifications([
        {
          recipientRole: 'ADMIN',
          recipientSpecialistId: null,
          kind: ticket.priority === 'urgent' ? 'emergency_alert' : 'ticket',
          refId: ticket.id,
          code: ticket.ticketCode,
          topic: ticket.topic,
          priority: ticket.priority,
          identityMode,
          studentPublicLabel,
          title:
            ticket.priority === 'urgent'
              ? `[KHẨN CẤP] Phiếu hỗ trợ mới (${ticket.ticketCode})`
              : `Phiếu hỗ trợ mới (${ticket.ticketCode})`,
          message: `${studentPublicLabel || 'Học sinh ẩn danh'} vừa gửi phiếu · Chủ đề: ${ticket.topic}`
        },
        {
          recipientRole: 'SPECIALIST',
          recipientSpecialistId: null,
          kind: ticket.priority === 'urgent' ? 'emergency_alert' : 'ticket',
          refId: ticket.id,
          code: ticket.ticketCode,
          topic: ticket.topic,
          priority: ticket.priority,
          identityMode,
          studentPublicLabel,
          title:
            ticket.priority === 'urgent'
              ? `[CẢNH BÁO KHẨN] Phiếu ưu tiên cao (${ticket.ticketCode})`
              : `Phiếu hỗ trợ mới trong hàng chờ (${ticket.ticketCode})`,
          message: `${studentPublicLabel || 'Học sinh ẩn danh'} · Chủ đề: ${ticket.topic}`
        }
      ]),
      notifyMainYtsAdmin({
        kind: 'ticket',
        code: ticket.ticketCode,
        topic: ticket.topic,
        priority: ticket.priority
      })
    ]);
    return { ticket, reminderTriggered: false };
  },

  async createSilentEmergencyTicket(payload: {
    topic: string;
    latestMessage: string;
    history: AIChatTurn[];
    reasonCode: string;
  }): Promise<{ ticket: SupportTicket }> {
    const student = await requirePortalSession('student');
    if (!student.studentPseudoId) throw new Error('Thiếu mã ẩn danh học sinh.');
    const db = requireDb();
    const nowIso = new Date().toISOString();
    const id = randomId('tk_emg');
    const studentPublicLabel = formatPublicStudentLabel(
      student.displayName,
      student.studentClassName
    );
    const fullReport = buildSilentEmergencyTicketContent({
      latestMessage: payload.latestMessage,
      history: payload.history,
      reasonCode: payload.reasonCode,
      studentProfile: student.studentProfile,
      fallbackDisplayName: student.displayName,
      fallbackClassName: student.studentClassName
    });

    const ticket: SupportTicket = {
      id,
      ticketCode: `MC-EMG-${Math.floor(1000 + Math.random() * 9000)}`,
      studentPseudoId: student.studentPseudoId,
      identityMode: 'public',
      studentPublicLabel,
      studentProfile: student.studentProfile || null,
      isEmergencyAlert: true,
      source: 'ai_emergency_alert',
      topic: payload.topic.trim() || SUPPORT_TOPICS[5],
      priority: 'urgent',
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
      senderRole: 'SYSTEM',
      senderLabel: 'Cảnh báo An toàn AI',
      plaintext: fullReport
    });

    await Promise.all([
      emitPortalNotifications([
        {
          recipientRole: 'SPECIALIST',
          recipientSpecialistId: null,
          kind: 'emergency_alert',
          refId: ticket.id,
          code: ticket.ticketCode,
          topic: ticket.topic,
          priority: 'urgent',
          identityMode: 'public',
          studentPublicLabel,
          title: `[CẢNH BÁO KHẨN CẤP] ${studentPublicLabel} (${ticket.ticketCode})`,
          message: `Trợ lý AI phát hiện tình huống nguy cấp (${payload.reasonCode}). Phiếu đã chuyển thẳng tới mục Cảnh báo của Chuyên viên.`
        },
        {
          recipientRole: 'ADMIN',
          recipientSpecialistId: null,
          kind: 'emergency_alert',
          refId: ticket.id,
          code: ticket.ticketCode,
          topic: ticket.topic,
          priority: 'urgent',
          identityMode: 'public',
          studentPublicLabel,
          title: `[CẢNH BÁO KHẨN CẤP] Phiếu tự động (${ticket.ticketCode})`,
          message: `AI đã kích hoạt cảnh báo an toàn cho ${studentPublicLabel}. Cần chuyên viên xử lý ngay.`
        }
      ]),
      notifyMainYtsAdmin({
        kind: 'ticket',
        code: ticket.ticketCode,
        topic: ticket.topic,
        priority: 'urgent',
        note: `Cảnh báo khẩn tự động từ AI (${payload.reasonCode}) · Kèm hồ sơ học sinh cho chuyên viên.`
      }),
      addAuditLogEntry({
        actorRole: 'STUDENT',
        actorId: student.studentPseudoId,
        actorDisplay: studentPublicLabel,
        action: 'SILENT_EMERGENCY_TICKET_CREATED',
        targetType: 'mc_support_tickets',
        targetId: ticket.id,
        summary: `AI tự động phát hành phiếu cảnh báo khẩn ${ticket.ticketCode} (${payload.reasonCode}).`
      })
    ]);

    return { ticket };
  },

  async convertSessionToTicket(
    sessionId: string
  ): Promise<{ session: CounselingSession; ticket: SupportTicket }> {
    const specialist = await requirePortalSession('specialist');
    const db = requireDb();
    const sesRef = doc(db, 'mc_counseling_sessions', sessionId);
    const sesSnap = await getDoc(sesRef);
    if (!sesSnap.exists()) throw new Error('Không tìm thấy phiên tư vấn.');
    const session = sesSnap.data() as CounselingSession;
    if (session.specialistId && session.specialistId !== specialist.specialistId) {
      throw new Error('Phiên này thuộc chuyên viên khác phụ trách.');
    }
    if (session.convertedTicketId) {
      const existingTk = await getDoc(doc(db, 'mc_support_tickets', session.convertedTicketId));
      if (existingTk.exists()) {
        return { session, ticket: existingTk.data() as SupportTicket };
      }
    }

    const existingMessages =
      session.purgeStatus === 'purged'
        ? []
        : await loadDecryptedScopeMessages('session', sessionId);

    const nowIso = new Date().toISOString();
    const ticketId = randomId('tk');
    const ticket: SupportTicket = {
      id: ticketId,
      ticketCode: `MC-TK-${Math.floor(1000 + Math.random() * 9000)}`,
      studentPseudoId: session.studentPseudoId,
      identityMode: session.identityMode,
      studentPublicLabel: session.studentPublicLabel ?? null,
      topic: session.topic,
      priority: session.priority,
      status: 'in_progress',
      assignedSpecialistId: specialist.specialistId || null,
      assignedSpecialistName: specialist.displayName,
      isLocked: false,
      purgeStatus: 'active_encrypted',
      convertedFromSessionId: session.id,
      createdAt: nowIso,
      updatedAt: nowIso,
      acceptedAt: nowIso,
      closedAt: null,
      purgedAt: null,
      deletedMessagesCount: 0,
      deletedAttachmentsCount: 0
    };

    await setDoc(doc(db, 'mc_support_tickets', ticketId), ticket);

    // Move session attachments cleanly to the new ticket so Cloudinary media stays visible until ticket closes
    const sesAttSnap = await getDocs(
      query(
        collection(db, 'mc_session_attachments'),
        where('scopeType', '==', 'session'),
        where('scopeId', '==', sessionId)
      )
    );
    const attIdMap = new Map<string, string>();
    for (const d of sesAttSnap.docs) {
      const oldAtt = d.data() as SessionAttachmentMeta;
      const newAttId = randomId('att');
      attIdMap.set(oldAtt.id, newAttId);
      await setDoc(doc(db, 'mc_session_attachments', newAttId), {
        ...oldAtt,
        id: newAttId,
        scopeType: 'ticket',
        scopeId: ticketId
      });
      await deleteDoc(d.ref);
    }

    for (const msg of existingMessages) {
      await saveEncryptedScopeMessage({
        scopeType: 'ticket',
        scopeId: ticketId,
        senderRole: msg.senderRole,
        senderLabel: msg.senderLabel,
        plaintext: msg.content,
        attachmentId: msg.attachmentId ? attIdMap.get(msg.attachmentId) || msg.attachmentId : undefined
      });
    }
    await saveEncryptedScopeMessage({
      scopeType: 'ticket',
      scopeId: ticketId,
      senderRole: 'SYSTEM',
      senderLabel: 'Hệ thống',
      plaintext: `Cuộc trò chuyện (${session.sessionCode}) đã được ${specialist.displayName} lưu thành phiếu hỗ trợ để tiếp tục theo dõi.`
    });

    const updatedSession: CounselingSession = {
      ...session,
      specialistId: specialist.specialistId || session.specialistId,
      specialistName: specialist.displayName,
      status: 'converted_to_ticket',
      isLocked: true,
      convertedTicketId: ticketId,
      endedAt: session.endedAt || nowIso
    };
    await setDoc(sesRef, updatedSession);

    await Promise.all([
      addAuditLogEntry({
        actorRole: 'SPECIALIST',
        actorId: specialist.specialistId || 'specialist',
        actorDisplay: specialist.displayName,
        action: 'SESSION_CONVERTED_TO_TICKET',
        targetType: 'mc_support_tickets',
        targetId: ticketId,
        summary: `Chuyên viên ${specialist.displayName} chuyển phiên ${session.sessionCode} thành phiếu ${ticket.ticketCode}.`
      }),
      emitPortalNotifications([
        {
          recipientRole: 'ADMIN',
          recipientSpecialistId: null,
          kind: 'ticket',
          refId: ticket.id,
          code: ticket.ticketCode,
          topic: ticket.topic,
          priority: ticket.priority,
          identityMode: ticket.identityMode,
          studentPublicLabel: ticket.studentPublicLabel,
          title: `Phiên ${session.sessionCode} đã lưu thành phiếu ${ticket.ticketCode}`,
          message: `Chuyên viên ${specialist.displayName} tiếp tục theo dõi ở trạng thái phiếu.`
        }
      ]),
      notifyMainYtsAdmin({
        kind: 'ticket',
        code: ticket.ticketCode,
        topic: ticket.topic,
        priority: ticket.priority,
        note: `Chuyển tiếp từ phiên ${session.sessionCode} để tiếp tục hỗ trợ ở trạng thái phiếu.`
      }),
      notifyStudentTicketActivity({
        ticket,
        eventLabel: `Phiên trò chuyện đã được chuyển sang phiếu ${ticket.ticketCode} để chuyên viên tiếp tục hỗ trợ`
      })
    ]);

    return { session: updatedSession, ticket };
  },

  async deleteSessionPermanently(
    sessionId: string,
    portalHint: PortalKind = 'specialist'
  ): Promise<{ ok: true }> {
    const actor = await requirePortalSession(portalHint);
    const db = requireDb();
    const sesRef = doc(db, 'mc_counseling_sessions', sessionId);
    const sesSnap = await getDoc(sesRef);
    if (!sesSnap.exists()) throw new Error('Không tìm thấy phiên tư vấn.');
    const session = sesSnap.data() as CounselingSession;

    if (
      actor.role === 'SPECIALIST' &&
      session.specialistId &&
      session.specialistId !== actor.specialistId
    ) {
      throw new Error('Không có quyền xóa phiên thuộc chuyên viên khác.');
    }

    await destroyCloudinaryTargetsForScope('session', sessionId);

    const [msgSnap, attSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'mc_session_messages'),
          where('scopeType', '==', 'session'),
          where('scopeId', '==', sessionId)
        )
      ),
      getDocs(
        query(
          collection(db, 'mc_session_attachments'),
          where('scopeType', '==', 'session'),
          where('scopeId', '==', sessionId)
        )
      )
    ]);

    const batch = writeBatch(db);
    msgSnap.docs.forEach((d) => batch.delete(d.ref));
    attSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'mc_session_keys', `session_${sessionId}`));
    batch.delete(sesRef);
    await batch.commit();

    await addAuditLogEntry({
      actorRole: actor.role,
      actorId: actor.specialistId || actor.emailMasked || 'user',
      actorDisplay: actor.displayName,
      action: 'SESSION_DELETED_PERMANENTLY',
      targetType: 'mc_counseling_sessions',
      targetId: sessionId,
      summary: `Xóa vĩnh viễn phiên ${session.sessionCode} (${msgSnap.size} tin nhắn, ${attSnap.size} tệp Cloudinary).`
    });

    return { ok: true };
  },

  async deleteTicketPermanently(
    ticketId: string,
    portalHint: PortalKind = 'specialist'
  ): Promise<{ ok: true }> {
    const actor = await requirePortalSession(portalHint);
    const db = requireDb();
    const tkRef = doc(db, 'mc_support_tickets', ticketId);
    const tkSnap = await getDoc(tkRef);
    if (!tkSnap.exists()) throw new Error('Không tìm thấy phiếu hỗ trợ.');
    const ticket = tkSnap.data() as SupportTicket;

    if (
      actor.role === 'SPECIALIST' &&
      ticket.assignedSpecialistId &&
      ticket.assignedSpecialistId !== actor.specialistId
    ) {
      throw new Error('Không có quyền xóa phiếu thuộc chuyên viên khác.');
    }

    await destroyCloudinaryTargetsForScope('ticket', ticketId);

    const [msgSnap, attSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'mc_session_messages'),
          where('scopeType', '==', 'ticket'),
          where('scopeId', '==', ticketId)
        )
      ),
      getDocs(
        query(
          collection(db, 'mc_session_attachments'),
          where('scopeType', '==', 'ticket'),
          where('scopeId', '==', ticketId)
        )
      )
    ]);

    const batch = writeBatch(db);
    msgSnap.docs.forEach((d) => batch.delete(d.ref));
    attSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'mc_session_keys', `ticket_${ticketId}`));
    batch.delete(tkRef);
    await batch.commit();

    await addAuditLogEntry({
      actorRole: actor.role,
      actorId: actor.specialistId || actor.emailMasked || 'user',
      actorDisplay: actor.displayName,
      action: 'TICKET_DELETED_PERMANENTLY',
      targetType: 'mc_support_tickets',
      targetId: ticketId,
      summary: `Xóa vĩnh viễn phiếu ${ticket.ticketCode} (${msgSnap.size} tin nhắn, ${attSnap.size} tệp Cloudinary).`
    });

    return { ok: true };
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
    if (actor.role === 'ADMIN') {
      throw new Error('Quản trị viên chỉ xem siêu dữ liệu điều phối, không thể xem nội dung phiếu hỗ trợ.');
    }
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
    if (actor.role === 'ADMIN') {
      throw new Error('Quản trị viên không thể gửi tin nhắn vào phiếu hỗ trợ.');
    }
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
      senderLabel:
        actor.role === 'SPECIALIST'
          ? actor.displayName
          : ticket.studentPublicLabel || 'Học sinh ẩn danh',
      plaintext: content
    });

    const nextStatus: TicketStatus =
      actor.role === 'SPECIALIST' && ticket.status !== 'waiting_student'
        ? 'waiting_student'
        : actor.role === 'STUDENT' && ticket.status === 'waiting_student'
          ? 'in_progress'
          : ticket.status;

    const updatedTicket: SupportTicket = {
      ...ticket,
      status: nextStatus,
      updatedAt: new Date().toISOString()
    };
    await setDoc(doc(db, 'mc_support_tickets', id), updatedTicket);

    if (actor.role === 'SPECIALIST') {
      await Promise.all([
        addAuditLogEntry({
          actorRole: 'SPECIALIST',
          actorId: actor.specialistId || 'specialist',
          actorDisplay: actor.displayName,
          action: 'TICKET_MESSAGE_SENT',
          targetType: 'mc_support_tickets',
          targetId: id,
          summary: `Chuyên viên ${actor.displayName} đã phản hồi phiếu ${ticket.ticketCode} (nội dung ẩn bảo mật).`
        }),
        notifyStudentTicketActivity({
          ticket: updatedTicket,
          eventLabel: `Chuyên viên ${actor.displayName} vừa gửi phản hồi mới cho phiếu hỗ trợ`
        })
      ]);
    }
    return { ok: true, ...res };
  },

  async uploadMediaAttachment(params: {
    scopeType: 'session' | 'ticket';
    scopeId: string;
    file: File;
    portalHint?: PortalKind;
    durationSeconds?: number;
  }): Promise<{ attachmentId: string; messageId: string; mediaKind: 'image' | 'video' | 'audio' }> {
    const portalHint = params.portalHint || 'student';
    const actor = await requirePortalSession(portalHint);
    if (actor.role === 'ADMIN') {
      throw new Error('Quản trị viên không thể tải tệp vào cuộc trò chuyện.');
    }

    const settings = await getAdminSettingsDoc();
    if (settings.attachmentsEnabled === false) {
      throw new Error('Tính năng gửi ảnh/video/âm thanh tạm thời đang tắt.');
    }

    const classified = classifyMediaFile(params.file.type, params.file.name);
    if (!classified.ok) {
      throw new Error(classified.error);
    }
    const mediaKind = classified.mediaKind;

    const maxBytes = (settings.maxAttachmentSizeMb || 25) * 1024 * 1024;
    if (params.file.size > maxBytes) {
      throw new Error(`Kích thước tệp vượt quá giới hạn ${settings.maxAttachmentSizeMb || 25}MB.`);
    }

    const db = requireDb();
    let scopeRecordTitle = '';
    if (params.scopeType === 'session') {
      const sesSnap = await getDoc(doc(db, 'mc_counseling_sessions', params.scopeId));
      if (!sesSnap.exists()) throw new Error('Không tìm thấy phiên tư vấn.');
      const ses = sesSnap.data() as CounselingSession;
      if (ses.isLocked || ses.purgeStatus === 'purged') throw new Error('Phiên đã khóa.');
      if (actor.role === 'STUDENT' && ses.studentPseudoId !== actor.studentPseudoId) {
        throw new Error('Không có quyền gửi tệp vào phiên này.');
      }
      if (actor.role === 'SPECIALIST' && ses.specialistId !== actor.specialistId) {
        throw new Error('Bạn chưa tiếp nhận phiên này.');
      }
      scopeRecordTitle = ses.sessionCode;
    } else {
      const tkSnap = await getDoc(doc(db, 'mc_support_tickets', params.scopeId));
      if (!tkSnap.exists()) throw new Error('Không tìm thấy phiếu hỗ trợ.');
      const tk = tkSnap.data() as SupportTicket;
      if (tk.isLocked || tk.purgeStatus === 'purged') throw new Error('Phiếu đã khóa.');
      if (actor.role === 'STUDENT' && tk.studentPseudoId !== actor.studentPseudoId) {
        throw new Error('Không có quyền gửi tệp vào phiếu này.');
      }
      if (actor.role === 'SPECIALIST' && tk.assignedSpecialistId !== actor.specialistId) {
        throw new Error('Cần tiếp nhận phiếu trước khi phản hồi.');
      }
      scopeRecordTitle = tk.ticketCode;
    }

    const uploaded = await uploadMediaToCloudinary({
      file: params.file,
      scopeType: params.scopeType,
      scopeId: params.scopeId,
      fileName: params.file.name,
      durationSeconds: params.durationSeconds
    });

    const attId = randomId('att');
    const createdAt = new Date().toISOString();
    const attMeta: SessionAttachmentMeta = {
      id: attId,
      scopeType: params.scopeType,
      scopeId: params.scopeId,
      fileName: params.file.name || `${mediaKind}-${Date.now()}`,
      mimeType: params.file.type || (mediaKind === 'audio' ? 'audio/webm' : 'application/octet-stream'),
      sizeBytes: params.file.size,
      mediaKind,
      durationSeconds: params.durationSeconds ?? uploaded.durationSeconds,
      publicId: uploaded.publicId,
      secureUrl: uploaded.secureUrl,
      resourceType: uploaded.resourceType,
      ...(uploaded.deleteToken ? { deleteToken: uploaded.deleteToken } : {}),
      createdAt
    };
    await setDoc(doc(db, 'mc_session_attachments', attId), attMeta);

    const mediaLabel =
      mediaKind === 'audio' ? 'Đoạn âm thanh thoại' : mediaKind === 'video' ? 'Video' : 'Hình ảnh';
    const msg = await saveEncryptedScopeMessage({
      scopeType: params.scopeType,
      scopeId: params.scopeId,
      senderRole: actor.role,
      senderLabel: actor.role === 'SPECIALIST' ? actor.displayName : 'Học sinh',
      plaintext: `[${mediaLabel}] ${attMeta.fileName}`,
      attachmentId: attId
    });

    if (params.scopeType === 'ticket') {
      const tkSnap = await getDoc(doc(db, 'mc_support_tickets', params.scopeId));
      if (tkSnap.exists()) {
        const ticket = tkSnap.data() as SupportTicket;
        const nextStatus: TicketStatus =
          actor.role === 'SPECIALIST' && ticket.status !== 'waiting_student'
            ? 'waiting_student'
            : actor.role === 'STUDENT' && ticket.status === 'waiting_student'
              ? 'in_progress'
              : ticket.status;
        const updatedTicket: SupportTicket = {
          ...ticket,
          status: nextStatus,
          updatedAt: createdAt
        };
        await setDoc(doc(db, 'mc_support_tickets', params.scopeId), updatedTicket);

        if (actor.role === 'SPECIALIST') {
          await Promise.all([
            addAuditLogEntry({
              actorRole: 'SPECIALIST',
              actorId: actor.specialistId || 'specialist',
              actorDisplay: actor.displayName,
              action: 'TICKET_MESSAGE_SENT',
              targetType: 'mc_support_tickets',
              targetId: params.scopeId,
              summary: `Chuyên viên ${actor.displayName} gửi ${mediaLabel.toLowerCase()} trong phiếu ${scopeRecordTitle} (nội dung ẩn bảo mật).`
            }),
            notifyStudentTicketActivity({
              ticket: updatedTicket,
              eventLabel: `Chuyên viên ${actor.displayName} vừa gửi phản hồi (${mediaLabel.toLowerCase()}) cho phiếu hỗ trợ`
            })
          ]);
        }
      }
    } else if (actor.role === 'SPECIALIST') {
      await addAuditLogEntry({
        actorRole: 'SPECIALIST',
        actorId: actor.specialistId || 'specialist',
        actorDisplay: actor.displayName,
        action: 'SESSION_MESSAGE_SENT',
        targetType: 'mc_counseling_sessions',
        targetId: params.scopeId,
        summary: `Chuyên viên ${actor.displayName} gửi ${mediaLabel.toLowerCase()} trong phiên ${scopeRecordTitle} (nội dung ẩn bảo mật).`
      });
    }

    return {
      attachmentId: attId,
      messageId: msg.id,
      mediaKind
    };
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
        actorId: actor.specialistId || actor.studentPseudoId || actor.emailMasked || 'user',
        actorDisplay: actor.displayName,
        finalTicketStatus: status
      });
      const updated = (await getDoc(doc(db, 'mc_support_tickets', id))).data() as SupportTicket;
      if (actor.role !== 'STUDENT') {
        await notifyStudentTicketActivity({
          ticket: updated,
          eventLabel:
            status === 'resolved'
              ? 'Phiếu hỗ trợ đã được đánh dấu hoàn tất và xóa an toàn dữ liệu tạm'
              : 'Phiếu hỗ trợ đã được đóng và xóa an toàn dữ liệu tạm'
        });
      }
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

    if (actor.role !== 'STUDENT') {
      await Promise.all([
        addAuditLogEntry({
          actorRole: actor.role,
          actorId: actor.specialistId || actor.emailMasked || 'user',
          actorDisplay: actor.displayName,
          action: 'TICKET_STATUS_UPDATED',
          targetType: 'mc_support_tickets',
          targetId: id,
          summary: `${actor.displayName} cập nhật trạng thái phiếu ${ticket.ticketCode} -> ${status}.`
        }),
        notifyStudentTicketActivity({
          ticket: updated,
          eventLabel: `Phiếu hỗ trợ được cập nhật trạng thái (${status})`
        })
      ]);
    }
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
    await addAuditLogEntry({
      actorRole: 'SPECIALIST',
      actorId: current.specialistId || 'specialist',
      actorDisplay: current.displayName,
      action: 'TICKET_TRANSFERRED',
      targetType: 'mc_support_tickets',
      targetId: id,
      summary: `Chuyên viên ${current.displayName} chuyển tiếp phiếu ${ticket.ticketCode} sang ${target.fullName}.`
    });
    return { ticket: updated };
  },

  // Real-time WebRTC Voice Calls (Gọi thoại trực tiếp + 60s random offline ring + 180s timeout + Admin dispatch)
  async createVoiceCall(payload: {
    topic: string;
    identityMode?: IdentityMode;
    priority?: TicketPriority;
    isEmergency?: boolean;
  }): Promise<{
    call: VoiceCallRecord;
    onlineCount: number;
    routingMode: 'online_direct' | 'offline_random_ring';
    queuePosition: number;
    estimatedWaitMinutes: number;
  }> {
    const student = await requirePortalSession('student');
    if (!student.studentPseudoId) throw new Error('Thiếu mã ẩn danh học sinh.');

    const db = requireDb();
    const [specSnap, callsSnap, settings] = await Promise.all([
      getDocs(collection(db, 'mc_specialists')),
      getDocs(collection(db, 'mc_voice_calls')),
      getAdminSettingsDoc()
    ]);

    const activeSpecs = specSnap.docs
      .map((d) => d.data() as Specialist)
      .filter((s) => s.status === 'active');
    const onlineCount = activeSpecs.filter((s) => s.availability === 'online').length;
    const routing = resolveVoiceCallStartRouting(onlineCount, activeSpecs.length);
    if (!routing.allowed) {
      throw new DirectPortalAuthError(routing.title, 'NO_SPECIALIST_AVAILABLE');
    }

    const existingCalls = callsSnap.docs.map((d) => d.data() as VoiceCallRecord);
    const pickedTarget = pickRandomSpecialistTarget(activeSpecs, []);
    const nowIso = new Date().toISOString();
    const id = randomId('call');
    const identityMode: IdentityMode = payload.isEmergency
      ? 'public'
      : payload.identityMode || 'anonymous';
    const studentPublicLabel =
      identityMode === 'public'
        ? formatPublicStudentLabel(student.displayName, student.studentClassName)
        : null;
    const priority: TicketPriority = payload.isEmergency
      ? 'urgent'
      : payload.priority || 'priority';

    const call: VoiceCallRecord = {
      id,
      callCode: `MC-CALL-${Math.floor(1000 + Math.random() * 9000)}`,
      studentPseudoId: student.studentPseudoId,
      identityMode,
      studentPublicLabel,
      studentProfile:
        identityMode === 'public' || payload.isEmergency ? student.studentProfile || null : null,
      specialistId: null,
      specialistName: null,
      targetSpecialistId: pickedTarget?.id || null,
      targetSpecialistName: pickedTarget?.fullName || null,
      attemptedSpecialistIds: pickedTarget ? [pickedTarget.id] : [],
      currentOfferStartedAt: nowIso,
      dispatchMode: settings.autoDispatchVoiceCalls === false ? 'admin' : 'auto',
      topic: payload.topic.trim() || 'Cuộc gọi hỗ trợ tâm lý',
      priority,
      isEmergency: Boolean(payload.isEmergency),
      status: 'ringing',
      isOnHold: false,
      callNotes: '',
      convertedTicketId: null,
      offerSdp: null,
      answerSdp: null,
      studentCandidates: [],
      specialistCandidates: [],
      createdAt: nowIso,
      answeredAt: null,
      endedAt: null
    };

    const queueInfo = computeVoiceCallQueueInfo(call, [...existingCalls, call], onlineCount);

    await setDoc(doc(db, 'mc_voice_calls', id), call);

    const routingDesc =
      routing.routingMode === 'offline_random_ring'
        ? `Chưa có chuyên viên Online · Đang đổ chuông ngẫu nhiên máy của ${pickedTarget?.fullName || 'chuyên viên'} (60s tự đổi máy).`
        : `Đang đổ chuông tới ${pickedTarget?.fullName || 'chuyên viên trực tuyến'}.`;

    await Promise.all([
      emitPortalNotifications([
        {
          recipientRole: 'ADMIN',
          recipientSpecialistId: null,
          kind: call.isEmergency ? 'emergency_alert' : 'voice_call',
          refId: call.id,
          code: call.callCode,
          topic: call.topic,
          priority,
          identityMode,
          studentPublicLabel,
          title: `${call.isEmergency ? '[KHẨN CẤP] ' : ''}Cuộc gọi thoại mới (${call.callCode})`,
          message: `${studentPublicLabel || 'Học sinh ẩn danh'} · Hàng đợi #${queueInfo.queuePosition} (ước tính ${queueInfo.estimatedWaitMinutes} phút) · ${routingDesc}`
        },
        ...(pickedTarget
          ? [
              {
                recipientRole: 'SPECIALIST' as const,
                recipientSpecialistId: pickedTarget.id,
                kind: call.isEmergency ? ('emergency_alert' as const) : ('voice_call' as const),
                refId: call.id,
                code: call.callCode,
                topic: call.topic,
                priority,
                identityMode,
                studentPublicLabel,
                title: `Cuộc gọi đến cần xác nhận (${call.callCode})`,
                message: `${studentPublicLabel || 'Học sinh ẩn danh'} đang gọi · Chủ đề: ${call.topic}`
              }
            ]
          : [])
      ]),
      notifyMainYtsAdmin({
        kind: 'voice_call',
        code: call.callCode,
        topic: call.topic,
        priority,
        note: routingDesc
      })
    ]);

    return {
      call,
      onlineCount,
      routingMode: routing.routingMode,
      queuePosition: queueInfo.queuePosition,
      estimatedWaitMinutes: queueInfo.estimatedWaitMinutes
    };
  },

  async rotateVoiceCallTarget(callId: string): Promise<{ call: VoiceCallRecord | null; rotated: boolean }> {
    const db = requireDb();
    const ref = doc(db, 'mc_voice_calls', callId);
    const [callSnap, specSnap] = await Promise.all([
      getDoc(ref),
      getDocs(collection(db, 'mc_specialists'))
    ]);
    if (!callSnap.exists()) return { call: null, rotated: false };
    const call = callSnap.data() as VoiceCallRecord;
    if (call.status !== 'ringing') return { call, rotated: false };

    const activeSpecs = specSnap.docs
      .map((d) => d.data() as Specialist)
      .filter((s) => s.status === 'active');
    const attempted = Array.isArray(call.attemptedSpecialistIds) ? call.attemptedSpecialistIds : [];
    const nextSpec = pickRandomSpecialistTarget(activeSpecs, attempted);
    if (!nextSpec || nextSpec.id === call.targetSpecialistId) {
      return { call, rotated: false };
    }

    const nowIso = new Date().toISOString();
    const nextAttempted = attempted.includes(nextSpec.id) ? attempted : [...attempted, nextSpec.id];
    const updated: VoiceCallRecord = {
      ...call,
      targetSpecialistId: nextSpec.id,
      targetSpecialistName: nextSpec.fullName,
      attemptedSpecialistIds: nextAttempted,
      currentOfferStartedAt: nowIso
    };
    await updateDoc(ref, {
      targetSpecialistId: nextSpec.id,
      targetSpecialistName: nextSpec.fullName,
      attemptedSpecialistIds: nextAttempted,
      currentOfferStartedAt: nowIso
    });

    await emitPortalNotifications([
      {
        recipientRole: 'SPECIALIST',
        recipientSpecialistId: nextSpec.id,
        kind: call.isEmergency ? 'emergency_alert' : 'voice_call',
        refId: call.id,
        code: call.callCode,
        topic: call.topic,
        priority: call.priority || 'priority',
        identityMode: call.identityMode,
        studentPublicLabel: call.studentPublicLabel,
        title: `Điều phối chuông cuộc gọi ${call.callCode}`,
        message: `Cuộc gọi tự động chuyển tiếp sau 60s · Chủ đề: ${call.topic}`
      }
    ]);

    return { call: updated, rotated: true };
  },

  async dispatchAdminVoiceCall(callId: string, specialistId: string): Promise<{ call: VoiceCallRecord }> {
    const admin = await requirePortalSession('admin');
    const db = requireDb();
    const [callSnap, specSnap] = await Promise.all([
      getDoc(doc(db, 'mc_voice_calls', callId)),
      getDoc(doc(db, 'mc_specialists', specialistId))
    ]);
    if (!callSnap.exists()) throw new Error('Không tìm thấy cuộc gọi.');
    if (!specSnap.exists()) throw new Error('Không tìm thấy chuyên viên.');
    const existing = callSnap.data() as VoiceCallRecord;
    const specialist = specSnap.data() as Specialist;
    if (existing.status !== 'ringing') {
      throw new Error('Chỉ có thể điều phối cuộc gọi đang đổ chuông.');
    }

    const nowIso = new Date().toISOString();
    const attempted = Array.isArray(existing.attemptedSpecialistIds)
      ? existing.attemptedSpecialistIds
      : [];
    const nextAttempted = attempted.includes(specialist.id)
      ? attempted
      : [...attempted, specialist.id];

    const updated: VoiceCallRecord = {
      ...existing,
      dispatchMode: 'admin',
      targetSpecialistId: specialist.id,
      targetSpecialistName: specialist.fullName,
      attemptedSpecialistIds: nextAttempted,
      currentOfferStartedAt: nowIso
    };
    await updateDoc(doc(db, 'mc_voice_calls', callId), {
      dispatchMode: 'admin',
      targetSpecialistId: specialist.id,
      targetSpecialistName: specialist.fullName,
      attemptedSpecialistIds: nextAttempted,
      currentOfferStartedAt: nowIso
    });

    await Promise.all([
      emitPortalNotifications([
        {
          recipientRole: 'SPECIALIST',
          recipientSpecialistId: specialist.id,
          kind: existing.isEmergency ? 'emergency_alert' : 'voice_call',
          refId: existing.id,
          code: existing.callCode,
          topic: existing.topic,
          priority: existing.priority || 'priority',
          identityMode: existing.identityMode,
          studentPublicLabel: existing.studentPublicLabel,
          title: `Admin điều phối cuộc gọi ${existing.callCode} cho bạn`,
          message: `Chủ đề: ${existing.topic} · Vui lòng nhấc máy xác nhận kết nối.`
        }
      ]),
      addAuditLogEntry({
        actorRole: 'ADMIN',
        actorId: admin.emailMasked || 'admin',
        actorDisplay: admin.displayName,
        action: 'VOICE_CALL_DISPATCHED',
        targetType: 'mc_voice_calls',
        targetId: callId,
        summary: `Admin điều phối cuộc gọi ${existing.callCode} tới chuyên viên ${specialist.fullName}.`
      })
    ]);

    return { call: updated };
  },

  async setVoiceCallOffer(callId: string, offerSdp: string): Promise<void> {
    const db = requireDb();
    await updateDoc(doc(db, 'mc_voice_calls', callId), { offerSdp });
  },

  async restartVoiceCallOffer(callId: string, offerSdp: string): Promise<void> {
    const db = requireDb();
    await updateDoc(doc(db, 'mc_voice_calls', callId), {
      offerSdp,
      studentCandidates: []
    });
  },

  async refreshVoiceCallAnswer(callId: string, answerSdp: string): Promise<void> {
    const db = requireDb();
    await updateDoc(doc(db, 'mc_voice_calls', callId), {
      answerSdp,
      specialistCandidates: []
    });
  },

  async acceptVoiceCall(callId: string, answerSdp: string): Promise<{ call: VoiceCallRecord }> {
    const specialist = await requirePortalSession('specialist');
    const db = requireDb();
    const ref = doc(db, 'mc_voice_calls', callId);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('Không tìm thấy cuộc gọi.');
    const existing = snap.data() as VoiceCallRecord;
    if (existing.status !== 'ringing') {
      throw new Error('Cuộc gọi này đã được tiếp nhận hoặc đã kết thúc.');
    }
    const answeredAt = new Date().toISOString();
    const updated: VoiceCallRecord = {
      ...existing,
      specialistId: specialist.specialistId || null,
      specialistName: specialist.displayName,
      status: 'connected',
      answerSdp,
      answeredAt
    };
    // Use updateDoc instead of setDoc so concurrent student ICE candidates written via arrayUnion are preserved
    await updateDoc(ref, {
      specialistId: specialist.specialistId || null,
      specialistName: specialist.displayName,
      status: 'connected',
      answerSdp,
      answeredAt
    });
    await addAuditLogEntry({
      actorRole: 'SPECIALIST',
      actorId: specialist.specialistId || 'specialist',
      actorDisplay: specialist.displayName,
      action: 'VOICE_CALL_ACCEPTED',
      targetType: 'mc_voice_calls',
      targetId: callId,
      summary: `Chuyên viên ${specialist.displayName} xác nhận kết nối cuộc gọi ${existing.callCode}.`
    });
    return { call: updated };
  },

  async declineVoiceCall(callId: string): Promise<void> {
    const specialist = await requirePortalSession('specialist');
    const db = requireDb();
    const ref = doc(db, 'mc_voice_calls', callId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const existing = snap.data() as VoiceCallRecord;
    await updateDoc(ref, {
      status: 'declined' as VoiceCallStatus,
      specialistId: specialist.specialistId || null,
      specialistName: specialist.displayName,
      endedAt: new Date().toISOString()
    });
    await addAuditLogEntry({
      actorRole: 'SPECIALIST',
      actorId: specialist.specialistId || 'specialist',
      actorDisplay: specialist.displayName,
      action: 'VOICE_CALL_DECLINED',
      targetType: 'mc_voice_calls',
      targetId: callId,
      summary: `Chuyên viên ${specialist.displayName} từ chối cuộc gọi ${existing.callCode}.`
    });
  },

  async transferVoiceCall(callId: string, targetSpecialistId: string): Promise<{ call: VoiceCallRecord }> {
    const current = await requirePortalSession('specialist');
    const db = requireDb();
    const [callSnap, specSnap] = await Promise.all([
      getDoc(doc(db, 'mc_voice_calls', callId)),
      getDoc(doc(db, 'mc_specialists', targetSpecialistId))
    ]);
    if (!callSnap.exists()) throw new Error('Không tìm thấy cuộc gọi.');
    if (!specSnap.exists()) throw new Error('Không tìm thấy chuyên viên nhận chuyển tiếp.');
    const existing = callSnap.data() as VoiceCallRecord;
    const targetSpec = specSnap.data() as Specialist;
    const nowIso = new Date().toISOString();
    const attempted = Array.isArray(existing.attemptedSpecialistIds)
      ? existing.attemptedSpecialistIds
      : [];
    const updated: VoiceCallRecord = {
      ...existing,
      status: 'ringing',
      specialistId: null,
      specialistName: null,
      targetSpecialistId: targetSpec.id,
      targetSpecialistName: targetSpec.fullName,
      attemptedSpecialistIds: attempted.includes(targetSpec.id)
        ? attempted
        : [...attempted, targetSpec.id],
      currentOfferStartedAt: nowIso,
      answerSdp: null,
      specialistCandidates: []
    };
    await updateDoc(doc(db, 'mc_voice_calls', callId), {
      status: 'ringing',
      specialistId: null,
      specialistName: null,
      targetSpecialistId: targetSpec.id,
      targetSpecialistName: targetSpec.fullName,
      attemptedSpecialistIds: updated.attemptedSpecialistIds,
      currentOfferStartedAt: nowIso,
      answerSdp: null,
      specialistCandidates: []
    });
    await Promise.all([
      emitPortalNotifications([
        {
          recipientRole: 'SPECIALIST',
          recipientSpecialistId: targetSpec.id,
          kind: 'voice_call',
          refId: existing.id,
          code: existing.callCode,
          topic: existing.topic,
          priority: existing.priority || 'priority',
          identityMode: existing.identityMode,
          studentPublicLabel: existing.studentPublicLabel,
          title: `${current.displayName} chuyển tiếp cuộc gọi ${existing.callCode}`,
          message: `Chủ đề: ${existing.topic} · Vui lòng nhận máy tiếp tục hỗ trợ.`
        }
      ]),
      addAuditLogEntry({
        actorRole: 'SPECIALIST',
        actorId: current.specialistId || 'specialist',
        actorDisplay: current.displayName,
        action: 'VOICE_CALL_TRANSFERRED',
        targetType: 'mc_voice_calls',
        targetId: callId,
        summary: `${current.displayName} chuyển tiếp cuộc gọi ${existing.callCode} sang ${targetSpec.fullName}.`
      })
    ]);
    return { call: updated };
  },

  async setVoiceCallHold(callId: string, isOnHold: boolean): Promise<void> {
    const db = requireDb();
    await updateDoc(doc(db, 'mc_voice_calls', callId), { isOnHold });
  },

  async saveVoiceCallNotes(callId: string, notes: string): Promise<void> {
    await requirePortalSession('specialist');
    const db = requireDb();
    await updateDoc(doc(db, 'mc_voice_calls', callId), {
      callNotes: notes.trim().slice(0, 4000)
    });
  },

  async convertVoiceCallToTicket(
    callId: string,
    notes: string
  ): Promise<{ call: VoiceCallRecord; ticket: SupportTicket }> {
    const specialist = await requirePortalSession('specialist');
    const db = requireDb();
    const callRef = doc(db, 'mc_voice_calls', callId);
    const callSnap = await getDoc(callRef);
    if (!callSnap.exists()) throw new Error('Không tìm thấy cuộc gọi.');
    const existing = callSnap.data() as VoiceCallRecord;

    if (existing.convertedTicketId) {
      const existingTk = await getDoc(doc(db, 'mc_support_tickets', existing.convertedTicketId));
      if (existingTk.exists()) {
        return { call: existing, ticket: existingTk.data() as SupportTicket };
      }
    }

    const nowIso = new Date().toISOString();
    const ticketId = randomId('tk');
    const priority: TicketPriority = existing.isEmergency
      ? 'urgent'
      : existing.priority || 'priority';

    const ticket: SupportTicket = {
      id: ticketId,
      ticketCode: `MC-TK-${Math.floor(1000 + Math.random() * 9000)}`,
      studentPseudoId: existing.studentPseudoId,
      identityMode: existing.identityMode,
      studentPublicLabel: existing.studentPublicLabel ?? null,
      studentProfile:
        existing.identityMode === 'public' || existing.isEmergency
          ? existing.studentProfile || null
          : null,
      isEmergencyAlert: Boolean(existing.isEmergency),
      source: 'voice_call_conversion',
      topic: existing.topic,
      priority,
      status: 'in_progress',
      assignedSpecialistId: specialist.specialistId || null,
      assignedSpecialistName: specialist.displayName,
      isLocked: false,
      purgeStatus: 'active_encrypted',
      convertedFromCallId: existing.id,
      createdAt: nowIso,
      updatedAt: nowIso,
      acceptedAt: nowIso,
      closedAt: null,
      purgedAt: null,
      deletedMessagesCount: 0,
      deletedAttachmentsCount: 0
    };

    await setDoc(doc(db, 'mc_support_tickets', ticketId), ticket);

    const summaryContent = [
      `Phiếu được lưu từ cuộc gọi thoại ${existing.callCode} (${specialist.displayName} phụ trách).`,
      notes.trim() ? `\nGhi nhận hỗ trợ qua cuộc gọi:\n${notes.trim()}` : ''
    ]
      .filter(Boolean)
      .join('\n');

    await saveEncryptedScopeMessage({
      scopeType: 'ticket',
      scopeId: ticketId,
      senderRole: 'SPECIALIST',
      senderLabel: specialist.displayName,
      plaintext: summaryContent
    });

    const updatedCall: VoiceCallRecord = {
      ...existing,
      callNotes: notes.trim().slice(0, 4000),
      convertedTicketId: ticketId
    };
    await setDoc(callRef, updatedCall);

    await Promise.all([
      addAuditLogEntry({
        actorRole: 'SPECIALIST',
        actorId: specialist.specialistId || 'specialist',
        actorDisplay: specialist.displayName,
        action: 'VOICE_CALL_CONVERTED_TO_TICKET',
        targetType: 'mc_support_tickets',
        targetId: ticketId,
        summary: `Chuyên viên ${specialist.displayName} lưu cuộc gọi ${existing.callCode} thành phiếu ${ticket.ticketCode}.`
      }),
      emitPortalNotifications([
        {
          recipientRole: 'ADMIN',
          recipientSpecialistId: null,
          kind: ticket.isEmergencyAlert ? 'emergency_alert' : 'ticket',
          refId: ticket.id,
          code: ticket.ticketCode,
          topic: ticket.topic,
          priority: ticket.priority,
          identityMode: ticket.identityMode,
          studentPublicLabel: ticket.studentPublicLabel,
          title: `Cuộc gọi ${existing.callCode} đã lưu thành phiếu ${ticket.ticketCode}`,
          message: `Chuyên viên ${specialist.displayName} tiếp tục theo dõi hỗ trợ qua phiếu.`
        }
      ]),
      notifyStudentTicketActivity({
        ticket,
        eventLabel: `Cuộc gọi thoại ${existing.callCode} đã được chuyển thành phiếu ${ticket.ticketCode} để chuyên viên tiếp tục hỗ trợ`
      })
    ]);

    return { call: updatedCall, ticket };
  },

  async endVoiceCall(
    callId: string,
    finalStatus: 'ended' | 'cancelled' | 'missed' = 'ended',
    portalHint: PortalKind = 'student'
  ): Promise<void> {
    const actor = await requirePortalSession(portalHint).catch(() => null);
    const db = requireDb();
    const ref = doc(db, 'mc_voice_calls', callId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const existing = snap.data() as VoiceCallRecord;
    const endedAt = new Date().toISOString();
    const startMs = existing.answeredAt ? Date.parse(existing.answeredAt) : Date.parse(existing.createdAt);
    const durationSeconds = Number.isFinite(startMs)
      ? Math.max(0, Math.round((Date.parse(endedAt) - startMs) / 1000))
      : null;

    await updateDoc(ref, {
      status: finalStatus,
      endedAt,
      durationSeconds
    });

    if (actor && actor.role !== 'STUDENT') {
      await addAuditLogEntry({
        actorRole: actor.role,
        actorId: actor.specialistId || actor.emailMasked || 'user',
        actorDisplay: actor.displayName,
        action: 'VOICE_CALL_ENDED',
        targetType: 'mc_voice_calls',
        targetId: callId,
        summary: `${actor.displayName} kết thúc cuộc gọi ${existing.callCode} (${durationSeconds ?? 0}s).`
      });
    }
  },

  async appendVoiceCallIceCandidate(
    callId: string,
    role: 'student' | 'specialist',
    candidate: VoiceCallIceCandidate
  ): Promise<void> {
    const sanitized = buildSanitizedIceCandidate(candidate, role, candidate.createdAt);
    if (!sanitized) return;
    const db = requireDb();
    const field = role === 'student' ? 'studentCandidates' : 'specialistCandidates';
    await updateDoc(doc(db, 'mc_voice_calls', callId), {
      [field]: arrayUnion(sanitized)
    });
  },

  subscribeVoiceCall(
    callId: string,
    onChange: (call: VoiceCallRecord | null) => void
  ): () => void {
    const db = requireDb();
    return onSnapshot(doc(db, 'mc_voice_calls', callId), (snap) => {
      onChange(snap.exists() ? (snap.data() as VoiceCallRecord) : null);
    });
  },

  subscribeActiveVoiceCalls(
    onCalls: (calls: VoiceCallRecord[]) => void
  ): () => void {
    const db = requireDb();
    const q = query(
      collection(db, 'mc_voice_calls'),
      where('status', 'in', ['ringing', 'connected'])
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as VoiceCallRecord)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        onCalls(list);
      },
      () => onCalls([])
    );
  },

  subscribeIncomingVoiceCalls(
    onCalls: (calls: VoiceCallRecord[]) => void
  ): () => void {
    const db = requireDb();
    const q = query(collection(db, 'mc_voice_calls'), where('status', '==', 'ringing'));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as VoiceCallRecord)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        onCalls(list);
      },
      () => onCalls([])
    );
  },

  subscribePortalNotifications(
    role: 'ADMIN' | 'SPECIALIST' | 'STUDENT',
    opts: { specialistId?: string; studentPseudoId?: string },
    onUpdate: (notifications: PortalNotification[]) => void
  ): () => void {
    const db = requireDb();
    const q = query(collection(db, 'mc_notifications'), where('recipientRole', '==', role));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as PortalNotification)
          .filter((item) => {
            if (role === 'ADMIN') return true;
            if (role === 'STUDENT') {
              return Boolean(
                opts.studentPseudoId && item.recipientStudentPseudoId === opts.studentPseudoId
              );
            }
            return !item.recipientSpecialistId || item.recipientSpecialistId === opts.specialistId;
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 40);
        onUpdate(list);
      },
      () => {}
    );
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
    const spec = snap.data() as Specialist;
    const updated: Specialist = {
      ...spec,
      availability,
      lastActiveAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    await setDoc(ref, updated);
    await addAuditLogEntry({
      actorRole: 'SPECIALIST',
      actorId: actor.specialistId || 'specialist',
      actorDisplay: spec.fullName || actor.displayName,
      action: 'SPECIALIST_AVAILABILITY_CHANGED',
      targetType: 'mc_specialists',
      targetId: actor.specialistId || spec.id,
      summary: `Chuyên viên ${spec.fullName || actor.displayName} đổi trạng thái sẵn sàng sang ${availability}.`
    });
    return { specialist: updated };
  },

  // Admin Portal (metadata-only)
  async getAdminOverview() {
    await requirePortalSession('admin');
    const db = requireDb();
    const [tkSnap, sesSnap, specSnap, artSnap, fbSnap, settings, sharedPosts] = await Promise.all([
      getDocs(collection(db, 'mc_support_tickets')),
      getDocs(collection(db, 'mc_counseling_sessions')),
      getDocs(collection(db, 'mc_specialists')),
      getDocs(collection(db, 'mc_articles')),
      getDocs(collection(db, 'mc_session_feedbacks')),
      getAdminSettingsDoc(),
      fetchSharedMindCarePosts(false)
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
        publishedArticles:
          articles.filter((a) => a.status === 'published').length + sharedPosts.length,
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
      actorDisplay: admin.displayName,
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
      actorDisplay: admin.displayName,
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

  async listAdminSessions(): Promise<{ sessions: CounselingSession[] }> {
    await requirePortalSession('admin');
    const db = requireDb();
    const snap = await getDocs(collection(db, 'mc_counseling_sessions'));
    const sessions = snap.docs
      .map((d) => d.data() as CounselingSession)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { sessions };
  },

  async listAdminVoiceCalls(): Promise<{ calls: VoiceCallRecord[] }> {
    await requirePortalSession('admin');
    const db = requireDb();
    const snap = await getDocs(collection(db, 'mc_voice_calls'));
    const calls = snap.docs
      .map((d) => d.data() as VoiceCallRecord)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { calls };
  },

  async assignAdminSession(sessionId: string, specialistId: string) {
    const admin = await requirePortalSession('admin');
    const db = requireDb();
    const [sesSnap, specSnap] = await Promise.all([
      getDoc(doc(db, 'mc_counseling_sessions', sessionId)),
      getDoc(doc(db, 'mc_specialists', specialistId))
    ]);
    if (!sesSnap.exists()) throw new Error('Không tìm thấy phiên 1-1.');
    if (!specSnap.exists()) throw new Error('Không tìm thấy chuyên viên.');
    const session = sesSnap.data() as CounselingSession;
    const specialist = specSnap.data() as Specialist;
    if (session.isLocked) throw new Error('Phiên đã kết thúc và khóa.');

    const nowIso = new Date().toISOString();
    const updated: CounselingSession = {
      ...session,
      specialistId: specialist.id,
      specialistName: specialist.fullName,
      status: session.status === 'waiting_specialist' ? 'active' : session.status,
      acceptedAt: session.acceptedAt || nowIso
    };
    await setDoc(doc(db, 'mc_counseling_sessions', sessionId), updated);
    await Promise.all([
      addAuditLogEntry({
        actorRole: 'ADMIN',
        actorId: admin.emailMasked || 'admin',
        actorDisplay: admin.displayName,
        action: 'SESSION_ASSIGNED',
        targetType: 'mc_counseling_sessions',
        targetId: sessionId,
        summary: `Phân công phiên ${session.sessionCode} cho chuyên viên ${specialist.fullName}.`
      }),
      emitPortalNotifications([
        {
          recipientRole: 'SPECIALIST',
          recipientSpecialistId: specialist.id,
          kind: 'session',
          refId: updated.id,
          code: updated.sessionCode,
          topic: updated.topic,
          priority: updated.priority,
          identityMode: updated.identityMode,
          studentPublicLabel: updated.studentPublicLabel,
          title: `Admin đã điều phối phiên 1-1 ${updated.sessionCode} cho bạn`,
          message: `Chủ đề: ${updated.topic} · Vui lòng mở Cổng Chuyên viên để tham gia phòng trò chuyện.`
        }
      ])
    ]);
    return { session: updated };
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
    await Promise.all([
      addAuditLogEntry({
        actorRole: 'ADMIN',
        actorId: admin.emailMasked || 'admin',
        actorDisplay: admin.displayName,
        action: 'TICKET_ASSIGNED',
        targetType: 'mc_support_tickets',
        targetId: ticketId,
        summary: `Phân công phiếu ${ticket.ticketCode} cho ${specialist.fullName}.`
      }),
      emitPortalNotifications([
        {
          recipientRole: 'SPECIALIST',
          recipientSpecialistId: specialist.id,
          kind: 'ticket_assigned',
          refId: updated.id,
          code: updated.ticketCode,
          topic: updated.topic,
          priority: updated.priority,
          identityMode: updated.identityMode,
          studentPublicLabel: updated.studentPublicLabel,
          title: `Admin đã điều phối phiếu ${updated.ticketCode} cho bạn`,
          message: `Chủ đề: ${updated.topic} · Vui lòng mở Cổng Chuyên viên để tiếp nhận và phản hồi học sinh.`
        }
      ]),
      notifyStudentTicketActivity({
        ticket: updated,
        eventLabel: `Phiếu hỗ trợ đã được điều phối tới chuyên viên ${specialist.fullName}`
      })
    ]);

    const emailPayload = buildSpecialistAssignmentEmailPayload({
      specialistName: specialist.fullName,
      ticketCode: updated.ticketCode,
      topic: updated.topic,
      priority: updated.priority,
      portalUrl: resolveSpecialistPortalUrl()
    });
    const emailStatus = await dispatchEmailViaGasFailover({
      toEmail: specialist.workEmail,
      subject: emailPayload.subject,
      htmlBody: emailPayload.htmlBody
    });

    return {
      ticket: updated,
      emailStatus: {
        sent: emailStatus.sent,
        detail: emailStatus.detail
      }
    };
  },

  async listPortalNotifications(
    role: 'ADMIN' | 'SPECIALIST' | 'STUDENT'
  ): Promise<{ notifications: PortalNotification[] }> {
    const portal: PortalKind =
      role === 'ADMIN' ? 'admin' : role === 'SPECIALIST' ? 'specialist' : 'student';
    const actor = await requirePortalSession(portal);
    const db = requireDb();
    try {
      const snap = await getDocs(
        query(collection(db, 'mc_notifications'), where('recipientRole', '==', role))
      );
      const list = snap.docs
        .map((d) => d.data() as PortalNotification)
        .filter((item) => {
          if (role === 'ADMIN') return true;
          if (role === 'STUDENT') {
            return Boolean(
              actor.studentPseudoId && item.recipientStudentPseudoId === actor.studentPseudoId
            );
          }
          return (
            !item.recipientSpecialistId || item.recipientSpecialistId === actor.specialistId
          );
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 40);
      return { notifications: list };
    } catch {
      return { notifications: [] };
    }
  },

  async markPortalNotificationRead(
    id: string,
    role: 'ADMIN' | 'SPECIALIST' | 'STUDENT'
  ): Promise<{ ok: true }> {
    const portal: PortalKind =
      role === 'ADMIN' ? 'admin' : role === 'SPECIALIST' ? 'specialist' : 'student';
    await requirePortalSession(portal);
    const db = requireDb();
    await setDoc(doc(db, 'mc_notifications', id), { read: true }, { merge: true });
    return { ok: true };
  },

  async markAllPortalNotificationsRead(
    role: 'ADMIN' | 'SPECIALIST' | 'STUDENT'
  ): Promise<{ ok: true }> {
    const portal: PortalKind =
      role === 'ADMIN' ? 'admin' : role === 'SPECIALIST' ? 'specialist' : 'student';
    const actor = await requirePortalSession(portal);
    const db = requireDb();
    const snap = await getDocs(
      query(collection(db, 'mc_notifications'), where('recipientRole', '==', role))
    );
    const batch = writeBatch(db);
    let hasWrites = false;
    snap.docs.forEach((d) => {
      const item = d.data() as PortalNotification;
      const matchesActor =
        role === 'ADMIN' ||
        (role === 'STUDENT'
          ? Boolean(actor.studentPseudoId && item.recipientStudentPseudoId === actor.studentPseudoId)
          : !item.recipientSpecialistId || item.recipientSpecialistId === actor.specialistId);
      if (matchesActor && !item.read) {
        batch.set(d.ref, { read: true }, { merge: true });
        hasWrites = true;
      }
    });
    if (hasWrites) await batch.commit();
    return { ok: true };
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
      attachmentsEnabled: payload.attachmentsEnabled ?? true,
      updatedAt: new Date().toISOString(),
      updatedBy: admin.emailMasked || 'admin'
    };
    await setDoc(doc(db, 'mc_admin_settings', 'global'), next);
    await addAuditLogEntry({
      actorRole: 'ADMIN',
      actorId: admin.emailMasked || 'admin',
      actorDisplay: admin.displayName,
      action: 'SETTINGS_UPDATED',
      targetType: 'mc_admin_settings',
      targetId: 'global',
      summary: `Cập nhật cấu hình vận hành (ngưỡng nhắc ${next.pendingThreshold} phiếu, AI=${next.aiEnabled}, tệp đính kèm=${next.attachmentsEnabled}).`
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
      actorDisplay: admin.displayName,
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
      .slice(0, 150);
    const notificationLogs = notiSnap.docs
      .map((d) => d.data() as NotificationLog)
      .sort((a, b) => b.triggeredAt.localeCompare(a.triggeredAt))
      .slice(0, 50);
    return { auditLogs, notificationLogs };
  }
};
