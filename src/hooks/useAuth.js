import { useState, useEffect, createContext, useContext } from 'react';
import { auth } from '../api/endpoints';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('cc_user')); } catch { return null; }
  });
  const [token, setToken] = useState(() => localStorage.getItem('cc_token'));
  const [loading, setLoading] = useState(false);

  const login = async (email, password) => {
    setLoading(true);
    try {
      const data = await auth.login(email, password);
      setUser(data.user);
      setToken(data.token);
      localStorage.setItem('cc_user', JSON.stringify(data.user));
      localStorage.setItem('cc_token', data.token);
      return data;
    } finally { setLoading(false); }
  };

  const logout = async () => {
    try { if (token) await auth.logout(token); } catch {}
    setUser(null); setToken(null);
    localStorage.removeItem('cc_user');
    localStorage.removeItem('cc_token');
  };

  const register = async (data) => {
    setLoading(true);
    try {
      const res = await auth.register(data);
      setUser(res.user); setToken(res.token);
      localStorage.setItem('cc_user', JSON.stringify(res.user));
      localStorage.setItem('cc_token', res.token);
      return res;
    } finally { setLoading(false); }
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, logout, register, isLoggedIn: !!user }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be inside AuthProvider');
  return ctx;
};
