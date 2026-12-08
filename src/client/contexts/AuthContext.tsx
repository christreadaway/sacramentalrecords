// Who is signed in, and keeping that safe on a shared parish office computer.
//
// - The sign-in token lives in localStorage under srms_token.
// - Any request that comes back 401 (expired, revoked, account turned off) ends the session
//   and sends the user to /login with a visible message.
// - At startup only a 401 from /auth/me signs the user out. A network error shows a
//   "could not reach the server" screen with Try again, so a hiccup never logs anyone out.
// - After 30 minutes with no mouse, keyboard or touch activity the session ends. Activity is
//   shared between browser tabs through localStorage, so working in one tab keeps the others alive.
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import api, { ApiError } from '../utils/api';
import { clientLog } from '../utils/logger';
import type { AuthParish, AuthUser } from '../types';

export type { AuthParish, AuthUser } from '../types';

const TOKEN_KEY = 'srms_token';
const ACTIVITY_KEY = 'srms_last_activity';
export const IDLE_LIMIT_MS = 30 * 60 * 1000;
const IDLE_WARNING_MS = 2 * 60 * 1000;
const CHECK_EVERY_MS = 15 * 1000;
const ACTIVITY_WRITE_EVERY_MS = 10 * 1000;

export const SESSION_ENDED_MESSAGE = 'Your session ended. Please sign in again.';
const IDLE_MESSAGE = 'Your session ended. Please sign in again. (For privacy, the app signs out after 30 minutes without use.)';
const INACTIVE_MESSAGE = 'Your account is no longer active. Please ask your parish administrator for help.';

export interface RegisterData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  parishName?: string;
  diocese?: string;
  address?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  phone?: string;
  invitationToken?: string;
}

interface AuthContextType {
  user: AuthUser | null;
  parish: AuthParish | null;
  token: string | null;
  /** True while the saved session is being checked at startup */
  loading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  /** Set when the server could not be reached at startup; the app shows a retry screen */
  connectionError: string | null;
  retryConnection: () => void;
  /** Shown on the sign-in page after a session ended on its own */
  sessionMessage: string | null;
  clearSessionMessage: () => void;
  /** Seconds left before the idle sign-out, while the warning is showing; otherwise null */
  idleSecondsLeft: number | null;
  login: (email: string, password: string) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  resetPassword: (token: string, newPassword: string) => Promise<void>;
  /** Manual sign out (no message) */
  logout: () => void;
  /** Reload the parish name and details after they were edited in Parish Settings */
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function readStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function lastActivity(): number {
  try {
    return Number(localStorage.getItem(ACTIVITY_KEY)) || 0;
  } catch {
    return 0;
  }
}

function markActivity(now = Date.now()) {
  try {
    localStorage.setItem(ACTIVITY_KEY, String(now));
  } catch {
    // storage unavailable: the in-memory timer still works for this tab
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [parish, setParish] = useState<AuthParish | null>(null);
  const [token, setToken] = useState<string | null>(() => readStoredToken());
  const [loading, setLoading] = useState<boolean>(() => !!readStoredToken());
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);
  const [idleSecondsLeft, setIdleSecondsLeft] = useState<number | null>(null);
  const [checkAttempt, setCheckAttempt] = useState(0);

  const signedInRef = useRef(false);
  const locationRef = useRef(location);
  locationRef.current = location;
  const localActivityRef = useRef(Date.now());

  const clearLocalSession = useCallback(() => {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      // ignore
    }
    api.setAuthToken(null);
    signedInRef.current = false;
    setToken(null);
    setUser(null);
    setParish(null);
    setIdleSecondsLeft(null);
  }, []);

  /** End the session because of expiry, idling or a revoked account, and say so on the sign-in page. */
  const endSession = useCallback(
    (message: string, reason: string) => {
      const wasSignedIn = signedInRef.current;
      clearLocalSession();
      setLoading(false);
      setConnectionError(null);
      setSessionMessage(message);
      if (wasSignedIn) clientLog.info('Session ended', { context: { reason } });
      const here = locationRef.current;
      if (here.pathname !== '/login' && here.pathname !== '/register' && here.pathname !== '/reset-password') {
        navigate('/login', { replace: true, state: { from: here.pathname + here.search } });
      }
    },
    [clearLocalSession, navigate]
  );

  // Any 401 from any request while signed in ends the session
  useEffect(() => {
    api.setUnauthorizedHandler((message: string) => {
      if (!signedInRef.current && !readStoredToken()) return;
      const inactive = /inactive|no longer exists/i.test(message);
      endSession(inactive ? INACTIVE_MESSAGE : SESSION_ENDED_MESSAGE, inactive ? 'account inactive' : 'unauthorized');
    });
    return () => api.setUnauthorizedHandler(null);
  }, [endSession]);

  // Check the saved session at startup (and again when the user presses Try again)
  useEffect(() => {
    const saved = readStoredToken();
    if (!saved) {
      setLoading(false);
      return;
    }
    // Left signed in and walked away (browser closed, computer asleep): do not resume
    const last = lastActivity();
    if (last && Date.now() - last > IDLE_LIMIT_MS) {
      endSession(IDLE_MESSAGE, 'idle at startup');
      return;
    }
    let cancelled = false;
    api.setAuthToken(saved);
    setLoading(true);
    setConnectionError(null);
    api
      .getMe()
      .then((data: { user: AuthUser; parish: AuthParish | null }) => {
        if (cancelled) return;
        signedInRef.current = true;
        setUser(data.user);
        setParish(data.parish);
        setToken(saved);
        markActivity();
        localActivityRef.current = Date.now();
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          const inactive = /inactive|no longer exists/i.test(err.message);
          endSession(inactive ? INACTIVE_MESSAGE : SESSION_ENDED_MESSAGE, 'token rejected at startup');
          return;
        }
        // Network trouble or a server error: keep the token and offer a retry
        clientLog.warn('Could not check the saved session', {
          status: err instanceof ApiError ? err.status : undefined,
          requestId: err instanceof ApiError ? err.requestId : undefined,
        });
        setConnectionError(
          err instanceof ApiError && err.status >= 500 && err.status !== 502 && err.status !== 504
            ? `The server had a problem starting your session. ${err.message}`
            : 'We could not reach the Sacramental Records server. Check that the computer running it is turned on and connected, then try again.'
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // endSession is stable enough; re-run only on retry
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkAttempt]);

  // Idle sign-out: record activity, check every 15 seconds
  const isAuthenticated = !!user;
  useEffect(() => {
    if (!isAuthenticated) return;
    let lastWrite = 0;
    let lastX = -1;
    let lastY = -1;
    const onActivity = (e: Event) => {
      // Browsers send "mousemove" when the page changes under a resting pointer; only real movement counts
      if (e.type === 'mousemove') {
        const { clientX, clientY } = e as MouseEvent;
        if (clientX === lastX && clientY === lastY) return;
        lastX = clientX;
        lastY = clientY;
      }
      const now = Date.now();
      localActivityRef.current = now;
      if (now - lastWrite > ACTIVITY_WRITE_EVERY_MS) {
        lastWrite = now;
        markActivity(now);
      }
      setIdleSecondsLeft((current) => (current === null ? current : null));
    };
    const check = () => {
      const latest = Math.max(localActivityRef.current, lastActivity());
      const idleFor = Date.now() - latest;
      if (idleFor >= IDLE_LIMIT_MS) {
        endSession(IDLE_MESSAGE, 'idle');
      } else if (idleFor >= IDLE_LIMIT_MS - IDLE_WARNING_MS) {
        setIdleSecondsLeft(Math.max(0, Math.round((IDLE_LIMIT_MS - idleFor) / 1000)));
      } else {
        setIdleSecondsLeft((current) => (current === null ? current : null));
      }
    };
    // No 'scroll': the app scrolls by itself sometimes. Wheel, keys, touch and clicks cover a person scrolling.
    const events: (keyof WindowEventMap)[] = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'wheel'];
    events.forEach((name) => window.addEventListener(name, onActivity, { passive: true, capture: true }));
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      events.forEach((name) => window.removeEventListener(name, onActivity, { capture: true }));
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isAuthenticated, endSession]);

  // Signing out (or in) in another tab applies here too
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== TOKEN_KEY) return;
      if (!e.newValue && signedInRef.current) {
        endSession(SESSION_ENDED_MESSAGE, 'signed out in another tab');
      } else if (e.newValue && e.newValue !== e.oldValue) {
        // Someone signed in (maybe as another person) in another tab: start fresh
        window.location.reload();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [endSession]);

  const startSession = (data: { token: string; user: AuthUser; parish: AuthParish | null }) => {
    try {
      localStorage.setItem(TOKEN_KEY, data.token);
    } catch {
      // private mode: the session lasts until the tab closes
    }
    markActivity();
    localActivityRef.current = Date.now();
    api.setAuthToken(data.token);
    signedInRef.current = true;
    setToken(data.token);
    setUser(data.user);
    setParish(data.parish);
    setSessionMessage(null);
    setConnectionError(null);
  };

  const login = async (email: string, password: string) => {
    const data = await api.login(email, password);
    startSession(data);
  };

  const register = async (data: RegisterData) => {
    const result = await api.register(data);
    startSession(result);
  };

  const resetPassword = async (token: string, newPassword: string) => {
    const result = await api.resetPassword(token, newPassword);
    startSession(result);
  };

  const logout = useCallback(() => {
    clearLocalSession();
    setSessionMessage(null);
    setConnectionError(null);
    setLoading(false);
    navigate('/login', { replace: true });
  }, [clearLocalSession, navigate]);

  const refreshSession = useCallback(async () => {
    const data = await api.getMe();
    setUser(data.user);
    setParish(data.parish);
  }, []);

  const retryConnection = useCallback(() => setCheckAttempt((n) => n + 1), []);
  const clearSessionMessage = useCallback(() => setSessionMessage(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        parish,
        token,
        loading,
        isAuthenticated,
        isAdmin: user?.role === 'admin',
        connectionError,
        retryConnection,
        sessionMessage,
        clearSessionMessage,
        idleSecondsLeft,
        login,
        register,
        resetPassword,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
