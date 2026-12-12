import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getMe, login as loginApi, loginTwoFactor, signup as signupApi } from '../api/authApi';
import { renewSessionIfDue, setLogoutHandler, setTokenHandler } from '../api/axiosClient';
import { legacyPermissions } from './permissions';

const AuthContext = createContext(null);

const STORAGE_KEYS = {
  token: 'token', role: 'role', email: 'email', username: 'username',
  companyId: 'companyId', companyName: 'companyName', onboarded: 'onboarded', roleName: 'roleName', permissions: 'permissions',
  security: 'securityPolicy',
};

const NO_POLICY = { setupRequired: false, idleMinutes: 0, minPasswordLength: 8, requireMixed: false };
const readPolicy = () => {
  try { return { ...NO_POLICY, ...JSON.parse(localStorage.getItem(STORAGE_KEYS.security) || '{}') }; } catch { return NO_POLICY; }
};

const readPermissions = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.permissions);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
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
  // false only while a new company still has to go through the setup wizard (F2)
  const [onboarded, setOnboarded] = useState(() => localStorage.getItem(STORAGE_KEYS.onboarded) !== 'false');
  // Role display name ("Owner", "Store Keeper", ...) and the permissions it grants.
  const [roleName, setRoleName] = useState(() => localStorage.getItem(STORAGE_KEYS.roleName));
  const [permissions, setPermissions] = useState(readPermissions);
  // Company security policy as it applies to this person (E4).
  const [policy, setPolicy] = useState(readPolicy);

  /** Signs out; `reason` (e.g. 'idle', 'network') is shown on the sign-in page. */
  const logout = useCallback((reason) => {
    Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
    setPolicy(NO_POLICY);
    setToken(null);
    setRole(null);
    setEmail(null);
    setUsername(null);
    setCompanyNameState(null);
    setRoleName(null);
    setPermissions(null);
    // Also kept in sessionStorage: the route guard's own redirect to /login can replace this state.
    if (typeof reason === 'string') sessionStorage.setItem('sv-signout-reason', reason);
    navigate('/login', { replace: true, state: typeof reason === 'string' ? { reason } : undefined });
  }, [navigate]);

  useEffect(() => {
    setLogoutHandler(logout);
  }, [logout]);

  const markOnboarded = useCallback(() => {
    localStorage.removeItem(STORAGE_KEYS.onboarded);
    setOnboarded(true);
  }, []);

  const setCompanyName = useCallback((name) => {
    if (name) localStorage.setItem(STORAGE_KEYS.companyName, name);
    setCompanyNameState(name || null);
  }, []);

  /** Stores the account details from a login/signup/me response. */
  const applyProfile = useCallback((data) => {
    const store = (key, value) => {
      if (value == null || value === '') localStorage.removeItem(key);
      else localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    };
    if (data.token) store(STORAGE_KEYS.token, data.token);
    store(STORAGE_KEYS.role, data.role);
    store(STORAGE_KEYS.email, data.email);
    store(STORAGE_KEYS.username, data.username);
    store(STORAGE_KEYS.companyId, data.companyId != null ? String(data.companyId) : null);
    store(STORAGE_KEYS.companyName, data.companyName);
    store(STORAGE_KEYS.roleName, data.roleName);
    store(STORAGE_KEYS.onboarded, data.onboarded === false ? 'false' : null);
    store(STORAGE_KEYS.permissions, data.permissions || null);
    const nextPolicy = {
      setupRequired: !!data.twoFactorSetupRequired, idleMinutes: data.idleTimeoutMinutes || 0,
      minPasswordLength: data.minPasswordLength || 8, requireMixed: !!data.requireMixedPassword,
    };
    store(STORAGE_KEYS.security, nextPolicy);
    setPolicy(nextPolicy);
    if (data.token) setToken(data.token);
    setRole(data.role);
    setEmail(data.email);
    setUsername(data.username || null);
    setCompanyNameState(data.companyName || null);
    setRoleName(data.roleName || null);
    setPermissions(data.permissions || null);
    setOnboarded(data.onboarded !== false);
    return data;
  }, []);

  // Keep the session alive while someone is working, even on a screen that makes no
  // requests for a while (filling in a long form). Checked at most once a minute.
  // The refresh answer carries the whole profile, so role changes apply too.
  useEffect(() => {
    setTokenHandler((data) => applyProfile(data));
    let last = 0;
    const onActivity = () => {
      if (Date.now() - last < 60000) return;
      last = Date.now();
      renewSessionIfDue();
    };
    const events = ['pointerdown', 'keydown', 'visibilitychange'];
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, onActivity));
  }, [applyProfile]);

  // Refresh role & permissions on every app load, so a change made by the owner applies
  // without signing out (the server enforces them on each request regardless).
  useEffect(() => {
    if (!token) return;
    getMe().then(applyProfile).catch(() => {});
  }, [token, applyProfile]);

  /**
   * Step one of sign-in. Returns the profile, or `{ twoFactorRequired, challengeToken }`
   * when the account needs an authenticator code (then call verifyTwoFactor).
   */
  const login = useCallback(async (emailInput, password) => {
    const data = await loginApi(emailInput, password);
    if (data.twoFactorRequired) return data;
    return applyProfile(data);
  }, [applyProfile]);
  const verifyTwoFactor = useCallback(
    async (challengeToken, code) => applyProfile(await loginTwoFactor(challengeToken, code)),
    [applyProfile],
  );
  const signup = useCallback(async (form) => applyProfile(await signupApi(form)), [applyProfile]);

  const effective = useMemo(
    () => new Set(permissions || (role ? legacyPermissions(role) : [])),
    [permissions, role],
  );
  /** can('COMPONENTS_EDIT') or can(['A', 'B']) — true when any of them is granted. */
  const can = useCallback(
    (perm) => (Array.isArray(perm) ? perm.some((p) => effective.has(p)) : effective.has(perm)),
    [effective],
  );

  /** Re-reads the profile (after enabling two-step sign-in, for example). */
  const refreshProfile = useCallback(() => getMe().then(applyProfile), [applyProfile]);

  // The server refused a request because two-step sign-in must be set up first (E4).
  useEffect(() => {
    const onRequired = () => { refreshProfile().catch(() => {}); navigate('/account/security'); };
    window.addEventListener('sv-2fa-required', onRequired);
    return () => window.removeEventListener('sv-2fa-required', onRequired);
  }, [refreshProfile, navigate]);

  const value = useMemo(
    () => ({
      policy, refreshProfile,
      token, role, email, username, companyName, roleName, permissions: effective,
      isAuthenticated: !!token, isOwner: role === 'MASTER_ADMIN',
      onboarded, markOnboarded,
      can, login, verifyTwoFactor, signup, logout, setCompanyName,
      // Security page: password change / sign-out-everywhere hand back a fresh token.
      applyProfile,
    }),
    [token, role, email, username, companyName, roleName, effective, can, login, verifyTwoFactor, signup, logout,
      setCompanyName, applyProfile, onboarded, markOnboarded, policy, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
