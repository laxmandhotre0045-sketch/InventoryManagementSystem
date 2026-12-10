import axiosClient from './axiosClient';

const unwrap = (r) => r.data?.data;

/** Faulty parts / equipment and their replacements. */
export const getFaults = (params) => axiosClient.get('/faults', { params }).then(unwrap);
export const getFault = (id) => axiosClient.get(`/faults/${id}`).then(unwrap);
export const getFaultSummary = () => axiosClient.get('/faults/summary').then(unwrap);
export const getFaultResolutions = () => axiosClient.get('/faults/resolutions').then(unwrap);

/**
 * { clientRequestId, itemType: 'COMPONENT'|'EQUIPMENT', componentId | equipmentId, quantity,
 *   description, projectId?, sourceTransactionId?, removeFromStock?, replacement?: { componentId?, equipmentId?, quantity? } }
 */
export const reportFault = (payload) => axiosClient.post('/faults', payload).then((r) => r.data);
export const replaceFault = (id, payload) => axiosClient.post(`/faults/${id}/replace`, payload).then((r) => r.data);
/** { resolution, note?, returnToStock? } */
export const closeFault = (id, payload) => axiosClient.post(`/faults/${id}/close`, payload).then((r) => r.data);

export const FAULT_STATUS = {
  OPEN: { label: 'Open', badge: 'fault_open' },
  REPLACED: { label: 'Replaced', badge: 'fault_replaced' },
  CLOSED: { label: 'Closed', badge: 'fault_closed' },
};

/** Random id so a double click or a retried request never reports (or takes stock) twice. */
export const newRequestId = () => (globalThis.crypto?.randomUUID
  ? globalThis.crypto.randomUUID()
  : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);
