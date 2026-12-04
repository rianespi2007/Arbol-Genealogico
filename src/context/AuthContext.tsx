import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api, setAccessToken } from '../lib/api';
import type {
  AuthPolicyInfo,
  FamilySettings,
  HealthStatus,
  UserProfile,
} from '../types/genealogy';

interface AuthContextValue {
  loading: boolean;
  health: HealthStatus | null;
  authPolicy: AuthPolicyInfo | null;
  user: { id: string; email: string } | null;
  profile: UserProfile | null;
  settings: FamilySettings | null;
  idleWarningSecondsLeft: number | null;
  idleLogoutNotice: string | null;
  clearIdleLogoutNotice: () => void;
  extendSession: () => void;
  refreshHealth: () => Promise<HealthStatus>;
  refreshAuthPolicy: () => Promise<AuthPolicyInfo>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: (reason?: 'manual' | 'idle') => Promise<void>;
  reloadMe: () => Promise<void>;
  updateAdminAccount: (payload: {
    full_name: string;
    email: string;
    current_password: string;
    new_password?: string;
    confirm_password?: string;
  }) => Promise<{ changedFields: string[] }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [authPolicy, setAuthPolicy] = useState<AuthPolicyInfo | null>(null);
  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<FamilySettings | null>(null);
  const [idleWarningSecondsLeft, setIdleWarningSecondsLeft] = useState<number | null>(null);
  const [idleLogoutNotice, setIdleLogoutNotice] = useState<string | null>(null);

  const lastActivityRef = useRef<number>(Date.now());
  const warningActiveRef = useRef<boolean>(false);

  const refreshAuthPolicy = useCallback(async () => {
    const policy = await api.getAuthPolicy();
    setAuthPolicy(policy);
    return policy;
  }, []);

  const refreshHealth = useCallback(async () => {
    const [status, policy] = await Promise.all([
      api.getHealth(),
      api.getAuthPolicy().catch(() => null),
    ]);
    setHealth(status);
    if (policy) setAuthPolicy(policy);
    return status;
  }, []);

  const reloadMe = useCallback(async () => {
    const me = await api.getMe();
    setUser(me.user);
    setProfile(me.profile);
    setSettings(me.settings);
    refreshAuthPolicy().catch(() => {});
  }, [refreshAuthPolicy]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [status, policy] = await Promise.all([
          api.getHealth(),
          api.getAuthPolicy().catch(() => null),
        ]);
        if (!active) return;
        setHealth(status);
        if (policy) setAuthPolicy(policy);

        if (status.configured && status.schemaReady) {
          try {
            const session = await api.getSession();
            if (!active) return;
            if (session.authenticated && session.accessToken && session.user && session.profile) {
              setAccessToken(session.accessToken);
              setUser(session.user);
              setProfile(session.profile);
              lastActivityRef.current = Date.now();
              const me = await api.getMe();
              if (active) setSettings(me.settings);
            }
          } catch {
            // No active cookie session yet
          }
        }
      } catch (err) {
        console.error('Error inicializando estado:', err);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const data = await api.login(email, password);
      setAccessToken(data.accessToken);
      setUser(data.user);
      setProfile(data.profile);
      setIdleLogoutNotice(null);
      lastActivityRef.current = Date.now();
      warningActiveRef.current = false;
      setIdleWarningSecondsLeft(null);
      const me = await api.getMe();
      setSettings(me.settings);
      refreshAuthPolicy().catch(() => {});
    },
    [refreshAuthPolicy]
  );

  const signOut = useCallback(async (reason: 'manual' | 'idle' = 'manual') => {
    try {
      await api.logout(reason);
    } catch {
      // ignore logout error
    } finally {
      setAccessToken(null);
      setUser(null);
      setProfile(null);
      setSettings(null);
      warningActiveRef.current = false;
      setIdleWarningSecondsLeft(null);
      if (reason === 'idle') {
        setIdleLogoutNotice(
          'Tu sesión se cerró automáticamente por inactividad para proteger la privacidad del archivo familiar.'
        );
      }
    }
  }, []);

  const extendSession = useCallback(() => {
    lastActivityRef.current = Date.now();
    warningActiveRef.current = false;
    setIdleWarningSecondsLeft(null);
  }, []);

  const updateAdminAccount = useCallback(
    async (payload: {
      full_name: string;
      email: string;
      current_password: string;
      new_password?: string;
      confirm_password?: string;
    }) => {
      const res = await api.updateAdminAccount(payload);
      setAccessToken(res.accessToken);
      setUser(res.user);
      setProfile(res.profile);
      refreshAuthPolicy().catch(() => {});
      return { changedFields: res.changedFields };
    },
    [refreshAuthPolicy]
  );

  // Automatic idle session timeout monitor
  useEffect(() => {
    if (!user) {
      warningActiveRef.current = false;
      setIdleWarningSecondsLeft(null);
      return;
    }

    const idleMinutes = Math.min(
      480,
      Math.max(5, settings?.session_idle_minutes || authPolicy?.sessionIdleMinutes || 30)
    );
    const totalTimeoutMs = idleMinutes * 60 * 1000;
    const warningThresholdMs = Math.max(60 * 1000, totalTimeoutMs - 60 * 1000);

    const recordActivity = () => {
      if (!warningActiveRef.current) {
        lastActivityRef.current = Date.now();
      }
    };

    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    for (const evt of events) {
      window.addEventListener(evt, recordActivity, { passive: true });
    }

    const interval = window.setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      if (elapsed >= totalTimeoutMs) {
        window.clearInterval(interval);
        signOut('idle');
        return;
      }

      if (elapsed >= warningThresholdMs) {
        warningActiveRef.current = true;
        const secondsLeft = Math.max(1, Math.ceil((totalTimeoutMs - elapsed) / 1000));
        setIdleWarningSecondsLeft(secondsLeft);
      } else if (warningActiveRef.current) {
        warningActiveRef.current = false;
        setIdleWarningSecondsLeft(null);
      }
    }, 1000);

    return () => {
      for (const evt of events) {
        window.removeEventListener(evt, recordActivity);
      }
      window.clearInterval(interval);
    };
  }, [user, settings?.session_idle_minutes, authPolicy?.sessionIdleMinutes, signOut]);

  return (
    <AuthContext.Provider
      value={{
        loading,
        health,
        authPolicy,
        user,
        profile,
        settings,
        idleWarningSecondsLeft,
        idleLogoutNotice,
        clearIdleLogoutNotice: () => setIdleLogoutNotice(null),
        extendSession,
        refreshHealth,
        refreshAuthPolicy,
        signIn,
        signOut,
        reloadMe,
        updateAdminAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
