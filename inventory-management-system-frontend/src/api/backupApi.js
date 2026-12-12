import axiosClient from './axiosClient';

// Company backups (E5).
export const getBackups = () => axiosClient.get('/backups').then((r) => r.data?.data);
export const createBackup = (note) => axiosClient.post('/backups', { note }, { timeout: 300000 }).then((r) => r.data?.data);
export const verifyBackup = (id) => axiosClient.post(`/backups/${id}/verify`).then((r) => r.data?.data);
export const restoreBackup = (id) => axiosClient.post(`/backups/${id}/restore`, { confirm: 'RESTORE' }, { timeout: 600000 }).then((r) => r.data?.data);
export const deleteBackup = (id) => axiosClient.delete(`/backups/${id}`);
export const uploadBackup = (file) => {
  const form = new FormData();
  form.append('file', file);
  return axiosClient.post('/backups/upload', form, { timeout: 300000 }).then((r) => r.data?.data);
};
export const downloadBackup = async (id, fileName) => {
  const res = await axiosClient.get(`/backups/${id}/download`, { responseType: 'blob', timeout: 300000 });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};
