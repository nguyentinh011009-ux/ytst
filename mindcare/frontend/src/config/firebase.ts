import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  type Auth,
  type UserCredential
} from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';

declare global {
  interface Window {
    __YTS_FIREBASE_CONFIG__?: {
      apiKey: string;
      authDomain: string;
      projectId: string;
      storageBucket: string;
      messagingSenderId: string;
      appId: string;
      measurementId?: string;
    };
    __YTS_ALLOWED_ADMIN_EMAILS__?: string[];
  }
}

export function getYtsFirebaseConfig() {
  if (typeof window !== 'undefined' && window.__YTS_FIREBASE_CONFIG__?.projectId) {
    return window.__YTS_FIREBASE_CONFIG__;
  }
  return __YTS_FIREBASE_CONFIG__;
}

export function getAllowedAdminEmails(): string[] {
  if (typeof window !== 'undefined' && Array.isArray(window.__YTS_ALLOWED_ADMIN_EMAILS__)) {
    return window.__YTS_ALLOWED_ADMIN_EMAILS__.map((e) => e.trim().toLowerCase()).filter(Boolean);
  }
  return __YTS_ALLOWED_ADMIN_EMAILS__.map((e) => e.trim().toLowerCase()).filter(Boolean);
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

export function getMindCareFirebaseApp(): FirebaseApp | null {
  try {
    if (cachedApp) return cachedApp;
    const apps = getApps();
    cachedApp = apps.length > 0 ? apps[0] : initializeApp(getYtsFirebaseConfig());
    return cachedApp;
  } catch {
    return null;
  }
}

export function getMindCareFirebaseAuth(): Auth | null {
  try {
    if (cachedAuth) return cachedAuth;
    const app = getMindCareFirebaseApp();
    if (!app) return null;
    cachedAuth = getAuth(app);
    return cachedAuth;
  } catch {
    return null;
  }
}

export function getMindCareFirestore(): Firestore | null {
  try {
    if (cachedDb) return cachedDb;
    const app = getMindCareFirebaseApp();
    if (!app) return null;
    cachedDb = getFirestore(app);
    return cachedDb;
  } catch {
    return null;
  }
}

export function mapFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Bạn đã đóng cửa sổ đăng nhập Google trước khi hoàn tất.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Trình duyệt đã chặn cửa sổ đăng nhập Google. Vui lòng cho phép popup và thử lại.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Email hoặc mật khẩu chưa chính xác.';
  }
  if (code === 'auth/invalid-email') {
    return 'Định dạng email không hợp lệ.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Bạn đã thử đăng nhập quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.';
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'Không thể xác thực tài khoản lúc này.';
}

export async function signInWithGooglePopup(): Promise<UserCredential> {
  const auth = getMindCareFirebaseAuth();
  if (!auth) {
    throw new Error('Không khởi tạo được Firebase Authentication từ cấu hình YTS.');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, provider);
}

export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<UserCredential> {
  const auth = getMindCareFirebaseAuth();
  if (!auth) {
    throw new Error('Không khởi tạo được Firebase Authentication từ cấu hình YTS.');
  }
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function sendMindCarePasswordReset(email: string): Promise<void> {
  const auth = getMindCareFirebaseAuth();
  if (!auth) {
    throw new Error('Không khởi tạo được Firebase Authentication.');
  }
  await sendPasswordResetEmail(auth, email.trim());
}
