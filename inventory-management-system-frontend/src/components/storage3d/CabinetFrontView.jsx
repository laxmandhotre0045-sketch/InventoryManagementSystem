import { memo } from 'react';
import { Box, Tooltip, Typography } from '@mui/material';
import {
  STOCK, STYLES, heatColor, hexCss, rackRows, slotMap, slotStock, slotValue,
} from './rackModel';
import { frameTextColor } from './warehouseScene';

/**
 * Flat front view of one cabinet — the same picture people see standing in front of it,
 * with each drawer's label. Clicking a drawer asks the 3D scene to open it.
 *
 * Also used in the rack editor as a live preview (pass `preview` and no slots).
 */
const CabinetFrontView = ({
  rack, selected = null, onPick, mode = 'real', filter = null, maxValue = 1, preview = false, compact = false,
}) => {
  const rows = rackRows(rack);
  const slots = slotMap(rack);
  const cols = Math.max(...rows.map((r) => r.n));
  const frame = rack.frameColor || (rack.style === STYLES.SHELF ? '#22497F' : '#1F2023');
  const ink = frameTextColor(frame);
  const cellH = compact ? 22 : 34;

  const drawerSx = (comps, isSel, dim) => {
    const stock = slotStock(comps);
    let bg = 'rgba(255,255,255,0.82)';
    if (mode === 'stock') bg = comps.length ? STOCK[stock].color : 'rgba(255,255,255,0.55)';
    if (mode === 'fill') bg = comps.length ? '#2F5FA3' : 'rgba(255,255,255,0.5)';
    if (mode === 'value' && comps.length) {
      const t = maxValue > 0 ? Math.log1p(slotValue(comps)) / Math.log1p(maxValue) : 0;
      bg = hexCss(heatColor(t));
    }
    const tinted = mode !== 'real' && comps.length;
    return {
      position: 'relative',
      minWidth: 0,
      borderRadius: '3px',
      bgcolor: bg,
      color: tinted ? '#fff' : '#20242a',
      border: isSel ? '2px solid #E08A22' : '1px solid rgba(0,0,0,0.12)',
      boxShadow: isSel ? '0 0 0 3px rgba(224,138,34,0.28)' : 'inset 0 -2px 0 rgba(0,0,0,0.06)',
      opacity: dim ? 0.25 : 1,
      cursor: onPick ? 'pointer' : 'default',
      display: 'grid',
      placeItems: 'center',
      px: 0.25,
      transition: 'transform .15s ease, box-shadow .15s ease, background-color .3s ease, opacity .3s ease',
      '&:hover': onPick ? { transform: 'translateY(-1px)', boxShadow: '0 4px 10px rgba(0,0,0,0.18)' } : {},
      // Pull lip, like the real drawers.
      '&::before': rack.style === STYLES.SHELF ? {} : {
        content: '""', position: 'absolute', top: 2, left: '30%', right: '30%', height: 2, borderRadius: 1,
        bgcolor: 'rgba(0,0,0,0.18)',
      },
    };
  };

  return (
    <Box sx={{
      p: compact ? 0.75 : 1, borderRadius: '8px', bgcolor: frame, display: 'grid', gap: compact ? '3px' : '4px',
      boxShadow: '0 10px 24px -12px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.15)',
      maxWidth: compact ? 260 : Math.min(cols * 92 + 16, 720), mx: 'auto', width: '100%',
    }}>
      {!compact && (
        <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: ink, opacity: 0.85, letterSpacing: '0.06em', textAlign: 'center', mb: 0.25 }}>
          {rack.code}{rack.name ? ` · ${rack.name}` : ''}
        </Typography>
      )}
      {rows.map((r) => (
        <Box key={r.shelf} sx={{ display: 'grid', gridTemplateColumns: `repeat(${r.n}, minmax(0, 1fr))`, gap: compact ? '3px' : '4px', height: cellH * r.h }}>
          {Array.from({ length: r.n }, (_, i) => {
            const bin = i + 1;
            const comps = slots.get(`${r.shelf}-${bin}`)?.components || [];
            const isSel = selected && selected.rackCode === rack.code && selected.shelf === r.shelf && selected.bin === bin;
            const dim = filter && !comps.some(filter);
            const name = comps[0]?.componentName;
            const cell = (
              <Box
                key={bin}
                role={onPick ? 'button' : undefined}
                tabIndex={onPick ? 0 : undefined}
                onClick={() => onPick?.(r.shelf, bin)}
                onKeyDown={(e) => { if (onPick && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onPick(r.shelf, bin); } }}
                sx={drawerSx(comps, isSel, dim)}
              >
                {!compact && (
                  <Typography noWrap sx={{
                    fontSize: r.h > 1.2 ? '0.7rem' : '0.62rem', fontWeight: 600, lineHeight: 1.1, maxWidth: '100%',
                    fontFamily: name && mode === 'real' ? '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive' : 'inherit',
                    opacity: name ? 1 : 0.45,
                  }}>
                    {preview ? `S${r.shelf}-B${bin}` : (name || `S${r.shelf}-B${bin}`)}
                  </Typography>
                )}
                {comps.length > 0 && mode === 'real' && (
                  <Box sx={{ position: 'absolute', left: 3, top: 3, width: 5, height: 5, borderRadius: '50%', bgcolor: STOCK[slotStock(comps)].color }} />
                )}
              </Box>
            );
            if (preview || compact) return cell;
            return (
              <Tooltip
                key={bin}
                arrow
                disableInteractive
                title={(
                  <Box>
                    <b>Shelf {r.shelf} · Bin {bin}</b>
                    <Box>{comps.length ? comps.map((c) => `${c.componentName} (${c.quantity ?? 0})`).slice(0, 4).join(', ') : 'Empty'}</Box>
                  </Box>
                )}
              >
                {cell}
              </Tooltip>
            );
          })}
        </Box>
      ))}
    </Box>
  );
};

export default memo(CabinetFrontView);
