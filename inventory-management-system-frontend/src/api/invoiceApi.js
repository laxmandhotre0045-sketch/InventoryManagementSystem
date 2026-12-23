import axiosClient from './axiosClient';

// GST invoices, credit notes, payments and the monthly GST summary (F26).
const data = (r) => r.data?.data;
export const getInvoices = (filter, type) => axiosClient.get('/invoices', { params: { filter, type } }).then(data);
export const getInvoice = (id) => axiosClient.get(`/invoices/${id}`).then(data);
export const getToInvoice = () => axiosClient.get('/invoices/to-invoice').then(data);
export const getInvoiceable = (orderId) => axiosClient.get(`/invoices/from-order/${orderId}`).then(data);
export const invoiceOrder = (orderId, body) => axiosClient.post(`/invoices/from-order/${orderId}`, body).then(data);
export const raiseCreditNote = (id, body) => axiosClient.post(`/invoices/${id}/credit-note`, body).then(data);
export const recordPayment = (id, body) => axiosClient.post(`/invoices/${id}/payments`, body).then(data);
export const deletePayment = (id, paymentId) => axiosClient.delete(`/invoices/${id}/payments/${paymentId}`).then(data);
export const cancelInvoice = (id, reason) => axiosClient.post(`/invoices/${id}/cancel`, { reason }).then(data);
export const getGstSummary = (month) => axiosClient.get('/gst/summary', { params: { month } }).then(data);
