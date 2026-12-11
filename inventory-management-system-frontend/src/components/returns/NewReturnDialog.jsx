import { useEffect, useMemo, useState } from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, TextField, MenuItem, Box, Typography, IconButton, Alert,
  Autocomplete, Chip, Tooltip,
} from '@mui/material';
import { Plus, Trash2, Undo2, Flame, AlertTriangle } from 'lucide-react';
import PartPicker from '../common/PartPicker';
import { getLocations } from '../../api/warehouseApi';
import { getSupplierList } from '../../api/purchaseOrderApi';
import { createStockReturn, getReturnHint } from '../../api/stockReturnApi';
import { formatCurrency } from '../../utils/currency';
import { colors, fade } from '../../theme/tokens';
import { KIND_META, REASON_COLORS } from './returnStatus';

const known = (h) => h && !h.stale && !h.loading;

const emptyLine = () => ({ key: Math.random().toString(36).slice(2), component: null, quantity: 1, note: '', hint: null });

/**
 * Create a return to a supplier or a scrap write-off. Each chosen part shows how many are on
 * the shelf at the chosen location and its unit price; for returns, the first part's last
 * supplier and invoice are filled in automatically.
 */
const NewReturnDialog = ({ open, kind, reasonOptions, onClose, onCreated }) => {
  const meta = KIND_META[kind] || KIND_META.SUPPLIER;
  const isScrap = kind === 'SCRAP';
  const [locations, setLocations] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [f, setF] = useState({});
  const [lines, setLines] = useState([emptyLine()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    getLocations().then((l) => setLocations((l || []).filter((x) => x.active))).catch(() => setLocations([]));
    if (!isScrap) getSupplierList().then((s) => setSuppliers(Array.isArray(s) ? s : [])).catch(() => setSuppliers([]));
    setF({ warehouseId: '', reason: isScrap ? 'DAMAGED' : 'DEFECTIVE', supplier: null, supplierText: '', reference: '', notes: '' });
    setLines([emptyLine()]);
    setError('');
  }, [open, isScrap]);

  // stock on hand depends on the location: refresh every line's hint when it changes
  useEffect(() => {
    if (!open) return;
    setLines((ls) => ls.map((l) => ({ ...l, hint: l.component ? { ...l.hint, stale: true } : null })));
  }, [f.warehouseId, open]);
  useEffect(() => {
    lines.forEach((l) => {
      if (!l.component || (l.hint && !l.hint.stale)) return;
      setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, hint: { loading: true } } : x)));
      getReturnHint(l.component.id, f.warehouseId).then((h) => {
        setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, hint: h } : x)));
        if (!isScrap && h?.supplierName) {
          setF((cur) => {
            if (cur.supplier || cur.supplierText) return cur;
            const match = suppliers.find((s) => s.id === h.supplierId);
            return { ...cur, supplier: match || null, supplierText: match ? '' : h.supplierName, reference: cur.reference || h.invoiceNumber || '' };
          });
        }
      }).catch(() => {});
    });
  }, [lines, f.warehouseId, isScrap, suppliers]);

  const setLine = (key, patch) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const chosen = lines.filter((l) => l.component).map((l) => l.component.id);
  const total = useMemo(() => lines.reduce((sum, l) => {
    const price = l.hint?.unitPrice ?? l.component?.unitPrice;
    return sum + (price ? Number(price) * (Number(l.quantity) || 0) : 0);
  }, 0), [lines]);
  const overStock = lines.some((l) => known(l.hint) && Number(l.quantity) > l.hint.available);
  const supplierOk = isScrap || f.supplier || f.supplierText?.trim();
  const ready = chosen.length > 0 && supplierOk && !overStock && lines.every((l) => !l.component || Number(l.quantity) > 0);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await createStockReturn({
        kind,
        reason: f.reason,
        warehouseId: f.warehouseId || null,
        supplierId: f.supplier?.id || null,
        supplierName: f.supplier ? null : f.supplierText?.trim() || null,
        reference: f.reference,
        notes: f.notes,
        lines: lines.filter((l) => l.component).map((l) => ({ componentId: l.component.id, quantity: Number(l.quantity), note: l.note })),
      });
      onCreated(res);
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const Icon = isScrap ? Flame : Undo2;
  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
        <Box sx={{ width: 34, height: 34, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: fade(meta.color, 0.14), color: meta.color }}>
          <Icon size={18} />
        </Box>
        <Box>
          <Typography sx={{ fontWeight: 650 }}>{isScrap ? 'Scrap parts' : 'Return parts to a supplier'}</Typography>
          <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>
            {isScrap ? 'Writes the parts off: they leave stock for good.' : 'The parts leave stock now; record the credit or replacement when the supplier answers.'}
          </Typography>
        </Box>
      </DialogTitle>
      <DialogContent dividers sx={{ display: 'grid', gap: 2, pt: 2.5 }}>
        {error && <Alert severity="error">{error}</Alert>}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: isScrap ? '1fr' : '1fr 1fr 1fr' }, gap: 2 }}>
          <TextField size="small" select label="From location" value={f.warehouseId ?? ''} InputLabelProps={{ shrink: true }} SelectProps={{ displayEmpty: true }}
            onChange={(e) => setF({ ...f, warehouseId: e.target.value })}>
            <MenuItem value="">Default location</MenuItem>
            {locations.map((l) => <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>)}
          </TextField>
          {!isScrap && (
            <Autocomplete size="small" freeSolo options={suppliers} value={f.supplier}
              getOptionLabel={(o) => (typeof o === 'string' ? o : o?.supplierName || '')}
              inputValue={f.supplier ? f.supplier.supplierName : f.supplierText || ''}
              onInputChange={(_, v, reason) => reason === 'input' && setF((cur) => ({ ...cur, supplier: null, supplierText: v }))}
              onChange={(_, v) => setF((cur) => ({ ...cur, supplier: typeof v === 'string' ? null : v, supplierText: typeof v === 'string' ? v : '' }))}
              renderInput={(p) => <TextField {...p} label="Supplier" required />} />
          )}
          {!isScrap && (
            <TextField size="small" label="Invoice / RMA no." value={f.reference || ''} onChange={(e) => setF({ ...f, reference: e.target.value })} />
          )}
        </Box>

        <Box>
          <Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary, mb: 0.75 }}>Reason</Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
            {(reasonOptions || []).filter((o) => !(isScrap && ['WRONG_ITEM', 'EXCESS'].includes(o.value))).map((o) => {
              const on = f.reason === o.value;
              const c = REASON_COLORS[o.value] || colors.primary;
              return (
                <Chip key={o.value} label={o.label} onClick={() => setF({ ...f, reason: o.value })} size="small"
                  sx={{
                    fontWeight: 600, borderRadius: 999, border: `1px solid ${on ? c : colors.border}`,
                    bgcolor: on ? fade(c, 0.16) : 'transparent', color: on ? c : colors.textSecondary,
                    transition: 'all .15s', '&:hover': { bgcolor: fade(c, 0.1) },
                  }} />
              );
            })}
          </Box>
        </Box>

        <Box sx={{ border: `1px solid ${colors.border}`, borderRadius: 2, overflow: 'hidden' }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 90px 110px 1fr 36px', gap: 1, px: 1.5, py: 1, bgcolor: colors.tableHead,
            fontSize: '0.6875rem', fontWeight: 700, color: colors.textMuted, letterSpacing: '.06em', textTransform: 'uppercase' }}>
            <span>Part</span><span>Qty</span><span>Value</span><span>Note</span><span />
          </Box>
          {lines.map((l) => {
            const price = l.hint?.unitPrice ?? l.component?.unitPrice;
            const tooMany = known(l.hint) && Number(l.quantity) > l.hint.available;
            return (
              <Box key={l.key} sx={{ display: 'grid', gridTemplateColumns: '1fr 90px 110px 1fr 36px', gap: 1, px: 1.5, py: 1, alignItems: 'start',
                borderTop: `1px solid ${colors.border}` }}>
                <Box>
                  <PartPicker value={l.component} exclude={chosen} sx={{ minWidth: 0 }}
                    onChange={(v) => setLine(l.key, { component: v, hint: null })} />
                  {l.component && (
                    <Typography sx={{ fontSize: '0.6875rem', mt: 0.5, color: tooMany ? colors.danger : colors.textMuted }}>
                      {known(l.hint) ? `${l.hint.available} on the shelf here` : 'Checking stock…'}
                      {price ? ` · ${formatCurrency(price)} each` : ' · no price'}
                    </Typography>
                  )}
                </Box>
                <TextField size="small" type="number" value={l.quantity} error={tooMany} inputProps={{ min: 1 }}
                  onChange={(e) => setLine(l.key, { quantity: e.target.value })} />
                <Typography sx={{ pt: 1, fontSize: '0.8125rem', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                  {price ? formatCurrency(Number(price) * (Number(l.quantity) || 0)) : '—'}
                </Typography>
                <TextField size="small" placeholder={isScrap ? 'e.g. cracked case' : 'e.g. fails at 5V'} value={l.note}
                  onChange={(e) => setLine(l.key, { note: e.target.value })} />
                <Tooltip title="Remove">
                  <span>
                    <IconButton size="small" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                      <Trash2 size={15} />
                    </IconButton>
                  </span>
                </Tooltip>
              </Box>
            );
          })}
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', px: 1.5, py: 1, borderTop: `1px solid ${colors.border}`, bgcolor: colors.canvas }}>
            <Button size="small" startIcon={<Plus size={14} />} onClick={() => setLines((ls) => [...ls, emptyLine()])}>Add part</Button>
            <Typography sx={{ fontSize: '0.875rem' }}>
              {isScrap ? 'Write-off value' : 'Return value'} <b style={{ color: meta.color, fontSize: '1rem' }}>{formatCurrency(total)}</b>
            </Typography>
          </Box>
        </Box>
        {overStock && (
          <Alert severity="warning" icon={<AlertTriangle size={18} />}>Some quantities are more than what is on the shelf at this location.</Alert>
        )}
        <TextField size="small" label="Notes" multiline minRows={2} value={f.notes || ''} onChange={(e) => setF({ ...f, notes: e.target.value })} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" color={isScrap ? 'error' : 'primary'} onClick={save} disabled={saving || !ready} startIcon={<Icon size={16} />}>
          {saving ? 'Saving…' : isScrap ? 'Scrap parts' : 'Send return'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default NewReturnDialog;
