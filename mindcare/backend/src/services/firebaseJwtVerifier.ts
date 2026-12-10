import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getFirebaseAuth } from '../config/firebaseAdmin.js';

export interface VerifiedFirebaseCaller {
  uid: string;
  email: string;
  name?: string;
  token: string;
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> | null = null;
let certsExpireAt = 0;

export function resolveYtsFirebaseProjectId(): string {
  const fromEnv = (process.env.FIREBASE_PROJECT_ID || '').trim();
  if (fromEnv) return fromEnv;

  const candidates = [
    path.resolve(process.cwd(), 'assets/config.js'),
    path.resolve(process.cwd(), '../assets/config.js')
  ];
  for (const filePath of candidates) {
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const match = raw.match(/projectId\s*:\s*["']([^"']+)["']/);
      if (match?.[1]) return match[1].trim();
    } catch {
      // try next path
    }
  }
  return 'fuprjaiq';
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && now < certsExpireAt) {
    return cachedCerts;
  }

  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error('Không thể tải chứng chỉ công khai Firebase Auth.');
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;
  cachedCerts = (await res.json()) as Record<string, string>;
  certsExpireAt = now + ttlSec * 1000;
  return cachedCerts;
}

export function decodeJwtParts(token: string): {
  header: { alg?: string; kid?: string };
  payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    uid?: string;
    email?: string;
    name?: string;
    exp?: number;
    iat?: number;
  };
  signingInput: string;
  signature: Buffer;
} | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    const signature = Buffer.from(parts[2], 'base64url');
    return {
      header,
      payload,
      signingInput: `${parts[0]}.${parts[1]}`,
      signature
    };
  } catch {
    return null;
  }
}

export async function verifyFirebaseCallerToken(
  token: string
): Promise<VerifiedFirebaseCaller | null> {
  if (!token) return null;

  const firebaseAuth = getFirebaseAuth();
  if (firebaseAuth) {
    try {
      const decoded = await firebaseAuth.verifyIdToken(token, true);
      return {
        uid: decoded.uid,
        email: (decoded.email || '').trim().toLowerCase(),
        name: decoded.name || undefined,
        token
      };
    } catch {
      return null;
    }
  }

  const parsed = decodeJwtParts(token);
  if (!parsed) return null;

  const { header, payload, signingInput, signature } = parsed;
  if (header.alg !== 'RS256' || !header.kid) return null;

  const projectId = resolveYtsFirebaseProjectId();
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    payload.aud !== projectId ||
    payload.iss !== `https://securetoken.google.com/${projectId}` ||
    !payload.sub ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec - 30
  ) {
    return null;
  }

  try {
    const certs = await fetchGooglePublicCerts();
    let pem = certs[header.kid];
    if (!pem) {
      certsExpireAt = 0;
      const refreshed = await fetchGooglePublicCerts();
      pem = refreshed[header.kid];
    }
    if (!pem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(signingInput);
    verifier.end();
    if (!verifier.verify(pem, signature)) {
      return null;
    }

    return {
      uid: payload.sub,
      email: (payload.email || '').trim().toLowerCase(),
      name: payload.name || undefined,
      token
    };
  } catch {
    return null;
  }
}
