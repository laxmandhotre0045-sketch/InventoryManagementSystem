import axiosClient from './axiosClient';

/**
 * Components taken out of the inventory as used, broken/damaged or for another reason.
 * With { projectId } only that project's entries; without, every project plus parts used
 * from general stock.
 */
export const getUsedComponents = (params) =>
  axiosClient.get('/used-components', { params }).then((r) => r.data);

/** { componentId, quantity, reason, note, projectId?, usageDate? } — stock goes down. */
export const recordUsedComponent = (payload) =>
  axiosClient.post('/used-components', payload).then((r) => r.data);

export const USAGE_REASONS = [
  { value: 'USED', label: 'Used', hint: 'Used in assembly, testing or other work' },
  { value: 'BROKEN', label: 'Broken / damaged', hint: 'Broke, burnt or got damaged and cannot be used' },
  { value: 'OTHER', label: 'Other', hint: 'Any other reason — write it in the note' },
];
