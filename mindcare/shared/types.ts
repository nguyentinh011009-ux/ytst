export type UserRole = 'ADMIN' | 'SPECIALIST' | 'STUDENT';

export type SpecialistStatus = 'active' | 'locked' | 'disabled';
export type SpecialistAvailability = 'online' | 'busy' | 'offline';

export type TicketStatus =
  | 'pending'
  | 'assigned'
  | 'in_progress'
  | 'waiting_student'
  | 'resolved'
  | 'closed'
  | 'cancelled';

export type TicketPriority = 'normal' | 'priority' | 'urgent';

export type SessionStatus =
  | 'waiting_specialist'
  | 'active'
  | 'converted_to_ticket'
  | 'ended'
  | 'purged'
  | 'cancelled';

export type PurgeStatus = 'active_encrypted' | 'purged' | 'partial_error';

export type ArticleStatus = 'draft' | 'published' | 'hidden';

export type RiskLevel = 'none' | 'elevated' | 'critical';

export type IdentityMode = 'anonymous' | 'public';

export interface AITrainingEntry {
  id: string;
  topic: string;
  keywords: string[];
  guidance: string;
  recommendedRoute: 'self_care' | 'specialist' | 'ticket';
}

export type PortalNotificationKind =
  | 'session'
  | 'ticket'
  | 'ticket_assigned'
  | 'ticket_reply'
  | 'voice_call'
  | 'emergency_alert';

export interface StudentProfileSnapshot {
  studentDocId: string;
  studentCode?: string | null;
  fullName: string;
  className?: string | null;
  dob?: string | null;
  gender?: string | null;
  phone?: string | null;
  parentPhone?: string | null;
  address?: string | null;
  height?: string | null;
  weight?: string | null;
  bmi?: string | null;
  linkedEmail?: string | null;
}

export interface PortalNotification {
  id: string;
  recipientRole: 'ADMIN' | 'SPECIALIST' | 'STUDENT';
  recipientSpecialistId?: string | null;
  recipientStudentPseudoId?: string | null;
  kind: PortalNotificationKind;
  refId: string;
  code: string;
  topic: string;
  priority: TicketPriority;
  identityMode?: IdentityMode;
  studentPublicLabel?: string | null;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export type VoiceCallStatus =
  | 'ringing'
  | 'connected'
  | 'declined'
  | 'ended'
  | 'missed'
  | 'cancelled';

export interface VoiceCallIceCandidate {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  from: 'student' | 'specialist';
  createdAt: string;
}

export interface VoiceCallRecord {
  id: string;
  callCode: string;
  studentPseudoId: string;
  identityMode: IdentityMode;
  studentPublicLabel?: string | null;
  studentProfile?: StudentProfileSnapshot | null;
  topic: string;
  priority?: TicketPriority;
  isEmergency?: boolean;
  status: VoiceCallStatus;
  dispatchMode?: 'auto' | 'admin';
  targetSpecialistId?: string | null;
  targetSpecialistName?: string | null;
  attemptedSpecialistIds?: string[];
  currentOfferStartedAt?: string | null;
  specialistId: string | null;
  specialistName: string | null;
  isOnHold?: boolean;
  callNotes?: string | null;
  convertedTicketId?: string | null;
  durationSeconds?: number | null;
  offerSdp?: string | null;
  answerSdp?: string | null;
  studentCandidates?: VoiceCallIceCandidate[];
  specialistCandidates?: VoiceCallIceCandidate[];
  createdAt: string;
  answeredAt?: string | null;
  endedAt?: string | null;
  reason?: string | null;
}

export interface ConsentPurposes {
  psychologicalDataProcessing: boolean;
  aiInitialSupport: boolean;
  specialistHandoff: boolean;
}

export interface ConsentRecord {
  id: string;
  studentPseudoId: string;
  version: string;
  purposes: ConsentPurposes;
  acceptedAt: string;
  updatedAt: string;
}

export interface ConsentVersion {
  version: string;
  title: string;
  summary: string;
  aiDataFlowNotice: string;
  retentionNotice: string;
  backupLimitationNotice: string;
  emergencyExceptionNotice: string;
  effectiveFrom: string;
  updatedBy: string;
}

export interface AuthSessionResponse {
  authenticated: boolean;
  mode: 'firebase' | 'preview';
  role: UserRole;
  displayName: string;
  studentClassName?: string;
  studentProfile?: StudentProfileSnapshot | null;
  emailMasked?: string;
  studentPseudoId?: string;
  specialistId?: string;
  specialistStatus?: SpecialistStatus;
  consentRequired: boolean;
  currentConsentVersion: string;
  consentRecord: ConsentRecord | null;
  activeCapabilities: {
    firebaseConfigured: boolean;
    aiConfigured: boolean;
    emailConfigured: boolean;
    attachmentsEnabled: boolean;
    maxAttachmentSizeMb: number;
  };
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  description: string;
  order: number;
}

export interface Article {
  id: string;
  title: string;
  slug: string;
  categoryId: string;
  categoryName: string;
  summary: string;
  content: string;
  contentHtml?: string;
  coverImageUrl?: string;
  publishTarget?: 'home' | 'mindcare' | 'both';
  sourceCollection?: 'posts' | 'mc_articles';
  readingTimeMinutes: number;
  featured: boolean;
  status: ArticleStatus;
  coverVariant: string;
  references: string[];
  disclaimer: string;
  authorDisplay: string;
  createdAt: string;
  updatedAt: string;
}

export interface Specialist {
  id: string;
  uid: string;
  fullName: string;
  workEmail: string;
  title: string;
  specialty: string;
  role: 'SPECIALIST';
  status: SpecialistStatus;
  availability: SpecialistAvailability;
  canHandleTickets: boolean;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  lastActiveAt?: string;
}

export interface CounselingSession {
  id: string;
  sessionCode: string;
  studentPseudoId: string;
  identityMode?: IdentityMode;
  studentPublicLabel?: string | null;
  studentProfile?: StudentProfileSnapshot | null;
  specialistId: string | null;
  specialistName: string | null;
  topic: string;
  priority: TicketPriority;
  status: SessionStatus;
  isLocked: boolean;
  purgeStatus: PurgeStatus;
  convertedTicketId?: string | null;
  createdAt: string;
  acceptedAt: string | null;
  endedAt: string | null;
  purgedAt: string | null;
  durationSeconds: number | null;
  deletedMessagesCount: number;
  deletedAttachmentsCount: number;
  source: 'direct' | 'ai_escalation' | 'emergency_escalation';
}

export interface SupportTicket {
  id: string;
  ticketCode: string;
  studentPseudoId: string;
  identityMode?: IdentityMode;
  studentPublicLabel?: string | null;
  studentProfile?: StudentProfileSnapshot | null;
  isEmergencyAlert?: boolean;
  source?: 'student' | 'session_conversion' | 'voice_call_conversion' | 'ai_emergency_alert';
  topic: string;
  priority: TicketPriority;
  status: TicketStatus;
  assignedSpecialistId: string | null;
  assignedSpecialistName: string | null;
  isLocked: boolean;
  purgeStatus: PurgeStatus;
  convertedFromSessionId?: string | null;
  convertedFromCallId?: string | null;
  createdAt: string;
  updatedAt: string;
  acceptedAt: string | null;
  closedAt: string | null;
  purgedAt: string | null;
  deletedMessagesCount: number;
  deletedAttachmentsCount: number;
  reminderWaveCounted?: boolean;
}

export interface SessionMessage {
  id: string;
  scopeType: 'session' | 'ticket';
  scopeId: string;
  senderRole: UserRole | 'SYSTEM';
  senderLabel: string;
  content: string;
  attachmentId?: string;
  attachmentMeta?: SessionAttachmentMeta;
  createdAt: string;
}

export interface SessionAttachmentMeta {
  id: string;
  scopeType: 'session' | 'ticket';
  scopeId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  mediaKind: 'image' | 'video' | 'audio';
  durationSeconds?: number;
  publicId?: string;
  secureUrl?: string;
  resourceType?: 'image' | 'video' | 'raw';
  deleteToken?: string;
  createdAt: string;
}

export interface AdminSettings {
  pendingThreshold: number; // 5 to 7, default 5
  reminderCooldownMinutes: number;
  maxReminderEmailsPerDay: number;
  autoDispatchVoiceCalls?: boolean;
  aiEnabled: boolean;
  aiSystemGuidance: string;
  aiTrainingDataset?: AITrainingEntry[];
  attachmentsEnabled: boolean;
  maxAttachmentSizeMb: number;
  sessionInactivityHours: number;
  operatingHoursText: string;
  afterHoursNotice: string;
  emergencyContacts: Array<{
    name: string;
    phone: string;
    description: string;
    hours: string;
  }>;
  updatedAt: string;
  updatedBy: string;
}

export interface NotificationLog {
  id: string;
  triggeredAt: string;
  pendingCountAtTrigger: number;
  thresholdUsed: number;
  recipientSpecialistIds: string[];
  recipientEmailsMasked: string[];
  status: 'sent' | 'failed' | 'skipped_no_transport' | 'skipped_cooldown' | 'skipped_no_candidates';
  detail: string;
}

export interface AuditLog {
  id: string;
  actorRole: UserRole;
  actorId: string;
  actorDisplay?: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface SessionFeedback {
  id: string;
  scopeType: 'session' | 'ticket';
  scopeId: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface AIChatTurn {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface AIChatResponse {
  reply: string;
  intent: 'support' | 'clarify' | 'self_care' | 'escalate_specialist' | 'create_ticket' | 'emergency_safety';
  riskLevel: RiskLevel;
  shouldEscalate: boolean;
  intakeSuggested?: boolean;
  suggestedTopic?: string;
  suggestedPriority?: TicketPriority;
  reasonCode: string;
  suggestedArticles: Array<{
    id: string;
    title: string;
    categoryName: string;
    readingTimeMinutes: number;
  }>;
  escalationOptions: Array<'wait_specialist' | 'create_ticket' | 'end_chat'>;
  emergencyContacts?: AdminSettings['emergencyContacts'];
  operatingHoursNotice?: string;
}

export interface OpsPushSubscriptionRecord {
  id: string;
  role: 'ADMIN' | 'SPECIALIST';
  portal: 'admin' | 'specialist';
  uid: string;
  specialistId: string | null;
  emailMasked: string;
  endpointHash: string;
  sealedSubscription: string;
  userAgent?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WebPushDispatchPayload {
  recipientRole: 'ADMIN' | 'SPECIALIST';
  recipientSpecialistId?: string | null;
  kind: PortalNotificationKind;
  title: string;
  body: string;
  url: string;
  tag: string;
  urgent?: boolean;
  requireInteraction?: boolean;
}

