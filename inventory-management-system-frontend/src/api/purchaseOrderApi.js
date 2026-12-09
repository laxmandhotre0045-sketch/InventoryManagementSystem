import axiosClient from './axiosClient';

const data = (r) => r.data;

/** { items: [Summary], stats: { byStatus, openValue, overdue, dueThisWeek, awaitingApproval } } */
export const getPurchaseOrders = (params) => axiosClient.get('/purchase-orders', { params }).then(data);
export const getPurchaseOrder = (id) => axiosClient.get(`/purchase-orders/${id}`).then(data);
export const createPurchaseOrder = (payload) => axiosClient.post('/purchase-orders', payload).then(data);
export const updatePurchaseOrder = (id, payload) => axiosClient.put(`/purchase-orders/${id}`, payload).then(data);
export const deletePurchaseOrder = (id) => axiosClient.delete(`/purchase-orders/${id}`).then(data);
export const approvePurchaseOrder = (id) => axiosClient.post(`/purchase-orders/${id}/approve`).then(data);
export const sendPurchaseOrder = (id) => axiosClient.post(`/purchase-orders/${id}/send`).then(data);
export const cancelPurchaseOrder = (id) => axiosClient.post(`/purchase-orders/${id}/cancel`).then(data);
/** { warehouseId, lines: [{ lineId, quantity }], note } */
export const receivePurchaseOrder = (id, payload) => axiosClient.post(`/purchase-orders/${id}/receive`, payload).then(data);

/** Reorder planner: { items: [Suggestion], out, critical, low, ok, needsOrder, suggestedValue } */
export const getReorderPlan = () => axiosClient.get('/reorder').then(data);
export const updateReorderRule = (componentId, payload) => axiosClient.put(`/reorder/rules/${componentId}`, payload).then(data);
/** { lines: [{ componentId, quantity, supplierId, unitPrice }] } -> [Summary] */
export const createOrdersFromPlan = (payload) => axiosClient.post('/reorder/create-pos', payload).then(data);

export const getSupplierList = () => axiosClient.get('/suppliers').then(data);
