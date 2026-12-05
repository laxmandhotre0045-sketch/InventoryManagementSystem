import { useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography,
} from '@mui/material';
import { PackageCheck } from 'lucide-react';
import { confirmPick } from '../../api/storagePickApi';
import { newRequestId } from './pickCsv';
import { colors } from '../../theme/tokens';

const REASON = {
  INSUFFICIENT: (s) => `only ${s.available} in stock`,
  ARCHIVED: () => 'archived — cannot be picked',
  NOT_FOUND: () => 'no longer exists',
};

/**
 * Confirm a pick: the chosen lines are taken out of stock in one go on the server
 * (all or nothing), each writing a stock-out transaction and the pick an audit entry.
 *
 * lines — [{ componentId, name, location, qty, stock, picked }]
 */
const ConfirmPickDialog = ({ open, lines, onClose, onConfirmed }) => {
  const [include, setInclude] = useState({});
  const [qty, setQty] = useState({});
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [shortages, setShortages] = useState({});
  // One id per attempt: a retry after a network error re-sends the SAME id, so the server
  // can never take the stock out twice. A new id only once the dialog opens afresh.
  const [requestId, setRequestId] = useState('');

  useEffect(() => {
    if (!open) return;
    const anyTicked = lines.some((l) => l.picked);
    setInclude(Object.fromEntries(lines.map((l) => [l.componentId, anyTicked ? !!l.picked : true])));
    setQty(Object.fromEntries(lines.map((l) => [l.componentId, String(l.qty || 1)])));
    setShortages({}); setError(''); setSaving(false);
    setRequestId(newRequestId());
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const chosen = useMemo(() => lines.filter((l) => include[l.componentId]), [lines, include]);
  const problems = useMemo(() => {
    const p = {};
    for (const l of chosen) {
      const n = Number(qty[l.componentId]);
      if (!Number.isInteger(n) || n < 1) p[l.componentId] = 'Enter 1 or more';
      else if (l.stock != null && n > l.stock) p[l.componentId] = `Only ${l.stock} in stock`;
    }
    return p;
  }, [chosen, qty]);
  const total = chosen.reduce((s, l) => s + (Number(qty[l.componentId]) || 0), 0);
  const canSave = chosen.length > 0 && !Object.keys(problems).length && !saving;

  const save = async () => {
    setSaving(true); setError(''); setShortages({});
    try {
      const res = await confirmPick({
        clientRequestId: requestId,
        reference: reference.trim() || null,
        note: note.trim() || null,
        lines: chosen.map((l) => ({ componentId: l.componentId, quantity: Number(qty[l.componentId]), location: l.location })),
      });
      onConfirmed(res.data, chosen.map((l) => l.componentId));
    } catch (err) {
      const body = err.response?.data;
      if (err.response?.status === 409 && Array.isArray(body?.data)) {
        // Stock changed since the page loaded (someone else picked): show every short line.
        setShortages(Object.fromEntries(body.data.map((s) => [s.componentId, REASON[s.reason]?.(s) || s.reason])));
        setRequestId(newRequestId()); // nothing was saved, so the next try is a new request
      } else if (err.response?.status === 403) {
        setError('You need the Stock adjust permission to confirm picks.');
      }
      setError((e) => e || body?.message || 'Could not reach the server. Your pick was not lost — try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <PackageCheck size={20} color={colors.primary} /> Confirm pick
      </DialogTitle>
      <DialogContent>
        <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary, mb: 2 }}>
          The ticked parts are taken out of stock together — if any part is short, nothing changes.
          Each line is recorded as a stock-out, and the pick is saved in the history and the audit log.
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5, mb: 2 }}>
          <TextField size="small" label="Reference (optional)" placeholder="Work order, job or project no."
            value={reference} onChange={(e) => setReference(e.target.value)} inputProps={{ maxLength: 80 }} />
          <TextField size="small" label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} inputProps={{ maxLength: 500 }} />
        </Box>
        {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
        <Box sx={{ border: `1px solid ${colors.border}`, borderRadius: 2, maxHeight: 340, overflowY: 'auto' }}>
          {lines.map((l) => {
            const bad = include[l.componentId] && (shortages[l.componentId] || problems[l.componentId]);
            return (
              <Box key={l.componentId} sx={{
                display: 'flex', alignItems: 'center', gap: 1, px: 1, py: 0.75, borderBottom: `1px solid ${colors.border}`,
                '&:last-child': { borderBottom: 0 }, bgcolor: bad ? '#FDF1EF' : 'transparent',
              }}>
                <Checkbox size="small" checked={!!include[l.componentId]} inputProps={{ 'aria-label': `Include ${l.name}` }}
                  onChange={(e) => setInclude({ ...include, [l.componentId]: e.target.checked })} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography noWrap sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{l.name}</Typography>
                  <Typography noWrap sx={{ fontSize: '0.72rem', color: bad ? colors.danger : colors.textSecondary }}>
                    {bad || `${l.location || 'drawer not set'} · ${l.stock ?? '?'} in stock`}
                  </Typography>
                </Box>
                <TextField size="small" type="number" value={qty[l.componentId] ?? ''} disabled={!include[l.componentId]}
                  onChange={(e) => setQty({ ...qty, [l.componentId]: e.target.value })}
                  inputProps={{ min: 1, 'aria-label': `Quantity of ${l.name}` }} sx={{ width: 92 }} />
              </Box>
            );
          })}
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Typography sx={{ flex: 1, fontSize: '0.78rem', color: colors.textSecondary }}>
          {chosen.length} part{chosen.length === 1 ? '' : 's'} · {total} pcs
        </Typography>
        <Button onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={!canSave}>
          {saving ? 'Taking out of stock…' : 'Confirm & update stock'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ConfirmPickDialog;
