import axiosClient from './axiosClient';

// Suppliers master (the /suppliers endpoints return plain DTOs, not the ApiResponse envelope).
export const getSuppliers = () => axiosClient.get('/suppliers').then((r) => r.data || []);
export const createSupplier = (body) => axiosClient.post('/suppliers', body).then((r) => r.data);
export const updateSupplier = (id, body) => axiosClient.put(`/suppliers/${id}`, body).then((r) => r.data);
export const archiveSupplier = (id) => axiosClient.delete(`/suppliers/${id}`);

// Supplier insights (F22) — these use the ApiResponse envelope.
const data = (r) => r.data?.data;
export const getSupplierScorecards = () => axiosClient.get('/suppliers/scorecards').then(data);
export const getSupplierProfile = (id) => axiosClient.get(`/suppliers/${id}/profile`).then(data);
export const saveSupplierTerms = (id, body) => axiosClient.put(`/suppliers/${id}/terms`, body).then(data);
export const addSupplierContact = (id, body) => axiosClient.post(`/suppliers/${id}/contacts`, body).then(data);
export const updateSupplierContact = (id, contactId, body) => axiosClient.put(`/suppliers/${id}/contacts/${contactId}`, body).then(data);
export const deleteSupplierContact = (id, contactId) => axiosClient.delete(`/suppliers/${id}/contacts/${contactId}`).then(data);
