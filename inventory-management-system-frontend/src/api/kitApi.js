import axiosClient from './axiosClient';

// Item groups (variants) and kits (F18).
const data = (r) => r.data?.data;
export const getItemGroups = () => axiosClient.get('/item-groups').then(data);
export const createItemGroup = (body) => axiosClient.post('/item-groups', body).then(data);
export const updateItemGroup = (id, body) => axiosClient.put(`/item-groups/${id}`, body).then(data);
export const deleteItemGroup = (id) => axiosClient.delete(`/item-groups/${id}`).then(data);
export const addVariant = (id, body) => axiosClient.post(`/item-groups/${id}/variants`, body).then(data);
export const generateVariants = (id, body) => axiosClient.post(`/item-groups/${id}/generate`, body).then(data);
export const removeVariant = (componentId) => axiosClient.delete(`/item-groups/variants/${componentId}`).then(data);

export const getKits = () => axiosClient.get('/kits').then(data);
export const getItemKit = (componentId) => axiosClient.get(`/kits/item/${componentId}`).then(data);
export const createKit = (body) => axiosClient.post('/kits', body).then(data);
export const updateKit = (id, body) => axiosClient.put(`/kits/${id}`, body).then(data);
export const deleteKit = (id) => axiosClient.delete(`/kits/${id}`).then(data);
export const buildKit = (id, body) => axiosClient.post(`/kits/${id}/build`, body).then(data);
export const breakKit = (id, body) => axiosClient.post(`/kits/${id}/break`, body).then(data);
