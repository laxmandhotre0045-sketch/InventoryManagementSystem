import axiosClient from './axiosClient';

/** Company roles: [{ id, name, description, permissions[], systemKey, locked, userCount }]. */
export const getRoles = () => axiosClient.get('/roles').then((r) => r.data.data || []);

/** Permission catalogue: [{ name, module, action, description }]. */
export const getPermissionCatalogue = () => axiosClient.get('/roles/permissions').then((r) => r.data.data || []);

export const createRole = (payload) => axiosClient.post('/roles', payload).then((r) => r.data.data);

export const updateRole = (id, payload) => axiosClient.put(`/roles/${id}`, payload).then((r) => r.data.data);

export const deleteRole = (id) => axiosClient.delete(`/roles/${id}`).then((r) => r.data);
