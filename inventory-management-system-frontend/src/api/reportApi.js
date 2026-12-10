import axiosClient from './axiosClient';

/**
 * Everything that happened in the inventory between two moments (ISO date-times):
 * stock in/out, purchases recorded, deleted (with their components) and restored,
 * components added, deleted and restored — and who did each.
 */
export const getInventoryActivity = (params) =>
  axiosClient.get('/reports/inventory-activity', { params }).then((r) => r.data);

/** Valuation, flow trend, ABC classes, dead stock and spend over the last `days` days. */
export const getAnalytics = (days = 90) => axiosClient.get('/reports/analytics', { params: { days } }).then((r) => r.data);
