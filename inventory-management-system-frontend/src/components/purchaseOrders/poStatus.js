import { FilePen, BadgeCheck, Send, PackageOpen, PackageCheck, Ban, Archive } from 'lucide-react';

/** Display data for each purchase-order status, in pipeline order. */
export const PO_STATUS = {
  DRAFT: { label: 'Draft', color: '#6B7280', soft: '#F1F2F4', icon: FilePen },
  APPROVED: { label: 'Approved', color: '#2C5C9E', soft: '#E7EFFA', icon: BadgeCheck },
  SENT: { label: 'Sent', color: '#6B5CA5', soft: '#ECE6F6', icon: Send },
  PARTIAL: { label: 'Partly received', color: '#C08536', soft: '#FAF3E8', icon: PackageOpen },
  RECEIVED: { label: 'Received', color: '#3C8C6A', soft: '#E3F1E8', icon: PackageCheck },
  CANCELLED: { label: 'Cancelled', color: '#C1524A', soft: '#FBEDEB', icon: Ban },
  CLOSED: { label: 'Closed', color: '#4B5563', soft: '#ECEDEF', icon: Archive },
};

export const PIPELINE = ['DRAFT', 'APPROVED', 'SENT', 'PARTIAL', 'RECEIVED'];

export const statusMeta = (s) => PO_STATUS[s] || PO_STATUS.DRAFT;

export const errorText = (err, fallback) => {
  const data = err?.response?.data;
  if (data?.data && typeof data.data === 'object' && !Array.isArray(data.data)) return Object.values(data.data).join(' · ');
  return data?.message || data?.error || fallback;
};

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
