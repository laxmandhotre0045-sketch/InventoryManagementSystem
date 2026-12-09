import { useEffect, useMemo, useState } from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, TextField, Autocomplete, Box, Grid, IconButton,
  Typography, Alert, MenuItem, Table, TableHead, TableRow, TableCell, TableBody, Tooltip, CircularProgress,
} from '@mui/material';
import { Plus, Trash2, ClipboardList } from 'lucide-react';
import { getComponents } from '../../api/componentApi';
import { getLocations } from '../../api/warehouseApi';
import { createPurchaseOrder, getSupplierList, updatePurchaseOrder } from '../../api/purchaseOrderApi';
import { formatCurrency } from '../../utils/currency';
import { colors } from '../../theme/tokens';
import { errorText } from './poStatus';

let keySeq = 0;
const blankLine = () => ({ key: ++keySeq, component: null, quantity: 1, unitPrice: '', taxPercent: 18 });

const lineAmount = (l) => {
  const base = (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0);
  return base + (base * (Number(l.taxPercent) || 0)) / 100;
};

/** Part picker that searches as you type. */
const PartPicker = ({ value, onChange, exclude }) => {
  const [input, setInput] = useState('');
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await getComponents({ keyword: input, page: 0, size: 20, sortBy: 'componentName', sortDir: 'asc' });
        if (live) setOptions(res?.data?.content || []);
      } catch {
        if (live) setOptions([]);
      } finally {
        if (live) setLoading(false);
      }
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [input]);

  return (
    <Autocomplete
      size="small"
      value={value}
      options={options}
      loading={loading}
      filterOptions={(x) => x.filter((o) => !exclude.includes(o.id) || o.id === value?.id)}
      getOptionLabel={(o) => (o ? `${o.componentName}${o.itemCode ? ` (${o.itemCode})` : ''}` : '')}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      onInputChange={(_, v, reason) => reason === 'input' && setInput(v)}
      onChange={(_, v) => onChange(v)}
      renderOption={(props, o) => (
        <li {...props} key={o.id}>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontSize: '0.8125rem', fontWeight: 550 }}>{o.componentName}</Typography>
            <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>
              {o.itemCode} · on hand {o.quantity} · min {o.minimumQuantity ?? 0}
            </Typography>
          </Box>
        </li>
      )}
      renderInput={(params) => (
        <TextField {...params} placeholder="Search part…" InputProps={{ ...params.InputProps,
          endAdornment: <>{loading ? <CircularProgress size={14} /> : null}{params.InputProps.endAdornment}</> }} />
      )}
      sx={{ minWidth: 240 }}
    />
  );
};

/**
 * Create or edit a draft purchase order. `order` is the Detail of the order being edited, or
 * null for a new one; `prefill` can seed lines ([{ component, quantity, unitPrice }]).
 */
const PurchaseOrderFormDialog = ({ open, order, prefill, onClose, onSaved }) => {
  const [suppliers, setSuppliers] = useState([]);
  const [locations, setLocations] = useState([]);
  const [supplier, setSupplier] = useState(null);
  const [expectedDate, setExpectedDate] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState([blankLine()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    getSupplierList().then((s) => setSuppliers(Array.isArray(s) ? s : [])).catch(() => setSuppliers([]));
    getLocations().then((l) => setLocations((l || []).filter((x) => x.active))).catch(() => setLocations([]));
    setError('');
    if (order) {
      const s = order.summary;
      setSupplier(s.supplierId ? { id: s.supplierId, supplierName: s.supplierName } : s.supplierName || null);
      setExpectedDate(s.expectedDate || '');
      setWarehouseId(order.warehouseId || '');
      setNotes(order.notes || '');
      setLines(order.lines.map((l) => ({
        key: ++keySeq,
        component: { id: l.componentId, componentName: l.componentName, itemCode: l.itemCode, quantity: l.onHand },
        quantity: l.quantity, unitPrice: l.unitPrice ?? '', taxPercent: l.taxPercent ?? 0,
      })));
    } else {
      setSupplier(null);
      const d = new Date();
      d.setDate(d.getDate() + 7);
      setExpectedDate(d.toISOString().slice(0, 10));
      setWarehouseId('');
      setNotes('');
      setLines(prefill?.length ? prefill.map((p) => ({ ...blankLine(), ...p })) : [blankLine()]);
    }
  }, [open, order, prefill]);

  const totals = useMemo(() => {
    let sub = 0;
    let tax = 0;
    lines.forEach((l) => {
      const base = (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0);
      sub += base;
      tax += (base * (Number(l.taxPercent) || 0)) / 100;
    });
    return { sub, tax, total: sub + tax };
  }, [lines]);

  const setLine = (key, patch) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const chosenIds = lines.map((l) => l.component?.id).filter(Boolean);

  const save = async () => {
    const valid = lines.filter((l) => l.component && Number(l.quantity) > 0);
    if (!valid.length) { setError('Add at least one part with a quantity'); return; }
    const payload = {
      supplierId: supplier && typeof supplier === 'object' ? supplier.id : null,
      supplierName: typeof supplier === 'string' ? supplier : supplier?.supplierName || null,
      expectedDate: expectedDate || null,
      warehouseId: warehouseId || null,
      notes: notes || null,
      lines: valid.map((l) => ({
        componentId: l.component.id,
        quantity: Number(l.quantity),
        unitPrice: l.unitPrice === '' ? null : Number(l.unitPrice),
        taxPercent: l.taxPercent === '' ? null : Number(l.taxPercent),
      })),
    };
    setSaving(true);
    setError('');
    try {
      const saved = order ? await updatePurchaseOrder(order.summary.id, payload) : await createPurchaseOrder(payload);
      onSaved(saved);
    } catch (err) {
      setError(errorText(err, 'Could not save the purchase order'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="lg" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <ClipboardList size={18} color={colors.primary} />
        {order ? `Edit ${order.summary.poNumber}` : 'New purchase order'}
      </DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Grid container spacing={2} sx={{ mb: 2, mt: 0 }}>
          <Grid item xs={12} md={4}>
            <Autocomplete
              freeSolo
              size="small"
              options={suppliers}
              value={supplier}
              getOptionLabel={(o) => (typeof o === 'string' ? o : o?.supplierName || '')}
              isOptionEqualToValue={(a, b) => a?.id === b?.id}
              onChange={(_, v) => setSupplier(v)}
              onInputChange={(_, v, reason) => {
                if (reason === 'input') setSupplier(v || null);
              }}
              renderInput={(p) => <TextField {...p} label="Supplier" placeholder="Pick or type a supplier" />}
            />
          </Grid>
          <Grid item xs={6} md={2}>
            <TextField size="small" fullWidth type="date" label="Expected by" InputLabelProps={{ shrink: true }}
              value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
          </Grid>
          <Grid item xs={6} md={2}>
            <TextField size="small" fullWidth select label="Deliver to" value={warehouseId}
              InputLabelProps={{ shrink: true }} SelectProps={{ displayEmpty: true }}
              onChange={(e) => setWarehouseId(e.target.value)}>
              <MenuItem value="">Default location</MenuItem>
              {locations.map((l) => <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid item xs={12} md={4}>
            <TextField size="small" fullWidth label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Grid>
        </Grid>

        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ width: '42%' }}>Part</TableCell>
                <TableCell align="right">Qty</TableCell>
                <TableCell align="right">Rate</TableCell>
                <TableCell align="right">Tax %</TableCell>
                <TableCell align="right">Amount</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {lines.map((l) => (
                <TableRow key={l.key} sx={{ '& td': { borderBottomStyle: 'dashed' } }}>
                  <TableCell>
                    <PartPicker value={l.component} exclude={chosenIds}
                      onChange={(c) => setLine(l.key, { component: c, unitPrice: l.unitPrice === '' && c?.unitPrice != null ? c.unitPrice : l.unitPrice })} />
                  </TableCell>
                  <TableCell align="right">
                    <TextField size="small" type="number" value={l.quantity} inputProps={{ min: 1 }} sx={{ width: 90 }}
                      onChange={(e) => setLine(l.key, { quantity: e.target.value })} />
                  </TableCell>
                  <TableCell align="right">
                    <TextField size="small" type="number" value={l.unitPrice} inputProps={{ min: 0, step: '0.01' }} sx={{ width: 110 }}
                      onChange={(e) => setLine(l.key, { unitPrice: e.target.value })} />
                  </TableCell>
                  <TableCell align="right">
                    <TextField size="small" select value={l.taxPercent} sx={{ width: 84 }}
                      onChange={(e) => setLine(l.key, { taxPercent: e.target.value })}>
                      {[0, 5, 12, 18, 28].map((t) => <MenuItem key={t} value={t}>{t}%</MenuItem>)}
                    </TextField>
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    {formatCurrency(lineAmount(l))}
                  </TableCell>
                  <TableCell align="right">
                    <Tooltip title="Remove line">
                      <span>
                        <IconButton size="small" disabled={lines.length === 1}
                          onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                          <Trash2 size={15} />
                        </IconButton>
                      </span>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mt: 1.5, flexWrap: 'wrap', gap: 2 }}>
          <Button startIcon={<Plus size={15} />} onClick={() => setLines((ls) => [...ls, blankLine()])}>Add line</Button>
          <Box sx={{ minWidth: 260, p: 1.5, borderRadius: 2, bgcolor: colors.primarySoft }}>
            {[['Subtotal', totals.sub], ['Tax', totals.tax]].map(([k, v]) => (
              <Box key={k} sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', color: colors.textSecondary }}>
                <span>{k}</span><span>{formatCurrency(v)}</span>
              </Box>
            ))}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '1rem', mt: 0.5, color: colors.primary }}>
              <span>Total</span><span>{formatCurrency(totals.total)}</span>
            </Box>
          </Box>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : order ? 'Save changes' : 'Create draft'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default PurchaseOrderFormDialog;
