import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import api from '../services/api';

export interface UserPermission {
  resource: string;
  action: string;
  targetId?: string | null;
}

export interface UserRole {
  id: string;
  name: string;
  displayName: string;
  color: string;
  icon?: string | null;
  priority: number;
  permissions?: UserPermission[];
}

export interface User {
  id: string;
  username: string;
  email?: string;
  roleId?: string | null;
  role?: UserRole | null;
  avatar?: string | null;
  createdAt?: string;
}

interface AuthContextType {
  isAuthenticated: boolean;
  user: User | null;
  login: (usernameOrEmail: string, password: string, rememberMe?: boolean) => Promise<boolean>;
  logout: (options?: LogoutOptions) => Promise<void>;
  loading: boolean;
  checkAuth: () => Promise<void>;
}

interface LogoutOptions {
  redirect?: boolean
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    checkAuth();
  }, []);

  const checkAuth = async () => {
    try {
      const response = await api.get('/api/auth/check');
      if (response.data.authenticated && response.data.user) {
        setIsAuthenticated(true);
        setUser(response.data.user);
      } else {
        setIsAuthenticated(false);
        setUser(null);
      }
    } catch (error) {
      setIsAuthenticated(false);
      setUser(null);
      // Ne pas logger les erreurs 401 (non authentifié) car c'est normal
      if ((error as any)?.response?.status !== 401) {
        console.error('Erreur checkAuth:', error);
      }
    } finally {
      setLoading(false);
    }
  };

  const login = async (usernameOrEmail: string, password: string, rememberMe: boolean = false): Promise<boolean> => {
    try {
      const response = await api.post(
        '/api/auth/login',
        { usernameOrEmail, password, rememberMe });
      if (response.data.success && response.data.user) {
        setIsAuthenticated(true);
        setUser(response.data.user);
        return true;
      }
      return false;
    } catch (error: any) {
      // Propager l'erreur pour que le composant puisse afficher le message approprié
      throw error;
    }
  };

  const logout = async (options?: LogoutOptions) => {
    const shouldRedirect = options?.redirect !== false;
    try {
      await api.post('/api/auth/logout', {});
    } catch (error) {
      console.error('Erreur déconnexion:', error);
    } finally {
      setIsAuthenticated(false);
      setUser(null);
      if (shouldRedirect) {
        window.location.href = '/login';
      }
    }
  };

  return (
    <AuthContext.Provider value={{ isAuthenticated, user, login, logout, loading, checkAuth }}>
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
