import axiosClient from './axiosClient';

// 3D storage view. Layout = every rack with the components in each bin.
export const getRackLayout = () => axiosClient.get('/storage-racks/layout').then((r) => r.data);
export const getStorageRacks = () => axiosClient.get('/storage-racks').then((r) => r.data);
export const createStorageRack = (payload) => axiosClient.post('/storage-racks', payload).then((r) => r.data);
export const updateStorageRack = (id, payload) => axiosClient.put(`/storage-racks/${id}`, payload).then((r) => r.data);
export const deleteStorageRack = (id) => axiosClient.delete(`/storage-racks/${id}`).then((r) => r.data);
/** File a component in one drawer: { componentId, rackCode, shelf, bin } (shelf 1 = bottom row). */
export const placeComponent = (payload) => axiosClient.post('/storage-racks/place', payload).then((r) => r.data);

// ---- layout for the 3D page: requested early, remembered for the session ---------------
// The Storage 3D route starts the request while the page's code (three.js) is still
// downloading, so the two overlap instead of running one after the other. The last layout
// is kept in memory, so coming back to the page can draw the room straight away while a
// fresh copy loads. Both are tied to the current sign-in token: a different user or
// company never sees another session's layout.
const sessionKey = () => localStorage.getItem('token') || '';
let inflight = null; // { key, promise }
let last = null;     // { key, res }

/**
 * The layout response. Joins a request that is already on its way (e.g. the one the route
 * started) unless `fresh` is set — use fresh after any change so the data is never older
 * than the change.
 */
export function loadRackLayout({ fresh = false } = {}) {
  const key = sessionKey();
  if (!fresh && inflight?.key === key) return inflight.promise;
  const promise = getRackLayout().then((res) => {
    if (sessionKey() === key) last = { key, res };
    return res;
  });
  const done = () => { if (inflight?.promise === promise) inflight = null; };
  promise.then(done, done);
  inflight = { key, promise };
  return promise;
}

/** Start loading the layout ahead of the page (no-op if a request is already running). */
export const prefetchRackLayout = () => { loadRackLayout(); };

/** The last layout loaded in this session (same sign-in), or null. */
export const cachedRackLayout = () => (last && last.key === sessionKey() ? last.res : null);
