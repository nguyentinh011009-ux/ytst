import { getMindCareFirebaseAuth } from '../config/firebase';
import { getMindCareApiBase } from '../config/runtime';
import { buildRtcConfiguration, hasTurnIceServer } from '../utils/webrtcAudio';
import { firestoreDirect, type PortalKind } from './firestoreDirect';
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
  SessionMessage,
  Specialist,
  SpecialistAvailability,
  SpecialistStatus,
  SupportTicket,
  TicketPriority,
  TicketStatus,
  VoiceCallIceCandidate,
  VoiceCallRecord
} from '@shared/types';

export interface HealthStatus {
  ok: boolean;
  storeMode: 'firestore' | 'preview' | 'direct_firestore';
  firebaseConfigured: boolean;
  aiConfigured: boolean;
  emailConfigured: boolean;
  allowPreviewAuth: boolean;
  attachmentsEnabled: boolean;
}

export interface ConsentPolicyPayload {
  policy: ConsentVersion;
  operatingHoursText: string;
  afterHoursNotice: string;
  emergencyContacts: AdminSettings['emergencyContacts'];
}

export interface PurgeSummaryResponse {
  scopeType: 'session' | 'ticket';
  scopeId: string;
  purgeStatus: PurgeStatus;
  deletedMessagesCount: number;
  deletedAttachmentsCount: number;
  keyDeleted: boolean;
  purgedAt: string;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function getActiveBearerToken(): Promise<string | null> {
  const auth = getMindCareFirebaseAuth();
  if (auth?.currentUser) {
    try {
      return await auth.currentUser.getIdToken();
    } catch {
      return null;
    }
  }
  return null;
}

export function inferCurrentPortalFromLocation(): PortalKind {
  if (typeof window === 'undefined') return 'student';
  const hashPath = (window.location.hash || '').replace(/^#/, '');
  const fullPath = `${window.location.pathname} ${hashPath}`;
  if (fullPath.includes('/admin')) return 'admin';
  if (fullPath.includes('/chuyen-vien') || fullPath.includes('/specialist')) return 'specialist';
  return 'student';
}

let cachedTransportPromise: Promise<{ mode: 'backend_api' | 'direct_firestore'; health: HealthStatus }> | null =
  null;

async function resolveTransport(): Promise<{
  mode: 'backend_api' | 'direct_firestore';
  health: HealthStatus;
}> {
  if (cachedTransportPromise) return cachedTransportPromise;

  const hasApiOrigin = Boolean((import.meta.env.VITE_API_ORIGIN || '').trim());
  const enableProbeFlag = import.meta.env.VITE_ENABLE_BACKEND_PROBE === 'true';
  const isLocalDevServer =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
    ['5173', '3000', '3100'].includes(window.location.port);

  const shouldProbeBackend =
    hasApiOrigin || enableProbeFlag || (import.meta.env.DEV && isLocalDevServer);

  cachedTransportPromise = (async () => {
    if (shouldProbeBackend) {
      try {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 1800);
        const res = await fetch(`${getMindCareApiBase()}/auth/health`, {
          signal: controller.signal
        }).finally(() => window.clearTimeout(timeout));

        const isJson = res.headers.get('content-type')?.includes('application/json');
        if (res.ok && isJson) {
          const health = (await res.json()) as HealthStatus;
          if (health?.ok && health.storeMode === 'firestore') {
            return { mode: 'backend_api' as const, health };
          }
        }
      } catch {
        // Backend API unavailable: use direct Firestore fuprjaiq
      }
    }

    return {
      mode: 'direct_firestore' as const,
      health: {
        ok: true,
        storeMode: 'direct_firestore' as const,
        firebaseConfigured: true,
        aiConfigured: true,
        emailConfigured: true,
        allowPreviewAuth: false,
        attachmentsEnabled: true
      }
    };
  })();

  return cachedTransportPromise;
}

async function request<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    auth?: boolean;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (options.auth !== false) {
    const token = await getActiveBearerToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }

  const res = await fetch(`${getMindCareApiBase()}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined
  });

  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json() : null;

  if (!res.ok) {
    throw new ApiError(
      data?.error || `Lỗi kết nối (${res.status}).`,
      res.status,
      data?.code
    );
  }

  return data as T;
}

export const mindCareApi = {
  getHealth: async (): Promise<HealthStatus> => {
    const { health } = await resolveTransport();
    return health;
  },

  getSession: async (portal?: PortalKind): Promise<AuthSessionResponse | null> => {
    const activePortal = portal || inferCurrentPortalFromLocation();
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      const auth = getMindCareFirebaseAuth();
      if (!auth?.currentUser) return null;
      return request<AuthSessionResponse>('/auth/session');
    }
    return firestoreDirect.resolveSessionByPortal(activePortal);
  },

  getConsentPolicy: async (): Promise<ConsentPolicyPayload> => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<ConsentPolicyPayload>('/auth/consent-policy', { auth: false });
    }
    return firestoreDirect.getConsentPolicy();
  },

  submitConsent: async (purposes: {
    psychologicalDataProcessing: true;
    aiInitialSupport: boolean;
    specialistHandoff: boolean;
  }) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ ok: true }>('/auth/consent', {
        method: 'POST',
        body: purposes
      });
    }
    return firestoreDirect.submitConsent(purposes);
  },

  // Articles & Categories
  listCategories: async () => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ categories: Category[] }>('/articles/categories', { auth: false });
    }
    return firestoreDirect.listCategories();
  },

  listArticles: async (params?: { q?: string; categoryId?: string; featured?: boolean }) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      const qs = new URLSearchParams();
      if (params?.q) qs.set('q', params.q);
      if (params?.categoryId) qs.set('categoryId', params.categoryId);
      if (params?.featured) qs.set('featured', 'true');
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return request<{ articles: Article[] }>(`/articles${suffix}`, { auth: false });
    }
    return firestoreDirect.listArticles(params);
  },

  getArticle: async (id: string) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ article: Article; related: Article[] }>(
        `/articles/${encodeURIComponent(id)}`,
        { auth: false }
      );
    }
    return firestoreDirect.getArticle(id);
  },

  listAdminArticles: async () => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ articles: Article[] }>('/articles/admin/all');
    }
    return firestoreDirect.listAdminArticles();
  },

  saveArticle: async (payload: {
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
  }) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ article: Article }>('/articles', {
        method: 'POST',
        body: payload
      });
    }
    return firestoreDirect.saveArticle(payload);
  },

  updateSharedPostTarget: async (
    articleId: string,
    publishTarget: 'home' | 'mindcare' | 'both',
    mindcareCategoryId?: string
  ) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return firestoreDirect.updateSharedPostTarget(articleId, publishTarget, mindcareCategoryId);
    }
    return firestoreDirect.updateSharedPostTarget(articleId, publishTarget, mindcareCategoryId);
  },

  deleteArticle: async (id: string) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ ok: true }>(`/articles/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
    }
    return firestoreDirect.deleteArticle(id);
  },

  // AI Support
  sendAIChat: async (message: string, history: AIChatTurn[]) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<AIChatResponse>('/ai/chat', {
        method: 'POST',
        body: { message, history }
      });
    }
    return firestoreDirect.sendAIChat(message, history);
  },

  // Counseling Availability
  getAvailability: async () => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{
        onlineCount: number;
        busyCount: number;
        totalActiveCount: number;
        attachmentsEnabled: boolean;
        maxAttachmentSizeMb: number;
        operatingHoursText: string;
        afterHoursNotice: string;
        emergencyContacts: AdminSettings['emergencyContacts'];
      }>('/counseling/availability');
    }
    return firestoreDirect.getAvailability();
  },

  // Live 1-1 Sessions
  createSession: async (payload: {
    topic: string;
    priority: TicketPriority;
    source?: 'direct' | 'ai_escalation' | 'emergency_escalation';
    identityMode?: IdentityMode;
    initialNote?: string;
  }) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ session: CounselingSession; onlineSpecialistsCount: number }>(
        '/counseling/sessions',
        { method: 'POST', body: payload }
      );
    }
    return firestoreDirect.createSession(payload);
  },

  listMySessions: async () => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ sessions: CounselingSession[] }>('/counseling/sessions/mine');
    }
    return firestoreDirect.listMySessions();
  },

  getSessionDetail: async (id: string, portalHint?: PortalKind) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ session: CounselingSession; messages: SessionMessage[] }>(
        `/counseling/sessions/${encodeURIComponent(id)}`
      );
    }
    return firestoreDirect.getSessionDetail(id, portalHint || inferCurrentPortalFromLocation());
  },

  acceptSession: async (id: string) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ session: CounselingSession }>(
        `/counseling/sessions/${encodeURIComponent(id)}/accept`,
        { method: 'POST' }
      );
    }
    return firestoreDirect.acceptSession(id);
  },

  transferSession: async (id: string, targetSpecialistId: string) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ session: CounselingSession }>(
        `/counseling/sessions/${encodeURIComponent(id)}/transfer`,
        { method: 'POST', body: { targetSpecialistId } }
      );
    }
    return firestoreDirect.transferSession(id, targetSpecialistId);
  },

  sendSessionMessage: async (id: string, content: string, portalHint?: PortalKind) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ ok: true; id: string; createdAt: string }>(
        `/counseling/sessions/${encodeURIComponent(id)}/messages`,
        { method: 'POST', body: { content } }
      );
    }
    return firestoreDirect.sendSessionMessage(
      id,
      content,
      portalHint || inferCurrentPortalFromLocation()
    );
  },

  endSession: async (id: string, portalHint?: PortalKind) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ session: CounselingSession; purgeResult: PurgeSummaryResponse }>(
        `/counseling/sessions/${encodeURIComponent(id)}/end`,
        { method: 'POST' }
      );
    }
    return firestoreDirect.endSession(id, portalHint || inferCurrentPortalFromLocation());
  },

  convertSessionToTicket: async (sessionId: string) => {
    return firestoreDirect.convertSessionToTicket(sessionId);
  },

  deleteSessionPermanently: async (sessionId: string, portalHint?: PortalKind) => {
    return firestoreDirect.deleteSessionPermanently(
      sessionId,
      portalHint || inferCurrentPortalFromLocation()
    );
  },

  // Support Tickets
  createTicket: async (payload: {
    topic: string;
    priority: TicketPriority;
    identityMode?: IdentityMode;
    message: string;
  }) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ ticket: SupportTicket; reminderTriggered: boolean }>('/counseling/tickets', {
        method: 'POST',
        body: payload
      });
    }
    return firestoreDirect.createTicket(payload);
  },

  listMyTickets: async () => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ tickets: SupportTicket[] }>('/counseling/tickets/mine');
    }
    return firestoreDirect.listMyTickets();
  },

  getTicketDetail: async (id: string, portalHint?: PortalKind) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ ticket: SupportTicket; messages: SessionMessage[] }>(
        `/counseling/tickets/${encodeURIComponent(id)}`
      );
    }
    return firestoreDirect.getTicketDetail(id, portalHint || inferCurrentPortalFromLocation());
  },

  sendTicketMessage: async (id: string, content: string, portalHint?: PortalKind) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ ok: true; id: string; createdAt: string }>(
        `/counseling/tickets/${encodeURIComponent(id)}/messages`,
        { method: 'POST', body: { content } }
      );
    }
    return firestoreDirect.sendTicketMessage(
      id,
      content,
      portalHint || inferCurrentPortalFromLocation()
    );
  },

  updateTicketStatus: async (id: string, status: TicketStatus, portalHint?: PortalKind) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ ticket: SupportTicket; purgeResult?: PurgeSummaryResponse }>(
        `/counseling/tickets/${encodeURIComponent(id)}/status`,
        { method: 'PATCH', body: { status } }
      );
    }
    return firestoreDirect.updateTicketStatus(
      id,
      status,
      portalHint || inferCurrentPortalFromLocation()
    );
  },

  transferTicket: async (id: string, targetSpecialistId: string) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ ticket: SupportTicket }>(
        `/counseling/tickets/${encodeURIComponent(id)}/transfer`,
        { method: 'POST', body: { targetSpecialistId } }
      );
    }
    return firestoreDirect.transferTicket(id, targetSpecialistId);
  },

  deleteTicketPermanently: async (ticketId: string, portalHint?: PortalKind) => {
    return firestoreDirect.deleteTicketPermanently(
      ticketId,
      portalHint || inferCurrentPortalFromLocation()
    );
  },

  uploadAttachment: async (
    scopeType: 'session' | 'ticket',
    scopeId: string,
    file: File,
    options?: { portalHint?: PortalKind; durationSeconds?: number }
  ) => {
    const portalHint = options?.portalHint || inferCurrentPortalFromLocation();
    return firestoreDirect.uploadMediaAttachment({
      scopeType,
      scopeId,
      file,
      portalHint,
      durationSeconds: options?.durationSeconds
    });
  },

  createSilentEmergencyTicket: async (payload: {
    topic: string;
    latestMessage: string;
    history: AIChatTurn[];
    reasonCode: string;
  }) => {
    return firestoreDirect.createSilentEmergencyTicket(payload);
  },

  // Real-time WebRTC Voice Calls
  createVoiceCall: async (payload: {
    topic: string;
    identityMode?: IdentityMode;
    priority?: TicketPriority;
    isEmergency?: boolean;
  }) => {
    return firestoreDirect.createVoiceCall(payload);
  },

  rotateVoiceCallTarget: async (callId: string) => {
    return firestoreDirect.rotateVoiceCallTarget(callId);
  },

  dispatchAdminVoiceCall: async (callId: string, specialistId: string) => {
    return firestoreDirect.dispatchAdminVoiceCall(callId, specialistId);
  },

  getVoiceCallIceConfig: async (): Promise<{ rtcConfig: RTCConfiguration; hasTurn: boolean }> => {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 2500);
      const res = await fetch(`${getMindCareApiBase()}/counseling/ice-servers`, {
        signal: controller.signal
      }).finally(() => window.clearTimeout(timeout));
      if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
        const data = (await res.json()) as { iceServers?: RTCIceServer[]; hasTurn?: boolean };
        if (Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
          const rtcConfig = buildRtcConfiguration(data.iceServers);
          return {
            rtcConfig,
            hasTurn: Boolean(data.hasTurn || hasTurnIceServer(rtcConfig.iceServers || []))
          };
        }
      }
    } catch {
      // Fallback cleanly to default STUN pool when backend ICE endpoint is unavailable
    }
    const rtcConfig = buildRtcConfiguration();
    return {
      rtcConfig,
      hasTurn: hasTurnIceServer(rtcConfig.iceServers || [])
    };
  },

  setVoiceCallOffer: async (callId: string, offerSdp: string) => {
    return firestoreDirect.setVoiceCallOffer(callId, offerSdp);
  },

  restartVoiceCallOffer: async (callId: string, offerSdp: string) => {
    return firestoreDirect.restartVoiceCallOffer(callId, offerSdp);
  },

  refreshVoiceCallAnswer: async (callId: string, answerSdp: string) => {
    return firestoreDirect.refreshVoiceCallAnswer(callId, answerSdp);
  },

  acceptVoiceCall: async (callId: string, answerSdp: string) => {
    return firestoreDirect.acceptVoiceCall(callId, answerSdp);
  },

  declineVoiceCall: async (callId: string) => {
    return firestoreDirect.declineVoiceCall(callId);
  },

  transferVoiceCall: async (callId: string, targetSpecialistId: string) => {
    return firestoreDirect.transferVoiceCall(callId, targetSpecialistId);
  },

  setVoiceCallHold: async (callId: string, isOnHold: boolean) => {
    return firestoreDirect.setVoiceCallHold(callId, isOnHold);
  },

  saveVoiceCallNotes: async (callId: string, notes: string) => {
    return firestoreDirect.saveVoiceCallNotes(callId, notes);
  },

  convertVoiceCallToTicket: async (callId: string, notes: string) => {
    return firestoreDirect.convertVoiceCallToTicket(callId, notes);
  },

  endVoiceCall: async (
    callId: string,
    finalStatus: 'ended' | 'cancelled' | 'missed' = 'ended',
    portalHint?: PortalKind
  ) => {
    return firestoreDirect.endVoiceCall(
      callId,
      finalStatus,
      portalHint || inferCurrentPortalFromLocation()
    );
  },

  appendVoiceCallIceCandidate: async (
    callId: string,
    role: 'student' | 'specialist',
    candidate: VoiceCallIceCandidate
  ) => {
    return firestoreDirect.appendVoiceCallIceCandidate(callId, role, candidate);
  },

  subscribeVoiceCall: (
    callId: string,
    onChange: (call: VoiceCallRecord | null) => void
  ) => {
    return firestoreDirect.subscribeVoiceCall(callId, onChange);
  },

  subscribeActiveVoiceCalls: (onCalls: (calls: VoiceCallRecord[]) => void) => {
    return firestoreDirect.subscribeActiveVoiceCalls(onCalls);
  },

  subscribeIncomingVoiceCalls: (onCalls: (calls: VoiceCallRecord[]) => void) => {
    return firestoreDirect.subscribeIncomingVoiceCalls(onCalls);
  },

  subscribePortalNotifications: (
    role: 'ADMIN' | 'SPECIALIST' | 'STUDENT',
    opts: { specialistId?: string; studentPseudoId?: string },
    onUpdate: (notifications: PortalNotification[]) => void
  ) => {
    return firestoreDirect.subscribePortalNotifications(role, opts, onUpdate);
  },

  fetchAttachmentObjectUrl: async (attachmentId: string): Promise<{ url: string; mimeType: string }> => {
    const token = await getActiveBearerToken();
    const res = await fetch(
      `${getMindCareApiBase()}/counseling/attachments/${encodeURIComponent(attachmentId)}/content`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      }
    );
    if (!res.ok) {
      throw new ApiError('Tệp tạm thời đã bị xóa hoặc không có quyền truy cập.', res.status);
    }
    const blob = await res.blob();
    return {
      url: URL.createObjectURL(blob),
      mimeType: blob.type || 'application/octet-stream'
    };
  },

  submitFeedback: async (payload: {
    scopeType: 'session' | 'ticket';
    scopeId: string;
    rating: number;
    comment: string;
  }) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ ok: true }>('/counseling/feedback', {
        method: 'POST',
        body: payload
      });
    }
    return firestoreDirect.submitFeedback(payload);
  },

  // Specialist Portal
  getSpecialistOverview: async () => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{
        specialist: Specialist;
        queueTickets: SupportTicket[];
        sessions: CounselingSession[];
        colleagues: Array<{
          id: string;
          fullName: string;
          title: string;
          availability: SpecialistAvailability;
        }>;
      }>('/specialist/overview');
    }
    return firestoreDirect.getSpecialistOverview();
  },

  setSpecialistAvailability: async (availability: SpecialistAvailability) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ specialist: Specialist }>('/specialist/availability', {
        method: 'PATCH',
        body: { availability }
      });
    }
    return firestoreDirect.setSpecialistAvailability(availability);
  },

  // Admin Portal (metadata-only)
  getAdminOverview: async () => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{
        stats: {
          totalTickets: number;
          pendingTickets: number;
          activeTickets: number;
          purgedTickets: number;
          totalSessions: number;
          purgedSessions: number;
          activeSpecialists: number;
          onlineSpecialists: number;
          publishedArticles: number;
          avgRating: number | null;
          feedbackCount: number;
        };
        pendingThreshold: number;
      }>('/admin/overview');
    }
    return firestoreDirect.getAdminOverview();
  },

  listAdminSpecialists: async () => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ specialists: Specialist[] }>('/admin/specialists');
    }
    return firestoreDirect.listAdminSpecialists();
  },

  createSpecialist: async (payload: {
    fullName: string;
    workEmail: string;
    title: string;
    specialty: string;
  }) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{
        specialist: Specialist;
        inviteMethod: 'password_reset_email' | 'password_reset_link_manual' | 'preview_mode';
        inviteNotice: string;
        setupLink?: string;
      }>('/admin/specialists', {
        method: 'POST',
        body: payload
      });
    }
    return firestoreDirect.createSpecialist(payload);
  },

  updateSpecialistStatus: async (
    id: string,
    payload: { status: SpecialistStatus; canHandleTickets?: boolean }
  ) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ specialist: Specialist }>(
        `/admin/specialists/${encodeURIComponent(id)}/status`,
        { method: 'PATCH', body: payload }
      );
    }
    return firestoreDirect.updateSpecialistStatus(id, payload);
  },

  listAdminTickets: async () => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ tickets: SupportTicket[] }>('/admin/tickets');
    }
    return firestoreDirect.listAdminTickets();
  },

  listAdminSessions: async () => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ sessions: CounselingSession[] }>('/admin/sessions');
    }
    return firestoreDirect.listAdminSessions();
  },

  listAdminVoiceCalls: async () => {
    return firestoreDirect.listAdminVoiceCalls();
  },

  assignAdminSession: async (sessionId: string, specialistId: string) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ session: CounselingSession }>(
        `/admin/sessions/${encodeURIComponent(sessionId)}/assign`,
        { method: 'PATCH', body: { specialistId } }
      );
    }
    return firestoreDirect.assignAdminSession(sessionId, specialistId);
  },

  assignAdminTicket: async (ticketId: string, specialistId: string) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{
        ticket: SupportTicket;
        emailStatus?: { sent: boolean; detail: string };
      }>(`/admin/tickets/${encodeURIComponent(ticketId)}/assign`, {
        method: 'PATCH',
        body: { specialistId }
      });
    }
    return firestoreDirect.assignAdminTicket(ticketId, specialistId);
  },

  getAdminSettings: async () => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ settings: AdminSettings; consentVersion: ConsentVersion }>('/admin/settings');
    }
    return firestoreDirect.getAdminSettings();
  },

  saveAdminSettings: async (payload: Omit<AdminSettings, 'updatedAt' | 'updatedBy'>) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ settings: AdminSettings }>('/admin/settings', {
        method: 'PUT',
        body: payload
      });
    }
    return firestoreDirect.saveAdminSettings(payload);
  },

  saveConsentVersion: async (payload: {
    version: string;
    title: string;
    summary: string;
    aiDataFlowNotice: string;
    retentionNotice: string;
    backupLimitationNotice: string;
    emergencyExceptionNotice: string;
  }) => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ consentVersion: ConsentVersion }>('/admin/consent-version', {
        method: 'PUT',
        body: payload
      });
    }
    return firestoreDirect.saveConsentVersion(payload);
  },

  triggerReminderCheck: async () => {
    const { mode } = await resolveTransport();
    if (mode !== 'backend_api') {
      return {
        triggered: false,
        log: null as NotificationLog | null
      };
    }
    return request<{ triggered: boolean; log: NotificationLog | null }>('/admin/reminders/check', {
      method: 'POST'
    });
  },

  getAdminLogs: async () => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api') {
      return request<{ auditLogs: AuditLog[]; notificationLogs: NotificationLog[] }>('/admin/logs');
    }
    return firestoreDirect.getAdminLogs();
  },

  listPortalNotifications: async (role: 'ADMIN' | 'SPECIALIST' | 'STUDENT') => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api' && role !== 'STUDENT') {
      const prefix = role === 'ADMIN' ? '/admin' : '/specialist';
      return request<{ notifications: PortalNotification[] }>(`${prefix}/notifications`);
    }
    return firestoreDirect.listPortalNotifications(role);
  },

  markPortalNotificationRead: async (id: string, role: 'ADMIN' | 'SPECIALIST' | 'STUDENT') => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api' && role !== 'STUDENT') {
      const prefix = role === 'ADMIN' ? '/admin' : '/specialist';
      return request<{ ok: true }>(`${prefix}/notifications/${encodeURIComponent(id)}/read`, {
        method: 'PATCH'
      });
    }
    return firestoreDirect.markPortalNotificationRead(id, role);
  },

  markAllPortalNotificationsRead: async (role: 'ADMIN' | 'SPECIALIST' | 'STUDENT') => {
    const { mode } = await resolveTransport();
    if (mode === 'backend_api' && role !== 'STUDENT') {
      const prefix = role === 'ADMIN' ? '/admin' : '/specialist';
      return request<{ ok: true }>(`${prefix}/notifications/read-all`, {
        method: 'POST'
      });
    }
    return firestoreDirect.markAllPortalNotificationsRead(role);
  }
};
