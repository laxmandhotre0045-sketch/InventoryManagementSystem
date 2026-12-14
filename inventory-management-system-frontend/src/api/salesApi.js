import axiosClient from './axiosClient';

// Customers and sales orders (F23).
const data = (r) => r.data?.data;
export const getCustomers = () => axiosClient.get('/customers').then(data);
export const createCustomer = (body) => axiosClient.post('/customers', body).then(data);
export const updateCustomer = (id, body) => axiosClient.put(`/customers/${id}`, body).then(data);
export const archiveCustomer = (id) => axiosClient.delete(`/customers/${id}`).then(data);

export const getSalesOrders = (status) => axiosClient.get('/sales-orders', { params: { status } }).then(data);
export const getSalesOrder = (id) => axiosClient.get(`/sales-orders/${id}`).then(data);
export const createSalesOrder = (body) => axiosClient.post('/sales-orders', body).then(data);
export const updateSalesOrder = (id, body) => axiosClient.put(`/sales-orders/${id}`, body).then(data);
export const deleteSalesOrder = (id) => axiosClient.delete(`/sales-orders/${id}`).then(data);
export const confirmSalesOrder = (id) => axiosClient.post(`/sales-orders/${id}/confirm`).then(data);
export const shipSalesOrder = (id, body) => axiosClient.post(`/sales-orders/${id}/ship`, body).then(data);
export const cancelSalesOrder = (id) => axiosClient.post(`/sales-orders/${id}/cancel`).then(data);
