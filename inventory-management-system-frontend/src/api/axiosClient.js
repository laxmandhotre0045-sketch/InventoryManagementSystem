import axios from 'axios';

/**
 * API base URL — configured via the VITE_API_URL environment variable
 * (see .env). No backend host is hardcoded.
 *
 * 1. When VITE_API_URL is an absolute URL it wins — use this for a
 *    forwarded/tunnel backend on a different origin, e.g.
 *    VITE_API_URL=https://your-backend.ngrok-free.app/api/v1
 * 2. The default is the RELATIVE path "/api/v1", so the browser calls the
 *    same origin it loaded from and the request is proxied to the backend by
 *    the Vite dev server (local) or nginx (Docker/VPS) — no CORS needed.
 *
 * The `|| '/api/v1'` keeps the app working even if the variable is unset.
 */
const baseURL = import.meta.env.VITE_API_URL || '/api/v1';

const axiosClient = axios.create({
  baseURL,
  headers: { 'Content-Type': 'application/json' },
});

let logoutHandler = null;
export const setLogoutHandler = (handler) => { logoutHandler = handler; };

/*
 * Session renewal. A sign-in token lasts a fixed time (an hour by default), which used to
 * log people out in the middle of their work. Once half of it has passed, any request or
 * click/keypress swaps it for a fresh one, so a session ends only after that long with
 * nobody using the app.
 */
let tokenHandler = null;
export const setTokenHandler = (handler) => { tokenHandler = handler; };
let renewing = null;

const tokenTimes = (token) => {
  try {
    const p = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return p.iat && p.exp ? { issued: p.iat * 1000, expires: p.exp * 1000 } : null;
  } catch {
    return null;
  }
};

export const renewSessionIfDue = () => {
  const token = localStorage.getItem('token');
  if (!token || renewing) return;
  const t = tokenTimes(token);
  const now = Date.now();
  if (!t || now >= t.expires || now < t.issued + (t.expires - t.issued) / 2) return;
  // Plain axios, not axiosClient: a failed renewal must not trigger the logout handler —
  // the current token keeps working until it expires.
  renewing = axios.post(`${baseURL}/auth/refresh`, null, { headers: { Authorization: `Bearer ${token}` } })
    .then((r) => {
      // Signed out, or signed in again, while this was in flight: leave that alone.
      if (r.data?.token && localStorage.getItem('token') === token) {
        localStorage.setItem('token', r.data.token);
        if (tokenHandler) tokenHandler(r.data);
      }
    })
    .catch(() => {})
    .finally(() => { renewing = null; });
};

axiosClient.interceptors.request.use((config) => {
  if (!config.url?.startsWith('/auth/')) renewSessionIfDue();
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

axiosClient.interceptors.response.use(
  (response) => response,
  (error) => {
    // A 401 from the sign-in steps means "wrong password/code", not "session expired".
    const url = error.config?.url || '';
    const signInStep = /\/auth\/(login|signup|forgot-password|reset-password)/.test(url);
    if (error.response?.status === 401 && logoutHandler && !signInStep) logoutHandler();
    // Company security policy (E4): a blocked network ends the session; missing two-step
    // sign-in sends the person to set it up.
    if (error.response?.status === 403 && !signInStep) {
      const policyCode = error.response?.data?.code;
      if (policyCode === 'IP_NOT_ALLOWED' && logoutHandler) logoutHandler('network');
      if (policyCode === 'TWO_FACTOR_REQUIRED') window.dispatchEvent(new CustomEvent('sv-2fa-required'));
    }
    // A plan limit (F7): let the global upgrade dialog explain it.
    const code = error.response?.data?.code;
    if (error.response?.status === 402 && (code === 'PLAN_LIMIT' || code === 'PLAN_MODULE')) {
      window.dispatchEvent(new CustomEvent('sv-plan-limit', { detail: error.response.data }));
    }
    return Promise.reject(error);
  }
);

export default axiosClient;
