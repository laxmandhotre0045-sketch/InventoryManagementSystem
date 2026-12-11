import axiosClient from './axiosClient';

const data = (r) => r.data;

/** { items: [Summary], open, postedThisMonth, averageAccuracy, adjustedValue } */
export const getStockCounts = () => axiosClient.get('/stock-counts').then(data);
export const getStockCount = (id) => axiosClient.get(`/stock-counts/${id}`).then(data);
/** { name, warehouseId, categoryId, abcClass, onlyInStock, blind, notes } */
export const createStockCount = (payload) => axiosClient.post('/stock-counts', payload).then(data);
/** lines: [{ componentId, counted, note }] */
export const updateCountLines = (id, lines) => axiosClient.put(`/stock-counts/${id}/lines`, { lines }).then(data);
/** { code, quantity, mode: 'ADD' | 'SET' } -> { line, added, message } */
export const scanIntoCount = (id, payload) => axiosClient.post(`/stock-counts/${id}/scan`, payload).then(data);
export const postStockCount = (id) => axiosClient.post(`/stock-counts/${id}/post`).then(data);
export const cancelStockCount = (id) => axiosClient.post(`/stock-counts/${id}/cancel`).then(data);
export const deleteStockCount = (id) => axiosClient.delete(`/stock-counts/${id}`).then(data);
