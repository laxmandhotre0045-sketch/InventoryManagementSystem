import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Button, Skeleton, Typography } from '@mui/material';
import { Box as BoxIcon, ChevronRight, Warehouse } from 'lucide-react';
import { getRackLayout } from '../../api/storageRackApi';
import ChartCard from '../ui/ChartCard';
import EmptyState from '../ui/EmptyState';
import { colors } from '../../theme/tokens';

/**
 * "Storage at a glance" — every rack drawn as a tiny front view, one cell per drawer,
 * coloured by the stock of whatever sits in it. Reads the same layout the 3D page uses
 * (read-only) and hides itself entirely if that endpoint is unavailable, so the
 * dashboard never shows a broken panel for an optional feature.
 */

// Cell colours. A drawer takes the colour of its worst component.
const CELL = {
  empty: { color: '#E7E5E0', label: 'Empty' },
  ok: { color: colors.success, label: 'In stock' },
  low: { color: colors.warning, label: 'Low' },
  out: { color: colors.danger, label: 'Out' },
};
const SEVERITY = { empty: 0, ok: 1, low: 2, out: 3 };

// Racks shown before "+ N more" — the 3D page is the place to browse all of them.
const MAX_RACKS = 8;
// Base height of one drawer row, in px (a "3x1.4" row is 1.4× as tall).
const ROW_PX = 9;

/**
 * Rows top → bottom as [{ count, height }].
 * rowLayout is "6,6,6,3x1.4": drawers per row, optionally × a height factor. Without
 * it every one of the rack's shelves holds binsPerShelf drawers.
 */
const parseRows = (rack) => {
  const fallback = Array.from({ length: Math.max(rack.shelves || 0, 0) }, () => ({
    count: Math.max(rack.binsPerShelf || 1, 1), height: 1,
  }));
  if (!rack.rowLayout || !rack.rowLayout.trim()) return fallback;
  const rows = rack.rowLayout.split(',').map((part) => {
    const [n, h] = part.trim().toLowerCase().split('x');
    return { count: Math.max(parseInt(n, 10) || 0, 0), height: Math.min(Math.max(parseFloat(h) || 1, 0.5), 3) };
  }).filter((r) => r.count > 0);
  return rows.length ? rows : fallback;
};

/** Stock state of one drawer from its components: worst one wins. */
const cellState = (components = []) => {
  if (!components.length) return 'empty';
  return components.reduce((worst, c) => {
    const qty = Number(c.quantity ?? 0);
    const min = Number(c.minimumQuantity ?? 0);
    const s = qty <= 0 ? 'out' : qty <= min ? 'low' : 'ok';
    return SEVERITY[s] > SEVERITY[worst] ? s : worst;
  }, 'ok');
};

/** Turn a layout rack into rows of cells plus summary figures. */
const buildRack = (rack) => {
  const bySlot = new Map((rack.slots || []).map((s) => [`${s.shelf}-${s.bin}`, s.components || []]));
  const rows = parseRows(rack);
  let total = 0; let used = 0; let low = 0; let out = 0;
  const grid = rows.map((row, r) => {
    // Shelf 1 is the BOTTOM row, so the top row is shelf N.
    const shelf = rows.length - r;
    const cells = Array.from({ length: row.count }, (_, b) => {
      const bin = b + 1;
      const comps = bySlot.get(`${shelf}-${bin}`) || [];
      const state = cellState(comps);
      const order = total; // reading order, drives the stagger
      total += 1;
      if (state !== 'empty') used += 1;
      if (state === 'low') low += 1;
      if (state === 'out') out += 1;
      return { shelf, bin, state, comps, order };
    });
    return { height: row.height, cells };
  });
  return {
    code: rack.code, name: rack.name, grid, total, used, low, out,
    unplaced: (rack.unplaced || []).length,
    occupancy: total ? Math.round((used / total) * 100) : 0,
  };
};

/** Native tooltip text for a drawer — cheap, since a rack can have 100+ cells. */
const cellTitle = (cell) => {
  const where = `Shelf ${cell.shelf} · Bin ${cell.bin}`;
  if (!cell.comps.length) return `${where} — empty`;
  const names = cell.comps.slice(0, 3).map((c) => `${c.componentName} (${Number(c.quantity ?? 0).toLocaleString()})`);
  const more = cell.comps.length > 3 ? `, +${cell.comps.length - 3} more` : '';
  return `${where} — ${names.join(', ')}${more}`;
};

const reducedMotion = { '@media (prefers-reduced-motion: reduce)': { animation: 'none', transition: 'none', '&:hover': { transform: 'none' } } };

const RackTile = ({ rack, index, onOpen }) => (
  <Box
    role="button" tabIndex={0}
    aria-label={`Rack ${rack.code}: ${rack.occupancy}% of drawers in use. Open in 3D view.`}
    onClick={onOpen}
    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
    sx={{
      p: 1.5, borderRadius: '10px', cursor: 'pointer', bgcolor: colors.paper,
      border: `1px solid ${colors.border}`,
      transition: 'border-color .18s ease, box-shadow .18s ease, transform .18s ease',
      '&:hover, &:focus-visible': {
        borderColor: colors.borderStrong, boxShadow: '0 8px 20px -12px rgba(34,73,127,0.35)', transform: 'translateY(-1px)',
      },
      '&:focus-visible': { outline: `2px solid ${colors.primary}`, outlineOffset: 2 },
      ...reducedMotion,
    }}
  >
    {/* Rack label + occupancy */}
    <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, mb: 1 }}>
      <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700, flexShrink: 0 }}>{rack.code}</Typography>
      <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted, flexGrow: 1, minWidth: 0 }} noWrap>
        {rack.name && rack.name !== rack.code ? rack.name : ''}
      </Typography>
      <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: colors.textSecondary, fontVariantNumeric: 'tabular-nums' }}>
        {rack.occupancy}%
      </Typography>
    </Box>

    {/* Front view: rows top → bottom, drawers left → right */}
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: '3px', p: '5px', borderRadius: '6px', bgcolor: colors.hover, border: `1px solid ${colors.border}` }}>
      {rack.grid.map((row, r) => (
        <Box key={r} sx={{ display: 'grid', gridTemplateColumns: `repeat(${row.cells.length}, 1fr)`, gap: '3px' }}>
          {row.cells.map((cell) => (
            <Box
              key={`${cell.shelf}-${cell.bin}`}
              title={cellTitle(cell)}
              sx={{
                height: Math.round(ROW_PX * row.height), borderRadius: '2px', bgcolor: CELL[cell.state].color,
                // Cells pop in rack by rack, in reading order.
                animation: 'svCellIn .35s cubic-bezier(.2,.7,.3,1) backwards',
                animationDelay: `${Math.min(index * 90 + cell.order * 8, 900)}ms`,
                '@keyframes svCellIn': { from: { opacity: 0, transform: 'scale(.4)' }, to: { opacity: 1, transform: 'scale(1)' } },
                ...reducedMotion,
              }}
            />
          ))}
        </Box>
      ))}
    </Box>

    {/* Occupancy bar + what needs attention */}
    <Box sx={{ mt: 1, height: 4, borderRadius: 999, bgcolor: colors.hover, overflow: 'hidden' }}>
      <Box sx={{ height: '100%', width: `${rack.occupancy}%`, bgcolor: colors.primary, borderRadius: 999, transition: 'width .6s ease', ...reducedMotion }} />
    </Box>
    <Typography sx={{ mt: 0.75, fontSize: '0.6875rem', color: colors.textMuted }} noWrap>
      {rack.used}/{rack.total} drawers
      {rack.low > 0 && <Box component="span" sx={{ color: colors.warning, fontWeight: 600 }}> · {rack.low} low</Box>}
      {rack.out > 0 && <Box component="span" sx={{ color: colors.danger, fontWeight: 600 }}> · {rack.out} out</Box>}
      {rack.unplaced > 0 && ` · ${rack.unplaced} unplaced`}
    </Typography>
  </Box>
);

const StorageGlanceCard = ({ sx }) => {
  const navigate = useNavigate();
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [layout, setLayout] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getRackLayout()
      .then((res) => { if (!cancelled) { setLayout(res?.data || { racks: [] }); setStatus('ready'); } })
      .catch(() => { if (!cancelled) setStatus('error'); });
    return () => { cancelled = true; };
  }, []);

  const racks = useMemo(() => (layout?.racks || []).map(buildRack), [layout]);
  const shown = racks.slice(0, MAX_RACKS);
  const totals = useMemo(() => racks.reduce(
    (t, r) => ({ total: t.total + r.total, used: t.used + r.used }), { total: 0, used: 0 },
  ), [racks]);

  // Optional panel: if the storage endpoint is down, just leave it out.
  if (status === 'error') return null;

  const withoutRack = layout?.componentsWithoutRack || 0;
  const subtitle = status === 'loading'
    ? 'Drawer occupancy and stock by rack'
    : racks.length
      ? `${racks.length} rack${racks.length === 1 ? '' : 's'} · ${totals.total ? Math.round((totals.used / totals.total) * 100) : 0}% of drawers in use${withoutRack ? ` · ${withoutRack.toLocaleString()} part${withoutRack === 1 ? '' : 's'} without a rack` : ''}`
      : 'Drawer occupancy and stock by rack';

  return (
    <ChartCard
      sx={{ height: 'auto', ...sx }}
      title="Storage at a glance"
      subtitle={subtitle}
      action={(
        <Button variant="text" size="small" startIcon={<BoxIcon size={15} />} endIcon={<ChevronRight size={15} />}
          onClick={() => navigate('/storage-3d')}
          sx={{ whiteSpace: 'nowrap', flexShrink: 0, '& .MuiButton-endIcon': { ml: 0.25 } }}>
          Open 3D view
        </Button>
      )}
    >
      {status === 'loading' ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 1.5 }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} variant="rounded" height={150} sx={{ borderRadius: '10px' }} />
          ))}
        </Box>
      ) : racks.length === 0 ? (
        <EmptyState dense icon={Warehouse} title="No racks yet"
          description="Give components a Rack No, or register a rack in the 3D view, and it will show here." />
      ) : (
        <>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 1.5 }}>
            {shown.map((rack, i) => (
              <RackTile key={rack.code} rack={rack} index={i}
                onOpen={() => navigate(`/storage-3d?rack=${encodeURIComponent(rack.code)}`)} />
            ))}
          </Box>

          {/* Legend + overflow */}
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2, mt: 1.75 }}>
            {Object.entries(CELL).map(([key, c]) => (
              <Box key={key} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
                <Box sx={{ width: 9, height: 9, borderRadius: '2px', bgcolor: c.color }} />
                <Typography sx={{ fontSize: '0.6875rem', color: colors.textSecondary }}>{c.label}</Typography>
              </Box>
            ))}
            <Box sx={{ flexGrow: 1 }} />
            {racks.length > shown.length && (
              <Button variant="text" size="small" onClick={() => navigate('/storage-3d')}>
                + {racks.length - shown.length} more rack{racks.length - shown.length === 1 ? '' : 's'}
              </Button>
            )}
          </Box>
        </>
      )}
    </ChartCard>
  );
};

export default StorageGlanceCard;
