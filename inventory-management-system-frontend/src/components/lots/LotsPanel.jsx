import { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, LinearProgress, MenuItem, TextField, Tooltip, Typography,
} from '@mui/material';
import { keyframes } from '@mui/system';
import {
  PackagePlus, Tag, Pencil, ShieldBan, ShieldCheck, Trash2, LogOut, Plus, X, CalendarClock, History, Barcode,
} from 'lucide-react';
import { getItemLots, issueLots, labelLots, receiveLots, updateLot, writeOffLot } from '../../api/lotApi';
import { expiryTone } from '../../utils/expiry';
import { formatDate, formatShortDateTime } from '../../utils/dates';
import { colors, fade } from '../../theme/tokens';

const rise = keyframes`from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; }`;
const blankRow = () => ({ lotNo: '', expiryDate: '', manufacturedDate: '', quantity: '' });
const MOVE_LABEL = { IN: 'Received', OUT: 'Out', LABEL: 'Labelled', EDIT: 'Edited' };

/** Batch / serial entry: receiving new stock, or labelling stock that has no batch yet. */
const EntryDialog = ({ mode, data, onClose, onDone, notify }) => {
  const serial = data.tracking === 'SERIAL';
  const [rows, setRows] = useState([blankRow()]);
  const [serials, setSerials] = useState('');
  const [busy, setBusy] = useState(false);
  const list = serial
    ? serials.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean).map((s) => ({ lotNo: s, quantity: 1, expiryDate: rows[0].expiryDate || null }))
    : rows.filter((r) => r.lotNo.trim() || Number(r.quantity) > 0).map((r) => ({
      lotNo: r.lotNo.trim(), quantity: Number(r.quantity) || 0, expiryDate: r.expiryDate || null, manufacturedDate: r.manufacturedDate || null,
    }));
  const total = list.reduce((a, r) => a + r.quantity, 0);
  const over = mode === 'label' && total > data.unassigned;
  const set = (i, patch) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = async () => {
    setBusy(true);
    try {
      const body = { componentId: data.componentId, lots: list };
      const res = mode === 'receive' ? await receiveLots(body) : await labelLots(body);
      notify(mode === 'receive' ? `Received ${total} into ${list.length} ${serial ? 'serial number' : 'batch'}${list.length === 1 ? '' : 'es'}` : `Labelled ${total}`);
      onDone(res);
    } catch (e) {
      notify(e.response?.data?.message || 'Could not save', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        {mode === 'receive' ? <PackagePlus size={20} /> : <Tag size={20} />}
        {mode === 'receive' ? (serial ? 'Receive by serial number' : 'Receive a batch') : (serial ? 'Record serial numbers' : 'Label existing stock')}
      </DialogTitle>
      <DialogContent>
        <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary, mb: 2 }}>
          {mode === 'receive'
            ? 'Adds stock and records which batch it came in.'
            : `${data.unassigned} in stock have no ${serial ? 'serial number' : 'batch'} yet. This only labels them — the quantity doesn't change.`}
        </Typography>
        {serial ? (
          <>
            <TextField fullWidth multiline minRows={5} autoFocus label="Serial numbers" placeholder={'One per line — or scan them one after another\nSN-1001\nSN-1002'}
              value={serials} onChange={(e) => setSerials(e.target.value)} inputProps={{ 'data-barcode-input': true }} />
            {data.trackExpiry && (
              <TextField type="date" label="Expiry (all)" InputLabelProps={{ shrink: true }} sx={{ mt: 2 }} value={rows[0].expiryDate}
                onChange={(e) => set(0, { expiryDate: e.target.value })} />
            )}
          </>
        ) : (
          <Box sx={{ display: 'grid', gap: 1.25 }}>
            {rows.map((r, i) => (
              <Box key={i} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', sm: data.trackExpiry ? '1.3fr 1fr 1fr .8fr auto' : '2fr 1fr .8fr auto' }, gap: 1, alignItems: 'center',
                animation: `${rise} .25s ease both` }}>
                <TextField size="small" label="Batch / lot no." value={r.lotNo} autoFocus={i === rows.length - 1} onChange={(e) => set(i, { lotNo: e.target.value })} />
                {data.trackExpiry && <TextField size="small" type="date" label="Expiry" InputLabelProps={{ shrink: true }} value={r.expiryDate} onChange={(e) => set(i, { expiryDate: e.target.value })} />}
                <TextField size="small" type="date" label="Made on" InputLabelProps={{ shrink: true }} value={r.manufacturedDate} onChange={(e) => set(i, { manufacturedDate: e.target.value })} />
                <TextField size="small" type="number" label="Qty" inputProps={{ min: 1 }} value={r.quantity} onChange={(e) => set(i, { quantity: e.target.value })} />
                <IconButton size="small" disabled={rows.length === 1} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}><X size={15} /></IconButton>
              </Box>
            ))}
            <Button size="small" startIcon={<Plus size={14} />} onClick={() => setRows((rs) => [...rs, blankRow()])} sx={{ justifySelf: 'start' }}>Another batch</Button>
          </Box>
        )}
        <Box sx={{ mt: 2, p: 1.25, borderRadius: 2, bgcolor: fade(over ? colors.danger : colors.primary, 0.07), color: over ? colors.danger : colors.primary, fontSize: '0.8125rem', fontWeight: 600 }}>
          {list.length} {serial ? 'serial number' : 'batch'}{list.length === 1 ? '' : 'es'} · {total} {data.unit || 'units'}
          {mode === 'label' && ` of ${data.unassigned} unlabelled`}
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={busy || !list.length || total <= 0 || over || list.some((r) => !r.lotNo || r.quantity <= 0)} onClick={save}>
          {busy ? 'Saving…' : mode === 'receive' ? `Receive ${total}` : `Label ${total}`}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

/** Item page → Batches tab (F13). */
const LotsPanel = ({ componentId, unit, canAdjust, onChanged, notify }) => {
  const [data, setData] = useState(null);
  const [entry, setEntry] = useState(null);
  const [edit, setEdit] = useState(null);
  const [act, setAct] = useState(null); // {lot, kind: 'issue'|'writeoff', quantity, reason}
  const [busy, setBusy] = useState(false);
  const [showEmpty, setShowEmpty] = useState(false);

  const load = useCallback(() => getItemLots(componentId).then(setData).catch(() => setData(false)), [componentId]);
  useEffect(() => { load(); }, [load]);
  const done = (res) => { if (res) setData(res); else load(); setEntry(null); setEdit(null); setAct(null); onChanged?.(); };

  if (data === null) return <LinearProgress />;
  if (data === false) return <Alert severity="error">Could not load batches.</Alert>;

  const serial = data.tracking === 'SERIAL';
  const word = serial ? 'serial number' : 'batch';
  const lots = data.lots.filter((l) => showEmpty || l.quantity > 0);
  const empties = data.lots.filter((l) => l.quantity === 0).length;
  const inLots = data.lots.reduce((a, l) => a + l.quantity, 0);
  const max = Math.max(1, ...data.lots.map((l) => l.quantity));
  const full = { ...data, unit };

  const saveEdit = async () => {
    setBusy(true);
    try {
      await updateLot(edit.id, { lotNo: edit.lotNo, expiryDate: edit.expiryDate || null, manufacturedDate: edit.manufacturedDate || null, status: edit.status, note: edit.note });
      notify(`${serial ? 'Serial number' : 'Batch'} saved`);
      done();
    } catch (e) {
      notify(e.response?.data?.message || 'Could not save', 'error');
    } finally {
      setBusy(false);
    }
  };
  const toggleQuarantine = async (l) => {
    try {
      await updateLot(l.id, { lotNo: l.lotNo, expiryDate: l.expiryDate, manufacturedDate: l.manufacturedDate, note: l.note, status: l.status === 'QUARANTINE' ? 'ACTIVE' : 'QUARANTINE' });
      notify(l.status === 'QUARANTINE' ? `${l.lotNo} released` : `${l.lotNo} on hold — it won't be used automatically`);
      done();
    } catch (e) {
      notify(e.response?.data?.message || 'Could not change', 'error');
    }
  };
  const runAct = async () => {
    setBusy(true);
    try {
      const q = Number(act.quantity);
      const res = act.kind === 'issue'
        ? await issueLots({ componentId, picks: [{ lotId: act.lot.id, quantity: q }], remarks: `From ${word} ${act.lot.lotNo}` })
        : await writeOffLot(act.lot.id, { quantity: q, reason: act.reason });
      notify(act.kind === 'issue' ? `Took ${q} from ${act.lot.lotNo}` : `Wrote off ${q} from ${act.lot.lotNo}`);
      done(res);
    } catch (e) {
      notify(e.response?.data?.message || 'Could not do that', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', gap: 1.25, flexWrap: 'wrap', alignItems: 'center', mb: 2 }}>
        {[
          [`${data.lots.filter((l) => l.quantity > 0).length}`, `${word}${data.lots.filter((l) => l.quantity > 0).length === 1 ? '' : 'es'} in stock`, colors.primary],
          [`${inLots}`, `${unit || 'units'} labelled`, colors.success],
          [`${data.unassigned}`, `without a ${word}`, data.unassigned ? colors.warning : colors.textMuted],
        ].map(([v, l, c]) => (
          <Box key={l} sx={{ px: 1.5, py: 1, borderRadius: 2, bgcolor: fade(c, 0.08), border: `1px solid ${fade(c, 0.2)}` }}>
            <Typography sx={{ fontSize: '1.125rem', fontWeight: 800, color: c, lineHeight: 1.1 }}>{v}</Typography>
            <Typography sx={{ fontSize: '0.7rem', color: colors.textSecondary }}>{l}</Typography>
          </Box>
        ))}
        <Box sx={{ flex: 1 }} />
        {canAdjust && data.unassigned > 0 && <Button variant="outlined" startIcon={<Tag size={15} />} onClick={() => setEntry('label')}>Label {data.unassigned} unlabelled</Button>}
        {canAdjust && <Button variant="contained" startIcon={<PackagePlus size={16} />} onClick={() => setEntry('receive')}>Receive {serial ? 'by serial' : 'a batch'}</Button>}
      </Box>

      {lots.length === 0 && (
        <Box sx={{ textAlign: 'center', py: 4, color: colors.textMuted }}>
          <Barcode size={28} />
          <Typography sx={{ mt: 1, fontSize: '0.875rem' }}>No {word}es yet. Receive stock by {word}, or label what you already have.</Typography>
        </Box>
      )}
      <Box sx={{ display: 'grid', gap: 1 }}>
        {lots.map((l, i) => {
          const t = expiryTone(l.daysLeft, !!l.expiryDate);
          const held = l.status === 'QUARANTINE';
          return (
            <Box key={l.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', p: 1.25, pl: 1.5, borderRadius: 2.5, border: `1px solid ${colors.border}`,
              borderLeft: `4px solid ${held ? colors.textMuted : t.color}`, opacity: l.quantity === 0 ? 0.55 : 1, animation: `${rise} .3s ease both`, animationDelay: `${Math.min(i, 12) * 0.03}s` }}>
              <Box sx={{ minWidth: 150, flex: '1 1 150px' }}>
                <Typography sx={{ fontWeight: 800, fontFamily: 'ui-monospace, Consolas, monospace', fontSize: '0.875rem' }}>{l.lotNo}</Typography>
                <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted }}>
                  {l.manufacturedDate ? `Made ${formatDate(l.manufacturedDate)} · ` : ''}received {l.receivedQty}{l.note ? ` · ${l.note}` : ''}
                </Typography>
              </Box>
              {data.trackExpiry && (
                <Box sx={{ minWidth: 140 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: t.color, fontWeight: 700, fontSize: '0.8125rem' }}>
                    <CalendarClock size={14} /> {l.expiryDate ? formatDate(l.expiryDate) : '—'}
                  </Box>
                  <Typography sx={{ fontSize: '0.7rem', color: t.color }}>{t.label}</Typography>
                </Box>
              )}
              <Box sx={{ flex: '2 1 160px', minWidth: 120 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', mb: 0.4 }}>
                  <b>{l.quantity} {unit || ''}</b>
                  {held && <Chip size="small" label="On hold" sx={{ height: 18, fontSize: '0.65rem', fontWeight: 700 }} />}
                </Box>
                <Box sx={{ height: 6, borderRadius: 9, bgcolor: fade(t.color, 0.12) }}>
                  <Box sx={{ height: '100%', width: `${(l.quantity / max) * 100}%`, borderRadius: 9, bgcolor: held ? colors.textMuted : t.color, transition: 'width .6s' }} />
                </Box>
              </Box>
              {canAdjust && (
                <Box sx={{ display: 'flex' }}>
                  <Tooltip title="Take stock from this one"><span><IconButton size="small" disabled={!l.quantity} onClick={() => setAct({ lot: l, kind: 'issue', quantity: Math.min(1, l.quantity) || '' })}><LogOut size={16} /></IconButton></span></Tooltip>
                  <Tooltip title={held ? 'Release hold' : 'Put on hold (quality check, recall)'}><IconButton size="small" onClick={() => toggleQuarantine(l)}>{held ? <ShieldCheck size={16} /> : <ShieldBan size={16} />}</IconButton></Tooltip>
                  <Tooltip title="Edit"><IconButton size="small" onClick={() => setEdit({ ...l, expiryDate: l.expiryDate || '', manufacturedDate: l.manufacturedDate || '', note: l.note || '' })}><Pencil size={16} /></IconButton></Tooltip>
                  <Tooltip title="Write off (expired / damaged)"><span><IconButton size="small" sx={{ color: colors.danger }} disabled={!l.quantity}
                    onClick={() => setAct({ lot: l, kind: 'writeoff', quantity: l.quantity, reason: t.state === 'EXPIRED' ? 'EXPIRED' : 'DAMAGED' })}><Trash2 size={16} /></IconButton></span></Tooltip>
                </Box>
              )}
            </Box>
          );
        })}
      </Box>
      {empties > 0 && <Button size="small" sx={{ mt: 1 }} onClick={() => setShowEmpty((v) => !v)}>{showEmpty ? 'Hide' : 'Show'} {empties} used-up {word}{empties === 1 ? '' : 'es'}</Button>}

      {data.moves.length > 0 && (
        <Box sx={{ mt: 2.5 }}>
          <Typography sx={{ fontSize: '0.75rem', fontWeight: 800, letterSpacing: '.05em', color: colors.textMuted, mb: 1, display: 'flex', alignItems: 'center', gap: 0.75 }}><History size={13} /> {word.toUpperCase()} HISTORY</Typography>
          {data.moves.slice(0, 12).map((m) => (
            <Box key={m.id} sx={{ display: 'flex', gap: 1.5, alignItems: 'center', py: 0.6, fontSize: '0.8125rem', borderBottom: `1px dashed ${colors.border}` }}>
              <Box sx={{ width: 56, fontWeight: 700, textAlign: 'right', color: m.quantity > 0 ? colors.success : m.quantity < 0 ? colors.danger : colors.textMuted }}>{m.quantity > 0 ? `+${m.quantity}` : m.quantity || '·'}</Box>
              <Box sx={{ fontFamily: 'ui-monospace, Consolas, monospace', fontWeight: 600 }}>{m.lotNo}</Box>
              <Box sx={{ color: colors.textSecondary, flex: 1 }}>{MOVE_LABEL[m.kind] || m.kind}{m.reason ? ` · ${m.reason.toLowerCase().replace(/_/g, ' ')}` : ''}</Box>
              <Box sx={{ color: colors.textMuted, fontSize: '0.75rem' }}>{m.by} · {formatShortDateTime(m.at)}</Box>
            </Box>
          ))}
        </Box>
      )}

      {entry && <EntryDialog mode={entry} data={full} onClose={() => setEntry(null)} onDone={done} notify={notify} />}

      <Dialog open={!!edit} onClose={() => setEdit(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Edit {word}</DialogTitle>
        <DialogContent>
          {edit && (
            <Box sx={{ display: 'grid', gap: 2, mt: 1 }}>
              <TextField label={serial ? 'Serial number' : 'Batch / lot no.'} value={edit.lotNo} onChange={(e) => setEdit({ ...edit, lotNo: e.target.value })} />
              <TextField type="date" label="Expiry" InputLabelProps={{ shrink: true }} value={edit.expiryDate} onChange={(e) => setEdit({ ...edit, expiryDate: e.target.value })} />
              <TextField type="date" label="Made on" InputLabelProps={{ shrink: true }} value={edit.manufacturedDate} onChange={(e) => setEdit({ ...edit, manufacturedDate: e.target.value })} />
              <TextField label="Note" value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} inputProps={{ maxLength: 255 }} />
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setEdit(null)}>Cancel</Button>
          <Button variant="contained" disabled={busy || !edit?.lotNo?.trim()} onClick={saveEdit}>Save</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!act} onClose={() => setAct(null)} maxWidth="xs" fullWidth>
        <DialogTitle>{act?.kind === 'issue' ? `Take stock from ${act?.lot.lotNo}` : `Write off ${act?.lot.lotNo}`}</DialogTitle>
        <DialogContent>
          {act && (
            <Box sx={{ display: 'grid', gap: 2, mt: 1 }}>
              <TextField type="number" label={`Quantity (of ${act.lot.quantity})`} inputProps={{ min: 1, max: act.lot.quantity }} value={act.quantity}
                onChange={(e) => setAct({ ...act, quantity: e.target.value })} autoFocus />
              {act.kind === 'writeoff' && (
                <TextField select label="Why" value={act.reason} onChange={(e) => setAct({ ...act, reason: e.target.value })}>
                  <MenuItem value="EXPIRED">Expired</MenuItem>
                  <MenuItem value="DAMAGED">Damaged</MenuItem>
                </TextField>
              )}
              <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>
                {act.kind === 'issue' ? 'Recorded in the stock ledger as stock out.' : 'Recorded in the stock ledger as an adjustment; the stock value drops accordingly.'}
              </Typography>
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setAct(null)}>Cancel</Button>
          <Button variant="contained" color={act?.kind === 'writeoff' ? 'error' : 'primary'}
            disabled={busy || !(Number(act?.quantity) > 0 && Number(act?.quantity) <= (act?.lot.quantity || 0))} onClick={runAct}>
            {act?.kind === 'issue' ? 'Take out' : 'Write off'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default LotsPanel;
