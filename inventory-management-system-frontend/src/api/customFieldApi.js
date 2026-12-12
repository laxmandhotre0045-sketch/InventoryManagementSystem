import axiosClient from './axiosClient';

// Custom fields (F8): company-defined extra fields on items (ITEM) and suppliers (SUPPLIER).
export const getCustomFields = (entity) => axiosClient.get('/custom-fields', { params: { entity } }).then((r) => r.data?.data || []);
export const createCustomField = (body) => axiosClient.post('/custom-fields', body).then((r) => r.data?.data);
export const updateCustomField = (id, body) => axiosClient.put(`/custom-fields/${id}`, body).then((r) => r.data?.data);
export const deleteCustomField = (id) => axiosClient.delete(`/custom-fields/${id}`).then((r) => r.data?.data);
export const reorderCustomFields = (entity, ids) => axiosClient.put('/custom-fields/order', ids, { params: { entity } }).then((r) => r.data?.data || []);
/** id → { fieldKey: value } for the given record ids. */
export const getCustomValues = (entity, ids) => (ids?.length
  ? axiosClient.get('/custom-fields/values', { params: { entity, ids: ids.join(',') } }).then((r) => r.data?.data || {})
  : Promise.resolve({}));
