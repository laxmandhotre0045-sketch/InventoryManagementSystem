/**
 * Shared model for storage units — used by the 3D scene, the 2D front view, the label
 * printer and the rack editor, so they all agree on how a cabinet is laid out.
 *
 * Numbering (matches what people already type on components):
 *   shelf 1 = the BOTTOM row, bin 1 = the LEFTMOST drawer in that row.
 * A rack's `rowLayout` lists rows the way you read the cabinet: TOP row first.
 */

export const STYLES = {
  CABINET: 'CABINET', // parts organiser with clear plastic drawers
  SHELF: 'SHELF',     // open shelving with bins
};

/** Ready-made units matching the organisers in the office (from the photos). */
export const PRESETS = [
  {
    id: 'black-39',
    label: 'Black organiser · 30 small + 9 large',
    style: STYLES.CABINET,
    frameColor: '#1F2023',
    rowLayout: '6,6,6,6,6,3x1.55,3x1.55,3x1.55',
  },
  {
    id: 'yellow-60',
    label: 'Yellow organiser · 60 drawers (6 × 10)',
    style: STYLES.CABINET,
    frameColor: '#F2B817',
    rowLayout: '6,6,6,6,6,6,6,6,6,6',
  },
  {
    id: 'grey-48',
    label: 'Grey organiser · 48 drawers (8 × 6)',
    style: STYLES.CABINET,
    frameColor: '#8B9099',
    rowLayout: '8,8,8,8,8,8',
  },
  {
    id: 'shelf-4x6',
    label: 'Open shelving · 4 shelves × 6 bins',
    style: STYLES.SHELF,
    frameColor: '#22497F',
    rowLayout: '6,6,6,6',
  },
];

export const FRAME_SWATCHES = ['#1F2023', '#F2B817', '#22497F', '#C1524A', '#3C8C6A', '#8B9099', '#F4F2EE'];

export const STOCK = {
  ok: { label: 'In stock', color: '#3C8C6A', hex: 0x3c8c6a },
  low: { label: 'Low stock', color: '#C08536', hex: 0xc08536 },
  out: { label: 'Out of stock', color: '#C1524A', hex: 0xc1524a },
  empty: { label: 'Empty', color: '#B9B6AE', hex: 0xb9b6ae },
};

/** Stock state of one component. */
export const itemStock = (c) => {
  if ((c.quantity ?? 0) <= 0) return 'out';
  if (c.minimumQuantity != null && c.quantity <= c.minimumQuantity) return 'low';
  return 'ok';
};

/** Stock state of a whole drawer: the worst of its components. */
export const slotStock = (components = []) => {
  if (!components.length) return 'empty';
  if (components.some((c) => (c.quantity ?? 0) <= 0)) return 'out';
  if (components.some((c) => c.minimumQuantity != null && c.quantity <= c.minimumQuantity)) return 'low';
  return 'ok';
};

/** Money held in a drawer (quantity × unit price, parts without a price count as 0). */
export const slotValue = (components = []) =>
  components.reduce((sum, c) => sum + (Number(c.unitPrice) || 0) * Math.max(0, c.quantity ?? 0), 0);

/** Does a component match a free-text search? */
export const matchesQuery = (c, q) => [c.componentName, c.itemCode, c.category, c.type, c.value]
  .some((v) => v && String(v).toLowerCase().includes(q));

/**
 * Rows of a rack, TOP row first: [{ n: drawers, h: height factor, shelf }].
 * Falls back to `shelves × binsPerShelf` when no row layout is stored.
 */
export const rackRows = (rack) => {
  const raw = (rack?.rowLayout || '').trim();
  let rows = [];
  if (raw) {
    rows = raw.split(',').map((tok) => {
      const [n, h] = tok.trim().toLowerCase().split('x');
      return { n: Math.max(1, Math.min(100, parseInt(n, 10) || 1)), h: Math.max(0.5, Math.min(4, parseFloat(h) || 1)) };
    });
  }
  if (!rows.length) {
    const shelves = Math.max(1, rack?.shelves || 4);
    const bins = Math.max(1, rack?.binsPerShelf || 6);
    rows = Array.from({ length: shelves }, () => ({ n: bins, h: 1 }));
  }
  return rows.map((r, i) => ({ ...r, shelf: rows.length - i }));
};

/** Validates a typed row layout; returns an error string or ''. */
export const rowLayoutError = (text) => {
  if (!text || !text.trim()) return '';
  const ok = /^\s*\d{1,3}(\s*[xX]\s*\d(\.\d{1,2})?)?\s*(,\s*\d{1,3}(\s*[xX]\s*\d(\.\d{1,2})?)?\s*)*$/.test(text);
  if (!ok) return 'Use numbers separated by commas, e.g. 6,6,6,3x1.5';
  const rows = text.split(',');
  if (rows.length > 50) return 'At most 50 rows';
  if (rows.some((r) => parseInt(r, 10) < 1 || parseInt(r, 10) > 100)) return 'Each row needs 1–100 drawers';
  return '';
};

/** Map of "shelf-bin" → slot for quick lookup. */
export const slotMap = (rack) => new Map((rack?.slots || []).map((s) => [`${s.shelf}-${s.bin}`, s]));

/** Counts for a rack: drawers, used, low, out. */
export const rackStats = (rack) => {
  const rows = rackRows(rack);
  const map = slotMap(rack);
  let drawers = 0; let used = 0; let low = 0; let out = 0; let value = 0;
  for (const r of rows) {
    for (let b = 1; b <= r.n; b += 1) {
      drawers += 1;
      const comps = map.get(`${r.shelf}-${b}`)?.components || [];
      if (comps.length) used += 1;
      const s = slotStock(comps);
      if (s === 'low') low += 1;
      if (s === 'out') out += 1;
      value += slotValue(comps);
    }
  }
  return { drawers, used, low, out, value, occupancy: drawers ? used / drawers : 0 };
};

/** Short printable drawer name, e.g. "A1-S3-B2". */
export const slotCode = (rackCode, shelf, bin) => `${rackCode}-S${shelf}-B${bin}`;

/** Sequential colour ramp (light → brand navy → amber for the hottest) for heatmaps. */
const RAMP = [[0xe6, 0xed, 0xf6], [0x8f, 0xb0, 0xdb], [0x2f, 0x5f, 0xa3], [0x16, 0x30, 0x5c], [0xe0, 0x8a, 0x22]];
export const heatColor = (t) => {
  const k = Math.max(0, Math.min(1, t)) * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(k));
  const f = k - i;
  const c = RAMP[i].map((v, j) => Math.round(v + (RAMP[i + 1][j] - v) * f));
  return (c[0] << 16) | (c[1] << 8) | c[2];
};
export const hexCss = (n) => `#${n.toString(16).padStart(6, '0')}`;
