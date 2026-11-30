import { getMindCareFirebaseAuth } from '../config/firebase';
import { getMindCareApiBase } from '../config/runtime';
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
  TicketStatus
} from '@shared/types';

const PREVIEW_TOKEN_STORAGE_KEY = 'mindcare_preview_token';

let inMemoryPreviewToken: string | null = null;

export function setPreviewToken(token: string | null): void {
  inMemoryPreviewToken = token;
  try {
    if (token) {
      sessionStorage.setItem(PREVIEW_TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(PREVIEW_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore sessionStorage restrictions
  }
}

export function getPreviewToken(): string | null {
  if (inMemoryPreviewToken) return inMemoryPreviewToken;
  try {
    const stored = sessionStorage.getItem(PREVIEW_TOKEN_STORAGE_KEY);
    if (stored) {
      inMemoryPreviewToken = stored;
      return stored;
    }
  } catch {
    // ignore
  }
  return null;
}

export async function getActiveBearerToken(): Promise<string | null> {
  const auth = getMindCareFirebaseAuth();
  if (auth?.currentUser) {
    try {
      return await auth.currentUser.getIdToken();
    } catch {
      // fall through
    }
  }
  return getPreviewToken();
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
    if (!isJson && (res.status === 404 || res.status === 405)) {
      throw new ApiError(
        'Máy chủ API MindCare chưa chạy tại địa chỉ này (static hosting cần trỏ VITE_API_ORIGIN tới backend Node.js).',
        res.status,
        'API_UNREACHABLE_STATIC_HOST'
      );
    }
    throw new ApiError(
      data?.error || `Lỗi kết nối (${res.status}).`,
      res.status,
      data?.code
    );
  }

  if (!isJson) {
    throw new ApiError(
      'Phản hồi không phải API JSON (máy chủ static đang phục vụ trang HTML thay cho backend).',
      502,
      'API_UNREACHABLE_STATIC_HOST'
    );
  }

  return data as T;
}

export interface HealthStatus {
  ok: boolean;
  storeMode: 'firestore' | 'preview';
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

export const mindCareApi = {
  // Auth & Consent
  getHealth: () => request<HealthStatus>('/auth/health', { auth: false }),
  previewLogin: (persona: 'student_fresh' | 'student_consented' | 'specialist_1' | 'specialist_2' | 'admin') =>
    request<{ token: string }>('/auth/preview-login', {
      method: 'POST',
      body: { persona },
      auth: false
    }),
  getSession: () => request<AuthSessionResponse>('/auth/session'),
  getConsentPolicy: () => request<ConsentPolicyPayload>('/auth/consent-policy', { auth: false }),
  submitConsent: (purposes: {
    psychologicalDataProcessing: true;
    aiInitialSupport: boolean;
    specialistHandoff: boolean;
  }) =>
    request<{ ok: true }>('/auth/consent', {
      method: 'POST',
      body: purposes
    }),

  // Articles & Categories
  listCategories: () => request<{ categories: Category[] }>('/articles/categories', { auth: false }),
  listArticles: (params?: { q?: string; categoryId?: string; featured?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.categoryId) qs.set('categoryId', params.categoryId);
    if (params?.featured) qs.set('featured', 'true');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ articles: Article[] }>(`/articles${suffix}`, { auth: false });
  },
  getArticle: (id: string) =>
    request<{ article: Article; related: Article[] }>(`/articles/${encodeURIComponent(id)}`, {
      auth: false
    }),
  listAdminArticles: () => request<{ articles: Article[] }>('/articles/admin/all'),
  saveArticle: (payload: {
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
  }) =>
    request<{ article: Article }>('/articles', {
      method: 'POST',
      body: payload
    }),
  deleteArticle: (id: string) =>
    request<{ ok: true }>(`/articles/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  // AI Support
  sendAIChat: (message: string, history: AIChatTurn[]) =>
    request<AIChatResponse>('/ai/chat', {
      method: 'POST',
      body: { message, history }
    }),

  // Counseling Availability
  getAvailability: () =>
    request<{
      onlineCount: number;
      busyCount: number;
      totalActiveCount: number;
      attachmentsEnabled: boolean;
      maxAttachmentSizeMb: number;
      operatingHoursText: string;
      afterHoursNotice: string;
      emergencyContacts: AdminSettings['emergencyContacts'];
    }>('/counseling/availability'),

  // Live 1-1 Sessions
  createSession: (payload: {
    topic: string;
    priority: TicketPriority;
    source?: 'direct' | 'ai_escalation' | 'emergency_escalation';
    initialNote?: string;
  }) =>
    request<{ session: CounselingSession; onlineSpecialistsCount: number }>('/counseling/sessions', {
      method: 'POST',
      body: payload
    }),
  listMySessions: () => request<{ sessions: CounselingSession[] }>('/counseling/sessions/mine'),
  getSessionDetail: (id: string) =>
    request<{ session: CounselingSession; messages: SessionMessage[] }>(
      `/counseling/sessions/${encodeURIComponent(id)}`
    ),
  acceptSession: (id: string) =>
    request<{ session: CounselingSession }>(`/counseling/sessions/${encodeURIComponent(id)}/accept`, {
      method: 'POST'
    }),
  transferSession: (id: string, targetSpecialistId: string) =>
    request<{ session: CounselingSession }>(
      `/counseling/sessions/${encodeURIComponent(id)}/transfer`,
      {
        method: 'POST',
        body: { targetSpecialistId }
      }
    ),
  sendSessionMessage: (id: string, content: string) =>
    request<{ ok: true; id: string; createdAt: string }>(
      `/counseling/sessions/${encodeURIComponent(id)}/messages`,
      {
        method: 'POST',
        body: { content }
      }
    ),
  endSession: (id: string) =>
    request<{ session: CounselingSession; purgeResult: PurgeSummaryResponse }>(
      `/counseling/sessions/${encodeURIComponent(id)}/end`,
      {
        method: 'POST'
      }
    ),

  // Support Tickets
  createTicket: (payload: { topic: string; priority: TicketPriority; message: string }) =>
    request<{ ticket: SupportTicket; reminderTriggered: boolean }>('/counseling/tickets', {
      method: 'POST',
      body: payload
    }),
  listMyTickets: () => request<{ tickets: SupportTicket[] }>('/counseling/tickets/mine'),
  getTicketDetail: (id: string) =>
    request<{ ticket: SupportTicket; messages: SessionMessage[] }>(
      `/counseling/tickets/${encodeURIComponent(id)}`
    ),
  sendTicketMessage: (id: string, content: string) =>
    request<{ ok: true; id: string; createdAt: string }>(
      `/counseling/tickets/${encodeURIComponent(id)}/messages`,
      {
        method: 'POST',
        body: { content }
      }
    ),
  updateTicketStatus: (id: string, status: TicketStatus) =>
    request<{ ticket: SupportTicket; purgeResult?: PurgeSummaryResponse }>(
      `/counseling/tickets/${encodeURIComponent(id)}/status`,
      {
        method: 'PATCH',
        body: { status }
      }
    ),
  transferTicket: (id: string, targetSpecialistId: string) =>
    request<{ ticket: SupportTicket }>(
      `/counseling/tickets/${encodeURIComponent(id)}/transfer`,
      {
        method: 'POST',
        body: { targetSpecialistId }
      }
    ),

  // Encrypted temporary attachment upload & authenticated blob fetch
  uploadAttachment: async (scopeType: 'session' | 'ticket', scopeId: string, file: File) => {
    const token = await getActiveBearerToken();
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(
      `${getMindCareApiBase()}/counseling/attachments/${scopeType}/${encodeURIComponent(scopeId)}`,
      {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData
      }
    );
    const isJson = res.headers.get('content-type')?.includes('application/json');
    const data = isJson ? await res.json() : null;
    if (!res.ok) {
      throw new ApiError(data?.error || 'Không thể tải tệp lên.', res.status);
    }
    if (!isJson || !data) {
      throw new ApiError('Máy chủ API MindCare chưa sẵn sàng để nhận tệp.', 502, 'API_UNREACHABLE_STATIC_HOST');
    }
    return data as { attachmentId: string; messageId: string; mediaKind: 'image' | 'video' };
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

  submitFeedback: (payload: {
    scopeType: 'session' | 'ticket';
    scopeId: string;
    rating: number;
    comment: string;
  }) =>
    request<{ ok: true }>('/counseling/feedback', {
      method: 'POST',
      body: payload
    }),

  // Specialist Portal
  getSpecialistOverview: () =>
    request<{
      specialist: Specialist;
      queueTickets: SupportTicket[];
      sessions: CounselingSession[];
      colleagues: Array<{
        id: string;
        fullName: string;
        title: string;
        availability: SpecialistAvailability;
      }>;
    }>('/specialist/overview'),
  setSpecialistAvailability: (availability: SpecialistAvailability) =>
    request<{ specialist: Specialist }>('/specialist/availability', {
      method: 'PATCH',
      body: { availability }
    }),

  // Admin Portal (metadata-only)
  getAdminOverview: () =>
    request<{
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
    }>('/admin/overview'),
  listAdminSpecialists: () => request<{ specialists: Specialist[] }>('/admin/specialists'),
  createSpecialist: (payload: {
    fullName: string;
    workEmail: string;
    title: string;
    specialty: string;
  }) =>
    request<{
      specialist: Specialist;
      inviteMethod: 'password_reset_email' | 'password_reset_link_manual' | 'preview_mode';
      inviteNotice: string;
      setupLink?: string;
    }>('/admin/specialists', {
      method: 'POST',
      body: payload
    }),
  updateSpecialistStatus: (
    id: string,
    payload: { status: SpecialistStatus; canHandleTickets?: boolean }
  ) =>
    request<{ specialist: Specialist }>(
      `/admin/specialists/${encodeURIComponent(id)}/status`,
      {
        method: 'PATCH',
        body: payload
      }
    ),
  listAdminTickets: () => request<{ tickets: SupportTicket[] }>('/admin/tickets'),
  assignAdminTicket: (ticketId: string, specialistId: string) =>
    request<{ ticket: SupportTicket }>(
      `/admin/tickets/${encodeURIComponent(ticketId)}/assign`,
      {
        method: 'PATCH',
        body: { specialistId }
      }
    ),
  getAdminSettings: () =>
    request<{ settings: AdminSettings; consentVersion: ConsentVersion }>('/admin/settings'),
  saveAdminSettings: (payload: Omit<AdminSettings, 'updatedAt' | 'updatedBy'>) =>
    request<{ settings: AdminSettings }>('/admin/settings', {
      method: 'PUT',
      body: payload
    }),
  saveConsentVersion: (payload: {
    version: string;
    title: string;
    summary: string;
    aiDataFlowNotice: string;
    retentionNotice: string;
    backupLimitationNotice: string;
    emergencyExceptionNotice: string;
  }) =>
    request<{ consentVersion: ConsentVersion }>('/admin/consent-version', {
      method: 'PUT',
      body: payload
    }),
  triggerReminderCheck: () =>
    request<{ triggered: boolean; log: NotificationLog | null }>('/admin/reminders/check', {
      method: 'POST'
    }),
  getAdminLogs: () =>
    request<{ auditLogs: AuditLog[]; notificationLogs: NotificationLog[] }>('/admin/logs')
};
