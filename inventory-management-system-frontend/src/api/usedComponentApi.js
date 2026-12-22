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

/**
 * Read a BOM (Excel / CSV by column, photo / PDF by OCR) and match each line to inventory.
 * Nothing changes on the server.
 */
export const extractBomForUsage = (file, boards = 1) => {
  const form = new FormData();
  form.append('file', file);
  form.append('boards', String(boards));
  return axiosClient.post('/used-components/bom/extract', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 180000, // reading a photo / PDF with OCR can take a minute
  }).then((r) => r.data);
};

/**
 * Mark the verified BOM lines as used — all or nothing.
 * { clientRequestId, fileName, extraction, boards, projectId?, reason, note?, usageDate?,
 *   lines: [{ componentId, quantity, bomRef }] }
 */
export const recordBomUsage = (payload) =>
  axiosClient.post('/used-components/bom', payload).then((r) => r.data);
