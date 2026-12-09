import { useEffect, useState } from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, TextField, Box, Typography, Alert, MenuItem,
  Table, TableHead, TableRow, TableCell, TableBody, LinearProgress,
} from '@mui/material';
import { PackageCheck } from 'lucide-react';
import { getLocations } from '../../api/warehouseApi';
import { receivePurchaseOrder } from '../../api/purchaseOrderApi';
import { colors } from '../../theme/tokens';
import { errorText } from './poStatus';

/** Receive goods against an approved / sent order — all or part of each line. */
const ReceivePoDialog = ({ open, order, onClose, onDone }) => {
  const [qty, setQty] = useState({});
  const [locations, setLocations] = useState([]);
  const [warehouseId, setWarehouseId] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !order) return;
    const q = {};
    order.lines.forEach((l) => { q[l.id] = l.remaining; });
    setQty(q);
    setWarehouseId(order.warehouseId || '');
    setNote('');
    setError('');
    getLocations().then((l) => setLocations((l || []).filter((x) => x.active))).catch(() => setLocations([]));
  }, [open, order]);

  if (!order) return null;
  const open_lines = order.lines.filter((l) => l.remaining > 0);
  const total = Object.values(qty).reduce((a, b) => a + (Number(b) || 0), 0);

  const submit = async () => {
    const lines = open_lines.map((l) => ({ lineId: l.id, quantity: Number(qty[l.id]) || 0 })).filter((l) => l.quantity > 0);
    if (!lines.length) { setError('Enter a quantity for at least one line'); return; }
    setSaving(true);
    setError('');
    try {
      onDone(await receivePurchaseOrder(order.summary.id, { warehouseId: warehouseId || null, lines, note: note || null }));
    } catch (err) {
      setError(errorText(err, 'Could not receive the goods'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <PackageCheck size={18} color={colors.success} /> Receive goods — {order.summary.poNumber}
      </DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Box sx={{ display: 'flex', gap: 2, mb: 2, mt: 1, flexWrap: 'wrap' }}>
          <TextField size="small" select label="Put away at" value={warehouseId}
            InputLabelProps={{ shrink: true }} SelectProps={{ displayEmpty: true }} sx={{ minWidth: 220 }}
            onChange={(e) => setWarehouseId(e.target.value)}>
            <MenuItem value="">Default location</MenuItem>
            {locations.map((l) => <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>)}
          </TextField>
          <TextField size="small" label="Note (delivery challan, etc.)" value={note} sx={{ flex: 1, minWidth: 220 }}
            onChange={(e) => setNote(e.target.value)} />
        </Box>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Part</TableCell>
              <TableCell>Progress</TableCell>
              <TableCell align="right">Remaining</TableCell>
              <TableCell align="right">Receive now</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {open_lines.map((l) => {
              const pct = Math.min(100, ((l.receivedQty + (Number(qty[l.id]) || 0)) / l.quantity) * 100);
              return (
                <TableRow key={l.id}>
                  <TableCell>
                    <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{l.componentName}</Typography>
                    <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>{l.itemCode}</Typography>
                  </TableCell>
                  <TableCell sx={{ minWidth: 140 }}>
                    <LinearProgress variant="determinate" value={pct}
                      sx={{ height: 7, borderRadius: 4, bgcolor: colors.successSoft, '& .MuiLinearProgress-bar': { bgcolor: colors.success, transition: 'transform .4s ease' } }} />
                    <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted, mt: 0.25 }}>
                      {l.receivedQty} received of {l.quantity}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">{l.remaining}</TableCell>
                  <TableCell align="right">
                    <TextField size="small" type="number" sx={{ width: 96 }} value={qty[l.id] ?? 0}
                      inputProps={{ min: 0, max: l.remaining }}
                      onChange={(e) => setQty((q) => ({ ...q, [l.id]: e.target.value }))} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setQty(Object.fromEntries(open_lines.map((l) => [l.id, 0])))} sx={{ mr: 'auto' }}>Clear</Button>
        <Button onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" color="success" onClick={submit} disabled={saving || total <= 0}>
          {saving ? 'Receiving…' : `Receive ${total} unit${total === 1 ? '' : 's'}`}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ReceivePoDialog;
