import { fade } from '../../theme/tokens';
import { FilePen, BadgeCheck, Send, PackageOpen, PackageCheck, Ban, Archive } from 'lucide-react';

/** Display data for each purchase-order status, in pipeline order. */
export const PO_STATUS = {
  DRAFT: { label: 'Draft', color: '#7B8494', soft: null, icon: FilePen },
  APPROVED: { label: 'Approved', color: '#3D74C4', soft: null, icon: BadgeCheck },
  SENT: { label: 'Sent', color: '#7E6CC4', soft: null, icon: Send },
  PARTIAL: { label: 'Partly received', color: '#C08536', soft: null, icon: PackageOpen },
  RECEIVED: { label: 'Received', color: '#3C8C6A', soft: null, icon: PackageCheck },
  CANCELLED: { label: 'Cancelled', color: '#C1524A', soft: null, icon: Ban },
  CLOSED: { label: 'Closed', color: '#6B7280', soft: null, icon: Archive },
};

// Soft backgrounds are the status colour at low strength, so they work in light and dark mode.
Object.values(PO_STATUS).forEach((m) => { m.soft = fade(m.color, 0.14); });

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
