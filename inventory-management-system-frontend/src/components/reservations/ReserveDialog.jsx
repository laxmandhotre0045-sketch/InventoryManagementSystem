import { useEffect, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress, TextField, Typography,
} from '@mui/material';
import { BookmarkCheck } from 'lucide-react';
import { getComponents } from '../../api/componentApi';
import { createReservation, getItemReservations, updateReservation } from '../../api/reservationApi';
import { colors, fade } from '../../theme/tokens';

const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const errText = (e) => e?.response?.data?.message || 'Something went wrong';

/** Where an item's stock stands: on hand, for projects, reserved, free. */
export const FreeBar = ({ a, adding = 0 }) => {
  if (!a) return null;
  const total = Math.max(a.onHand, 1);
  const seg = (n, c) => <Box sx={{ width: `${Math.min(n / total, 1) * 100}%`, bgcolor: c, transition: 'width .4s' }} />;
  const free = Math.max(a.free - adding, 0);
  return (
    <Box>
      <Box sx={{ display: 'flex', height: 10, borderRadius: 5, overflow: 'hidden', bgcolor: fade(colors.success, 0.18) }}>
        {seg(a.forProjects, '#B45FA8')}{seg(a.held, '#3D74C4')}{seg(Math.min(adding, a.free), '#E08A22')}
      </Box>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mt: 0.75, fontSize: '0.72rem', color: colors.textSecondary }}>
        <span><b>{a.onHand}</b> on hand</span>
        {a.forProjects > 0 && <span style={{ color: '#B45FA8' }}>■ {a.forProjects} for projects</span>}
        <span style={{ color: '#3D74C4' }}>■ {a.held} reserved</span>
        {adding > 0 && <span style={{ color: '#E08A22' }}>■ {adding} this one</span>}
        <span style={{ color: colors.success }}>■ {free} free</span>
      </Box>
    </Box>
  );
};

/** Create or edit a reservation. `item` presets the item; `edit` is an existing reservation. */
const ReserveDialog = ({ open, onClose, onSaved, item, edit }) => {
  const [items, setItems] = useState([]);
  const [picked, setPicked] = useState(null);
  const [avail, setAvail] = useState(null);
  const [f, setF] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setF(edit ? {
      quantity: edit.quantity, reservedFor: edit.reservedFor, reference: edit.reference || '',
      neededBy: edit.neededBy || '', holdUntil: edit.holdUntil || '', note: edit.note || '',
    } : { quantity: '', reservedFor: '', reference: '', neededBy: '', holdUntil: plusDays(14), note: '' });
    const pre = edit ? { id: edit.componentId, componentName: edit.componentName, itemCode: edit.itemCode } : item || null;
    setPicked(pre);
    if (!pre) getComponents({ page: 0, size: 500 }).then((r) => setItems(r.data?.content || [])).catch(() => setItems([]));
  }, [open, edit, item]);

  useEffect(() => {
    if (!open || !picked?.id) { setAvail(null); return; }
    getItemReservations(picked.id).then(setAvail).catch(() => setAvail(null));
  }, [open, picked]);

  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const qty = Number(f.quantity) || 0;
  const extra = edit ? Math.max(qty - edit.quantity, 0) : qty;
  const over = avail && extra > avail.free;

  const save = async () => {
    setBusy(true); setError('');
    const body = {
      componentId: picked?.id, quantity: qty, reservedFor: f.reservedFor, reference: f.reference,
      neededBy: f.neededBy || null, holdUntil: f.holdUntil || null, note: f.note,
    };
    try {
      const r = edit ? await updateReservation(edit.id, body) : await createReservation(body);
      onSaved?.(r);
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      {busy && <LinearProgress />}
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <BookmarkCheck size={20} color={colors.primary} /> {edit ? `Change ${edit.refNo}` : 'Reserve stock'}
      </DialogTitle>
      <DialogContent>
        <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary, mb: 2 }}>
          Sets units aside for a customer, order or job. Stock only goes out when you deliver it.
        </Typography>
        {!edit && !item ? (
          <Autocomplete options={items} value={picked} onChange={(_, v) => setPicked(v)}
            getOptionLabel={(o) => `${o.componentName}${o.itemCode ? ` · ${o.itemCode}` : ''}`}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            renderOption={(p, o) => (
              <li {...p} key={o.id}><Box sx={{ flex: 1 }}>{o.componentName}<Typography component="span" sx={{ fontSize: '0.75rem', color: colors.textMuted }}> · {o.itemCode}</Typography></Box>
                <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{o.quantity} {o.unit || ''}</Typography></li>
            )}
            renderInput={(p) => <TextField {...p} label="Item" size="small" autoFocus />} sx={{ mb: 2 }} />
        ) : (
          <Typography sx={{ fontWeight: 700, mb: 1.5 }}>{picked?.componentName} <span style={{ color: colors.textMuted, fontWeight: 500 }}>· {picked?.itemCode}</span></Typography>
        )}
        {avail && <Box sx={{ mb: 2 }}><FreeBar a={avail} adding={over ? 0 : extra} /></Box>}
        <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,2fr)', gap: 1.5 }}>
          <TextField size="small" label={`Quantity${avail?.unit ? ` (${avail.unit})` : ''}`} type="number" value={f.quantity || ''} onChange={set('quantity')}
            error={!!over} helperText={over ? `Only ${avail.free} free` : ' '} inputProps={{ min: 1 }} />
          <TextField size="small" label="Reserved for" placeholder="Customer, job or person" value={f.reservedFor || ''} onChange={set('reservedFor')} helperText=" " />
          <TextField size="small" label="Order / ref no." value={f.reference || ''} onChange={set('reference')} />
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
            <TextField size="small" label="Needed by" type="date" value={f.neededBy || ''} onChange={set('neededBy')} InputLabelProps={{ shrink: true }} />
            <TextField size="small" label="Hold until" type="date" value={f.holdUntil || ''} onChange={set('holdUntil')} InputLabelProps={{ shrink: true }}
              inputProps={{ min: today() }} />
          </Box>
          <TextField size="small" label="Note" value={f.note || ''} onChange={set('note')} sx={{ gridColumn: '1 / -1' }} multiline minRows={1} />
        </Box>
        <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted, mt: 1 }}>
          After "hold until" the reservation expires and its units are free again. Leave it empty to hold until delivered.
        </Typography>
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={busy || !picked || qty <= 0 || !f.reservedFor?.trim() || !!over}>
          {edit ? 'Save' : `Reserve ${qty || ''}`}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ReserveDialog;
