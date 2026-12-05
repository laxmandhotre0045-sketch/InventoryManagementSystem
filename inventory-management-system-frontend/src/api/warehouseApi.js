import axiosClient from './axiosClient';

const data = (r) => r.data;

/** [{ id, name, code, address, isDefault, active, items, units, value, hasHistory }] */
export const getLocations = () => axiosClient.get('/warehouses').then(data);
export const createLocation = (payload) => axiosClient.post('/warehouses', payload).then(data);
export const updateLocation = (id, payload) => axiosClient.put(`/warehouses/${id}`, payload).then(data);
export const deleteLocation = (id) => axiosClient.delete(`/warehouses/${id}`).then(data);
export const makeDefaultLocation = (id) => axiosClient.post(`/warehouses/${id}/default`).then(data);

/** Parts held at a location: [{ componentId, componentName, itemCode, unit, quantity, total, unitPrice, value, rackNo, binLocation }] */
export const getLocationStock = (id, params) => axiosClient.get(`/warehouses/${id}/stock`, { params }).then(data);

/** Where one part is kept: [{ warehouseId, name, code, isDefault, active, quantity }] */
export const getPartLocations = (componentId) => axiosClient.get(`/warehouses/by-component/${componentId}`).then(data);

/** { fromWarehouseId, toWarehouseId, lines: [{ componentId, quantity }], note } */
export const transferStock = (payload) => axiosClient.post('/warehouses/transfers', payload).then(data);
