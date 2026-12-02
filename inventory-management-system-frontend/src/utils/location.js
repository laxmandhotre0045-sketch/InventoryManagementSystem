/**
 * Where a component physically lives, as one compact label: "Rack A1 · S2-B3".
 *
 * Shelf and bin are optional on a component (the rack is often known before the
 * exact drawer is), so the label degrades to "Rack A1 · S2" or just "Rack A1".
 * Returns '' when the component has no rack at all.
 */
export const formatLocation = (c, { withRackWord = true } = {}) => {
  if (!c?.rackNo) return '';
  const rack = withRackWord ? `Rack ${c.rackNo}` : String(c.rackNo);
  if (c.shelfNo == null) return rack;
  return `${rack} · S${c.shelfNo}${c.binNo != null ? `-B${c.binNo}` : ''}`;
};

/** Shelf/bin part only ("S2-B3"), or '' when the shelf is not recorded. */
export const formatShelfBin = (c) => {
  if (c?.shelfNo == null) return '';
  return `S${c.shelfNo}${c.binNo != null ? `-B${c.binNo}` : ''}`;
};

/** Deep link that opens the 3D storage view focused on one component. */
export const locateIn3dPath = (id) => `/storage-3d?component=${encodeURIComponent(id)}`;
