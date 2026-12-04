import { useRef, useState } from 'react';
import {
  Box, Button, Checkbox, Chip, IconButton, LinearProgress, TextField, Tooltip, Typography,
} from '@mui/material';
import {
  ChevronLeft, ChevronRight, History, ListChecks, Navigation, PackageCheck, Route, Trash2, Upload, X,
} from 'lucide-react';
import { checkBom } from '../../api/bomApi';
import { STOCK, itemStock, slotCode } from './rackModel';
import { colors } from '../../theme/tokens';

/**
 * Pick list: the parts to collect, in the order to walk. Parts come from the search
 * list (+), an open drawer, or a BOM Excel. The 3D view draws the route on the floor.
 *
 * items     — [{ componentId, qty, name, picked }] (what the user collected)
 * route     — wh.setRoute() result: stops in walking order + missing parts + length
 * current   — index of the stop the camera is at (-1 before starting)
 * byId      — Map componentId → component (live stock, unit, codes)
 * canConfirm — user may take stock out (STOCK_ADJUST); onConfirm opens the confirm dialog
 */
const PickListPanel = ({
  items, route, current, byId, onChange, onGo, onNext, onPrev, onToast,
  canConfirm, onConfirm, onHistory,
}) => {
  const fileRef = useRef(null);
  const [boards, setBoards] = useState(1);
  const [busy, setBusy] = useState(false);

  const itemOf = new Map(items.map((i) => [String(i.componentId), i]));
  const stops = route?.stops || [];
  const picked = stops.filter((s) => itemOf.get(String(s.componentId))?.picked).length;
  const pct = stops.length ? Math.round((picked / stops.length) * 100) : 0;

  const update = (componentId, patch) => onChange(items.map((i) => (String(i.componentId) === String(componentId) ? { ...i, ...patch } : i)));
  const remove = (componentId) => onChange(items.filter((i) => String(i.componentId) !== String(componentId)));

  const importBom = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const res = await checkBom(file, Math.max(1, Number(boards) || 1));
      const lines = res?.data?.lines || [];
      const usable = lines.filter((l) => l.componentId);
      const next = [...items];
      for (const l of usable) {
        const have = next.find((i) => String(i.componentId) === String(l.componentId));
        const qty = l.requiredQuantity || l.quantityPerBoard || 1;
        if (have) have.qty = (have.qty || 0) + qty;
        else next.push({ componentId: l.componentId, qty, name: l.componentName, picked: false });
      }
      onChange(next);
      const skipped = lines.length - usable.length;
      onToast(`Added ${usable.length} part${usable.length === 1 ? '' : 's'} from ${file.name}${skipped ? ` · ${skipped} line(s) not in inventory` : ''}`);
    } catch (err) {
      onToast(err.response?.data?.message || 'Could not read that BOM file.');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const nextLabel = current < 0 ? 'Start picking' : (picked >= stops.length ? 'Done' : 'Picked · next');

  return (
    <Box sx={{ p: 2, display: 'grid', gap: 1.5 }}>
      {/* Add from a BOM */}
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => importBom(e.target.files?.[0])} />
        <Button size="small" variant="outlined" startIcon={<Upload size={15} />} disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? 'Reading BOM…' : 'Add from BOM'}
        </Button>
        <TextField size="small" type="number" label="Boards" value={boards} onChange={(e) => setBoards(e.target.value)}
          inputProps={{ min: 1, max: 999 }} sx={{ width: 84 }} />
        <Box sx={{ flex: 1 }} />
        {items.length > 0 && (
          <Tooltip title="Clear pick list">
            <IconButton size="small" onClick={() => onChange([])}><Trash2 size={15} /></IconButton>
          </Tooltip>
        )}
      </Box>

      {!items.length && (
        <Typography sx={{ fontSize: '0.78rem', color: colors.textMuted, lineHeight: 1.6 }}>
          Collect parts with the <b>+</b> next to search results or in an open drawer, or add a BOM Excel.
          The room then shows the shortest walk past every drawer, and <b>N</b> / <b>P</b> step through them.
        </Typography>
      )}

      {stops.length > 0 && (
        <Box sx={{ p: 1.25, borderRadius: 2, bgcolor: colors.canvas, border: `1px solid ${colors.border}` }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.75 }}>
            <Route size={15} color={colors.accent} />
            <Typography sx={{ fontSize: '0.78rem', fontWeight: 650 }}>
              {stops.length} stop{stops.length === 1 ? '' : 's'} · {route.length.toFixed(1)} m walk
            </Typography>
            <Box sx={{ flex: 1 }} />
            <Typography sx={{ fontSize: '0.72rem', color: colors.textSecondary }}>{picked}/{stops.length} picked</Typography>
          </Box>
          <LinearProgress variant="determinate" value={pct}
            sx={{ height: 6, borderRadius: 3, bgcolor: '#E7E5E0', '& .MuiLinearProgress-bar': { bgcolor: colors.success, borderRadius: 3 } }} />
          <Box sx={{ display: 'flex', gap: 1, mt: 1.25 }}>
            <Tooltip title="Previous stop (P)">
              <span><IconButton size="small" disabled={current <= 0} onClick={onPrev} sx={{ border: `1px solid ${colors.border}`, borderRadius: '8px' }}><ChevronLeft size={16} /></IconButton></span>
            </Tooltip>
            <Button fullWidth size="small" variant="contained" onClick={onNext}
              startIcon={current < 0 ? <Navigation size={15} /> : <ListChecks size={15} />}
              endIcon={current >= 0 && picked < stops.length ? <ChevronRight size={15} /> : null}>
              {nextLabel} <Box component="span" sx={{ opacity: 0.7, ml: 0.5 }}>(N)</Box>
            </Button>
          </Box>
        </Box>
      )}

      {stops.length > 0 && (
        <Box sx={{ display: 'grid', gap: 0.5, maxHeight: 300, overflowY: 'auto' }}>
          {stops.map((s, i) => {
            const it = itemOf.get(String(s.componentId)) || {};
            const c = byId.get(String(s.componentId));
            const have = c?.quantity ?? 0;
            const short = (it.qty || 0) > have;
            const cur = i === current;
            return (
              <Box key={s.componentId} sx={{
                display: 'flex', alignItems: 'center', gap: 1, p: 0.75, borderRadius: 1.5,
                border: `1px solid ${cur ? colors.accent : 'transparent'}`, bgcolor: cur ? colors.accentSoft : 'transparent',
                opacity: it.picked && !cur ? 0.6 : 1, transition: 'all .2s ease',
              }}>
                <Box component="button" type="button" onClick={() => onGo(i)} aria-label={`Go to stop ${i + 1}`}
                  sx={{
                    width: 24, height: 24, flex: 'none', borderRadius: '50%', border: 0, cursor: 'pointer', color: '#fff',
                    fontWeight: 700, fontSize: '0.72rem', bgcolor: it.picked ? colors.success : cur ? colors.accent : colors.primary,
                  }}>
                  {i + 1}
                </Box>
                <Box sx={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => onGo(i)}>
                  <Typography noWrap sx={{ fontSize: '0.8rem', fontWeight: 600, textDecoration: it.picked ? 'line-through' : 'none' }}>
                    {c?.componentName || it.name || `#${s.componentId}`}
                  </Typography>
                  <Typography noWrap sx={{ fontSize: '0.7rem', color: colors.textSecondary, fontFamily: 'ui-monospace, Consolas, monospace' }}>
                    {slotCode(s.rackCode, s.shelf, s.bin)}
                  </Typography>
                </Box>
                <Tooltip title={short ? `Only ${have} in stock` : `${have} in stock`}>
                  <Chip size="small" label={`× ${it.qty || 1}`}
                    sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700, bgcolor: short ? STOCK.out.color : STOCK[c ? itemStock(c) : 'empty'].color, color: '#fff' }} />
                </Tooltip>
                <Checkbox size="small" checked={!!it.picked} onChange={(e) => update(s.componentId, { picked: e.target.checked })}
                  inputProps={{ 'aria-label': 'Picked' }} sx={{ p: 0.25 }} />
                <IconButton size="small" onClick={() => remove(s.componentId)} aria-label="Remove" sx={{ p: 0.25 }}><X size={13} /></IconButton>
              </Box>
            );
          })}
        </Box>
      )}

      {/* Finish: take the parts out of stock for real, and see past picks. */}
      <Box sx={{ display: 'flex', gap: 1 }}>
        {stops.length > 0 && (
          <Tooltip title={canConfirm ? 'Take the picked parts out of stock (recorded in history and audit log)' : 'You need the Stock adjust permission'}>
            <span style={{ flex: 1, display: 'flex' }}>
              <Button fullWidth size="small" variant="outlined" color="success" startIcon={<PackageCheck size={15} />}
                disabled={!canConfirm} onClick={onConfirm}>
                Confirm & update stock
              </Button>
            </span>
          </Tooltip>
        )}
        <Button size="small" startIcon={<History size={15} />} onClick={onHistory} sx={{ flex: stops.length ? 'none' : 1 }}>
          History
        </Button>
      </Box>

      {route?.missing?.length > 0 && (
        <Box>
          <Typography sx={{ fontSize: '0.72rem', fontWeight: 650, color: colors.warning, mb: 0.5 }}>
            Not in a drawer ({route.missing.length})
          </Typography>
          {route.missing.map((m) => {
            const it = itemOf.get(String(m.componentId)) || {};
            const c = byId.get(String(m.componentId));
            return (
              <Box key={m.componentId} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.25 }}>
                <Typography noWrap sx={{ flex: 1, fontSize: '0.75rem' }}>
                  {c?.componentName || it.name || `#${m.componentId}`}
                  <Box component="span" sx={{ color: colors.textMuted }}>
                    {' · '}{m.reason === 'noBin' ? `on ${c?.rackCode || 'a unit'}, drawer not set` : 'not in any unit'}
                  </Box>
                </Typography>
                <IconButton size="small" onClick={() => remove(m.componentId)} aria-label="Remove" sx={{ p: 0.25 }}><X size={13} /></IconButton>
              </Box>
            );
          })}
        </Box>
      )}
    </Box>
  );
};

export default PickListPanel;
