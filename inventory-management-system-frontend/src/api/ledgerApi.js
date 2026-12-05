import axiosClient from './axiosClient';

/** Stock movements with the balance after each: { items, total, page, size }. */
export const getMovements = (params) => axiosClient.get('/stock-ledger', { params }).then((r) => r.data);

/** Opening / in / out / adjustments / closing per item for a period. */
export const getStockSummary = (params) => axiosClient.get('/stock-ledger/summary', { params }).then((r) => r.data);

/** [{ code, label, adjustment }] */
export const getStockReasons = () => axiosClient.get('/stock-ledger/reasons').then((r) => r.data);

/** { componentId, mode: 'SET'|'DELTA', quantity, reason, note } */
export const adjustStock = (payload) => axiosClient.post('/stock-ledger/adjust', payload).then((r) => r.data);
