import admin from 'firebase-admin';
import { getEnv } from './env.js';

let initialized = false;
let initError: string | null = null;

function ensureInitialized(): boolean {
  if (initialized) return admin.apps.length > 0;
  initialized = true;

  const { firebaseServiceAccountRaw } = getEnv();
  if (!firebaseServiceAccountRaw) {
    return false;
  }

  try {
    if (!admin.apps.length) {
      const parsed = JSON.parse(firebaseServiceAccountRaw) as admin.ServiceAccount;
      admin.initializeApp({
        credential: admin.credential.cert(parsed)
      });
    }
    return true;
  } catch (err) {
    initError = err instanceof Error ? err.message : 'Invalid FIREBASE_SERVICE_ACCOUNT JSON';
    return false;
  }
}

export function isFirebaseConfigured(): boolean {
  return ensureInitialized();
}

export function getFirebaseInitError(): string | null {
  return initError;
}

export function getFirestoreDb(): admin.firestore.Firestore | null {
  if (!ensureInitialized()) return null;
  return admin.firestore();
}

export function getFirebaseAuth(): admin.auth.Auth | null {
  if (!ensureInitialized()) return null;
  return admin.auth();
}
