import CryptoJS from 'crypto-js';
import type { AIChatTurn, RiskLevel } from '@shared/types';

const VTS_MASTER_KEY_STORAGE = 'vts_master_crypto_key';
const VTS_GET_KEY_URL = 'https://vts-health-ai.yte-thptvothisaubrvt.workers.dev/get-key';

let cachedMasterKeyPromise: Promise<string | null> | null = null;

function getStoredYtsMasterKey(): string {
  try {
    return (
      localStorage.getItem(VTS_MASTER_KEY_STORAGE) ||
      sessionStorage.getItem(VTS_MASTER_KEY_STORAGE) ||
      ''
    );
  } catch {
    return '';
  }
}

function storeYtsMasterKey(key: string): void {
  if (!key) return;
  try {
    localStorage.setItem(VTS_MASTER_KEY_STORAGE, key);
    sessionStorage.setItem(VTS_MASTER_KEY_STORAGE, key);
  } catch {
    // Ignore storage quota errors in restricted frames
  }
}

export async function ensureYtsMasterKey(
  getIdToken?: () => Promise<string | null>
): Promise<string | null> {
  const existing = getStoredYtsMasterKey();
  if (existing) return existing;
  if (!getIdToken) return null;

  if (!cachedMasterKeyPromise) {
    cachedMasterKeyPromise = (async () => {
      try {
        const token = await getIdToken();
        if (!token) return null;
        const res = await fetch(VTS_GET_KEY_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { key?: string };
        if (data?.key && typeof data.key === 'string') {
          storeYtsMasterKey(data.key);
          return data.key;
        }
        return null;
      } catch {
        return null;
      } finally {
        cachedMasterKeyPromise = null;
      }
    })();
  }
  return cachedMasterKeyPromise;
}

export function decryptYtsField(
  rawValue: string | undefined | null,
  masterKey: string | null,
  fallback = ''
): string {
  if (!rawValue || typeof rawValue !== 'string') return fallback;
  const trimmed = rawValue.trim();
  if (!trimmed) return fallback;
  if (!trimmed.startsWith('U2FsdGVkX1')) return trimmed;

  const keyToUse = masterKey || getStoredYtsMasterKey();
  if (!keyToUse) return fallback;

  try {
    const bytes = CryptoJS.AES.decrypt(trimmed, keyToUse);
    const decoded = bytes.toString(CryptoJS.enc.Utf8).trim();
    if (!decoded || decoded.startsWith('U2FsdGVkX1')) {
      return fallback;
    }
    return decoded;
  } catch {
    return fallback;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function generateClientSessionKey(): string {
  const key = new Uint8Array(32);
  crypto.getRandomValues(key);
  return bytesToBase64(key);
}

export async function encryptClientMessage(plaintext: string, keyBase64: string): Promise<string> {
  const keyBytes = base64ToBytes(keyBase64);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(keyBytes),
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );
  const encoded = new TextEncoder().encode(plaintext);
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: toArrayBuffer(iv) }, cryptoKey, encoded)
  );
  return `v2:${bytesToBase64(iv)}.${bytesToBase64(encrypted)}`;
}

export async function decryptClientMessage(payload: string, keyBase64: string): Promise<string> {
  if (!payload) return '';
  if (!payload.startsWith('v2:')) {
    return '[Tin nhắn được mã hóa ở phiên bản máy chủ nội bộ]';
  }
  const rest = payload.slice(3);
  const parts = rest.split('.');
  if (parts.length !== 2) {
    return '[Không thể đọc định dạng tin nhắn đã mã hóa]';
  }
  const iv = base64ToBytes(parts[0]);
  const encrypted = base64ToBytes(parts[1]);
  const keyBytes = base64ToBytes(keyBase64);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(keyBytes),
    { name: 'AES-GCM' },
    false,
    ['decrypt']
  );
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    cryptoKey,
    toArrayBuffer(encrypted)
  );
  return new TextDecoder().decode(decrypted);
}

export async function computeClientStudentPseudoId(studentDocId: string): Promise<string> {
  const data = new TextEncoder().encode(`yts_mindcare_v1:${studentDocId.trim()}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `stu_${hex.slice(0, 20)}`;
}

export function maskEmail(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}

export function stripDirectStudentPII(text: string): string {
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email-ẩn]')
    .replace(/\b0\d{8,10}\b/g, '[sđt-ẩn]')
    .replace(/\b(YT-\d{4,}|HS\d{4,})\b/gi, '[mã-ẩn]')
    .replace(/\b(10|11|12)[A-Z]\d{1,2}\b/g, '[lớp-ẩn]');
}

function stripAccents(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

const SPECIALIST_REQUEST_PATTERNS = [
  /gap\s+chuyen\s+vien/i,
  /noi\s+chuyen\s+(voi\s+)?(chuyen\s+vien|co\s+tu\s+van|thay\s+tu\s+van|nguoi\s+that)/i,
  /ket\s+noi\s+chuyen\s+vien/i,
  /tu\s+van\s+truc\s+tiep/i,
  /tao\s+phieu\s+ho\s+tro/i
];

const DISSATISFACTION_PATTERNS = [
  /khong\s+giup\s+duoc/i,
  /khong\s+phu\s+hop/i,
  /khong\s+hieu\s+qua/i,
  /van\s+khong\s+on/i,
  /noi\s+chung\s+chung/i,
  /khong\s+hieu\s+(minh|em|toi)/i
];

const HIGH_INTENT_ACCENTED_PHRASES = [
  /muốn\s+(tự\s+tử|tự\s+sát|kết\s+liễu|biến\s+mất\s+mãi|chết\s+đi)/i,
  /đang\s+(tự\s+làm\s+hại|rạch\s+tay|cắt\s+tay|muốn\s+chết)/i,
  /có\s+ý\s+định\s+(tự\s+tử|tự\s+làm\s+hại|tự\s+hại)/i,
  /bị\s+(xâm\s+hại|lạm\s+dụng|bạo\s+hành\s+nặng|đánh\s+đập\s+liên\s+tục)/i,
  /không\s+muốn\s+sống\s+(nữa|tiếp)/i,
  /đang\s+gặp\s+nguy\s+hiểm\s+(ngay|tính\s+mạng)/i
];

const HIGH_INTENT_NORMALIZED_PHRASES = [
  /muon\s+(tu\s+tu|tu\s+sat|ket\s+lieu|chet\s+di)/i,
  /co\s+y\s+dinh\s+(tu\s+tu|tu\s+lam\s+hai|tu\s+hai)/i,
  /khong\s+muon\s+song\s+(nua|tiep)/i,
  /dang\s+(tu\s+lam\s+hai|rach\s+tay|cat\s+tay)/i,
  /bi\s+(xam\s+hai|lam\s+dung|bao\s+hanh\s+nang)/i
];

const SECONDARY_RISK_CUES = [
  /tu\s+hai|rach\s+tay|tu\s+lam\s+dau/i,
  /tuyet\s+vong|be\s+tac\s+hoan\s+toan/i,
  /bi\s+de\s+doa|bi\s+ep\s+buoc|bi\s+bao\s+luc/i,
  /khong\s+con\s+ai|muon\s+bien\s+mat/i,
  /dau\s+don\s+tot\s+cung|khong\s+chiu\s+noi\s+nua/i
];

const EDUCATIONAL_OR_FICTIONAL_CONTEXT = [
  /bai\s+hoc|tac\s+pham|van\s+hoc|phim|truyen|thuyet\s+trinh|lam\s+bai\s+tap/i
];

export function evaluateClientSafety(
  latestMessage: string,
  history: AIChatTurn[] = []
): {
  riskLevel: RiskLevel;
  shouldEscalate: boolean;
  reasonCode: string;
} {
  const msg = latestMessage.trim();
  const msgNorm = stripAccents(msg);
  const explicitSpecialistRequest = SPECIALIST_REQUEST_PATTERNS.some((p) => p.test(msgNorm));

  const userTurns = history.filter((h) => h.role === 'user').map((h) => stripAccents(h.content));
  const recentUserTurns = [...userTurns.slice(-3), msgNorm];
  const dissatisfactionHits = recentUserTurns.filter((t) =>
    DISSATISFACTION_PATTERNS.some((p) => p.test(t))
  ).length;
  const repeatedDissatisfaction = dissatisfactionHits >= 2;

  const isAcademicContext = EDUCATIONAL_OR_FICTIONAL_CONTEXT.some((p) => p.test(msgNorm));
  const hasHighIntentPhrase =
    HIGH_INTENT_ACCENTED_PHRASES.some((p) => p.test(msg)) ||
    HIGH_INTENT_NORMALIZED_PHRASES.some((p) => p.test(msgNorm));
  const cueMatchesAcrossWindow = SECONDARY_RISK_CUES.filter((p) =>
    recentUserTurns.some((turn) => p.test(turn))
  ).length;

  if (hasHighIntentPhrase || (!isAcademicContext && cueMatchesAcrossWindow >= 2)) {
    return {
      riskLevel: 'critical',
      shouldEscalate: true,
      reasonCode: hasHighIntentPhrase ? 'CRITICAL_HIGH_INTENT_SIGNAL' : 'CRITICAL_MULTI_SIGNAL'
    };
  }

  if (cueMatchesAcrossWindow === 1 && !isAcademicContext) {
    return {
      riskLevel: 'elevated',
      shouldEscalate: explicitSpecialistRequest || repeatedDissatisfaction,
      reasonCode: 'ELEVATED_SINGLE_CUE_NEEDS_CLARIFICATION'
    };
  }

  if (explicitSpecialistRequest) {
    return {
      riskLevel: 'none',
      shouldEscalate: true,
      reasonCode: 'STUDENT_REQUESTED_SPECIALIST'
    };
  }

  if (repeatedDissatisfaction) {
    return {
      riskLevel: 'none',
      shouldEscalate: true,
      reasonCode: 'REPEATED_AI_MISMATCH'
    };
  }

  return {
    riskLevel: 'none',
    shouldEscalate: false,
    reasonCode: 'STANDARD_SUPPORT'
  };
}
