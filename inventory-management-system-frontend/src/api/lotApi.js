import axiosClient from './axiosClient';

// Batches, serial numbers and expiry (F13).
const data = (r) => r.data?.data;
export const getLotsOverview = () => axiosClient.get('/lots').then(data);
export const getItemLots = (componentId) => axiosClient.get(`/lots/item/${componentId}`).then(data);
export const findLots = (q) => axiosClient.get('/lots/find', { params: { q } }).then(data);
export const receiveLots = (body) => axiosClient.post('/lots/receive', body).then(data);
export const labelLots = (body) => axiosClient.post('/lots/label', body).then(data);
export const issueLots = (body) => axiosClient.post('/lots/issue', body).then(data);
export const updateLot = (id, body) => axiosClient.put(`/lots/${id}`, body).then(data);
export const writeOffLot = (id, body) => axiosClient.post(`/lots/${id}/write-off`, body).then(data);
