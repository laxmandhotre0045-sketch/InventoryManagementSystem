import axiosClient from './axiosClient';

// Stock reservations (F14).
const data = (r) => r.data?.data;
export const getReservations = (status) => axiosClient.get('/reservations', { params: { status } }).then(data);
export const getItemReservations = (componentId) => axiosClient.get(`/reservations/item/${componentId}`).then(data);
export const createReservation = (body) => axiosClient.post('/reservations', body).then(data);
export const updateReservation = (id, body) => axiosClient.put(`/reservations/${id}`, body).then(data);
export const fulfilReservation = (id, body) => axiosClient.post(`/reservations/${id}/fulfil`, body).then(data);
export const releaseReservation = (id) => axiosClient.post(`/reservations/${id}/release`).then(data);
export const reopenReservation = (id, body) => axiosClient.post(`/reservations/${id}/reopen`, body || {}).then(data);
