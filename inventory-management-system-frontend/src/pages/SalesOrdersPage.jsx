import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert, Autocomplete, Avatar, Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Drawer, IconButton, InputAdornment,
  LinearProgress, Skeleton, Snackbar, Step, StepLabel, Stepper, Tab, Tabs, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import { keyframes } from '@mui/system';
import {
  ShoppingBag, Users, Plus, Truck, CheckCircle2, XCircle, Pencil, Trash2, X, Search, CalendarClock, PackageCheck, IndianRupee, Phone,
  MapPin, BookmarkCheck, AlertTriangle, Printer, ReceiptIndianRupee,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip as RTooltip, CartesianGrid } from 'recharts';
import {
  archiveCustomer, cancelSalesOrder, confirmSalesOrder, createCustomer, createSalesOrder, deleteSalesOrder, getCustomers, getSalesOrder,
  getSalesOrders, shipSalesOrder, updateCustomer, updateSalesOrder,
} from '../api/salesApi';
import { getComponents } from '../api/componentApi';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { PageHeader, AnimatedNumber } from '../components/ui';
import { formatCurrency } from '../utils/currency';
import { formatDate, formatShortDateTime } from '../utils/dates';
import { colors, fade } from '../theme/tokens';

const rise = keyframes`from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; }`;
const errText = (e) => e?.response?.data?.message || 'Something went wrong';
const money = (v) => formatCurrency(Number(v || 0));
const short = (v) => {
  const n = Number(v || 0);
  if (n >= 1e5) return `${(n / 1e5).toFixed(1)}L`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(0)}k`;
  return String(Math.round(n));
};
const today = () => new Date().toISOString().slice(0, 10);

const STATUS = {
  DRAFT: { label: 'Draft', color: '#7B8494' },
  PENDING: { label: 'Awaiting approval', color: '#B45FA8' },
  CONFIRMED: { label: 'Confirmed', color: '#3466B5' },
  PARTIAL: { label: 'Part shipped', color: '#C98A2E' },
  SHIPPED: { label: 'Shipped', color: '#3C8C6A' },
  CLOSED: { label: 'Closed', color: '#6B5CA5' },
  CANCELLED: { label: 'Cancelled', color: '#C1524A' },
};
const StatusChip = ({ s }) => {
  const st = STATUS[s] || STATUS.DRAFT;
  return <Chip size="small" label={st.label} sx={{ height: 21, fontSize: '0.68rem', fontWeight: 700, bgcolor: fade(st.color, 0.12), color: st.color }} />;
};

const Kpi = ({ icon: Icon, label, value, hint, color, delay }) => (
  <Card sx={{ p: 2, flex: '1 1 190px', animation: `${rise} .45s ease both`, animationDelay: `${delay}s`,
    background: `linear-gradient(135deg, ${fade(color, 0.1)}, transparent 70%)` }}>
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: colors.textSecondary }}>{label}</Typography>
      <Box sx={{ width: 34, height: 34, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: fade(color, 0.14), color }}><Icon size={17} /></Box>
    </Box>
    <Typography sx={{ fontSize: '1.6rem', fontWeight: 800, mt: 0.5, color }}>{value}</Typography>
    <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{hint}</Typography>
  </Card>
);

// ============================================================================================
// Customer dialog
// ============================================================================================

const CustomerDialog = ({ edit, onClose, onSaved }) => {
  const [f, setF] = useState({});
  const [err, setErr] = useState('');
  useEffect(() => { if (edit) { setErr(''); setF({ ...edit }); } }, [edit]);
  if (!edit) return null;
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = () => {
    const body = { ...f, paymentTermsDays: f.paymentTermsDays === '' || f.paymentTermsDays == null ? null : Number(f.paymentTermsDays) };
    (edit.id ? updateCustomer(edit.id, body) : createCustomer(body)).then(onSaved).catch((e) => setErr(errText(e)));
  };
  const field = (k, label, extra = {}) => <TextField size="small" label={label} value={f[k] ?? ''} onChange={set(k)} {...extra} />;
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Users size={19} color={colors.primary} /> {edit.id ? `Edit ${edit.name}` : 'New customer'}</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5, mt: 1 }}>
          {field('name', 'Customer name', { sx: { gridColumn: '1 / -1' }, autoFocus: true })}
          {field('contactPerson', 'Contact person')}
          {field('phone', 'Phone')}
          {field('email', 'Email')}
          {field('gstin', 'GSTIN')}
          {field('city', 'City')}
          {field('state', 'State')}
          {field('billingAddress', 'Billing address', { multiline: true, minRows: 2 })}
          {field('shippingAddress', 'Shipping address', { multiline: true, minRows: 2 })}
          {field('paymentTermsDays', 'Payment terms (days)', { type: 'number' })}
          {field('notes', 'Notes')}
        </Box>
        {err && <Alert severity="error" sx={{ mt: 2 }}>{err}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}><Button onClick={onClose}>Cancel</Button><Button variant="contained" onClick={save} disabled={!f.name?.trim()}>Save</Button></DialogActions>
    </Dialog>
  );
};

// ============================================================================================
// Order editor
// ============================================================================================

const blankLine = () => ({ item: null, quantity: '1', unitPrice: '', discountPct: '0', taxPercent: '18' });

const OrderDialog = ({ edit, customers, items, onClose, onSaved, onNewCustomer }) => {
  const [customer, setCustomer] = useState(null);
  const [f, setF] = useState({});
  const [lines, setLines] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!edit) return;
    setErr('');
    const o = edit.order;
    setCustomer(o ? customers.find((c) => c.id === o.customerId) || { id: o.customerId, name: o.customerName } : edit.customer || null);
    setF({ orderDate: o?.orderDate || today(), dueDate: o?.dueDate || '', reference: o?.reference || '', notes: o?.notes || '' });
    setLines(o ? o.lines.map((l) => ({
      item: { id: l.componentId, componentName: l.name, itemCode: l.itemCode, unit: l.unit }, quantity: String(l.quantity),
      unitPrice: String(l.unitPrice), discountPct: String(l.discountPct), taxPercent: String(l.taxPercent),
    })) : [blankLine()]);
  }, [edit, customers]);
  if (!edit) return null;
  const setLine = (i, patch) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const calc = lines.reduce((a, l) => {
    const gross = (Number(l.unitPrice) || 0) * (Number(l.quantity) || 0);
    const net = gross * (1 - (Number(l.discountPct) || 0) / 100);
    return { sub: a.sub + net, tax: a.tax + net * ((Number(l.taxPercent) || 0) / 100) };
  }, { sub: 0, tax: 0 });
  const valid = customer && lines.some((l) => l.item && Number(l.quantity) > 0);
  const save = async (confirm) => {
    setBusy(true); setErr('');
    const body = {
      customerId: customer.id, orderDate: f.orderDate || null, dueDate: f.dueDate || null, reference: f.reference, notes: f.notes, confirm,
      lines: lines.filter((l) => l.item).map((l) => ({
        componentId: l.item.id, quantity: Number(l.quantity), unitPrice: Number(l.unitPrice) || 0, discountPct: Number(l.discountPct) || 0, taxPercent: Number(l.taxPercent) || 0,
      })),
    };
    try {
      let o = edit.order ? await updateSalesOrder(edit.order.id, body) : await createSalesOrder(body);
      if (edit.order && confirm) o = await confirmSalesOrder(o.id);
      onSaved(o, confirm);
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} maxWidth="lg" fullWidth>
      {busy && <LinearProgress />}
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><ShoppingBag size={20} color={colors.primary} /> {edit.order ? `Edit ${edit.order.soNumber}` : 'New sales order'}</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0,2fr) 1fr 1fr 1fr' }, gap: 1.5, mt: 1 }}>
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Autocomplete sx={{ flex: 1 }} options={customers} value={customer} onChange={(_, v) => setCustomer(v)} getOptionLabel={(o) => o.name || ''}
              isOptionEqualToValue={(a, b) => a.id === b.id}
              renderOption={(p, o) => <li {...p} key={o.id}><Box sx={{ flex: 1 }}>{o.name}</Box><Typography sx={{ fontSize: '0.72rem', color: colors.textMuted }}>{o.city || o.code}</Typography></li>}
              renderInput={(p) => <TextField {...p} size="small" label="Customer" autoFocus={!edit.order} />} />
            <Tooltip title="New customer"><IconButton onClick={onNewCustomer} sx={{ border: `1px solid ${colors.border}` }}><Plus size={16} /></IconButton></Tooltip>
          </Box>
          <TextField size="small" type="date" label="Order date" value={f.orderDate || ''} onChange={(e) => setF((x) => ({ ...x, orderDate: e.target.value }))} InputLabelProps={{ shrink: true }} />
          <TextField size="small" type="date" label="Deliver by" value={f.dueDate || ''} onChange={(e) => setF((x) => ({ ...x, dueDate: e.target.value }))} InputLabelProps={{ shrink: true }} />
          <TextField size="small" label="Customer PO / ref" value={f.reference || ''} onChange={(e) => setF((x) => ({ ...x, reference: e.target.value }))} />
        </Box>
        <Box sx={{ mt: 2.5, border: `1px solid ${colors.border}`, borderRadius: 2, overflow: 'hidden' }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,2.4fr) 90px 120px 90px 90px 120px 36px', gap: 1, px: 1.5, py: 1, bgcolor: colors.canvas,
            fontSize: '0.7rem', fontWeight: 700, color: colors.textMuted }}>
            <span>ITEM</span><span>QTY</span><span>PRICE</span><span>DISC %</span><span>GST %</span><span style={{ textAlign: 'right' }}>AMOUNT</span><span />
          </Box>
          {lines.map((l, i) => {
            const full = l.item && items.find((x) => x.id === l.item.id);
            const amt = (Number(l.unitPrice) || 0) * (Number(l.quantity) || 0) * (1 - (Number(l.discountPct) || 0) / 100);
            const short_ = full && Number(l.quantity) > (full.quantity - (full.reservedForProjects || 0));
            return (
              <Box key={i} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,2.4fr) 90px 120px 90px 90px 120px 36px', gap: 1, px: 1.5, py: 1, borderTop: `1px solid ${colors.border}`, alignItems: 'start' }}>
                <Autocomplete options={items} value={l.item} getOptionLabel={(o) => `${o.componentName}${o.itemCode ? ` · ${o.itemCode}` : ''}`} isOptionEqualToValue={(a, b) => a.id === b.id}
                  onChange={(_, v) => setLine(i, { item: v, unitPrice: v?.unitPrice != null && !l.unitPrice ? String(v.unitPrice) : l.unitPrice })}
                  renderOption={(p, o) => <li {...p} key={o.id}><Box sx={{ flex: 1 }}>{o.componentName} <span style={{ color: colors.textMuted }}>· {o.itemCode}</span></Box>
                    <Typography sx={{ fontSize: '0.72rem', color: o.quantity > 0 ? colors.success : colors.danger }}>{o.quantity} in stock</Typography></li>}
                  renderInput={(p) => <TextField {...p} size="small" placeholder="Item" helperText={full ? `${full.quantity} ${full.unit || ''} in stock${short_ ? ' — part will be back-ordered' : ''}` : ' '}
                    FormHelperTextProps={{ sx: { color: short_ ? colors.warning : undefined, mx: 0 } }} />} />
                <TextField size="small" type="number" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} inputProps={{ min: 1 }} />
                <TextField size="small" type="number" value={l.unitPrice} onChange={(e) => setLine(i, { unitPrice: e.target.value })}
                  InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }} />
                <TextField size="small" type="number" value={l.discountPct} onChange={(e) => setLine(i, { discountPct: e.target.value })} />
                <TextField size="small" type="number" value={l.taxPercent} onChange={(e) => setLine(i, { taxPercent: e.target.value })} />
                <Typography sx={{ textAlign: 'right', fontWeight: 700, pt: 1 }}>{money(amt)}</Typography>
                <IconButton size="small" sx={{ mt: 0.5 }} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} disabled={lines.length === 1}><X size={15} /></IconButton>
              </Box>
            );
          })}
          <Box sx={{ display: 'flex', alignItems: 'center', px: 1.5, py: 1, borderTop: `1px solid ${colors.border}` }}>
            <Button size="small" startIcon={<Plus size={15} />} onClick={() => setLines((ls) => [...ls, blankLine()])}>Add item</Button>
            <Box sx={{ flex: 1 }} />
            <Box sx={{ textAlign: 'right', fontSize: '0.8125rem' }}>
              <div>Subtotal <b>{money(calc.sub)}</b> · GST <b>{money(calc.tax)}</b></div>
              <Typography sx={{ fontWeight: 800, fontSize: '1.1rem' }}>Total {money(calc.sub + calc.tax)}</Typography>
            </Box>
          </Box>
        </Box>
        <TextField fullWidth size="small" label="Notes" value={f.notes || ''} onChange={(e) => setF((x) => ({ ...x, notes: e.target.value }))} sx={{ mt: 2 }} />
        <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted, mt: 1 }}>
          Confirming reserves the stock for this customer (as much as is free); what isn't in stock is back-ordered.
        </Typography>
        {err && <Alert severity="error" sx={{ mt: 2 }}>{err}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="outlined" onClick={() => save(false)} disabled={busy || !valid}>Save draft</Button>
        <Button variant="contained" startIcon={<CheckCircle2 size={16} />} onClick={() => save(true)} disabled={busy || !valid}>Save & confirm</Button>
      </DialogActions>
    </Dialog>
  );
};

// ============================================================================================
// Ship dialog
// ============================================================================================

const ShipDialog = ({ order, onClose, onDone }) => {
  const [qty, setQty] = useState({});
  const [f, setF] = useState({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (order) { setErr(''); setF({}); setQty(Object.fromEntries(order.lines.map((l) => [l.id, String(l.canShip)]))); } }, [order]);
  if (!order) return null;
  const total = Object.values(qty).reduce((a, v) => a + (Number(v) || 0), 0);
  const go = async () => {
    setBusy(true); setErr('');
    try {
      onDone(await shipSalesOrder(order.id, { lines: order.lines.map((l) => ({ lineId: l.id, quantity: Number(qty[l.id]) || 0 })), ...f }));
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      {busy && <LinearProgress />}
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Truck size={20} color={colors.success} /> Ship {order.soNumber}</DialogTitle>
      <DialogContent>
        <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary, mb: 1.5 }}>Takes the units out of stock for <b>{order.customerName}</b>.</Typography>
        {order.lines.map((l) => {
          const left = l.quantity - l.shipped;
          return (
            <Box key={l.id} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 110px', gap: 1.5, alignItems: 'center', py: 1, borderTop: `1px solid ${colors.border}` }}>
              <Box sx={{ minWidth: 0 }}>
                <Typography noWrap sx={{ fontSize: '0.8125rem', fontWeight: 650 }}>{l.name}</Typography>
                <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted }}>
                  {left} left · {l.reserved} reserved · {l.free} free{l.backorder > 0 && <span style={{ color: colors.warning }}> · {l.backorder} back-ordered</span>}
                </Typography>
              </Box>
              <TextField size="small" type="number" value={qty[l.id] ?? ''} disabled={left === 0} onChange={(e) => setQty((x) => ({ ...x, [l.id]: e.target.value }))}
                inputProps={{ min: 0, max: l.canShip }} error={Number(qty[l.id]) > l.canShip} />
            </Box>
          );
        })}
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5, mt: 2 }}>
          <TextField size="small" label="Carrier" placeholder="BlueDart, DTDC, own van…" value={f.carrier || ''} onChange={(e) => setF((x) => ({ ...x, carrier: e.target.value }))} />
          <TextField size="small" label="Tracking no." value={f.tracking || ''} onChange={(e) => setF((x) => ({ ...x, tracking: e.target.value }))} />
          <TextField size="small" label="Note" value={f.note || ''} onChange={(e) => setF((x) => ({ ...x, note: e.target.value }))} sx={{ gridColumn: '1 / -1' }} />
        </Box>
        {err && <Alert severity="error" sx={{ mt: 2 }}>{err}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" color="success" startIcon={<Truck size={16} />} onClick={go} disabled={busy || total <= 0}>Ship {total} units</Button>
      </DialogActions>
    </Dialog>
  );
};

// ============================================================================================
// Order drawer
// ============================================================================================

const STEPS = ['Draft', 'Confirmed', 'Shipping', 'Done'];
const stepOf = (s) => ({ DRAFT: 0, PENDING: 0, CONFIRMED: 1, PARTIAL: 2, SHIPPED: 4, CLOSED: 4, CANCELLED: 0 }[s] ?? 0);

const OrderDrawer = ({ id, version, canEdit, onClose, onEdit, onShip, onChanged, notify }) => {
  const navigate = useNavigate();
  const [o, setO] = useState(null);
  const [ask, setAsk] = useState(null);
  const load = useCallback(() => { if (id) getSalesOrder(id).then(setO).catch(() => setO(false)); }, [id]);
  const [shownId, setShownId] = useState(id);
  if (shownId !== id) { setShownId(id); setO(null); }
  useEffect(() => { load(); }, [load, version]);
  const act = (fn, msg) => fn().then((r) => { if (r) setO(r); notify(msg); onChanged(); }).catch((e) => notify(errText(e)));
  const open = o && (o.status === 'CONFIRMED' || o.status === 'PARTIAL');
  return (
    <Drawer anchor="right" open={!!id} onClose={onClose} PaperProps={{ sx: { width: { xs: '100%', md: 680 } } }}>
      {!o ? <Box sx={{ p: 3 }}>{o === false ? <Alert severity="error">Could not load the order.</Alert> : <Skeleton variant="rounded" height={400} />}</Box> : (
        <Box sx={{ p: 2.5 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2 }}>
            <Box sx={{ flex: 1 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography sx={{ fontSize: '1.3rem', fontWeight: 800 }}>{o.soNumber}</Typography>
                <StatusChip s={o.status} />
              </Box>
              <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary }}>
                {formatDate(o.orderDate)}{o.dueDate ? ` · deliver by ${formatDate(o.dueDate)}` : ''}{o.reference ? ` · ref ${o.reference}` : ''}
              </Typography>
            </Box>
            <Tooltip title="Print"><IconButton onClick={() => window.print()}><Printer size={18} /></IconButton></Tooltip>
            <IconButton onClick={onClose}><X size={18} /></IconButton>
          </Box>
          {o.status !== 'CANCELLED' && (
            <Stepper activeStep={stepOf(o.status)} alternativeLabel sx={{ mb: 2.5, '& .MuiStepLabel-label': { fontSize: '0.75rem', mt: 0.5 } }}>
              {STEPS.map((s) => <Step key={s}><StepLabel>{s}</StepLabel></Step>)}
            </Stepper>
          )}
          <Card variant="outlined" sx={{ p: 1.5, mb: 2, display: 'flex', gap: 1.5, alignItems: 'center' }}>
            <Avatar sx={{ bgcolor: fade(colors.primary, 0.12), color: colors.primary, fontWeight: 800 }}>{o.customerName?.charAt(0)}</Avatar>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography sx={{ fontWeight: 750 }}>{o.customerName} <span style={{ color: colors.textMuted, fontWeight: 500, fontSize: '0.75rem' }}>{o.customerCode}</span></Typography>
              <Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary }}>
                {[o.gstin && `GSTIN ${o.gstin}`, o.phone, o.city].filter(Boolean).join(' · ')}
              </Typography>
              {o.shippingAddress && <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted }}><MapPin size={11} /> {o.shippingAddress}</Typography>}
            </Box>
          </Card>

          {o.lines.map((l) => {
            const pct = l.quantity ? (l.shipped / l.quantity) * 100 : 0;
            return (
              <Box key={l.id} sx={{ py: 1.25, borderTop: `1px solid ${colors.border}` }}>
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'baseline' }}>
                  <Typography sx={{ fontWeight: 650, fontSize: '0.875rem', flex: 1, cursor: 'pointer' }} onClick={() => navigate(`/components/${l.componentId}`)}>{l.name}</Typography>
                  <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary }}>{l.quantity} × {money(l.unitPrice)}{Number(l.discountPct) > 0 ? ` −${Number(l.discountPct)}%` : ''}</Typography>
                  <Typography sx={{ fontWeight: 750, width: 100, textAlign: 'right' }}>{money(l.lineTotal)}</Typography>
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.75 }}>
                  <LinearProgress variant="determinate" value={pct} sx={{ flex: 1, height: 6, borderRadius: 3, bgcolor: fade(colors.success, 0.12), '& .MuiLinearProgress-bar': { bgcolor: colors.success } }} />
                  <Typography sx={{ fontSize: '0.72rem', color: colors.textSecondary, width: 90 }}>{l.shipped} / {l.quantity} shipped</Typography>
                </Box>
                <Box sx={{ display: 'flex', gap: 0.75, mt: 0.75, flexWrap: 'wrap' }}>
                  {l.reserved > 0 && <Chip size="small" icon={<BookmarkCheck size={12} />} label={`${l.reserved} reserved (${l.reservationRef})`} sx={{ height: 20, fontSize: '0.66rem', bgcolor: fade('#3D74C4', 0.1), color: '#3D74C4', '& svg': { color: 'inherit' } }} />}
                  {l.backorder > 0 && open && <Chip size="small" icon={<AlertTriangle size={12} />} label={`${l.backorder} back-ordered`} sx={{ height: 20, fontSize: '0.66rem', bgcolor: fade(colors.warning, 0.12), color: colors.warning, '& svg': { color: 'inherit' } }} />}
                  {open && l.quantity - l.shipped > 0 && <Chip size="small" label={`${l.canShip} can ship now`} sx={{ height: 20, fontSize: '0.66rem' }} />}
                </Box>
              </Box>
            );
          })}
          <Box sx={{ borderTop: `2px solid ${colors.border}`, pt: 1.5, mt: 0.5, textAlign: 'right', fontSize: '0.8125rem' }}>
            <div>Subtotal {money(o.subtotal)}{Number(o.discount) > 0 && <span style={{ color: colors.textMuted }}> (after {money(o.discount)} discount)</span>}</div>
            <div>GST {money(o.taxAmount)}</div>
            <Typography sx={{ fontSize: '1.25rem', fontWeight: 800 }}>{money(o.total)}</Typography>
          </Box>

          {o.shipments.length > 0 && (
            <>
              <Typography sx={{ fontWeight: 750, mt: 2, mb: 1 }}>Shipments</Typography>
              {o.shipments.map((s) => (
                <Box key={s.id} sx={{ display: 'flex', gap: 1.25, py: 0.75, alignItems: 'center' }}>
                  <Box sx={{ width: 30, height: 30, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: fade(colors.success, 0.12), color: colors.success }}><Truck size={15} /></Box>
                  <Box sx={{ flex: 1, fontSize: '0.8125rem' }}>
                    <b>{s.shipNo}</b> · {s.units} units{s.carrier ? ` · ${s.carrier}` : ''}{s.tracking ? ` #${s.tracking}` : ''}
                    <div style={{ fontSize: '0.72rem', color: colors.textMuted }}>{formatShortDateTime(s.shippedAt)} · {s.shippedBy}{s.note ? ` · ${s.note}` : ''}</div>
                  </Box>
                </Box>
              ))}
            </>
          )}
          {o.approval && (
            <Alert severity="warning" sx={{ mt: 2 }} action={<Button size="small" color="inherit" onClick={() => navigate('/approvals')}>Approvals</Button>}>
              Waiting for approval: {o.approval.reason}. Asked by {o.approval.requestedBy}.
            </Alert>
          )}
          {o.notes && <Alert severity="info" sx={{ mt: 2 }}>{o.notes}</Alert>}

          {canEdit && (
            <Box sx={{ display: 'flex', gap: 1, mt: 3, flexWrap: 'wrap' }}>
              {o.status === 'DRAFT' && <Button variant="contained" startIcon={<CheckCircle2 size={16} />}
                onClick={() => confirmSalesOrder(o.id).then((r) => { setO(r); notify(r.status === 'PENDING' ? `${o.soNumber} sent for approval` : `${o.soNumber} confirmed — stock reserved`); onChanged(); }).catch((e) => notify(errText(e)))}>Confirm & reserve</Button>}
              {o.status === 'DRAFT' && <Button startIcon={<Pencil size={15} />} onClick={() => onEdit(o)}>Edit</Button>}
              {open && <Button variant="contained" color="success" startIcon={<Truck size={16} />} onClick={() => onShip(o)} disabled={!o.lines.some((l) => l.canShip > 0)}>Ship…</Button>}
              {['CONFIRMED', 'PARTIAL', 'SHIPPED', 'CLOSED'].includes(o.status) && (
                <Button variant="outlined" startIcon={<ReceiptIndianRupee size={16} />} onClick={() => navigate(`/invoices?order=${o.id}`)}>Raise invoice</Button>
              )}
              <Box sx={{ flex: 1 }} />
              {o.status === 'DRAFT' && <Button color="error" startIcon={<Trash2 size={15} />} onClick={() => setAsk('delete')}>Delete</Button>}
              {o.status === 'PENDING' && <Button color="error" startIcon={<XCircle size={15} />} onClick={() => setAsk('cancel')}>Withdraw & cancel</Button>}
              {open && <Button color="error" startIcon={<XCircle size={15} />} onClick={() => setAsk('cancel')}>{o.lines.some((l) => l.shipped > 0) ? 'Close order' : 'Cancel order'}</Button>}
            </Box>
          )}
        </Box>
      )}
      <ConfirmDialog open={!!ask} title={ask === 'delete' ? `Delete ${o?.soNumber}?` : `End ${o?.soNumber}?`} confirmText={ask === 'delete' ? 'Delete' : 'End order'}
        message={ask === 'delete' ? 'The draft is removed.' : 'Reserved stock is released. Anything already shipped stays shipped.'}
        onCancel={() => setAsk(null)}
        onConfirm={() => {
          const kind = ask; setAsk(null);
          if (kind === 'delete') deleteSalesOrder(o.id).then(() => { notify('Draft deleted'); onChanged(); onClose(); }).catch((e) => notify(errText(e)));
          else act(() => cancelSalesOrder(o.id), `${o.soNumber} ended — reservations released`);
        }} />
    </Drawer>
  );
};

// ============================================================================================
// Page
// ============================================================================================

/** Sales orders and customers (F23). */
const SalesOrdersPage = () => {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'customers' ? 1 : 0;
  const { can } = useAuth();
  const canEdit = can(P.SALES_EDIT);
  const [status, setStatus] = useState('OPEN');
  const [d, setD] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [items, setItems] = useState([]);
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);
  const [editor, setEditor] = useState(null);
  const [custEdit, setCustEdit] = useState(null);
  const [ship, setShip] = useState(null);
  const [archive, setArchive] = useState(null);
  const [toast, setToast] = useState('');
  const [version, setVersion] = useState(0);

  const load = useCallback(() => {
    getSalesOrders(status).then(setD).catch(() => setD(false));
    getCustomers().then(setCustomers).catch(() => setCustomers([]));
  }, [status]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (canEdit) getComponents({ page: 0, size: 500 }).then((r) => setItems(r.data?.content || [])).catch(() => setItems([])); }, [canEdit, d]);

  const rows = useMemo(() => {
    if (!d) return [];
    const t = q.trim().toLowerCase();
    return t ? d.orders.filter((o) => [o.soNumber, o.customer, o.reference].some((v) => v && v.toLowerCase().includes(t))) : d.orders;
  }, [d, q]);
  const custRows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? customers.filter((c) => [c.name, c.code, c.city, c.gstin].some((v) => v && v.toLowerCase().includes(t))) : customers;
  }, [customers, q]);

  if (d === false) return <Alert severity="error">Could not load sales orders.</Alert>;
  const k = d?.kpi;
  const months = d ? d.months.map((m) => ({ ...m, value: Number(m.value), label: new Date(`${m.month}-01T00:00:00`).toLocaleDateString(undefined, { month: 'short' }) })) : [];
  const pipeMax = d ? Math.max(...Object.values(d.pipeline).map((p) => Number(p.value)), 1) : 1;

  return (
    <Box>
      <PageHeader title="Sales orders" subtitle="Quote, confirm, reserve, ship — and see what customers are waiting for."
        icon={ShoppingBag} breadcrumbs={[{ label: 'Sales' }, { label: tab ? 'Customers' : 'Sales orders' }]}
        actions={canEdit && (tab === 0
          ? <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setEditor({})}>New order</Button>
          : <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setCustEdit({})}>New customer</Button>)} />

      {!d ? <Skeleton variant="rounded" height={460} /> : (
        <>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 2 }}>
            <Kpi icon={ShoppingBag} label="Open orders" value={<AnimatedNumber value={k.open} />} color="#3466B5" delay={0} hint={k.drafts ? `${k.drafts} drafts waiting` : 'Confirmed and part shipped'} />
            <Kpi icon={PackageCheck} label="Still to ship" value={<AnimatedNumber value={Number(k.toShipValue)} format={money} />} color="#C98A2E" delay={0.05} hint={`${k.toShipUnits} units, before GST`} />
            <Kpi icon={CalendarClock} label="Due this week" value={<AnimatedNumber value={k.dueThisWeek} />} color={k.overdue ? colors.danger : colors.warning} delay={0.1} hint={k.overdue ? `${k.overdue} already late` : 'Nothing late'} />
            <Kpi icon={IndianRupee} label="Booked this month" value={<AnimatedNumber value={Number(k.bookedThisMonth)} format={money} />} color="#3C8C6A" delay={0.15} hint="Confirmed orders incl. GST" />
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1fr) minmax(0,1.4fr) minmax(0,1fr)' }, gap: 2, mb: 2 }}>
            <Card sx={{ p: 2.25, animation: `${rise} .45s ease both`, animationDelay: '.1s' }}>
              <Typography sx={{ fontWeight: 750, mb: 1.5 }}>Pipeline</Typography>
              {Object.entries(d.pipeline).map(([s, p]) => (
                <Box key={s} onClick={() => { setStatus(s); setParams({}); }} sx={{ mb: 1.25, cursor: 'pointer', '&:hover .pl': { color: STATUS[s].color } }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', mb: 0.4 }}>
                    <span className="pl" style={{ fontWeight: 600 }}>{STATUS[s].label} <span style={{ color: colors.textMuted }}>· {p.count}</span></span>
                    <b style={{ color: STATUS[s].color }}>{short(p.value)}</b>
                  </Box>
                  <LinearProgress variant="determinate" value={(Number(p.value) / pipeMax) * 100}
                    sx={{ height: 7, borderRadius: 4, bgcolor: fade(STATUS[s].color, 0.1), '& .MuiLinearProgress-bar': { bgcolor: STATUS[s].color, borderRadius: 4 } }} />
                </Box>
              ))}
            </Card>
            <Card sx={{ p: 2.25, animation: `${rise} .45s ease both`, animationDelay: '.15s' }}>
              <Typography sx={{ fontWeight: 750 }}>Orders booked, last 12 months</Typography>
              <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, mb: 1 }}>Value of confirmed orders by order month</Typography>
              <Box sx={{ height: 200 }}>
                <ResponsiveContainer>
                  <BarChart data={months} margin={{ left: -8, right: 4, top: 6 }}>
                    <defs><linearGradient id="so" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3466B5" /><stop offset="100%" stopColor="#7E6CC4" /></linearGradient></defs>
                    <CartesianGrid vertical={false} stroke={colors.border} strokeDasharray="3 3" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} width={46} tickFormatter={short} />
                    <RTooltip formatter={(v, n, p) => [`${money(v)} · ${p.payload.orders} orders`, 'Booked']} cursor={{ fill: fade(colors.primary, 0.06) }} />
                    <Bar dataKey="value" fill="url(#so)" radius={[5, 5, 0, 0]} maxBarSize={26} animationDuration={1100} />
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            </Card>
            <Card sx={{ p: 2.25, animation: `${rise} .45s ease both`, animationDelay: '.2s' }}>
              <Typography sx={{ fontWeight: 750, mb: 1.5 }}>Top customers</Typography>
              {d.topCustomers.length === 0 && <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>No orders yet.</Typography>}
              {d.topCustomers.map((c, i) => {
                const max = Number(d.topCustomers[0].value) || 1;
                return (
                  <Box key={c.id} sx={{ mb: 1.25 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', mb: 0.4 }}>
                      <span><b style={{ color: colors.textMuted }}>{i + 1}.</b> {c.name}</span><b>{money(c.value)}</b>
                    </Box>
                    <LinearProgress variant="determinate" value={(Number(c.value) / max) * 100} sx={{ height: 5, borderRadius: 3 }} />
                  </Box>
                );
              })}
            </Card>
          </Box>

          <Card sx={{ animation: `${rise} .45s ease both`, animationDelay: '.25s', overflow: 'hidden' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, px: 2, pt: 1, flexWrap: 'wrap', borderBottom: `1px solid ${colors.border}` }}>
              <Tabs value={tab} onChange={(_, v) => setParams(v === 1 ? { tab: 'customers' } : {})}>
                <Tab icon={<ShoppingBag size={15} />} iconPosition="start" label="Orders" sx={{ textTransform: 'none', minHeight: 48 }} />
                <Tab icon={<Users size={15} />} iconPosition="start" label={`Customers (${customers.length})`} sx={{ textTransform: 'none', minHeight: 48 }} />
              </Tabs>
              <Box sx={{ flex: 1 }} />
              <TextField size="small" placeholder={tab ? 'Search customers' : 'Search order, customer, ref'} value={q} onChange={(e) => setQ(e.target.value)} sx={{ width: 260 }}
                InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> }} />
              {tab === 0 && (
                <ToggleButtonGroup size="small" exclusive value={status} onChange={(_, v) => v && setStatus(v)}>
                  {[['OPEN', 'Open'], ['DRAFT', 'Drafts'], ['PENDING', 'Approval'], ['SHIPPED', 'Shipped'], ['ALL', 'All']].map(([v, l]) => <ToggleButton key={v} value={v} sx={{ textTransform: 'none' }}>{l}</ToggleButton>)}
                </ToggleButtonGroup>
              )}
            </Box>

            {tab === 0 && (rows.length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 6, color: colors.textMuted }}>
                <ShoppingBag size={30} />
                <Typography sx={{ mt: 1, fontSize: '0.875rem' }}>{status === 'OPEN' ? 'No open orders.' : 'Nothing here.'}</Typography>
                {canEdit && <Button sx={{ mt: 1 }} startIcon={<Plus size={15} />} onClick={() => setEditor({})}>Create a sales order</Button>}
              </Box>
            ) : rows.map((o, i) => {
              const st = STATUS[o.status] || STATUS.DRAFT;
              const pct = o.units ? (o.shippedUnits / o.units) * 100 : 0;
              const late = (o.status === 'CONFIRMED' || o.status === 'PARTIAL') && o.dueDate && o.dueDate < today();
              return (
                <Box key={o.id} onClick={() => setOpenId(o.id)} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '130px minmax(0,1.6fr) 140px minmax(0,1.4fr) 120px 110px' }, gap: 2,
                  alignItems: 'center', px: 2, py: 1.4, borderTop: i ? `1px solid ${colors.border}` : 'none', borderLeft: `3px solid ${st.color}`, cursor: 'pointer',
                  animation: `${rise} .35s ease both`, animationDelay: `${Math.min(i * 0.03, 0.3)}s`, '&:hover': { bgcolor: fade(st.color, 0.04) } }}>
                  <Typography sx={{ fontWeight: 800, fontSize: '0.875rem', color: st.color }}>{o.soNumber}</Typography>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography noWrap sx={{ fontWeight: 650, fontSize: '0.875rem' }}>{o.customer}</Typography>
                    <Typography noWrap sx={{ fontSize: '0.72rem', color: colors.textMuted }}>{o.lineCount} item{o.lineCount === 1 ? '' : 's'}{o.reference ? ` · ref ${o.reference}` : ''}</Typography>
                  </Box>
                  <Box>
                    <Typography sx={{ fontSize: '0.8125rem' }}>{formatDate(o.orderDate)}</Typography>
                    <Typography sx={{ fontSize: '0.72rem', color: late ? colors.danger : colors.textMuted, fontWeight: late ? 700 : 400 }}>
                      {o.dueDate ? `${late ? 'Late · was due' : 'Due'} ${formatDate(o.dueDate)}` : 'No due date'}
                    </Typography>
                  </Box>
                  <Box>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', mb: 0.4, color: colors.textSecondary }}>
                      <span>{o.shippedUnits} / {o.units} units shipped</span>
                    </Box>
                    <LinearProgress variant="determinate" value={pct} sx={{ height: 6, borderRadius: 3, bgcolor: fade(st.color, 0.12), '& .MuiLinearProgress-bar': { bgcolor: st.color, borderRadius: 3 } }} />
                  </Box>
                  <Typography sx={{ fontWeight: 800, textAlign: 'right' }}>{money(o.total)}</Typography>
                  <Box sx={{ textAlign: 'right' }}><StatusChip s={o.status} /></Box>
                </Box>
              );
            }))}

            {tab === 1 && (custRows.length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 6, color: colors.textMuted }}>
                <Users size={30} />
                <Typography sx={{ mt: 1, fontSize: '0.875rem' }}>No customers yet.</Typography>
              </Box>
            ) : (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0,1fr))', xl: 'repeat(3, minmax(0,1fr))' }, gap: 2, p: 2 }}>
                {custRows.map((c, i) => (
                  <Card key={c.id} variant="outlined" sx={{ p: 2, animation: `${rise} .35s ease both`, animationDelay: `${Math.min(i * 0.04, 0.4)}s` }}>
                    <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center' }}>
                      <Avatar sx={{ bgcolor: fade(colors.primary, 0.12), color: colors.primary, fontWeight: 800 }}>{c.name.charAt(0)}</Avatar>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography noWrap sx={{ fontWeight: 750 }}>{c.name}</Typography>
                        <Typography noWrap sx={{ fontSize: '0.72rem', color: colors.textMuted }}>{c.code}{c.city ? ` · ${c.city}` : ''}{c.paymentTermsDays != null ? ` · ${c.paymentTermsDays} d terms` : ''}</Typography>
                      </Box>
                      {canEdit && <IconButton size="small" onClick={() => setCustEdit(c)}><Pencil size={14} /></IconButton>}
                      {canEdit && <IconButton size="small" onClick={() => setArchive(c)}><Trash2 size={14} /></IconButton>}
                    </Box>
                    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1, mt: 1.5 }}>
                      {[['Sales', money(c.revenue)], ['Orders', c.orders], ['Open', c.openOrders]].map(([l, v]) => (
                        <Box key={l} sx={{ p: 1, borderRadius: 1.5, bgcolor: colors.canvas }}>
                          <Typography sx={{ fontSize: '0.66rem', color: colors.textMuted }}>{l}</Typography>
                          <Typography sx={{ fontWeight: 750, fontSize: '0.8125rem' }}>{v}</Typography>
                        </Box>
                      ))}
                    </Box>
                    <Box sx={{ display: 'flex', gap: 1.5, mt: 1.25, fontSize: '0.72rem', color: colors.textSecondary, flexWrap: 'wrap' }}>
                      {c.phone && <span><Phone size={11} /> {c.phone}</span>}
                      {c.gstin && <span>GSTIN {c.gstin}</span>}
                      {c.lastOrder && <span>Last order {formatDate(c.lastOrder)}</span>}
                    </Box>
                    {canEdit && <Button size="small" sx={{ mt: 1 }} startIcon={<Plus size={14} />} onClick={() => setEditor({ customer: c })}>New order</Button>}
                  </Card>
                ))}
              </Box>
            ))}
          </Card>
        </>
      )}

      <OrderDrawer id={openId} version={version} canEdit={canEdit} onClose={() => setOpenId(null)} notify={setToast} onChanged={load}
        onEdit={(o) => setEditor({ order: o })} onShip={(o) => setShip(o)} />
      <OrderDialog edit={editor} customers={customers} items={items} onClose={() => setEditor(null)} onNewCustomer={() => setCustEdit({})}
        onSaved={(o, confirmed) => { setEditor(null); setToast(`${o.soNumber} ${o.status === 'PENDING' ? 'sent for approval' : confirmed ? 'confirmed — stock reserved' : 'saved as draft'}`); load(); setOpenId(o.id); setVersion((v) => v + 1); }} />
      <ShipDialog order={ship} onClose={() => setShip(null)}
        onDone={(o) => { setShip(null); setToast(o.status === 'SHIPPED' ? `${o.soNumber} fully shipped` : `Shipped — ${o.soNumber} is part shipped`); load(); setVersion((v) => v + 1); }} />
      <CustomerDialog edit={custEdit} onClose={() => setCustEdit(null)} onSaved={(c) => { setCustEdit(null); setToast(`${c.name} saved`); load(); }} />
      <ConfirmDialog open={!!archive} title={`Archive ${archive?.name}?`} message="The customer is hidden from lists. Past orders stay." confirmText="Archive"
        onCancel={() => setArchive(null)}
        onConfirm={() => { const c = archive; setArchive(null); archiveCustomer(c.id).then(() => { setToast(`${c.name} archived`); load(); }).catch((e) => setToast(errText(e))); }} />
      <Snackbar open={!!toast} autoHideDuration={3500} onClose={() => setToast('')} message={toast} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
    </Box>
  );
};

export default SalesOrdersPage;
