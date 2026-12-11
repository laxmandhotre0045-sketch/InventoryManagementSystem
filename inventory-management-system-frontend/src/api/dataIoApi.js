import axiosClient from './axiosClient';

const data = (r) => r.data;

/** Upload a file: { headers, rows, rowNumbers, fields, mapping, sheetName } */
export const previewImport = (type, file) => {
  const form = new FormData();
  form.append('type', type);
  form.append('file', file);
  return axiosClient.post('/data/import/preview', form, { headers: { 'Content-Type': 'multipart/form-data' } }).then(data);
};

/** { type, mapping, rows, rowNumbers, dryRun } -> { creates, updates, unchanged, errors, rows: [{ row, action, label, messages }] } */
export const runImport = (payload) => axiosClient.post('/data/import/run', payload, { timeout: 180000 }).then(data);

const download = async (url, fallbackName) => {
  const res = await axiosClient.get(url, { responseType: 'blob', timeout: 120000 });
  const cd = res.headers?.['content-disposition'] || '';
  const name = /filename="?([^"]+)"?/.exec(cd)?.[1] || fallbackName;
  const href = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
};

export const downloadExport = (type) => download(`/data/export/${type}`, `${type.toLowerCase()}.xlsx`);
export const downloadTemplate = (type) => download(`/data/template/${type}`, `${type.toLowerCase()}-template.xlsx`);
