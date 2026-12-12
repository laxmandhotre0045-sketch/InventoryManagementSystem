import axiosClient from './axiosClient';

// Units of measure (F12).
export const getUnits = () => axiosClient.get('/units').then((r) => r.data?.data || []);
export const createUnit = (unit) => axiosClient.post('/units', unit).then((r) => r.data?.data);
export const updateUnit = (id, unit) => axiosClient.put(`/units/${id}`, unit).then((r) => r.data?.data);
export const deleteUnit = (id, replaceWith) => axiosClient.delete(`/units/${id}`, { params: replaceWith ? { replaceWith } : {} });
