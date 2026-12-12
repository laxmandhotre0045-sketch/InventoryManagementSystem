import axiosClient from './axiosClient';

// Suppliers master (the /suppliers endpoints return plain DTOs, not the ApiResponse envelope).
export const getSuppliers = () => axiosClient.get('/suppliers').then((r) => r.data || []);
export const createSupplier = (body) => axiosClient.post('/suppliers', body).then((r) => r.data);
export const updateSupplier = (id, body) => axiosClient.put(`/suppliers/${id}`, body).then((r) => r.data);
export const archiveSupplier = (id) => axiosClient.delete(`/suppliers/${id}`);
