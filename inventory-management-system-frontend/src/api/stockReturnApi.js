import axiosClient from './axiosClient';

const data = (r) => r.data;

/** { items, scrapThisMonth, scrapTotal, openReturns, openReturnValue, creditedTotal, recoveryRate, reasons, months, suppliers, reasonOptions } */
export const getReturnsOverview = () => axiosClient.get('/stock-returns').then(data);
export const getStockReturn = (id) => axiosClient.get(`/stock-returns/${id}`).then(data);
/** Last supplier, invoice and price for a part, plus how many are at the location. */
export const getReturnHint = (componentId, warehouseId) =>
  axiosClient.get('/stock-returns/hint', { params: { componentId, warehouseId: warehouseId || undefined } }).then(data);
/** { kind: 'SUPPLIER' | 'SCRAP', reason, warehouseId, supplierId, supplierName, reference, notes, lines: [{ componentId, quantity, note }] } */
export const createStockReturn = (payload) => axiosClient.post('/stock-returns', payload).then(data);
/** { outcome: 'CREDITED' | 'REPLACED' | 'REJECTED', creditAmount, note } */
export const settleStockReturn = (id, payload) => axiosClient.post(`/stock-returns/${id}/settle`, payload).then(data);
