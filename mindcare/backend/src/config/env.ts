import crypto from 'node:crypto';

const EPHEMERAL_KEK = crypto.randomBytes(32).toString('hex');
const EPHEMERAL_PSEUDO_SECRET = crypto.randomBytes(32).toString('hex');
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

export interface MindCareEnv {
  port: number;
  firebaseServiceAccountRaw: string;
  geminiApiKey: string;
  kekSecret: string;
  pseudoSecret: string;
  sessionSecret: string;
  adminEmails: string[];
  appUrl: string;
  allowPreviewAuth: boolean;
  resendApiKey: string;
  emailFrom: string;
  emailWebhookUrl: string;
  emailWebhookSecret: string;
}

let cachedEnv: MindCareEnv | null = null;

export function getEnv(): MindCareEnv {
  if (cachedEnv) return cachedEnv;

  const adminEmailsRaw =
    process.env.MINDCARE_ADMIN_EMAILS ||
    'nguyentinh011009@gmail.com,tomizy09icloud@gmail.com,nguyenthixuandongvts@gmail.com,yte.thptvothisaubrvt@gmail.com,nguyentinh52009@gmail.com';

  const firebaseServiceAccountRaw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();

  cachedEnv = {
    port: Number(process.env.PORT) || 3100,
    firebaseServiceAccountRaw,
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    kekSecret: (process.env.MINDCARE_KEK || '').trim() || EPHEMERAL_KEK,
    pseudoSecret: (process.env.MINDCARE_PSEUDO_SECRET || '').trim() || EPHEMERAL_PSEUDO_SECRET,
    sessionSecret: (process.env.MINDCARE_SESSION_SECRET || '').trim() || EPHEMERAL_SESSION_SECRET,
    adminEmails: adminEmailsRaw
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
    appUrl: (process.env.MINDCARE_APP_URL || 'http://localhost:3100/mindcare').replace(/\/$/, ''),
    allowPreviewAuth:
      process.env.MINDCARE_ALLOW_PREVIEW_AUTH !== 'false' && !firebaseServiceAccountRaw,
    resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
    emailFrom: (process.env.MINDCARE_EMAIL_FROM || '').trim(),
    emailWebhookUrl: (process.env.MINDCARE_EMAIL_WEBHOOK_URL || '').trim(),
    emailWebhookSecret: (process.env.MINDCARE_EMAIL_WEBHOOK_SECRET || '').trim()
  };

  return cachedEnv;
}

export function resetEnvCacheForTest(): void {
  cachedEnv = null;
}
