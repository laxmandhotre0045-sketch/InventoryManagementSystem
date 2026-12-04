import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getCompany, login as loginApi, signup as signupApi } from '../api/authApi';
import { setLogoutHandler } from '../api/axiosClient';

const AuthContext = createContext(null);

const STORAGE_KEYS = {
  token: 'token', role: 'role', email: 'email', username: 'username',
  companyId: 'companyId', companyName: 'companyName',
};

export const AuthProvider = ({ children }) => {
  const navigate = useNavigate();
  const [token, setToken] = useState(() => localStorage.getItem(STORAGE_KEYS.token));
  const [role, setRole] = useState(() => localStorage.getItem(STORAGE_KEYS.role));
  const [email, setEmail] = useState(() => localStorage.getItem(STORAGE_KEYS.email));
  // Absent for sessions that signed in before the login response carried it; the UI
  // falls back to the email for those until the next sign-in.
  const [username, setUsername] = useState(() => localStorage.getItem(STORAGE_KEYS.username));
  // The company (tenant) this account belongs to — every screen shows only its data.
  const [companyName, setCompanyNameState] = useState(() => localStorage.getItem(STORAGE_KEYS.companyName));

  const logout = useCallback(() => {
    Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
    setToken(null);
    setRole(null);
    setEmail(null);
    setUsername(null);
    setCompanyNameState(null);
    navigate('/login', { replace: true });
  }, [navigate]);

  useEffect(() => {
    setLogoutHandler(logout);
  }, [logout]);

  const setCompanyName = useCallback((name) => {
    if (name) localStorage.setItem(STORAGE_KEYS.companyName, name);
    setCompanyNameState(name || null);
  }, []);

  // Sessions from before multi-company have no stored company name: fetch it once.
  useEffect(() => {
    if (!token || companyName) return;
    getCompany().then((c) => setCompanyName(c?.name)).catch(() => {});
  }, [token, companyName, setCompanyName]);

  const applySession = (data) => {
    localStorage.setItem(STORAGE_KEYS.token, data.token);
    localStorage.setItem(STORAGE_KEYS.role, data.role);
    localStorage.setItem(STORAGE_KEYS.email, data.email);
    if (data.username) localStorage.setItem(STORAGE_KEYS.username, data.username);
    else localStorage.removeItem(STORAGE_KEYS.username);
    if (data.companyId != null) localStorage.setItem(STORAGE_KEYS.companyId, String(data.companyId));
    if (data.companyName) localStorage.setItem(STORAGE_KEYS.companyName, data.companyName);
    else localStorage.removeItem(STORAGE_KEYS.companyName);
    setToken(data.token);
    setRole(data.role);
    setEmail(data.email);
    setUsername(data.username || null);
    setCompanyNameState(data.companyName || null);
    return data;
  };

  const login = async (emailInput, password) => applySession(await loginApi(emailInput, password));

  const signup = async (form) => applySession(await signupApi(form));

  const value = useMemo(
    () => ({
      token, role, email, username, companyName, isAuthenticated: !!token,
      login, signup, logout, setCompanyName,
    }),
    // login/signup only call stable setters, so they need not be dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [token, role, email, username, companyName, logout, setCompanyName]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
