import axiosClient from './axiosClient';

// 3D storage view. Layout = every rack with the components in each bin.
export const getRackLayout = () => axiosClient.get('/storage-racks/layout').then((r) => r.data);
export const getStorageRacks = () => axiosClient.get('/storage-racks').then((r) => r.data);
export const createStorageRack = (payload) => axiosClient.post('/storage-racks', payload).then((r) => r.data);
export const updateStorageRack = (id, payload) => axiosClient.put(`/storage-racks/${id}`, payload).then((r) => r.data);
export const deleteStorageRack = (id) => axiosClient.delete(`/storage-racks/${id}`).then((r) => r.data);
