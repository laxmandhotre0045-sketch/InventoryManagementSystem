import { colors } from '../theme/tokens';

/** How a batch's expiry should look (F13): colour, short label, and a sort-friendly state. */
export const expiryTone = (daysLeft, hasDate = daysLeft != null) => {
  if (!hasDate) return { state: 'NONE', color: colors.textMuted, label: 'No expiry' };
  if (daysLeft < 0) return { state: 'EXPIRED', color: colors.danger, label: `Expired ${Math.abs(daysLeft)}d ago` };
  if (daysLeft === 0) return { state: 'SOON', color: colors.danger, label: 'Expires today' };
  if (daysLeft <= 30) return { state: 'SOON', color: colors.warning, label: `${daysLeft}d left` };
  if (daysLeft <= 90) return { state: 'WATCH', color: '#C9A227', label: `${daysLeft}d left` };
  return { state: 'OK', color: colors.success, label: daysLeft > 365 ? `${Math.round(daysLeft / 30)} months` : `${daysLeft}d left` };
};

export const TRACKING_LABEL = { NONE: 'Not tracked', BATCH: 'Batch numbers', SERIAL: 'Serial numbers' };
