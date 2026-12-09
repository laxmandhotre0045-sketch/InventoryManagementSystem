import axiosClient from './axiosClient';

export const login = (email, password) =>
  axiosClient.post('/auth/login', { email, password }).then((r) => r.data);

/** Creates a new company with the caller as its owner; returns the same payload as login. */
export const signup = ({ companyName, name, email, password }) =>
  axiosClient.post('/auth/signup', { companyName, name, email, password }).then((r) => r.data);

export const register = (email, password) =>
  axiosClient.post('/auth/register', { email, password }).then((r) => r.data);

/** The signed-in account: role, role name, permissions and company (no token). */
export const getMe = () => axiosClient.get('/auth/me').then((r) => r.data);

/** The signed-in user's company: { id, name, createdAt, userCount }. */
export const getCompany = () => axiosClient.get('/company').then((r) => r.data.data);

export const renameCompany = (name) => axiosClient.put('/company', { name }).then((r) => r.data.data);

// ---- Secure login (F4) -------------------------------------------------------------

/** Step two of sign-in for accounts with two-step sign-in: authenticator or backup code. */
export const loginTwoFactor = (challengeToken, code) =>
  axiosClient.post('/auth/login/2fa', { challengeToken, code }).then((r) => r.data);

export const forgotPassword = (email) =>
  axiosClient.post('/auth/forgot-password', { email }).then((r) => r.data);

export const resetPassword = (token, password) =>
  axiosClient.post('/auth/reset-password', { token, password }).then((r) => r.data);

/** { twoFactorEnabled, backupCodesLeft, passwordChangedAt, recentSignIns: [...] } */
export const getSecurity = () => axiosClient.get('/auth/security').then((r) => r.data);

/** Returns a fresh login payload (other devices are signed out). */
export const changePassword = (currentPassword, newPassword) =>
  axiosClient.post('/auth/security/password', { currentPassword, newPassword }).then((r) => r.data);

/** Signs out every device; returns a fresh login payload for this one. */
export const logoutEverywhere = () => axiosClient.post('/auth/security/logout-all').then((r) => r.data);

/** { secret, otpauthUri } */
export const startTwoFactorSetup = () => axiosClient.post('/auth/security/2fa/setup').then((r) => r.data);

/** { backupCodes: [...] } */
export const enableTwoFactor = (code) =>
  axiosClient.post('/auth/security/2fa/enable', { code }).then((r) => r.data);

export const disableTwoFactor = (password) =>
  axiosClient.post('/auth/security/2fa/disable', { password }).then((r) => r.data);

export const newBackupCodes = (password) =>
  axiosClient.post('/auth/security/2fa/backup-codes', { password }).then((r) => r.data);
