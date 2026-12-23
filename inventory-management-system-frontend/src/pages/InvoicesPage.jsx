import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert, Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Drawer, GlobalStyles, IconButton, InputAdornment,
  LinearProgress, MenuItem, Skeleton, Snackbar, Tab, Tabs, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import { keyframes } from '@mui/system';
import {
  ReceiptIndianRupee, FileMinus2, Wallet, AlertTriangle, Printer, X, Plus, Search, Ban, Trash2, FileText,
  Landmark, Settings as SettingsIcon, Download, ShoppingBag, CheckCircle2, ArrowRight,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip as RTooltip, CartesianGrid, Legend } from 'recharts';
import {
  cancelInvoice, deletePayment, getGstSummary, getInvoice, getInvoiceable, getInvoices, getToInvoice, invoiceOrder, raiseCreditNote, recordPayment,
} from '../api/invoiceApi';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { PageHeader, AnimatedNumber } from '../components/ui';
import { formatCurrency } from '../utils/currency';
import { formatDate } from '../utils/dates';
import { colors, fade } from '../theme/tokens';

const rise = keyframes`from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; }`;
const errText = (e) => e?.response?.data?.message || 'Something went wrong';
const money = (v) => formatCurrency(Number(v || 0));
const n2 = (v) => Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const short = (v) => {
  const n = Number(v || 0);
  if (Math.abs(n) >= 1e7) return `${(n / 1e7).toFixed(1)}Cr`;
  if (Math.abs(n) >= 1e5) return `${(n / 1e5).toFixed(1)}L`;
  if (Math.abs(n) >= 1e3) return `${(n / 1e3).toFixed(0)}k`;
  return String(Math.round(n));
};
const today = () => new Date().toISOString().slice(0, 10);
const thisMonth = () => new Date().toISOString().slice(0, 7);

const PAY = {
  UNPAID: { label: 'Unpaid', color: '#3466B5' },
  PARTIAL: { label: 'Part paid', color: '#C98A2E' },
  OVERDUE: { label: 'Overdue', color: '#C1524A' },
  PAID: { label: 'Paid', color: '#3C8C6A' },
  CANCELLED: { label: 'Cancelled', color: '#7B8494' },
  CREDIT: { label: 'Credit note', color: '#6B5CA5' },
};
const PayChip = ({ s, days }) => {
  const st = PAY[s] || PAY.UNPAID;
  return <Chip size="small" label={s === 'OVERDUE' && days ? `${days} d overdue` : st.label}
    sx={{ height: 21, fontSize: '0.68rem', fontWeight: 700, bgcolor: fade(st.color, 0.12), color: st.color }} />;
};

const Kpi = ({ icon: Icon, label, value, hint, color, delay }) => (
  <Card sx={{ p: 2, flex: '1 1 200px', animation: `${rise} .45s ease both`, animationDelay: `${delay}s`, position: 'relative', overflow: 'hidden',
    background: `linear-gradient(135deg, ${fade(color, 0.11)}, transparent 70%)` }}>
    <Box sx={{ position: 'absolute', right: -18, bottom: -18, width: 80, height: 80, borderRadius: '50%', bgcolor: fade(color, 0.07) }} />
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: colors.textSecondary }}>{label}</Typography>
      <Box sx={{ width: 34, height: 34, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: fade(color, 0.14), color }}><Icon size={17} /></Box>
    </Box>
    <Typography sx={{ fontSize: '1.6rem', fontWeight: 800, mt: 0.5, color }}>{value}</Typography>
    <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{hint}</Typography>
  </Card>
);

const csv = (name, rows) => {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const blob = new Blob([`\uFEFF${rows.map((r) => r.map(esc).join(',')).join('\n')}`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
};

// ============================================================================================
// The printable document
// ============================================================================================

const INK = '#1B2433';
const MUTED = '#5D6879';
const LINE = '#D9DEE7';

const InvoiceDocument = ({ inv }) => {
  const credit = inv.docType === 'CREDIT_NOTE';
  const inter = inv.supplyType === 'INTER';
  const th = { textAlign: 'left', fontSize: 10.5, fontWeight: 700, color: MUTED, padding: '7px 6px', borderBottom: `1.5px solid ${INK}`, textTransform: 'uppercase', letterSpacing: '.03em' };
  const td = { fontSize: 12, padding: '7px 6px', borderBottom: `1px solid ${LINE}`, verticalAlign: 'top' };
  const r = { textAlign: 'right' };
  const accent = credit ? '#6B5CA5' : '#1D3F8F';
  return (
    <Box className="sv-print" sx={{ bgcolor: '#fff', color: INK, borderRadius: 2, boxShadow: '0 1px 3px rgba(15,23,42,.08), 0 18px 40px -18px rgba(15,23,42,.25)',
      p: { xs: 2.5, md: 4 }, position: 'relative', overflow: 'hidden', fontFamily: 'inherit' }}>
      <Box sx={{ position: 'absolute', top: 0, left: 0, right: 0, height: 6, background: `linear-gradient(90deg, ${accent}, #2DD4BF)` }} />
      {inv.status === 'CANCELLED' && (
        <Box sx={{ position: 'absolute', top: '42%', left: '50%', transform: 'translate(-50%,-50%) rotate(-18deg)', fontSize: 72, fontWeight: 900,
          color: 'rgba(193,82,74,.14)', border: '6px solid rgba(193,82,74,.14)', px: 3, borderRadius: 3, pointerEvents: 'none' }}>CANCELLED</Box>
      )}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 3, flexWrap: 'wrap', mb: 3 }}>
        <Box sx={{ maxWidth: 360 }}>
          <Typography sx={{ fontSize: 20, fontWeight: 800, color: INK, lineHeight: 1.2 }}>{inv.sellerName || 'Your company'}</Typography>
          {inv.sellerAddress && <Typography sx={{ fontSize: 12, color: MUTED, whiteSpace: 'pre-line', mt: 0.5 }}>{inv.sellerAddress}</Typography>}
          <Typography sx={{ fontSize: 12, color: MUTED, mt: 0.5 }}>
            {[inv.sellerPhone, inv.sellerEmail].filter(Boolean).join(' · ')}
          </Typography>
          <Typography sx={{ fontSize: 12, mt: 0.5 }}>
            <b>GSTIN</b> {inv.sellerGstin || '—'} · <b>State</b> {inv.sellerState || '—'}{inv.sellerStateCode ? ` (${inv.sellerStateCode})` : ''}
          </Typography>
        </Box>
        <Box sx={{ textAlign: 'right' }}>
          <Typography sx={{ fontSize: 22, fontWeight: 900, letterSpacing: '.06em', color: accent }}>{credit ? 'CREDIT NOTE' : 'TAX INVOICE'}</Typography>
          <Typography sx={{ fontSize: 15, fontWeight: 800, mt: 0.5 }}>{inv.invoiceNo}</Typography>
          <Box component="table" sx={{ ml: 'auto', mt: 1, borderCollapse: 'collapse', '& td': { fontSize: 12, py: 0.25, pl: 2 } }}>
            <tbody>
              <tr><td style={{ color: MUTED }}>Date</td><td><b>{formatDate(inv.invoiceDate)}</b></td></tr>
              {inv.dueDate && <tr><td style={{ color: MUTED }}>Due</td><td><b>{formatDate(inv.dueDate)}</b></td></tr>}
              <tr><td style={{ color: MUTED }}>Place of supply</td><td><b>{inv.placeOfSupply || '—'}{inv.placeOfSupplyCode ? ` (${inv.placeOfSupplyCode})` : ''}</b></td></tr>
              {inv.soNumber && <tr><td style={{ color: MUTED }}>Sales order</td><td><b>{inv.soNumber}</b></td></tr>}
              {inv.customerRef && <tr><td style={{ color: MUTED }}>Your ref</td><td><b>{inv.customerRef}</b></td></tr>}
              {credit && <tr><td style={{ color: MUTED }}>Against invoice</td><td><b>{inv.againstInvoiceNo}</b></td></tr>}
            </tbody>
          </Box>
        </Box>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2, mb: 2.5 }}>
        {[['Bill to', inv.buyerAddress], ['Ship to', inv.shipToAddress || inv.buyerAddress]].map(([t, addr]) => (
          <Box key={t} sx={{ p: 1.5, borderRadius: 1.5, bgcolor: '#F5F7FB', border: `1px solid ${LINE}` }}>
            <Typography sx={{ fontSize: 10.5, fontWeight: 700, color: MUTED, textTransform: 'uppercase', letterSpacing: '.05em' }}>{t}</Typography>
            <Typography sx={{ fontSize: 13.5, fontWeight: 750, mt: 0.25 }}>{inv.buyerName}</Typography>
            {addr && <Typography sx={{ fontSize: 12, color: MUTED }}>{addr}</Typography>}
            {t === 'Bill to' && <Typography sx={{ fontSize: 12, mt: 0.25 }}><b>GSTIN</b> {inv.buyerGstin || 'Unregistered (B2C)'}</Typography>}
          </Box>
        ))}
      </Box>

      <Box sx={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 640 }}>
          <thead>
            <tr>
              <th style={th}>#</th><th style={th}>Item</th><th style={th}>HSN</th><th style={{ ...th, ...r }}>Qty</th><th style={{ ...th, ...r }}>Rate</th>
              <th style={{ ...th, ...r }}>Disc</th><th style={{ ...th, ...r }}>Taxable</th><th style={{ ...th, ...r }}>GST</th>
              {inter ? <th style={{ ...th, ...r }}>IGST</th> : <><th style={{ ...th, ...r }}>CGST</th><th style={{ ...th, ...r }}>SGST</th></>}
              <th style={{ ...th, ...r }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {inv.lines.map((l, i) => (
              <tr key={l.id}>
                <td style={td}>{i + 1}</td>
                <td style={{ ...td, fontWeight: 600 }}>{l.description}</td>
                <td style={{ ...td, color: l.hsn ? INK : '#C1524A' }}>{l.hsn || 'missing'}</td>
                <td style={{ ...td, ...r }}>{l.quantity} {l.unit || ''}</td>
                <td style={{ ...td, ...r }}>{n2(l.unitPrice)}</td>
                <td style={{ ...td, ...r }}>{Number(l.discountPct) ? `${Number(l.discountPct)}%` : '—'}</td>
                <td style={{ ...td, ...r }}>{n2(l.taxableValue)}</td>
                <td style={{ ...td, ...r }}>{Number(l.gstRate)}%</td>
                {inter ? <td style={{ ...td, ...r }}>{n2(l.igst)}</td> : <><td style={{ ...td, ...r }}>{n2(l.cgst)}</td><td style={{ ...td, ...r }}>{n2(l.sgst)}</td></>}
                <td style={{ ...td, ...r, fontWeight: 700 }}>{n2(l.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0,1.3fr) minmax(0,1fr)' }, gap: 3, mt: 2 }}>
        <Box>
          <Typography sx={{ fontSize: 10.5, fontWeight: 700, color: MUTED, textTransform: 'uppercase', letterSpacing: '.05em', mb: 0.5 }}>Tax summary</Typography>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>HSN</th><th style={{ ...th, ...r }}>Rate</th><th style={{ ...th, ...r }}>Taxable</th>
              {inter ? <th style={{ ...th, ...r }}>IGST</th> : <><th style={{ ...th, ...r }}>CGST</th><th style={{ ...th, ...r }}>SGST</th></>}</tr></thead>
            <tbody>
              {inv.taxSummary.map((s) => (
                <tr key={`${s.hsn}-${s.rate}`}>
                  <td style={td}>{s.hsn || '—'}</td><td style={{ ...td, ...r }}>{Number(s.rate)}%</td><td style={{ ...td, ...r }}>{n2(s.taxable)}</td>
                  {inter ? <td style={{ ...td, ...r }}>{n2(s.igst)}</td> : <><td style={{ ...td, ...r }}>{n2(s.cgst)}</td><td style={{ ...td, ...r }}>{n2(s.sgst)}</td></>}
                </tr>
              ))}
            </tbody>
          </table>
          <Typography sx={{ fontSize: 12, mt: 1.5 }}><b>Amount in words:</b> {inv.amountInWords}</Typography>
          {credit && inv.reason && <Typography sx={{ fontSize: 12, mt: 0.5 }}><b>Reason:</b> {inv.reason}</Typography>}
        </Box>
        <Box>
          {[['Taxable value', inv.taxableValue], ...(inter ? [['IGST', inv.igst]] : [['CGST', inv.cgst], ['SGST', inv.sgst]]), ['Round off', inv.roundOff]].map(([k, v]) => (
            <Box key={k} sx={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, py: 0.5, borderBottom: `1px dashed ${LINE}` }}>
              <span style={{ color: MUTED }}>{k}</span><span>{n2(v)}</span>
            </Box>
          ))}
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', mt: 1, p: 1.25, borderRadius: 1.5, bgcolor: fade(accent, 0.08) }}>
            <Typography sx={{ fontWeight: 800, color: accent }}>{credit ? 'Credit total' : 'Grand total'}</Typography>
            <Typography sx={{ fontSize: 20, fontWeight: 900, color: accent }}>{money(inv.total)}</Typography>
          </Box>
          {!credit && Number(inv.amountPaid) + Number(inv.amountCredited) > 0 && (
            <Box sx={{ fontSize: 12.5, mt: 1 }}>
              {Number(inv.amountPaid) > 0 && <Box sx={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: MUTED }}>Received</span><span>− {n2(inv.amountPaid)}</span></Box>}
              {Number(inv.amountCredited) > 0 && <Box sx={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: MUTED }}>Credit notes</span><span>− {n2(inv.amountCredited)}</span></Box>}
              <Box sx={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, mt: 0.5 }}><span>Balance due</span><span>{money(inv.balance)}</span></Box>
            </Box>
          )}
        </Box>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' }, gap: 2, mt: 3, pt: 2, borderTop: `1px solid ${LINE}`, alignItems: 'end' }}>
        <Box>
          {inv.bankDetails && <>
            <Typography sx={{ fontSize: 10.5, fontWeight: 700, color: MUTED, textTransform: 'uppercase' }}>Bank details</Typography>
            <Typography sx={{ fontSize: 12, whiteSpace: 'pre-line' }}>{inv.bankDetails}</Typography>
          </>}
        </Box>
        <Box>
          {inv.terms && <>
            <Typography sx={{ fontSize: 10.5, fontWeight: 700, color: MUTED, textTransform: 'uppercase' }}>Terms</Typography>
            <Typography sx={{ fontSize: 11.5, color: MUTED, whiteSpace: 'pre-line' }}>{inv.terms}</Typography>
          </>}
        </Box>
        <Box sx={{ textAlign: 'right' }}>
          <Typography sx={{ fontSize: 12, fontWeight: 700 }}>For {inv.sellerName}</Typography>
          <Box sx={{ height: 38 }} />
          <Typography sx={{ fontSize: 11, color: MUTED, borderTop: `1px solid ${LINE}`, pt: 0.5, display: 'inline-block', minWidth: 160 }}>Authorised signatory</Typography>
        </Box>
      </Box>
      <Typography sx={{ fontSize: 10, color: MUTED, textAlign: 'center', mt: 2 }}>This is a computer-generated document.</Typography>
    </Box>
  );
};

// ============================================================================================
// Dialogs
// ============================================================================================

const CreateInvoiceDialog = ({ orderId, onClose, onDone }) => {
  const [d, setD] = useState(null);
  const [qty, setQty] = useState({});
  const [f, setF] = useState({ invoiceDate: today(), dueDate: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!orderId) return;
    setD(null); setErr(''); setF({ invoiceDate: today(), dueDate: '', notes: '' });
    getInvoiceable(orderId).then((r) => { setD(r); setQty(Object.fromEntries(r.lines.map((l) => [l.lineId, String(l.available)]))); })
      .catch((e) => setErr(errText(e)));
  }, [orderId]);
  if (!orderId) return null;
  const inter = d?.supplyType === 'INTER';
  const calc = (d?.lines || []).reduce((a, l) => {
    const q = Number(qty[l.lineId]) || 0;
    const tv = q * Number(l.unitPrice) * (1 - Number(l.discountPct) / 100);
    return { tv: a.tv + tv, tax: a.tax + tv * (Number(l.taxPercent) / 100) };
  }, { tv: 0, tax: 0 });
  const units = Object.values(qty).reduce((a, v) => a + (Number(v) || 0), 0);
  const go = async () => {
    setBusy(true); setErr('');
    try {
      onDone(await invoiceOrder(orderId, {
        invoiceDate: f.invoiceDate || null, dueDate: f.dueDate || null, notes: f.notes,
        lines: d.lines.map((l) => ({ lineId: l.lineId, quantity: Number(qty[l.lineId]) || 0 })),
      }));
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      {busy && <LinearProgress />}
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <ReceiptIndianRupee size={20} color={colors.primary} /> Raise tax invoice{d ? ` — ${d.soNumber}` : ''}
      </DialogTitle>
      <DialogContent>
        {!d ? (err ? <Alert severity="error">{err}</Alert> : <Skeleton variant="rounded" height={220} />) : (
          <>
            {d.seller.missing.length > 0 && (
              <Alert severity="warning" sx={{ mb: 2 }}>Your company profile is missing {d.seller.missing.join(', ')} — add it in Settings › Company so invoices are valid.</Alert>
            )}
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2 }}>
              <Chip label={d.customerName} sx={{ fontWeight: 700 }} />
              <Chip variant="outlined" label={d.customerGstin ? `GSTIN ${d.customerGstin}` : 'Unregistered buyer (B2C)'} />
              <Chip variant="outlined" label={`Place of supply: ${d.placeOfSupply || '—'}`} />
              <Chip label={inter ? 'Inter-state · IGST' : 'Intra-state · CGST + SGST'} sx={{ bgcolor: fade(inter ? '#7E6CC4' : '#3C8C6A', 0.12), color: inter ? '#7E6CC4' : '#3C8C6A', fontWeight: 700 }} />
            </Box>
            <Typography sx={{ fontSize: '0.78rem', color: colors.textMuted, mb: 1 }}>
              {d.basis === 'SHIPPED' ? 'Invoicing what has shipped and not yet been invoiced.' : 'Nothing has shipped yet — this is an advance invoice on the ordered quantity.'}
            </Typography>
            <Box sx={{ border: `1px solid ${colors.border}`, borderRadius: 2, overflow: 'hidden' }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,2fr) 90px 110px 70px 110px', gap: 1, px: 1.5, py: 1, bgcolor: colors.canvas, fontSize: '0.7rem', fontWeight: 700, color: colors.textMuted }}>
                <span>ITEM</span><span>HSN</span><span>QTY</span><span>GST</span><span style={{ textAlign: 'right' }}>TAXABLE</span>
              </Box>
              {d.lines.map((l) => {
                const q = Number(qty[l.lineId]) || 0;
                return (
                  <Box key={l.lineId} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,2fr) 90px 110px 70px 110px', gap: 1, px: 1.5, py: 1, borderTop: `1px solid ${colors.border}`, alignItems: 'center', opacity: l.available ? 1 : 0.5 }}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography noWrap sx={{ fontSize: '0.84rem', fontWeight: 650 }}>{l.name}</Typography>
                      <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted }}>{l.ordered} ordered · {l.shipped} shipped · {l.invoiced} invoiced · {money(l.unitPrice)}{Number(l.discountPct) ? ` −${Number(l.discountPct)}%` : ''}</Typography>
                    </Box>
                    <Typography sx={{ fontSize: '0.78rem', color: l.hsn ? colors.textPrimary : colors.warning, fontWeight: l.hsn ? 500 : 700 }}>{l.hsn || 'No HSN'}</Typography>
                    <TextField size="small" type="number" value={qty[l.lineId] ?? ''} disabled={!l.available} error={q > l.available}
                      onChange={(e) => setQty((x) => ({ ...x, [l.lineId]: e.target.value }))} inputProps={{ min: 0, max: l.available }}
                      InputProps={{ endAdornment: <InputAdornment position="end"><Typography sx={{ fontSize: '0.68rem', color: colors.textMuted }}>/{l.available}</Typography></InputAdornment> }} />
                    <Typography sx={{ fontSize: '0.8rem' }}>{Number(l.taxPercent)}%</Typography>
                    <Typography sx={{ fontSize: '0.84rem', fontWeight: 700, textAlign: 'right' }}>{money(q * Number(l.unitPrice) * (1 - Number(l.discountPct) / 100))}</Typography>
                  </Box>
                );
              })}
              <Box sx={{ px: 1.5, py: 1.25, borderTop: `1px solid ${colors.border}`, textAlign: 'right', fontSize: '0.8125rem' }}>
                Taxable <b>{money(calc.tv)}</b> · {inter ? 'IGST' : 'CGST + SGST'} <b>{money(calc.tax)}</b>
                <Typography sx={{ fontWeight: 800, fontSize: '1.15rem' }}>≈ {money(Math.round(calc.tv + calc.tax))}</Typography>
              </Box>
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 2fr' }, gap: 1.5, mt: 2 }}>
              <TextField size="small" type="date" label="Invoice date" value={f.invoiceDate} onChange={(e) => setF((x) => ({ ...x, invoiceDate: e.target.value }))} InputLabelProps={{ shrink: true }} />
              <TextField size="small" type="date" label="Due date" value={f.dueDate} onChange={(e) => setF((x) => ({ ...x, dueDate: e.target.value }))} InputLabelProps={{ shrink: true }}
                helperText={d.paymentTermsDays != null ? `Blank = ${d.paymentTermsDays} day terms` : 'Blank = 30 days'} />
              <TextField size="small" label="Notes on the invoice" value={f.notes} onChange={(e) => setF((x) => ({ ...x, notes: e.target.value }))} />
            </Box>
            {d.lines.some((l) => !l.hsn && l.available) && (
              <Alert severity="info" sx={{ mt: 2 }}>Some items have no HSN code. Add an “HSN code” specification on the item page so it prints on invoices and the GST summary.</Alert>
            )}
            {err && <Alert severity="error" sx={{ mt: 2 }}>{err}</Alert>}
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" startIcon={<ReceiptIndianRupee size={16} />} onClick={go} disabled={busy || !d || units <= 0}>Raise invoice</Button>
      </DialogActions>
    </Dialog>
  );
};

const PaymentDialog = ({ inv, onClose, onDone }) => {
  const [f, setF] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (inv) { setErr(''); setF({ amount: String(Number(inv.balance)), paidOn: today(), method: 'BANK', reference: '', note: '' }); } }, [inv]);
  if (!inv) return null;
  const go = () => {
    setBusy(true); setErr('');
    recordPayment(inv.id, { ...f, amount: Number(f.amount) }).then(onDone).catch((e) => setErr(errText(e))).finally(() => setBusy(false));
  };
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Wallet size={19} color={colors.success} /> Record payment</DialogTitle>
      <DialogContent>
        <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary, mb: 2 }}>{inv.invoiceNo} · {inv.buyerName} · balance <b>{money(inv.balance)}</b></Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
          <TextField size="small" label="Amount received" type="number" value={f.amount ?? ''} onChange={set('amount')} autoFocus sx={{ gridColumn: '1 / -1' }}
            InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }} />
          <TextField size="small" type="date" label="Received on" value={f.paidOn ?? ''} onChange={set('paidOn')} InputLabelProps={{ shrink: true }} />
          <TextField size="small" select label="Method" value={f.method ?? 'BANK'} onChange={set('method')}>
            {[['BANK', 'Bank transfer'], ['UPI', 'UPI'], ['CASH', 'Cash'], ['CHEQUE', 'Cheque'], ['CARD', 'Card'], ['OTHER', 'Other']].map(([v, l]) => <MenuItem key={v} value={v}>{l}</MenuItem>)}
          </TextField>
          <TextField size="small" label="UTR / cheque no." value={f.reference ?? ''} onChange={set('reference')} />
          <TextField size="small" label="Note" value={f.note ?? ''} onChange={set('note')} />
        </Box>
        {err && <Alert severity="error" sx={{ mt: 2 }}>{err}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" color="success" onClick={go} disabled={busy || !(Number(f.amount) > 0)}>Save payment</Button>
      </DialogActions>
    </Dialog>
  );
};

const CreditNoteDialog = ({ inv, onClose, onDone }) => {
  const [qty, setQty] = useState({});
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (inv) { setErr(''); setReason(''); setQty({}); } }, [inv]);
  if (!inv) return null;
  const inter = inv.supplyType === 'INTER';
  const total = inv.lines.reduce((a, l) => {
    const q = Number(qty[l.id]) || 0;
    const tv = q * Number(l.unitPrice) * (1 - Number(l.discountPct) / 100);
    return a + tv * (1 + Number(l.gstRate) / 100);
  }, 0);
  const go = () => {
    setBusy(true); setErr('');
    raiseCreditNote(inv.id, { reason, lines: inv.lines.map((l) => ({ lineId: l.id, quantity: Number(qty[l.id]) || 0 })) })
      .then(onDone).catch((e) => setErr(errText(e))).finally(() => setBusy(false));
  };
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><FileMinus2 size={19} color="#6B5CA5" /> Credit note against {inv.invoiceNo}</DialogTitle>
      <DialogContent>
        <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary, mb: 1.5 }}>
          Reduces what {inv.buyerName} owes, with the same {inter ? 'IGST' : 'CGST + SGST'} reversed. Stock is not moved — use Returns for goods coming back.
        </Typography>
        {inv.lines.map((l) => {
          const left = l.quantity - (l.credited || 0);
          return (
            <Box key={l.id} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 110px', gap: 1.5, alignItems: 'center', py: 1, borderTop: `1px solid ${colors.border}` }}>
              <Box sx={{ minWidth: 0 }}>
                <Typography noWrap sx={{ fontSize: '0.8125rem', fontWeight: 650 }}>{l.description}</Typography>
                <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted }}>{l.quantity} invoiced · {l.credited || 0} already credited · {money(l.unitPrice)}</Typography>
              </Box>
              <TextField size="small" type="number" value={qty[l.id] ?? ''} placeholder="0" disabled={left <= 0} error={Number(qty[l.id]) > left}
                onChange={(e) => setQty((x) => ({ ...x, [l.id]: e.target.value }))} inputProps={{ min: 0, max: left }} />
            </Box>
          );
        })}
        <TextField fullWidth size="small" label="Reason" placeholder="Damaged in transit, price correction, short supply…" value={reason} onChange={(e) => setReason(e.target.value)} sx={{ mt: 2 }} />
        <Typography sx={{ textAlign: 'right', fontWeight: 800, mt: 1.5 }}>Credit ≈ {money(Math.round(total))}</Typography>
        {err && <Alert severity="error" sx={{ mt: 2 }}>{err}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" sx={{ bgcolor: '#6B5CA5', '&:hover': { bgcolor: '#5A4C92' } }} onClick={go} disabled={busy || total <= 0 || !reason.trim()}>Raise credit note</Button>
      </DialogActions>
    </Dialog>
  );
};

const CancelDialog = ({ inv, onClose, onDone }) => {
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { setReason(''); setErr(''); }, [inv]);
  if (!inv) return null;
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Ban size={19} color={colors.danger} /> Cancel {inv.invoiceNo}?</DialogTitle>
      <DialogContent>
        <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary, mb: 2 }}>
          The number stays used and the document is kept, marked cancelled. {inv.docType === 'INVOICE' ? 'Its units can be invoiced again.' : 'The credit is given back to the invoice.'}
        </Typography>
        <TextField fullWidth size="small" label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        {err && <Alert severity="error" sx={{ mt: 2 }}>{err}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Keep it</Button>
        <Button color="error" variant="contained" disabled={!reason.trim()} onClick={() => cancelInvoice(inv.id, reason).then(onDone).catch((e) => setErr(errText(e)))}>Cancel document</Button>
      </DialogActions>
    </Dialog>
  );
};

// ============================================================================================
// Drawer
// ============================================================================================

const InvoiceDrawer = ({ id, canEdit, onClose, onChanged, notify, onOpen }) => {
  const [inv, setInv] = useState(null);
  const [pay, setPay] = useState(null);
  const [credit, setCredit] = useState(null);
  const [cancel, setCancel] = useState(null);
  const [unpay, setUnpay] = useState(null);
  const [shownId, setShownId] = useState(id);
  if (shownId !== id) { setShownId(id); setInv(null); }
  useEffect(() => { if (id) getInvoice(id).then(setInv).catch(() => setInv(false)); }, [id]);
  const done = (msg) => (r) => { setInv(r); setPay(null); setCredit(null); setCancel(null); notify(msg); onChanged(); };
  const isInvoice = inv && inv.docType === 'INVOICE';
  const live = inv && inv.status !== 'CANCELLED';
  return (
    <Drawer anchor="right" open={!!id} onClose={onClose} PaperProps={{ sx: { width: { xs: '100%', md: 920 }, bgcolor: colors.canvas } }}>
      {id && <GlobalStyles styles={{ '@media print': {
        'body *': { visibility: 'hidden' }, '.sv-print, .sv-print *': { visibility: 'visible' },
        '.sv-print': { position: 'absolute', left: 0, top: 0, width: '100%', boxShadow: 'none !important', borderRadius: '0 !important' },
        '@page': { size: 'A4', margin: '10mm' },
      } }} />}
      {!inv ? <Box sx={{ p: 3 }}>{inv === false ? <Alert severity="error">Could not load the invoice.</Alert> : <Skeleton variant="rounded" height={600} />}</Box> : (
        <Box>
          <Box sx={{ position: 'sticky', top: 0, zIndex: 2, bgcolor: colors.paper, borderBottom: `1px solid ${colors.border}`, px: 2.5, py: 1.5, display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
            <Box sx={{ flex: 1, minWidth: 200 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography sx={{ fontSize: '1.15rem', fontWeight: 800 }}>{inv.invoiceNo}</Typography>
                <PayChip s={inv.payStatus} days={inv.daysOverdue} />
              </Box>
              <Typography sx={{ fontSize: '0.78rem', color: colors.textSecondary }}>
                {inv.buyerName} · {money(inv.total)}{isInvoice && live && Number(inv.balance) > 0 ? ` · ${money(inv.balance)} due` : ''}
              </Typography>
            </Box>
            {canEdit && isInvoice && live && Number(inv.balance) > 0 && <Button variant="contained" color="success" size="small" startIcon={<Wallet size={15} />} onClick={() => setPay(inv)}>Record payment</Button>}
            {canEdit && isInvoice && live && <Button size="small" variant="outlined" startIcon={<FileMinus2 size={15} />} onClick={() => setCredit(inv)}>Credit note</Button>}
            <Tooltip title="Print or save as PDF"><IconButton onClick={() => window.print()}><Printer size={18} /></IconButton></Tooltip>
            {canEdit && live && <Tooltip title="Cancel"><IconButton onClick={() => setCancel(inv)} sx={{ color: colors.danger }}><Ban size={18} /></IconButton></Tooltip>}
            <IconButton onClick={onClose}><X size={18} /></IconButton>
          </Box>
          <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
            {inv.status === 'CANCELLED' && <Alert severity="error" sx={{ mb: 2 }}>Cancelled: {inv.cancelReason}</Alert>}
            <InvoiceDocument inv={inv} />

            {isInvoice && (inv.payments.length > 0 || inv.creditNotes.length > 0) && (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2, mt: 2 }}>
                <Card sx={{ p: 2 }}>
                  <Typography sx={{ fontWeight: 750, mb: 1 }}>Payments</Typography>
                  {inv.payments.length === 0 && <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>Nothing received yet.</Typography>}
                  {inv.payments.map((p) => (
                    <Box key={p.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, py: 0.75 }}>
                      <Box sx={{ width: 30, height: 30, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: fade(colors.success, 0.12), color: colors.success }}><CheckCircle2 size={15} /></Box>
                      <Box sx={{ flex: 1, fontSize: '0.8125rem' }}>
                        <b>{money(p.amount)}</b> · {p.method}{p.reference ? ` #${p.reference}` : ''}
                        <div style={{ fontSize: '0.72rem', color: colors.textMuted }}>{formatDate(p.paidOn)} · {p.recordedBy}{p.note ? ` · ${p.note}` : ''}</div>
                      </Box>
                      {canEdit && live && <IconButton size="small" onClick={() => setUnpay(p)}><Trash2 size={14} /></IconButton>}
                    </Box>
                  ))}
                </Card>
                <Card sx={{ p: 2 }}>
                  <Typography sx={{ fontWeight: 750, mb: 1 }}>Credit notes</Typography>
                  {inv.creditNotes.length === 0 && <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>None.</Typography>}
                  {inv.creditNotes.map((c) => (
                    <Box key={c.id} onClick={() => onOpen(c.id)} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, py: 0.75, cursor: 'pointer', borderRadius: 1, '&:hover': { bgcolor: colors.canvas } }}>
                      <Box sx={{ width: 30, height: 30, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: fade('#6B5CA5', 0.12), color: '#6B5CA5' }}><FileMinus2 size={15} /></Box>
                      <Box sx={{ flex: 1, fontSize: '0.8125rem' }}>
                        <b>{c.invoiceNo}</b> · {money(c.total)} {c.status === 'CANCELLED' && <Chip size="small" label="Cancelled" sx={{ height: 18, fontSize: '0.62rem' }} />}
                        <div style={{ fontSize: '0.72rem', color: colors.textMuted }}>{formatDate(c.invoiceDate)} · {c.reason}</div>
                      </Box>
                      <ArrowRight size={14} color={colors.textMuted} />
                    </Box>
                  ))}
                </Card>
              </Box>
            )}
            {!isInvoice && inv.againstInvoiceId && (
              <Button sx={{ mt: 2 }} startIcon={<FileText size={15} />} onClick={() => onOpen(inv.againstInvoiceId)}>Open invoice {inv.againstInvoiceNo}</Button>
            )}
          </Box>
        </Box>
      )}
      <PaymentDialog inv={pay} onClose={() => setPay(null)} onDone={done('Payment recorded')} />
      <CreditNoteDialog inv={credit} onClose={() => setCredit(null)} onDone={(cn) => { setCredit(null); notify(`${cn.invoiceNo} raised`); onChanged(); getInvoice(id).then(setInv); }} />
      <CancelDialog inv={cancel} onClose={() => setCancel(null)} onDone={done('Cancelled')} />
      <ConfirmDialog open={!!unpay} title="Remove this payment?" message={`${money(unpay?.amount)} goes back onto the balance.`} confirmText="Remove"
        onCancel={() => setUnpay(null)} onConfirm={() => { const p = unpay; setUnpay(null); deletePayment(inv.id, p.id).then(done('Payment removed')).catch((e) => notify(errText(e))); }} />
    </Drawer>
  );
};

// ============================================================================================
// GST summary tab
// ============================================================================================

const SumTable = ({ cols, rows, empty, onRow }) => (
  <Box sx={{ overflowX: 'auto' }}>
    <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', minWidth: 640,
      '& th': { textAlign: 'left', fontSize: '0.68rem', fontWeight: 700, color: colors.textMuted, textTransform: 'uppercase', px: 1.5, py: 1, bgcolor: colors.canvas, whiteSpace: 'nowrap' },
      '& td': { fontSize: '0.8125rem', px: 1.5, py: 0.9, borderTop: `1px solid ${colors.border}` }, '& .r': { textAlign: 'right' } }}>
      <thead><tr>{cols.map(([k, l, right]) => <th key={k} className={right ? 'r' : ''}>{l}</th>)}</tr></thead>
      <tbody>
        {rows.length === 0 && <tr><td colSpan={cols.length} style={{ color: colors.textMuted, textAlign: 'center', padding: 20 }}>{empty}</td></tr>}
        {rows.map((r, i) => (
          <Box component="tr" key={i} onClick={onRow ? () => onRow(r) : undefined} sx={{ cursor: onRow ? 'pointer' : 'default', '&:hover': onRow ? { bgcolor: fade(colors.primary, 0.04) } : {} }}>
            {cols.map(([k, , right, fmt]) => <td key={k} className={right ? 'r' : ''}>{fmt ? fmt(r[k], r) : (r[k] ?? '—')}</td>)}
          </Box>
        ))}
      </tbody>
    </Box>
  </Box>
);

const GstSummary = ({ onOpen }) => {
  const [month, setMonth] = useState(thisMonth());
  const [s, setS] = useState(null);
  useEffect(() => { setS(null); getGstSummary(month).then(setS).catch(() => setS(false)); }, [month]);
  if (s === false) return <Alert severity="error" sx={{ m: 2 }}>Could not load the GST summary.</Alert>;
  const t = s?.totals;
  const tax = t ? Number(t.cgst) + Number(t.sgst) + Number(t.igst) : 0;
  const mny = (v) => n2(v);
  const docCols = [['number', 'Number'], ['date', 'Date', false, (v) => formatDate(v)], ['customer', 'Customer'], ['gstin', 'GSTIN'],
    ['placeOfSupply', 'POS', false, (v, r) => `${r.posCode || ''} ${v || ''}`], ['taxable', 'Taxable', true, mny], ['cgst', 'CGST', true, mny],
    ['sgst', 'SGST', true, mny], ['igst', 'IGST', true, mny], ['total', 'Total', true, mny]];
  return (
    <Box sx={{ p: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', mb: 2 }}>
        <TextField size="small" type="month" label="Return period" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} InputLabelProps={{ shrink: true }} />
        <Typography sx={{ fontSize: '0.78rem', color: colors.textMuted, flex: 1 }}>Issued invoices and credit notes dated in the month, laid out like GSTR-1 so your accountant can file from it.</Typography>
        {s && <Button size="small" startIcon={<Download size={15} />} onClick={() => csv(`gst-hsn-${month}.csv`, [['HSN', 'Description', 'UQC', 'Rate', 'Quantity', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total'],
          ...s.hsn.map((h) => [h.hsn || '', h.description, h.unit || '', h.rate, h.quantity, h.taxable, h.cgst, h.sgst, h.igst, h.total])])}>HSN CSV</Button>}
        {s && <Button size="small" startIcon={<Download size={15} />} onClick={() => csv(`gst-b2b-${month}.csv`, [['GSTIN', 'Customer', 'Invoice no', 'Date', 'Value', 'Place of supply', 'Taxable', 'CGST', 'SGST', 'IGST'],
          ...s.b2b.map((r) => [r.gstin, r.customer, r.number, r.date, r.total, `${r.posCode}-${r.placeOfSupply}`, r.taxable, r.cgst, r.sgst, r.igst])])}>B2B CSV</Button>}
      </Box>
      {!s ? <Skeleton variant="rounded" height={300} /> : (
        <>
          {s.seller.missing.length > 0 && <Alert severity="warning" sx={{ mb: 2 }}>Company profile is missing {s.seller.missing.join(', ')}.</Alert>}
          {s.missingHsn > 0 && <Alert severity="info" sx={{ mb: 2 }}>{s.missingHsn} line group{s.missingHsn === 1 ? '' : 's'} have no HSN code. GST returns need one for every item.</Alert>}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(5, 1fr)' }, gap: 1.5, mb: 2 }}>
            {[['Taxable value', t.taxable, '#3466B5'], ['CGST', t.cgst, '#3C8C6A'], ['SGST', t.sgst, '#2AA5A0'], ['IGST', t.igst, '#7E6CC4'], ['Total GST', tax, '#C98A2E']].map(([l, v, c], i) => (
              <Card key={l} variant="outlined" sx={{ p: 1.5, borderTop: `3px solid ${c}`, animation: `${rise} .4s ease both`, animationDelay: `${i * 0.04}s` }}>
                <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted, fontWeight: 600 }}>{l}</Typography>
                <Typography sx={{ fontSize: '1.2rem', fontWeight: 800, color: c }}>{money(v)}</Typography>
              </Card>
            ))}
          </Box>
          <Typography sx={{ fontSize: '0.78rem', color: colors.textSecondary, mb: 2 }}>{s.invoiceCount} invoice{s.invoiceCount === 1 ? '' : 's'} · {s.creditNoteCount} credit note{s.creditNoteCount === 1 ? '' : 's'} (credit notes are subtracted).</Typography>
          {[
            ['B2B — registered customers (GSTR-1 table 4)', <SumTable key="b2b" cols={docCols} rows={s.b2b} empty="No B2B invoices this month." onRow={(r) => onOpen(r.id)} />],
            ['B2C — unregistered customers by place of supply and rate (table 7)', <SumTable key="b2c" rows={s.b2c} empty="No B2C sales this month."
              cols={[['placeOfSupply', 'Place of supply', false, (v, r) => `${r.posCode || ''} ${v || ''}`], ['rate', 'Rate', true, (v) => `${Number(v)}%`], ['invoices', 'Invoices', true],
                ['taxable', 'Taxable', true, mny], ['cgst', 'CGST', true, mny], ['sgst', 'SGST', true, mny], ['igst', 'IGST', true, mny]]} />],
            ['Credit notes (table 9B)', <SumTable key="cdn" rows={s.creditNotes} empty="No credit notes this month." onRow={(r) => onOpen(r.id)}
              cols={[['number', 'Note no'], ['date', 'Date', false, (v) => formatDate(v)], ['customer', 'Customer'], ['againstNo', 'Against'], ['reason', 'Reason'],
                ['taxable', 'Taxable', true, mny], ['total', 'Total', true, mny]]} />],
            ['HSN summary (table 12)', <SumTable key="hsn" rows={s.hsn} empty="Nothing invoiced this month."
              cols={[['hsn', 'HSN', false, (v) => v || <span style={{ color: colors.warning, fontWeight: 700 }}>missing</span>], ['description', 'Description'], ['unit', 'UQC'],
                ['rate', 'Rate', true, (v) => `${Number(v)}%`], ['quantity', 'Qty', true], ['taxable', 'Taxable', true, mny], ['cgst', 'CGST', true, mny], ['sgst', 'SGST', true, mny], ['igst', 'IGST', true, mny]]} />],
          ].map(([title, table]) => (
            <Card key={title} variant="outlined" sx={{ mb: 2, overflow: 'hidden' }}>
              <Typography sx={{ fontWeight: 750, px: 2, py: 1.25, fontSize: '0.875rem' }}>{title}</Typography>
              {table}
            </Card>
          ))}
        </>
      )}
    </Box>
  );
};

// ============================================================================================
// Page
// ============================================================================================

const AGE_COLORS = ['#3C8C6A', '#C9A22E', '#D9822B', '#D2603F', '#B8323A'];

/** GST invoices, credit notes, payments and the GST return summary (F26). */
const InvoicesPage = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tabKey = params.get('tab') || 'invoices';
  const { can } = useAuth();
  const canEdit = can(P.SALES_EDIT);
  const [filter, setFilter] = useState('ALL');
  const [d, setD] = useState(null);
  const [credits, setCredits] = useState(null);
  const [toInvoice, setToInvoice] = useState([]);
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);
  const [orderId, setOrderId] = useState(params.get('order') ? Number(params.get('order')) : null);
  const [toast, setToast] = useState('');

  const load = useCallback(() => {
    getInvoices(filter).then(setD).catch(() => setD(false));
    getInvoices('ALL', 'CREDIT_NOTE').then((r) => setCredits(r.invoices)).catch(() => setCredits([]));
    getToInvoice().then(setToInvoice).catch(() => setToInvoice([]));
  }, [filter]);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    const list = tabKey === 'credit-notes' ? credits || [] : d?.invoices || [];
    const t = q.trim().toLowerCase();
    return t ? list.filter((r) => [r.invoiceNo, r.customer, r.soNumber, r.gstin].some((v) => v && v.toLowerCase().includes(t))) : list;
  }, [d, credits, q, tabKey]);

  if (d === false) return <Alert severity="error">Could not load invoices.</Alert>;
  const k = d?.kpi;
  const months = d ? d.months.map((m) => ({ ...m, invoiced: Number(m.invoiced), collected: Number(m.collected), label: new Date(`${m.month}-01T00:00:00`).toLocaleDateString(undefined, { month: 'short' }) })) : [];
  const ageMax = d ? Math.max(...d.ageing.map((a) => Number(a.amount)), 1) : 1;
  const tabs = ['invoices', 'credit-notes', 'to-invoice', 'gst'];
  const setTab = (key) => setParams(key === 'invoices' ? {} : { tab: key });

  return (
    <Box>
      <PageHeader title="Invoices & GST" subtitle="Tax invoices from your sales orders, payments, credit notes and the monthly GST summary."
        icon={ReceiptIndianRupee} breadcrumbs={[{ label: 'Sales' }, { label: 'Invoices & GST' }]}
        actions={canEdit && <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setTab('to-invoice')}>New invoice</Button>} />

      {!d ? <Skeleton variant="rounded" height={460} /> : (
        <>
          {d.seller.missing.length > 0 && (
            <Alert severity="warning" sx={{ mb: 2 }} action={<Button color="inherit" size="small" startIcon={<SettingsIcon size={14} />} onClick={() => navigate('/settings')}>Settings</Button>}>
              Add your company’s {d.seller.missing.join(', ')} in Settings › Company — they print on every invoice and decide CGST/SGST vs IGST.
            </Alert>
          )}
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 2 }}>
            <Kpi icon={Wallet} label="Outstanding" value={<AnimatedNumber value={Number(k.outstanding)} format={money} />} color="#3466B5" delay={0} hint={`${k.unpaidCount} invoice${k.unpaidCount === 1 ? '' : 's'} not fully paid`} />
            <Kpi icon={AlertTriangle} label="Overdue" value={<AnimatedNumber value={Number(k.overdue)} format={money} />} color={k.overdueCount ? colors.danger : '#3C8C6A'} delay={0.05} hint={k.overdueCount ? `${k.overdueCount} past their due date` : 'Nothing overdue'} />
            <Kpi icon={ReceiptIndianRupee} label="Invoiced this month" value={<AnimatedNumber value={Number(k.invoicedThisMonth)} format={money} />} color="#7E6CC4" delay={0.1} hint="Incl. GST, before credit notes" />
            <Kpi icon={Landmark} label="Collected this month" value={<AnimatedNumber value={Number(k.collectedThisMonth)} format={money} />} color="#3C8C6A" delay={0.15} hint="Payments received" />
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1.5fr) minmax(0,1fr) minmax(0,1fr)' }, gap: 2, mb: 2 }}>
            <Card sx={{ p: 2.25, animation: `${rise} .45s ease both`, animationDelay: '.1s' }}>
              <Typography sx={{ fontWeight: 750 }}>Invoiced vs collected</Typography>
              <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, mb: 1 }}>Last six months</Typography>
              <Box sx={{ height: 210 }}>
                <ResponsiveContainer>
                  <BarChart data={months} margin={{ left: -8, right: 4, top: 6 }} barGap={3}>
                    <defs>
                      <linearGradient id="inv-a" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#7E6CC4" /><stop offset="100%" stopColor="#3466B5" /></linearGradient>
                      <linearGradient id="inv-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2DD4BF" /><stop offset="100%" stopColor="#3C8C6A" /></linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke={colors.border} strokeDasharray="3 3" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} width={46} tickFormatter={short} />
                    <RTooltip formatter={(v, n) => [money(v), n === 'invoiced' ? 'Invoiced' : 'Collected']} cursor={{ fill: fade(colors.primary, 0.06) }} />
                    <Legend formatter={(v) => (v === 'invoiced' ? 'Invoiced' : 'Collected')} wrapperStyle={{ fontSize: 11 }} iconType="circle" iconSize={8} />
                    <Bar dataKey="invoiced" fill="url(#inv-a)" radius={[5, 5, 0, 0]} maxBarSize={22} animationDuration={1000} />
                    <Bar dataKey="collected" fill="url(#inv-b)" radius={[5, 5, 0, 0]} maxBarSize={22} animationDuration={1200} />
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            </Card>
            <Card sx={{ p: 2.25, animation: `${rise} .45s ease both`, animationDelay: '.15s' }}>
              <Typography sx={{ fontWeight: 750 }}>Receivables ageing</Typography>
              <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, mb: 1.5 }}>What customers owe, by days past due</Typography>
              {d.ageing.map((a, i) => (
                <Box key={a.bucket} sx={{ mb: 1.4 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', mb: 0.4 }}>
                    <span style={{ fontWeight: 600 }}>{a.bucket}</span><b style={{ color: Number(a.amount) ? AGE_COLORS[i] : colors.textMuted }}>{money(a.amount)}</b>
                  </Box>
                  <LinearProgress variant="determinate" value={(Number(a.amount) / ageMax) * 100}
                    sx={{ height: 8, borderRadius: 4, bgcolor: fade(AGE_COLORS[i], 0.1), '& .MuiLinearProgress-bar': { bgcolor: AGE_COLORS[i], borderRadius: 4 } }} />
                </Box>
              ))}
            </Card>
            <Card sx={{ p: 2.25, animation: `${rise} .45s ease both`, animationDelay: '.2s' }}>
              <Typography sx={{ fontWeight: 750, mb: 1.5 }}>Who owes the most</Typography>
              {d.debtors.length === 0 && (
                <Box sx={{ textAlign: 'center', py: 3, color: colors.textMuted }}>
                  <CheckCircle2 size={26} color={colors.success} />
                  <Typography sx={{ fontSize: '0.8125rem', mt: 1 }}>Everyone has paid.</Typography>
                </Box>
              )}
              {d.debtors.map((c, i) => {
                const max = Number(d.debtors[0].owed) || 1;
                return (
                  <Box key={c.customerId} sx={{ mb: 1.25 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', mb: 0.4, gap: 1 }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><b style={{ color: colors.textMuted }}>{i + 1}.</b> {c.name}</span>
                      <b style={{ color: Number(c.overdue) ? colors.danger : colors.textPrimary, whiteSpace: 'nowrap' }}>{money(c.owed)}</b>
                    </Box>
                    <LinearProgress variant="determinate" value={(Number(c.owed) / max) * 100} sx={{ height: 5, borderRadius: 3,
                      '& .MuiLinearProgress-bar': { bgcolor: Number(c.overdue) ? colors.danger : colors.primary } }} />
                  </Box>
                );
              })}
            </Card>
          </Box>

          <Card sx={{ animation: `${rise} .45s ease both`, animationDelay: '.25s', overflow: 'hidden' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, px: 2, pt: 1, flexWrap: 'wrap', borderBottom: `1px solid ${colors.border}` }}>
              <Tabs value={Math.max(tabs.indexOf(tabKey), 0)} onChange={(_, v) => setTab(tabs[v])} variant="scrollable" scrollButtons="auto">
                <Tab icon={<ReceiptIndianRupee size={15} />} iconPosition="start" label="Invoices" sx={{ textTransform: 'none', minHeight: 48 }} />
                <Tab icon={<FileMinus2 size={15} />} iconPosition="start" label={`Credit notes${credits?.length ? ` (${credits.length})` : ''}`} sx={{ textTransform: 'none', minHeight: 48 }} />
                <Tab icon={<ShoppingBag size={15} />} iconPosition="start" label={`To invoice${toInvoice.length ? ` (${toInvoice.length})` : ''}`} sx={{ textTransform: 'none', minHeight: 48 }} />
                <Tab icon={<Landmark size={15} />} iconPosition="start" label="GST summary" sx={{ textTransform: 'none', minHeight: 48 }} />
              </Tabs>
              <Box sx={{ flex: 1 }} />
              {(tabKey === 'invoices' || tabKey === 'credit-notes') && (
                <TextField size="small" placeholder="Search number, customer, order" value={q} onChange={(e) => setQ(e.target.value)} sx={{ width: 260 }}
                  InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> }} />
              )}
              {tabKey === 'invoices' && (
                <ToggleButtonGroup size="small" exclusive value={filter} onChange={(_, v) => v && setFilter(v)}>
                  {[['ALL', 'All'], ['UNPAID', 'Unpaid'], ['OVERDUE', 'Overdue'], ['PAID', 'Paid'], ['CANCELLED', 'Cancelled']].map(([v, l]) => <ToggleButton key={v} value={v} sx={{ textTransform: 'none' }}>{l}</ToggleButton>)}
                </ToggleButtonGroup>
              )}
            </Box>

            {(tabKey === 'invoices' || tabKey === 'credit-notes') && (rows.length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 6, color: colors.textMuted }}>
                {tabKey === 'invoices' ? <ReceiptIndianRupee size={30} /> : <FileMinus2 size={30} />}
                <Typography sx={{ mt: 1, fontSize: '0.875rem' }}>{tabKey === 'invoices' ? 'No invoices here yet.' : 'No credit notes.'}</Typography>
                {canEdit && tabKey === 'invoices' && <Button sx={{ mt: 1 }} startIcon={<Plus size={15} />} onClick={() => setTab('to-invoice')}>Invoice a sales order</Button>}
              </Box>
            ) : rows.map((r, i) => {
              const st = PAY[r.payStatus] || PAY.UNPAID;
              const paidPct = Number(r.total) ? ((Number(r.paid) + Number(r.credited)) / Number(r.total)) * 100 : 0;
              return (
                <Box key={r.id} onClick={() => setOpenId(r.id)} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '160px minmax(0,1.6fr) 130px minmax(0,1.2fr) 120px 120px' }, gap: 2,
                  alignItems: 'center', px: 2, py: 1.4, borderTop: i ? `1px solid ${colors.border}` : 'none', borderLeft: `3px solid ${st.color}`, cursor: 'pointer',
                  animation: `${rise} .35s ease both`, animationDelay: `${Math.min(i * 0.03, 0.3)}s`, '&:hover': { bgcolor: fade(st.color, 0.04) } }}>
                  <Box>
                    <Typography sx={{ fontWeight: 800, fontSize: '0.84rem', color: st.color }}>{r.invoiceNo}</Typography>
                    <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted }}>{r.againstNo ? `against ${r.againstNo}` : r.soNumber || ''}</Typography>
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography noWrap sx={{ fontWeight: 650, fontSize: '0.875rem' }}>{r.customer}</Typography>
                    <Typography noWrap sx={{ fontSize: '0.72rem', color: colors.textMuted }}>
                      {r.gstin ? `GSTIN ${r.gstin}` : 'B2C'} · {r.placeOfSupply || '—'} · {r.supplyType === 'INTER' ? 'IGST' : 'CGST+SGST'}
                    </Typography>
                  </Box>
                  <Box>
                    <Typography sx={{ fontSize: '0.8125rem' }}>{formatDate(r.invoiceDate)}</Typography>
                    {r.dueDate && <Typography sx={{ fontSize: '0.72rem', color: r.payStatus === 'OVERDUE' ? colors.danger : colors.textMuted, fontWeight: r.payStatus === 'OVERDUE' ? 700 : 400 }}>Due {formatDate(r.dueDate)}</Typography>}
                  </Box>
                  <Box>
                    {r.docType === 'INVOICE' ? (
                      <>
                        <Typography sx={{ fontSize: '0.72rem', color: colors.textSecondary, mb: 0.4 }}>{money(Number(r.paid) + Number(r.credited))} settled · {money(r.balance)} due</Typography>
                        <LinearProgress variant="determinate" value={Math.min(paidPct, 100)} sx={{ height: 6, borderRadius: 3, bgcolor: fade(st.color, 0.12), '& .MuiLinearProgress-bar': { bgcolor: st.color, borderRadius: 3 } }} />
                      </>
                    ) : <Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary }}>GST {money(r.tax)} reversed</Typography>}
                  </Box>
                  <Typography sx={{ fontWeight: 800, textAlign: 'right' }}>{money(r.total)}</Typography>
                  <Box sx={{ textAlign: 'right' }}><PayChip s={r.payStatus} days={r.daysOverdue} /></Box>
                </Box>
              );
            }))}

            {tabKey === 'to-invoice' && (toInvoice.length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 6, color: colors.textMuted }}>
                <CheckCircle2 size={30} color={colors.success} />
                <Typography sx={{ mt: 1, fontSize: '0.875rem' }}>Every confirmed sales order is fully invoiced.</Typography>
                <Button sx={{ mt: 1 }} onClick={() => navigate('/sales-orders')}>Go to sales orders</Button>
              </Box>
            ) : toInvoice.map((o, i) => (
              <Box key={o.orderId} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '140px minmax(0,1.6fr) 140px 140px 160px' }, gap: 2, alignItems: 'center', px: 2, py: 1.4,
                borderTop: i ? `1px solid ${colors.border}` : 'none', animation: `${rise} .35s ease both`, animationDelay: `${Math.min(i * 0.03, 0.3)}s` }}>
                <Typography sx={{ fontWeight: 800, fontSize: '0.875rem', color: colors.primary }}>{o.soNumber}</Typography>
                <Typography noWrap sx={{ fontWeight: 650, fontSize: '0.875rem' }}>{o.customer}</Typography>
                <Typography sx={{ fontSize: '0.8125rem' }}>{formatDate(o.orderDate)}</Typography>
                <Chip size="small" label={`${o.units} units to bill`} sx={{ justifySelf: 'start', fontWeight: 700, bgcolor: fade('#C98A2E', 0.12), color: '#C98A2E' }} />
                {canEdit ? <Button size="small" variant="contained" startIcon={<ReceiptIndianRupee size={15} />} onClick={() => setOrderId(o.orderId)}>Raise invoice</Button> : <span />}
              </Box>
            )))}

            {tabKey === 'gst' && <GstSummary onOpen={setOpenId} />}
          </Card>
        </>
      )}

      <InvoiceDrawer id={openId} canEdit={canEdit} onClose={() => setOpenId(null)} notify={setToast} onChanged={load} onOpen={setOpenId} />
      <CreateInvoiceDialog orderId={orderId} onClose={() => { setOrderId(null); if (params.get('order')) setParams({}); }}
        onDone={(inv) => { setOrderId(null); setParams({}); setToast(`${inv.invoiceNo} raised`); load(); setOpenId(inv.id); }} />
      <Snackbar open={!!toast} autoHideDuration={3500} onClose={() => setToast('')} message={toast} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
    </Box>
  );
};

export default InvoicesPage;
