/**
 * CSV export of confirmed picks: one row per part, ready for Excel or an ERP import.
 * Cells that start like a formula are prefixed with ' so a spreadsheet never runs them.
 */
const cell = (v) => {
  if (v == null) return '';
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function downloadPicksCsv(picks, filename = 'storage-picks.csv') {
  const header = ['Pick', 'Date', 'Picked by', 'Reference', 'Note', 'Line', 'Item code', 'Component',
    'Drawer', 'Quantity', 'Stock before', 'Stock after', 'Transaction id'];
  const rows = [];
  for (const p of picks) {
    for (const l of p.lines || []) {
      rows.push([p.pickNumber, p.createdAt ? new Date(p.createdAt).toLocaleString() : '', p.pickedBy, p.reference, p.note,
        l.lineNo, l.itemCode, l.componentName, l.location, l.quantity, l.stockBefore, l.stockAfter, l.transactionId]);
    }
  }
  // Byte-order mark so Excel reads UTF-8 (Ω, µ…) correctly.
  const csv = String.fromCharCode(0xFEFF) + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

/** A random id for one confirm attempt, so a retry can't take stock out twice. */
export const newRequestId = () => (window.crypto?.randomUUID
  ? window.crypto.randomUUID()
  : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`);
