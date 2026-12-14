import axiosClient from './axiosClient';

// Approval rules and inbox (F24).
const data = (r) => r.data?.data;
export const getApprovals = () => axiosClient.get('/approvals').then(data);
export const decideApproval = (id, body) => axiosClient.post(`/approvals/${id}/decide`, body).then(data);
export const approvePurchaseOrder = (id) => axiosClient.post(`/approvals/purchase-orders/${id}/approve`).then(data);
export const addApprovalRule = (body) => axiosClient.post('/approvals/rules', body).then(data);
export const saveApprovalRule = (id, body) => axiosClient.put(`/approvals/rules/${id}`, body).then(data);
export const deleteApprovalRule = (id) => axiosClient.delete(`/approvals/rules/${id}`).then(data);
