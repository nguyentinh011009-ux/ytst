import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { getMindCareFirebaseAuth } from '../config/firebase';
import { resolveMindCareBasePath, resolveYtsRootPath } from '../config/runtime';
import {
  getPreviewToken,
  mindCareApi,
  setPreviewToken,
  type HealthStatus
} from '../services/api';
import type { AuthSessionResponse } from '@shared/types';

export type PreviewPersona =
  | 'student_fresh'
  | 'student_consented'
  | 'specialist_1'
  | 'specialist_2'
  | 'admin';

interface AuthContextValue {
  loading: boolean;
  apiReachable: boolean;
  health: HealthStatus | null;
  session: AuthSessionResponse | null;
  authError: string | null;
  refreshSession: () => Promise<void>;
  loginAsPreviewPersona: (persona: PreviewPersona) => Promise<AuthSessionResponse | null>;
  logoutMindCare: () => Promise<void>;
  redirectToYtsLogin: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [apiReachable, setApiReachable] = useState(true);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [session, setSession] = useState<AuthSessionResponse | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadSession = useCallback(async () => {
    setAuthError(null);
    let healthOk = false;
    try {
      const healthData = await mindCareApi.getHealth();
      healthOk = true;
      setHealth(healthData);
      setApiReachable(true);

      const auth = getMindCareFirebaseAuth();
      const hasFirebaseUser = Boolean(auth?.currentUser);
      const hasPreviewToken = Boolean(getPreviewToken());

      if (!hasFirebaseUser && !hasPreviewToken) {
        setSession(null);
        return;
      }

      const sessionData = await mindCareApi.getSession();
      setSession(sessionData);
    } catch (err) {
      setSession(null);
      if (getPreviewToken()) {
        setPreviewToken(null);
      }
      if (!healthOk) {
        setHealth(null);
        setApiReachable(false);
      }
      setAuthError(err instanceof Error ? err.message : 'Không thể xác thực phiên truy cập.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const auth = getMindCareFirebaseAuth();
    let unsub: (() => void) | undefined;

    if (auth) {
      unsub = onAuthStateChanged(auth, () => {
        void loadSession();
      });
    } else {
      void loadSession();
    }

    return () => {
      if (unsub) unsub();
    };
  }, [loadSession]);

  const loginAsPreviewPersona = useCallback(
    async (persona: PreviewPersona): Promise<AuthSessionResponse | null> => {
      setLoading(true);
      setAuthError(null);
      try {
        const { token } = await mindCareApi.previewLogin(persona);
        setPreviewToken(token);
        const sessionData = await mindCareApi.getSession();
        setSession(sessionData);
        setApiReachable(true);
        return sessionData;
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Không thể đăng nhập thử nghiệm.');
        return null;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const logoutMindCare = useCallback(async () => {
    setPreviewToken(null);
    const auth = getMindCareFirebaseAuth();
    if (auth?.currentUser) {
      try {
        await signOut(auth);
      } catch {
        // ignore
      }
    }
    setSession(null);
    setAuthError(null);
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
        apiReachable,
        health,
        session,
        authError,
        refreshSession: loadSession,
        loginAsPreviewPersona,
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
