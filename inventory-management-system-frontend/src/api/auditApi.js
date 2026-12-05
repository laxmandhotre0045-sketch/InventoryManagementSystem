import axiosClient from './axiosClient';

/** Audit entries: { items, total, page, size }. */
export const getAuditLogs = (params) => axiosClient.get('/audit-logs', { params }).then((r) => r.data);

/** { users, entityTypes, actions } for the filters. */
export const getAuditFacets = () => axiosClient.get('/audit-logs/facets').then((r) => r.data);
