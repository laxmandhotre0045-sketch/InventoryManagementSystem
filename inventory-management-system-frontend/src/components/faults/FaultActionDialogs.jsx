import { useEffect, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
  MenuItem, Switch, TextField, Typography,
} from '@mui/material';
import { searchComponents } from '../../api/componentApi';
import { getEquipment } from '../../api/equipmentApi';
import { closeFault, replaceFault } from '../../api/faultApi';
import { colors } from '../../theme/tokens';

const errorText = (err, fallback) => {
  const data = err.response?.data;
  if (data?.message === 'Validation failed' && data?.data) return Object.values(data.data).join(' · ');
  return data?.message || fallback;
};

/** Take the replacement for a report that has none yet. */
export const ReplaceFaultDialog = ({ open, fault, onClose, onDone }) => {
  const isEquipment = fault?.itemType === 'EQUIPMENT';
  const [part, setPart] = useState(null);
  const [text, setText] = useState('');
  const [options, setOptions] = useState([]);
  const [equipment, setEquipment] = useState([]);
  const [unit, setUnit] = useState(null);
  const [qty, setQty] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !fault) return;
    setPart(null); setText(''); setUnit(null); setQty(fault.quantity || 1); setError('');
    if (isEquipment) {
      getEquipment({ page: 0, size: 500, sortBy: 'name', sortDir: 'asc' })
        .then((res) => setEquipment((res?.data?.content || []).filter((e) => e.id !== fault.equipmentId)))
        .catch(() => setEquipment([]));
    }
  }, [open, fault, isEquipment]);

  useEffect(() => {
    if (!open || isEquipment) return undefined;
    let live = true;
    const t = setTimeout(() => {
      searchComponents({ keyword: text || '', page: 0, size: 20, sortBy: 'componentName', sortDir: 'asc' })
        .then((res) => { if (live) setOptions((res?.data?.content || []).filter((c) => c.status !== 'ARCHIVED')); })
        .catch(() => { if (live) setOptions([]); });
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [text, open, isEquipment]);

  const submit = async () => {
    setSaving(true); setError('');
    try {
      const payload = isEquipment ? { equipmentId: unit?.id } : { componentId: part?.id || fault.componentId, quantity: Number(qty) };
      const res = await replaceFault(fault.id, payload);
      onDone?.(res?.message || 'Replacement taken', res?.data);
    } catch (err) {
      setError(errorText(err, 'Could not take the replacement'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={() => !saving && onClose()} maxWidth="xs" fullWidth>
      <DialogTitle>Replacement for {fault?.faultNumber}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2, pt: '8px !important' }}>
        <Typography sx={{ fontSize: '0.82rem', color: colors.textSecondary }}>
          Faulty: <b>{fault?.quantity} × {fault?.itemName}</b>
        </Typography>
        {isEquipment ? (
          <Autocomplete value={unit} onChange={(_, v) => setUnit(v)} options={equipment}
            getOptionLabel={(e) => (e ? `${e.name}${e.itemCode ? ` · ${e.itemCode}` : ''}` : '')}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            renderInput={(params) => <TextField {...params} label="Unit given instead" required />} />
        ) : (
          <>
            <Autocomplete value={part} onChange={(_, v) => setPart(v)} inputValue={text} onInputChange={(_, v) => setText(v)}
              options={options} filterOptions={(x) => x}
              getOptionLabel={(c) => (c ? `${c.componentName}${c.itemCode ? ` · ${c.itemCode}` : ''} (${c.quantity ?? 0} in stock)` : '')}
              isOptionEqualToValue={(a, b) => a.id === b.id}
              renderInput={(params) => <TextField {...params} label="Replacement part" placeholder={`Same part — ${fault?.itemName || ''}`} />} />
            <TextField label="Quantity" type="number" value={qty} inputProps={{ min: 1 }} onChange={(e) => setQty(e.target.value)}
              helperText="Taken out of stock and recorded against this report." />
          </>
        )}
        {error && <Alert severity="error">{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button variant="text" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" onClick={submit} disabled={saving || (isEquipment ? !unit : Number(qty) < 1)}>
          {saving ? 'Saving…' : 'Take replacement'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

const RESOLUTIONS = [
  { code: 'SCRAPPED', label: 'Scrapped', help: 'Thrown away. Equipment is set to Retired.' },
  { code: 'RETURNED_TO_SUPPLIER', label: 'Returned to supplier', help: 'Sent back (RMA / warranty). Equipment is set to Inactive.' },
  { code: 'REPAIRED', label: 'Repaired', help: 'Works again. Equipment goes back to its earlier status.' },
  { code: 'NO_FAULT_FOUND', label: 'No fault found', help: 'Tested fine. Equipment goes back to its earlier status.' },
];

/** What finally happened to the faulty item. */
export const CloseFaultDialog = ({ open, fault, onClose, onDone }) => {
  const [resolution, setResolution] = useState('SCRAPPED');
  const [note, setNote] = useState('');
  const [restock, setRestock] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const isComponent = fault?.itemType === 'COMPONENT';
  const canRestock = isComponent && (resolution === 'REPAIRED' || resolution === 'NO_FAULT_FOUND');

  useEffect(() => { if (open) { setResolution('SCRAPPED'); setNote(''); setRestock(false); setError(''); } }, [open]);

  const submit = async () => {
    setSaving(true); setError('');
    try {
      const res = await closeFault(fault.id, { resolution, note: note.trim() || null, returnToStock: canRestock && restock });
      onDone?.(res?.message || 'Closed', res?.data);
    } catch (err) {
      setError(errorText(err, 'Could not close the report'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={() => !saving && onClose()} maxWidth="xs" fullWidth>
      <DialogTitle>Close {fault?.faultNumber}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2, pt: '8px !important' }}>
        <Typography sx={{ fontSize: '0.82rem', color: colors.textSecondary }}>
          What happened to <b>{fault?.quantity} × {fault?.itemName}</b>?
        </Typography>
        <TextField select label="Outcome" value={resolution} onChange={(e) => setResolution(e.target.value)}
          helperText={RESOLUTIONS.find((r) => r.code === resolution)?.help}>
          {RESOLUTIONS.map((r) => <MenuItem key={r.code} value={r.code}>{r.label}</MenuItem>)}
        </TextField>
        {canRestock && (
          <FormControlLabel control={<Switch checked={restock} onChange={(e) => setRestock(e.target.checked)} />}
            label={<Box><Typography sx={{ fontSize: '0.85rem' }}>Put the {fault?.quantity} unit(s) back in stock</Typography>
              <Typography sx={{ fontSize: '0.72rem', color: colors.textSecondary }}>Recorded as a stock-in against this report.</Typography></Box>} />
        )}
        <TextField label="Note (optional)" multiline minRows={2} value={note} onChange={(e) => setNote(e.target.value)}
          inputProps={{ maxLength: 1000 }} placeholder="e.g. RMA #4471 · replaced the fuse" />
        {error && <Alert severity="error">{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button variant="text" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" onClick={submit} disabled={saving}>{saving ? 'Saving…' : 'Close report'}</Button>
      </DialogActions>
    </Dialog>
  );
};
