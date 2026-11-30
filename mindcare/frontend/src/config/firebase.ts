import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';

// Read-only mirror of existing YTS Firebase project config (/assets/config.js)
// so student login from YTS on the same origin is recognized by MindCare.
const ytsFirebaseConfig = {
  apiKey: 'AIzaSyBrrzgFyy4lNSg-LRKUmS2zlXrvFhRlk7E',
  authDomain: 'fuprjaiq.firebaseapp.com',
  projectId: 'fuprjaiq',
  storageBucket: 'fuprjaiq.firebasestorage.app',
  messagingSenderId: '697852673076',
  appId: '1:697852673076:web:be65900b79a79e5e231e61'
};

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;

export function getMindCareFirebaseAuth(): Auth | null {
  try {
    if (cachedAuth) return cachedAuth;
    const apps = getApps();
    cachedApp = apps.length > 0 ? apps[0] : initializeApp(ytsFirebaseConfig);
    cachedAuth = getAuth(cachedApp);
    return cachedAuth;
  } catch {
    return null;
  }
}
