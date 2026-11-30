import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  getMindCareFirebaseAuth,
  mapFirebaseAuthError,
  sendMindCarePasswordReset,
  signInWithEmailPassword,
  signInWithGooglePopup
} from '../config/firebase';
import { resolveMindCareBasePath, resolveYtsRootPath } from '../config/runtime';
import {
  inferCurrentPortalFromLocation,
  mindCareApi,
  type HealthStatus
} from '../services/api';
import type { PortalKind } from '../services/firestoreDirect';
import type { AuthSessionResponse } from '@shared/types';

interface AuthContextValue {
  loading: boolean;
  health: HealthStatus | null;
  session: AuthSessionResponse | null;
  authError: string | null;
  authErrorCode: string | null;
  firebaseUserEmail: string | null;
  activePortal: PortalKind;
  setActivePortal: (portal: PortalKind) => void;
  refreshSession: (portal?: PortalKind) => Promise<void>;
  loginWithGoogle: (portal?: PortalKind) => Promise<void>;
  loginWithEmailPassword: (email: string, password: string, portal?: PortalKind) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  logoutMindCare: () => Promise<void>;
  redirectToYtsLogin: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [session, setSession] = useState<AuthSessionResponse | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [firebaseUserEmail, setFirebaseUserEmail] = useState<string | null>(null);
  const [activePortal, setActivePortalState] = useState<PortalKind>(() =>
    inferCurrentPortalFromLocation()
  );
  const portalRef = useRef<PortalKind>(activePortal);

  const loadSession = useCallback(async (explicitPortal?: PortalKind) => {
    const portal = explicitPortal || portalRef.current || inferCurrentPortalFromLocation();
    setAuthError(null);
    setAuthErrorCode(null);

    try {
      const healthData = await mindCareApi.getHealth();
      setHealth(healthData);

      const auth = getMindCareFirebaseAuth();
      const user = auth?.currentUser || null;
      setFirebaseUserEmail(user?.email || null);

      if (!user) {
        setSession(null);
        return;
      }

      const sessionData = await mindCareApi.getSession(portal);
      setSession(sessionData);
    } catch (err) {
      setSession(null);
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : null;
      setAuthErrorCode(code || null);
      setAuthError(err instanceof Error ? err.message : 'Không thể xác thực phiên truy cập.');
    } finally {
      setLoading(false);
    }
  }, []);

  const setActivePortal = useCallback(
    (portal: PortalKind) => {
      if (portalRef.current === portal) return;
      portalRef.current = portal;
      setActivePortalState(portal);
      setLoading(true);
      void loadSession(portal);
    },
    [loadSession]
  );

  useEffect(() => {
    const auth = getMindCareFirebaseAuth();
    let unsub: (() => void) | undefined;

    if (auth) {
      unsub = onAuthStateChanged(auth, (user) => {
        setFirebaseUserEmail(user?.email || null);
        void loadSession(portalRef.current);
      });
    } else {
      void loadSession(portalRef.current);
    }

    return () => {
      if (unsub) unsub();
    };
  }, [loadSession]);

  const loginWithGoogle = useCallback(
    async (portal?: PortalKind) => {
      const targetPortal = portal || portalRef.current;
      portalRef.current = targetPortal;
      setActivePortalState(targetPortal);
      setLoading(true);
      setAuthError(null);
      setAuthErrorCode(null);
      try {
        await signInWithGooglePopup();
        await loadSession(targetPortal);
      } catch (err) {
        setSession(null);
        setAuthError(mapFirebaseAuthError(err));
        setLoading(false);
      }
    },
    [loadSession]
  );

  const loginWithEmailPassword = useCallback(
    async (email: string, password: string, portal?: PortalKind) => {
      const targetPortal = portal || portalRef.current;
      portalRef.current = targetPortal;
      setActivePortalState(targetPortal);
      setLoading(true);
      setAuthError(null);
      setAuthErrorCode(null);
      try {
        await signInWithEmailPassword(email, password);
        await loadSession(targetPortal);
      } catch (err) {
        setSession(null);
        setAuthError(mapFirebaseAuthError(err));
        setLoading(false);
      }
    },
    [loadSession]
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    await sendMindCarePasswordReset(email);
  }, []);

  const logoutMindCare = useCallback(async () => {
    const auth = getMindCareFirebaseAuth();
    if (auth?.currentUser) {
      try {
        await signOut(auth);
      } catch {
        // ignore
      }
    }
    setFirebaseUserEmail(null);
    setSession(null);
    setAuthError(null);
    setAuthErrorCode(null);
  }, []);

  const redirectToYtsLogin = useCallback(() => {
    const ytsRoot = resolveYtsRootPath();
    const mcBase = `${resolveMindCareBasePath()}/`;
    const target = `${ytsRoot}login.html?redirect=${encodeURIComponent(mcBase)}`;
    window.location.assign(target);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        loading,
        health,
        session,
        authError,
        authErrorCode,
        firebaseUserEmail,
        activePortal,
        setActivePortal,
        refreshSession: loadSession,
        loginWithGoogle,
        loginWithEmailPassword,
        sendPasswordReset,
        logoutMindCare,
        redirectToYtsLogin
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
