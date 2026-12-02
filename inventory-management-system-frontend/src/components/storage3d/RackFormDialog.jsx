import { useEffect, useState } from 'react';
import {
  Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField,
  ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import { Archive, Check, Columns3 } from 'lucide-react';
import CabinetFrontView from './CabinetFrontView';
import { FRAME_SWATCHES, PRESETS, STYLES, rackRows, rowLayoutError } from './rackModel';
import { colors } from '../../theme/tokens';

export const emptyRackForm = {
  code: '', name: '', style: STYLES.CABINET, frameColor: '#F2B817', rowLayout: '6,6,6,6,6,6,6,6,6,6',
  stackOn: '', posX: '', posZ: '', rotationDeg: 0, notes: '',
};

/** Form values for an existing rack from the layout API. */
export const rackToForm = (r) => ({
  id: r.id,
  code: r.code,
  name: r.name || '',
  style: r.style || STYLES.CABINET,
  frameColor: r.frameColor || (r.style === STYLES.SHELF ? '#22497F' : '#1F2023'),
  rowLayout: r.rowLayout || rackRows(r).map((x) => x.n).join(','),
  stackOn: r.stackOn || '',
  posX: r.posX ?? '',
  posZ: r.posZ ?? '',
  rotationDeg: r.rotationDeg ?? 0,
  notes: r.notes || '',
});

/**
 * Add / edit a storage unit. Pick a preset that matches a real organiser, tweak the
 * drawers per row, and watch the front-view preview update as you type.
 */
const RackFormDialog = ({ open, initial, otherRacks = [], onClose, onSave }) => {
  const [f, setF] = useState(initial || emptyRackForm);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) setF(initial || emptyRackForm); }, [open, initial]);

  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e?.target ? e.target.value : e }));
  const layoutErr = rowLayoutError(f.rowLayout);
  const rows = layoutErr ? [] : rackRows({ rowLayout: f.rowLayout });
  const drawers = rows.reduce((n, r) => n + r.n, 0);
  const preview = { code: f.code || 'NEW', name: f.name, style: f.style, frameColor: f.frameColor, rowLayout: layoutErr ? '1' : f.rowLayout, slots: [] };

  const submit = async () => {
    setSaving(true);
    try { await onSave(f); } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ pb: 1 }}>{f.id ? `Edit unit ${f.code}` : 'Add storage unit'}</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1.1fr 1fr' }, gap: 3, pt: 1 }}>
          {/* ---- form ---- */}
          <Box sx={{ display: 'grid', gap: 2, alignContent: 'start' }}>
            <Box>
              <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: colors.textSecondary, mb: 0.75 }}>Start from</Typography>
              <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                {PRESETS.map((p) => {
                  const active = p.rowLayout === f.rowLayout && p.frameColor === f.frameColor && p.style === f.style;
                  return (
                    <Chip
                      key={p.id} size="small" label={p.label} clickable
                      icon={<Box sx={{ width: 10, height: 10, borderRadius: '3px', bgcolor: p.frameColor, ml: '6px !important', border: '1px solid rgba(0,0,0,0.15)' }} />}
                      onClick={() => setF((x) => ({ ...x, style: p.style, frameColor: p.frameColor, rowLayout: p.rowLayout }))}
                      variant={active ? 'filled' : 'outlined'}
                      color={active ? 'primary' : 'default'}
                    />
                  );
                })}
              </Box>
            </Box>

            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 1.5 }}>
              <TextField label="Unit code" required value={f.code} onChange={set('code')} helperText="Same as Rack No on parts" autoFocus={!f.id} />
              <TextField label="Name" value={f.name} onChange={set('name')} placeholder="e.g. ICs & transistors" />
            </Box>

            <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
              <ToggleButtonGroup size="small" exclusive value={f.style} onChange={(_, v) => v && setF((x) => ({ ...x, style: v }))}>
                <ToggleButton value={STYLES.CABINET} sx={{ gap: 0.75, px: 1.5 }}><Archive size={15} />Drawer cabinet</ToggleButton>
                <ToggleButton value={STYLES.SHELF} sx={{ gap: 0.75, px: 1.5 }}><Columns3 size={15} />Open shelf</ToggleButton>
              </ToggleButtonGroup>
              <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center' }}>
                {FRAME_SWATCHES.map((c) => (
                  <Tooltip key={c} title={c}>
                    <Box
                      component="button" type="button" onClick={() => setF((x) => ({ ...x, frameColor: c }))}
                      aria-label={`Frame colour ${c}`}
                      sx={{
                        width: 22, height: 22, borderRadius: '6px', bgcolor: c, cursor: 'pointer', p: 0, display: 'grid', placeItems: 'center',
                        border: f.frameColor?.toLowerCase() === c.toLowerCase() ? `2px solid ${colors.primary}` : '1px solid rgba(0,0,0,0.15)',
                        color: c === '#F4F2EE' || c === '#F2B817' ? '#222' : '#fff',
                      }}
                    >
                      {f.frameColor?.toLowerCase() === c.toLowerCase() && <Check size={12} />}
                    </Box>
                  </Tooltip>
                ))}
                <Box component="input" type="color" value={f.frameColor || '#1F2023'} onChange={set('frameColor')}
                  sx={{ width: 26, height: 26, p: 0, border: 0, bgcolor: 'transparent', cursor: 'pointer' }} aria-label="Custom frame colour" />
              </Box>
            </Box>

            <TextField
              label="Drawers per row (top → bottom)"
              value={f.rowLayout}
              onChange={set('rowLayout')}
              error={!!layoutErr}
              helperText={layoutErr || `${rows.length} rows · ${drawers} drawers. Add "x1.5" for a taller row, e.g. 6,6,3x1.5`}
              InputProps={{ sx: { fontFamily: 'ui-monospace, Consolas, monospace' } }}
            />

            <Box sx={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 1fr 1fr', gap: 1.5 }}>
              <TextField select label="Stands on" value={f.stackOn} onChange={set('stackOn')}>
                <MenuItem value="">Floor</MenuItem>
                {otherRacks.filter((c) => c !== f.code).map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
              </TextField>
              <TextField label="X (m)" type="number" value={f.posX} onChange={set('posX')} disabled={!!f.stackOn} placeholder="auto" />
              <TextField label="Z (m)" type="number" value={f.posZ} onChange={set('posZ')} disabled={!!f.stackOn} placeholder="auto" />
              <TextField label="Rotate °" type="number" value={f.rotationDeg} onChange={set('rotationDeg')} disabled={!!f.stackOn} />
            </Box>
            <TextField label="Notes" value={f.notes} onChange={set('notes')} placeholder="Where it is, who owns it…" />
          </Box>

          {/* ---- live preview ---- */}
          <Box sx={{ p: 2, borderRadius: 2, bgcolor: colors.canvas, border: `1px solid ${colors.border}`, display: 'grid', alignContent: 'center', minHeight: 280 }}>
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: colors.textSecondary, mb: 1.5, textAlign: 'center' }}>
              Front view preview — shelf 1 is the bottom row, bin 1 the left drawer
            </Typography>
            <CabinetFrontView rack={preview} preview />
          </Box>
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={submit} disabled={!f.code.trim() || !!layoutErr || saving}>
          {saving ? 'Saving…' : 'Save unit'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default RackFormDialog;
