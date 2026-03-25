import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import api from '../utils/api';

interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  parishId: string;
  parishName?: string;
}

interface AuthParish {
  id: string;
  name: string;
  diocese?: string;
  domain?: string;
  city?: string;
  state?: string;
}

interface AuthContextType {
  user: AuthUser | null;
  parish: AuthParish | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => void;
  isAuthenticated: boolean;
}

interface RegisterData {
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

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [parish, setParish] = useState<AuthParish | null>(null);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('srms_token'));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (token) {
      api.setAuthToken(token);
      api.getMe()
        .then((data: any) => {
          setUser(data.user);
          setParish(data.parish);
        })
        .catch(() => {
          // Token invalid/expired
          localStorage.removeItem('srms_token');
          setToken(null);
          api.setAuthToken(null);
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const login = async (email: string, password: string) => {
    const data: any = await api.login(email, password);
    localStorage.setItem('srms_token', data.token);
    api.setAuthToken(data.token);
    setToken(data.token);
    setUser(data.user);
    setParish(data.parish);
  };

  const register = async (data: RegisterData) => {
    const result: any = await api.register(data);
    localStorage.setItem('srms_token', result.token);
    api.setAuthToken(result.token);
    setToken(result.token);
    setUser(result.user);
    setParish(result.parish);
  };

  const logout = () => {
    localStorage.removeItem('srms_token');
    api.setAuthToken(null);
    setToken(null);
    setUser(null);
    setParish(null);
  };

  return (
    <AuthContext.Provider value={{
      user,
      parish,
      token,
      loading,
      login,
      register,
      logout,
      isAuthenticated: !!user,
    }}>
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
