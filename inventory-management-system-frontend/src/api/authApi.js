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
