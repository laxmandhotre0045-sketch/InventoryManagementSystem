import axiosClient from './axiosClient';

// Plans & billing (F7). Checkout runs in test mode: an invoice is recorded, nothing is charged.
export const getBilling = () => axiosClient.get('/billing').then((r) => r.data?.data);
export const checkoutPlan = (plan, cycle) => axiosClient.post('/billing/checkout', { plan, cycle }).then((r) => r.data?.data);
export const cancelPlan = () => axiosClient.post('/billing/cancel').then((r) => r.data?.data);
export const resumePlan = () => axiosClient.post('/billing/resume').then((r) => r.data?.data);

export const PLAN_COLORS = { FREE: '#64748B', STARTER: '#3C9C9C', GROWTH: '#2F6DB5', BUSINESS: '#7E6CC4' };
export const PLAN_LABELS = { FREE: 'Free', STARTER: 'Starter', GROWTH: 'Growth', BUSINESS: 'Business' };
