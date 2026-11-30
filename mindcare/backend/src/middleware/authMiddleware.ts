import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '../../../shared/types.js';
import { getEnv } from '../config/env.js';
import { getFirebaseAuth } from '../config/firebaseAdmin.js';
import { computeStudentPseudoId, maskEmail } from '../crypto/sessionCrypto.js';
import { getDataStore } from '../storage/dataStore.js';

export interface AuthenticatedActor {
  mode: 'firebase' | 'preview';
  uid: string;
  role: UserRole;
  displayName: string;
  emailMasked: string;
  studentPseudoId?: string;
  specialistId?: string;
}

declare global {
  namespace Express {
    interface Request {
      actor?: AuthenticatedActor;
    }
  }
}

interface PreviewTokenPayload {
  uid: string;
  role: UserRole;
  displayName: string;
  email: string;
  studentDocId?: string;
  specialistId?: string;
  exp: number;
}

export function issuePreviewToken(payload: Omit<PreviewTokenPayload, 'exp'>): string {
  const fullPayload: PreviewTokenPayload = {
    ...payload,
    exp: Date.now() + 2 * 60 * 60 * 1000 // 2h short-lived token
  };
  const bodyB64 = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getEnv().sessionSecret)
    .update(bodyB64)
    .digest('base64url');
  return `mc_prev_${bodyB64}.${sig}`;
}

function verifyPreviewToken(token: string): PreviewTokenPayload | null {
  if (!token.startsWith('mc_prev_')) return null;
  const raw = token.slice('mc_prev_'.length);
  const [bodyB64, sig] = raw.split('.');
  if (!bodyB64 || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getEnv().sessionSecret)
    .update(bodyB64)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8')) as PreviewTokenPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '0');
  next();
}

const rateBucket = new Map<string, { count: number; resetAt: number }>();

export function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.actor?.uid || req.ip || 'anon'}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const existing = rateBucket.get(key);
    if (!existing || existing.resetAt <= now) {
      rateBucket.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (existing.count >= maxRequests) {
      return res.status(429).json({
        error: 'Bạn thao tác hơi nhanh. Vui lòng chờ một lát rồi thử lại.'
      });
    }
    existing.count += 1;
    return next();
  };
}

export async function verifyAuthBridge(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token) {
    return res.status(401).json({
      error: 'Chưa xác thực phiên đăng nhập YTS.',
      code: 'AUTH_REQUIRED'
    });
  }

  const env = getEnv();
  const store = getDataStore();
  const firebaseAuth = getFirebaseAuth();

  // 1. Preview short-lived signed token (only allowed when Firebase Admin is NOT configured)
  if (env.allowPreviewAuth && token.startsWith('mc_prev_')) {
    const decoded = verifyPreviewToken(token);
    if (!decoded) {
      return res.status(401).json({ error: 'Phiên preview không hợp lệ hoặc đã hết hạn.', code: 'INVALID_TOKEN' });
    }

    if (decoded.role === 'SPECIALIST') {
      const spec = decoded.specialistId
        ? await store.getSpecialistById(decoded.specialistId)
        : await store.getSpecialistByEmail(decoded.email);
      if (!spec || spec.status !== 'active') {
        return res.status(403).json({
          error: 'Tài khoản chuyên viên đã bị khóa hoặc vô hiệu hóa.',
          code: 'SPECIALIST_LOCKED'
        });
      }
      req.actor = {
        mode: 'preview',
        uid: decoded.uid,
        role: 'SPECIALIST',
        displayName: spec.fullName,
        emailMasked: maskEmail(spec.workEmail),
        specialistId: spec.id
      };
      return next();
    }

    if (decoded.role === 'ADMIN') {
      req.actor = {
        mode: 'preview',
        uid: decoded.uid,
        role: 'ADMIN',
        displayName: decoded.displayName,
        emailMasked: maskEmail(decoded.email)
      };
      return next();
    }

    const studentPseudoId = computeStudentPseudoId(
      decoded.studentDocId || decoded.uid,
      env.pseudoSecret
    );
    req.actor = {
      mode: 'preview',
      uid: decoded.uid,
      role: 'STUDENT',
      displayName: decoded.displayName,
      emailMasked: maskEmail(decoded.email),
      studentPseudoId
    };
    return next();
  }

  // 2. Production Firebase ID Token verification (checkRevoked = true)
  if (!firebaseAuth) {
    return res.status(503).json({
      error: 'Máy chủ chưa cấu hình FIREBASE_SERVICE_ACCOUNT để xác minh token Firebase.',
      code: 'FIREBASE_NOT_CONFIGURED'
    });
  }

  try {
    const decoded = await firebaseAuth.verifyIdToken(token, true);
    const email = (decoded.email || '').toLowerCase();
    if (!email) {
      return res.status(403).json({ error: 'Tài khoản thiếu thông tin email xác thực.' });
    }

    // Check ADMIN strictly on backend via env list or custom claim
    if (env.adminEmails.includes(email) || decoded.mcRole === 'ADMIN') {
      req.actor = {
        mode: 'firebase',
        uid: decoded.uid,
        role: 'ADMIN',
        displayName: decoded.name || 'Quản trị viên MindCare',
        emailMasked: maskEmail(email)
      };
      return next();
    }

    // Check SPECIALIST strictly on backend via mc_specialists
    const spec =
      (await store.getSpecialistByUid(decoded.uid)) ||
      (await store.getSpecialistByEmail(email));

    if (spec) {
      if (spec.status !== 'active') {
        return res.status(403).json({
          error: 'Tài khoản chuyên viên đã bị khóa hoặc vô hiệu hóa.',
          code: 'SPECIALIST_LOCKED'
        });
      }
      req.actor = {
        mode: 'firebase',
        uid: decoded.uid,
        role: 'SPECIALIST',
        displayName: spec.fullName,
        emailMasked: maskEmail(spec.workEmail),
        specialistId: spec.id
      };
      return next();
    }

    // Check STUDENT linkage in existing YTS yt_students collection (read-only)
    const linkedStudent = await store.findStudentByLinkedEmail(email);
    if (!linkedStudent) {
      return res.status(403).json({
        error: 'Tài khoản Google này chưa được liên kết với hồ sơ học sinh YTS.',
        code: 'STUDENT_NOT_LINKED'
      });
    }

    req.actor = {
      mode: 'firebase',
      uid: decoded.uid,
      role: 'STUDENT',
      displayName: decoded.name || 'Học sinh THPT Võ Thị Sáu',
      emailMasked: maskEmail(email),
      studentPseudoId: computeStudentPseudoId(linkedStudent.id, env.pseudoSecret)
    };
    return next();
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/id-token-revoked') {
      return res.status(401).json({
        error: 'Phiên đăng nhập đã bị thu hồi. Vui lòng đăng nhập lại.',
        code: 'TOKEN_REVOKED'
      });
    }
    return res.status(401).json({
      error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.',
      code: 'INVALID_TOKEN'
    });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.actor) {
      return res.status(401).json({ error: 'Yêu cầu đăng nhập.', code: 'AUTH_REQUIRED' });
    }
    if (!allowedRoles.includes(req.actor.role)) {
      return res.status(403).json({
        error: 'Bạn không có quyền thực hiện thao tác này.',
        code: 'FORBIDDEN_ROLE'
      });
    }
    return next();
  };
}

export async function requireValidStudentConsent(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (!req.actor || req.actor.role !== 'STUDENT') {
    return next();
  }
  const store = getDataStore();
  const currentVersion = await store.getCurrentConsentVersion();
  const consent = req.actor.studentPseudoId
    ? await store.getConsentByPseudoId(req.actor.studentPseudoId)
    : null;

  if (
    !consent ||
    consent.version !== currentVersion.version ||
    !consent.purposes.psychologicalDataProcessing
  ) {
    return res.status(403).json({
      error: 'Bạn cần đọc và xác nhận đồng ý điều khoản xử lý dữ liệu tâm lý trước khi sử dụng chức năng này.',
      code: 'CONSENT_REQUIRED'
    });
  }
  return next();
}
