import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const EPHEMERAL_KEK = crypto.randomBytes(32).toString('hex');
const EPHEMERAL_PSEUDO_SECRET = crypto.randomBytes(32).toString('hex');
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

const FALLBACK_ADMIN_EMAILS = [
  'nguyentinh011009@gmail.com',
  'tomizy09icloud@gmail.com',
  'nguyenthixuandongvts@gmail.com',
  'yte.thptvothisaubrvt@gmail.com',
  'nguyentinh52009@gmail.com'
];

function readRootAuthCheckEmails(): string[] {
  const candidates = [
    path.resolve(process.cwd(), 'assets/auth-check.js'),
    path.resolve(process.cwd(), '../assets/auth-check.js')
  ];
  for (const filePath of candidates) {
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const block = raw.match(/ALLOWED_ADMIN_EMAILS\s*=\s*\[([\s\S]*?)\]/);
      if (!block?.[1]) continue;
      const emails = Array.from(block[1].matchAll(/["']([^"']+@[^"']+)["']/g)).map((m) =>
        m[1].trim().toLowerCase()
      );
      if (emails.length > 0) return emails;
    } catch {
      // try next path
    }
  }
  return FALLBACK_ADMIN_EMAILS;
}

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
  cloudinaryCloudName: string;
  cloudinaryApiKey: string;
  cloudinaryApiSecret: string;
  vapidPublicKey: string;
  vapidPrivateKey: string;
  vapidSubject: string;
  rtcIceServersJson: string;
  turnUrls: string;
  turnUsername: string;
  turnCredential: string;
  meteredTurnDomain: string;
  meteredTurnApiKey: string;
}

let cachedEnv: MindCareEnv | null = null;

export function getEnv(): MindCareEnv {
  if (cachedEnv) return cachedEnv;

  const adminEmailsFromEnv = (process.env.MINDCARE_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const adminEmails =
    adminEmailsFromEnv.length > 0 ? adminEmailsFromEnv : readRootAuthCheckEmails();

  const firebaseServiceAccountRaw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();

  cachedEnv = {
    port: Number(process.env.PORT) || 3100,
    firebaseServiceAccountRaw,
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    kekSecret: (process.env.MINDCARE_KEK || '').trim() || EPHEMERAL_KEK,
    pseudoSecret: (process.env.MINDCARE_PSEUDO_SECRET || '').trim() || EPHEMERAL_PSEUDO_SECRET,
    sessionSecret: (process.env.MINDCARE_SESSION_SECRET || '').trim() || EPHEMERAL_SESSION_SECRET,
    adminEmails,
    appUrl: (process.env.MINDCARE_APP_URL || 'http://localhost:3100/mindcare').replace(/\/$/, ''),
    allowPreviewAuth:
      process.env.MINDCARE_ALLOW_PREVIEW_AUTH !== 'false' && !firebaseServiceAccountRaw,
    resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
    emailFrom: (process.env.MINDCARE_EMAIL_FROM || '').trim(),
    emailWebhookUrl: (process.env.MINDCARE_EMAIL_WEBHOOK_URL || '').trim(),
    emailWebhookSecret: (process.env.MINDCARE_EMAIL_WEBHOOK_SECRET || '').trim(),
    cloudinaryCloudName: (process.env.CLOUDINARY_CLOUD_NAME || 'uq7hr3wp').trim(),
    cloudinaryApiKey: (process.env.CLOUDINARY_API_KEY || '').trim(),
    cloudinaryApiSecret: (process.env.CLOUDINARY_API_SECRET || '').trim(),
    vapidPublicKey: (process.env.VAPID_PUBLIC_KEY || '').trim(),
    vapidPrivateKey: (process.env.VAPID_PRIVATE_KEY || '').trim(),
    vapidSubject: (
      process.env.VAPID_SUBJECT || 'mailto:yte.thptvothisaubrvt@gmail.com'
    ).trim(),
    rtcIceServersJson: (process.env.RTC_ICE_SERVERS_JSON || '').trim(),
    turnUrls: (process.env.TURN_URLS || '').trim(),
    turnUsername: (process.env.TURN_USERNAME || '').trim(),
    turnCredential: (process.env.TURN_CREDENTIAL || '').trim(),
    meteredTurnDomain: (process.env.METERED_TURN_DOMAIN || '').trim(),
    meteredTurnApiKey: (process.env.METERED_TURN_API_KEY || '').trim()
  };

  return cachedEnv;
}

export function resetEnvCacheForTest(): void {
  cachedEnv = null;
}
