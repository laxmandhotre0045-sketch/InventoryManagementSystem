import axiosClient from './axiosClient';

// Company security centre (E4): score, policy, team two-step status and sign-in activity.
export const getSecurityCenter = () => axiosClient.get('/security-center').then((r) => r.data?.data);
export const saveSecurityPolicy = (policy) => axiosClient.put('/security-center/policy', policy).then((r) => r.data?.data);
