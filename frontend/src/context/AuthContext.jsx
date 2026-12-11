import { useCallback, useEffect, useState } from 'react';
import api, { TOKEN_STORAGE_KEY, USER_STORAGE_KEY } from '../api/axios';
import { AuthContext } from './authContextValue';

const readStoredUser = () => {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [user, setUser] = useState(() => readStoredUser());
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem(TOKEN_STORAGE_KEY)));

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    setToken(null);
    setUser(null);
  }, []);

  // Validate stored JWT on initial load
  useEffect(() => {
    let active = true;

    const hydrateSession = async () => {
      if (!token) {
        if (active) setLoading(false);
        return;
      }

      try {
        const res = await api.get('/auth/me');
        if (active && res.data?.success && res.data?.data?.user) {
          const freshUser = res.data.data.user;
          setUser(freshUser);
          localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(freshUser));
        }
      } catch {
        if (active) {
          clearSession();
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    hydrateSession();
    return () => {
      active = false;
    };
  }, [token, clearSession]);

  const login = useCallback(async (username, password, role) => {
    const res = await api.post('/auth/login', { username, password, role });
    const { token: nextToken, user: nextUser } = res.data.data;

    localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);

    return nextUser;
  }, []);

  const logout = useCallback(() => {
    clearSession();
  }, [clearSession]);

  const value = {
    token,
    user,
    loading,
    isAuthenticated: Boolean(token && user),
    login,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
