import axiosClient from './axiosClient';

// Storage picks: confirming takes parts out of stock (all or nothing).
// A 409 answer carries every short line in `data` — see PickShortageException.
export const confirmPick = (payload) => axiosClient.post('/storage-picks', payload).then((r) => r.data);
export const getPicks = (params) => axiosClient.get('/storage-picks', { params }).then((r) => r.data);
export const getPick = (id) => axiosClient.get(`/storage-picks/${id}`).then((r) => r.data);
