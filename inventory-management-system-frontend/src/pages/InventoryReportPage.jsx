import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert, Box, Button, Card, Chip, CircularProgress, Grid, Snackbar, Table, TableBody, TableCell, TableHead,
  TableRow, TextField, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import {
  ArchiveRestore, ArrowDownToLine, ArrowUpFromLine, Boxes, ChevronDown, ChevronUp, CircuitBoard, List,
  ShoppingCart, Trash2,
} from 'lucide-react';
import { getInventoryActivity } from '../api/reportApi';
import PurchaseBinDialog from '../components/purchases/PurchaseBinDialog';
import { EmptyState, MetricCard, PageHeader, SearchBar } from '../components/ui';
import { formatCurrency } from '../utils/currency';
import { displayName } from '../utils/displayName';
import { colors } from '../theme/tokens';

const PERIODS = [
  { key: '1', label: 'Today', days: 1 },
  { key: '7', label: '7 days', days: 7 },
  { key: '30', label: '30 days', days: 30 },
  { key: '90', label: '90 days', days: 90 },
  { key: 'custom', label: 'Custom' },
];

const FILTERS = [
  { key: 'all', label: 'All', kinds: null },
  { key: 'in', label: 'Stock in', kinds: ['STOCK_IN'] },
  { key: 'out', label: 'Stock out', kinds: ['STOCK_OUT'] },
  { key: 'purchases', label: 'Purchases', kinds: ['PURCHASE_RECORDED', 'PURCHASE_DELETED', 'PURCHASE_RESTORED'] },
  { key: 'deleted', label: 'Deletions', kinds: ['PURCHASE_DELETED', 'COMPONENT_DELETED'] },
  { key: 'components', label: 'Components', kinds: ['COMPONENT_ADDED', 'COMPONENT_DELETED', 'COMPONENT_RESTORED'] },
];

const KIND = {
  STOCK_IN: { label: 'Stock in', icon: ArrowDownToLine, fg: colors.success, bg: colors.successSoft },
  STOCK_OUT: { label: 'Stock out', icon: ArrowUpFromLine, fg: colors.warning, bg: colors.warningSoft },
  PURCHASE_RECORDED: { label: 'Purchase recorded', icon: ShoppingCart, fg: colors.info, bg: colors.infoSoft },
  PURCHASE_DELETED: { label: 'Purchase deleted', icon: Trash2, fg: colors.danger, bg: colors.dangerSoft },
  PURCHASE_RESTORED: { label: 'Purchase restored', icon: ArchiveRestore, fg: colors.success, bg: colors.successSoft },
  COMPONENT_ADDED: { label: 'Component added', icon: CircuitBoard, fg: colors.info, bg: colors.infoSoft },
  COMPONENT_DELETED: { label: 'Component deleted', icon: Trash2, fg: colors.danger, bg: colors.dangerSoft },
  COMPONENT_RESTORED: { label: 'Component restored', icon: ArchiveRestore, fg: colors.success, bg: colors.successSoft },
};

const VERB = {
  PURCHASE_RECORDED: 'recorded by',
  PURCHASE_DELETED: 'deleted by',
  PURCHASE_RESTORED: 'restored by',
  COMPONENT_DELETED: 'deleted by',
  COMPONENT_RESTORED: 'restored by',
};

const PAGE = 100;
const num = (n) => Number(n || 0).toLocaleString();
const dayKey = (v) => new Date(v).toDateString();
const dayLabel = (v) => new Date(v).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
const timeLabel = (v) => new Date(v).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Start and end of the chosen period, in the viewer's own time zone. */
const rangeFor = (period, custom) => {
  if (period === 'custom') {
    if (!custom.from || !custom.to) return null;
    return { from: new Date(`${custom.from}T00:00:00`), to: new Date(`${custom.to}T23:59:59.999`) };
  }
  const days = PERIODS.find((p) => p.key === period).days;
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - (days - 1));
  return { from, to: new Date() };
};

const who = (e) => (e.user ? displayName(e.userName, e.user) : null);

const title = (e) => {
  switch (e.kind) {
    case 'STOCK_IN': return `+${num(e.quantity)} × ${e.componentName}`;
    case 'STOCK_OUT': return `−${num(e.quantity)} × ${e.componentName}`;
    case 'PURCHASE_RECORDED':
    case 'PURCHASE_DELETED':
      return e.invoiceNumber ? `Invoice ${e.invoiceNumber}${e.supplierName ? ` · ${e.supplierName}` : ''}` : 'Purchase';
    case 'PURCHASE_RESTORED': return e.detail || 'Purchase restored from the bin';
    default: return e.componentName || e.detail || KIND[e.kind]?.label;
  }
};

const subtitle = (e) => {
  const lines = e.lines?.length;
  switch (e.kind) {
    case 'PURCHASE_RECORDED':
    case 'PURCHASE_DELETED': {
      if (!lines) return e.detail || null;
      const parts = [`${lines} component${lines === 1 ? '' : 's'}`, formatCurrency(e.totalAmount)];
      if (e.projectName) parts.push(e.projectName);
      if (e.kind === 'PURCHASE_DELETED') {
        parts.push(e.componentsRemoved ? `${num(e.unitsRemoved)} units taken out of stock` : 'stock kept in the inventory');
      } else if (e.detail) {
        parts.push(e.detail);
      }
      return parts.join(' · ');
    }
    case 'PURCHASE_RESTORED': return null;
    case 'COMPONENT_ADDED': return [e.itemCode, e.detail].filter(Boolean).join(' · ') || null;
    case 'COMPONENT_DELETED':
    case 'COMPONENT_RESTORED': {
      // detail reads "Name (code) — 200 in stock when deleted"; the name is already the title.
      const extra = e.detail?.includes(' — ') ? e.detail.slice(e.detail.lastIndexOf(' — ') + 3) : null;
      return [e.itemCode, extra].filter(Boolean).join(' · ') || null;
    }
    default: return [e.itemCode, e.detail].filter(Boolean).join(' · ') || null;
  }
};

const BinChip = ({ e }) => {
  if (!e.binStatus) return null;
  const s = {
    IN_BIN: { label: e.daysLeft <= 1 ? 'In bin · last day' : `In bin · ${e.daysLeft} days left`, fg: colors.warning, bg: colors.warningSoft },
    RESTORED: { label: 'Restored', fg: colors.success, bg: colors.successSoft },
    EXPIRED: { label: 'Deleted · bin period over', fg: colors.textSecondary, bg: '#F2F1EE' },
  }[e.binStatus];
  return <Chip size="small" label={s.label} sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700, bgcolor: s.bg, color: s.fg }} />;
};

const LinesTable = ({ e }) => {
  const showRemoved = e.kind === 'PURCHASE_DELETED' && e.componentsRemoved;
  return (
    <Box sx={{ mt: 1, overflowX: 'auto', border: `1px solid ${colors.border}`, borderRadius: 2 }}>
      <Table size="small" sx={{ minWidth: showRemoved ? 560 : 440 }}>
        <TableHead>
          <TableRow>
            <TableCell>Component</TableCell>
            <TableCell align="right">Qty</TableCell>
            <TableCell align="right">Unit price</TableCell>
            <TableCell align="right">Total</TableCell>
            {showRemoved && <TableCell align="right">Removed from stock</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {e.lines.map((l, i) => (
            <TableRow key={`${l.componentId}-${i}`}>
              <TableCell sx={{ fontSize: '0.78rem', wordBreak: 'break-word' }}>
                {l.componentName}
                {l.archived && (
                  <Chip size="small" label="Archived"
                    sx={{ ml: 0.75, height: 18, fontSize: '0.65rem', fontWeight: 700, bgcolor: colors.warningSoft, color: colors.warning }} />
                )}
              </TableCell>
              <TableCell align="right">{num(l.quantity)}</TableCell>
              <TableCell align="right">{l.unitPrice != null ? formatCurrency(l.unitPrice) : '—'}</TableCell>
              <TableCell align="right">{l.totalPrice != null ? formatCurrency(l.totalPrice) : '—'}</TableCell>
              {showRemoved && (
                <TableCell align="right" sx={{ fontWeight: 700, color: l.removedFromStock ? colors.danger : colors.textMuted }}>
                  {l.removedFromStock ? `−${num(l.removedFromStock)}` : '—'}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
};

const EventRow = ({ e }) => {
  const [open, setOpen] = useState(e.kind === 'PURCHASE_DELETED');
  const k = KIND[e.kind] || KIND.STOCK_IN;
  const Icon = k.icon;
  const by = who(e);
  const sub = subtitle(e);
  const hasLines = e.lines?.length > 0;
  return (
    <Box sx={{ display: 'flex', gap: 1.5, py: 1.5, borderTop: `1px solid ${colors.border}` }}>
      <Box sx={{ width: 34, height: 34, borderRadius: '9px', display: 'grid', placeItems: 'center', bgcolor: k.bg, color: k.fg, flexShrink: 0 }}>
        <Icon size={16} />
      </Box>
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
          <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: k.fg, textTransform: 'uppercase', letterSpacing: '0.03em' }}>
            {k.label}
          </Typography>
          <BinChip e={e} />
        </Box>
        <Typography sx={{ fontSize: '0.9rem', fontWeight: 600, wordBreak: 'break-word' }}>{title(e)}</Typography>
        {sub && <Typography sx={{ fontSize: '0.8rem', color: colors.textSecondary, wordBreak: 'break-word' }}>{sub}</Typography>}
        <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, mt: 0.25 }}>
          {timeLabel(e.at)}
          {by && <> · {VERB[e.kind] || 'by'} <b>{by}</b></>}
        </Typography>
        {hasLines && (
          <>
            <Button size="small" onClick={() => setOpen((v) => !v)} sx={{ mt: 0.5, px: 0.5, minWidth: 0 }}
              endIcon={open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}>
              {open ? 'Hide' : 'Show'} the {e.lines.length} component{e.lines.length === 1 ? '' : 's'}
              {e.kind === 'PURCHASE_DELETED' ? ' deleted with it' : ''}
            </Button>
            {open && <LinesTable e={e} />}
          </>
        )}
      </Box>
    </Box>
  );
};

/** One timeline of everything that happened in the inventory, and who did it. */
const InventoryReportPage = () => {
  const navigate = useNavigate();
  const [period, setPeriod] = useState('30');
  const [custom, setCustom] = useState(() => {
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - 29);
    return { from: isoDay(from), to: isoDay(to) };
  });
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [binOpen, setBinOpen] = useState(false);
  const [snack, setSnack] = useState('');

  const range = useMemo(() => rangeFor(period, custom), [period, custom]);

  const load = useCallback(() => {
    if (!range) return;
    setEvents(null);
    setError('');
    getInventoryActivity({ from: range.from.toISOString(), to: range.to.toISOString() })
      .then((r) => setEvents(r.data?.events || []))
      .catch((err) => { setEvents([]); setError(err.response?.data?.message || 'Could not load the report.'); });
  }, [range]);

  useEffect(() => { load(); setShown(PAGE); }, [load]);

  const totals = useMemo(() => {
    const t = { in: 0, inCount: 0, out: 0, outCount: 0, recorded: 0, deleted: 0, added: 0, compDeleted: 0 };
    (events || []).forEach((e) => {
      if (e.kind === 'STOCK_IN') { t.in += e.quantity || 0; t.inCount += 1; }
      if (e.kind === 'STOCK_OUT') { t.out += e.quantity || 0; t.outCount += 1; }
      if (e.kind === 'PURCHASE_RECORDED') t.recorded += 1;
      if (e.kind === 'PURCHASE_DELETED') t.deleted += 1;
      if (e.kind === 'COMPONENT_ADDED') t.added += 1;
      if (e.kind === 'COMPONENT_DELETED') t.compDeleted += 1;
    });
    return t;
  }, [events]);

  const visible = useMemo(() => {
    const kinds = FILTERS.find((f) => f.key === filter).kinds;
    const q = search.trim().toLowerCase();
    return (events || []).filter((e) => (!kinds || kinds.includes(e.kind)) && (!q || [
      e.componentName, e.itemCode, e.invoiceNumber, e.supplierName, e.projectName, e.detail, e.user, e.userName,
      ...(e.lines || []).map((l) => l.componentName),
    ].some((v) => v && String(v).toLowerCase().includes(q))));
  }, [events, filter, search]);

  const page = visible.slice(0, shown);
  const loading = events === null;

  return (
    <Box>
      <PageHeader
        title="Inventory Report"
        subtitle="Everything that happened in the inventory — stock in and out, purchases recorded and deleted, components added and deleted — and who did it."
        icon={Boxes}
        breadcrumbs={[{ label: 'Procurement' }, { label: 'Reports', href: '/reports' }, { label: 'Inventory Report' }]}
        actions={(
          <>
            <Button variant="outlined" startIcon={<Trash2 size={16} />} onClick={() => setBinOpen(true)}>Bin</Button>
            <Button variant="outlined" startIcon={<List size={16} />} onClick={() => navigate('/components')}>Component list</Button>
          </>
        )}
      />

      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center', mb: 2 }}>
        <ToggleButtonGroup size="small" exclusive value={period} onChange={(_, v) => v && setPeriod(v)}
          sx={{ flexWrap: 'wrap', bgcolor: colors.paper }}>
          {PERIODS.map((p) => <ToggleButton key={p.key} value={p.key} sx={{ px: 1.5, textTransform: 'none' }}>{p.label}</ToggleButton>)}
        </ToggleButtonGroup>
        {period === 'custom' && (
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <TextField size="small" type="date" label="From" InputLabelProps={{ shrink: true }} value={custom.from}
              onChange={(ev) => setCustom((c) => ({ ...c, from: ev.target.value }))} sx={{ width: 160 }} />
            <TextField size="small" type="date" label="To" InputLabelProps={{ shrink: true }} value={custom.to}
              onChange={(ev) => setCustom((c) => ({ ...c, to: ev.target.value }))} sx={{ width: 160 }} />
          </Box>
        )}
      </Box>

      <Grid container spacing={1.5} sx={{ mb: 2 }}>
        {[
          { title: 'Stock in', value: `${num(totals.in)} units`, caption: `${num(totals.inCount)} movements`, icon: ArrowDownToLine, tone: 'success' },
          { title: 'Stock out', value: `${num(totals.out)} units`, caption: `${num(totals.outCount)} movements`, icon: ArrowUpFromLine, tone: 'warning' },
          { title: 'Purchases recorded', value: num(totals.recorded), icon: ShoppingCart, tone: 'primary' },
          { title: 'Purchases deleted', value: num(totals.deleted), icon: Trash2, tone: 'danger' },
          { title: 'Components added', value: num(totals.added), icon: CircuitBoard, tone: 'primary' },
          { title: 'Components deleted', value: num(totals.compDeleted), icon: Trash2, tone: 'danger' },
        ].map((m) => (
          <Grid item xs={6} md={4} lg={2} key={m.title}>
            <MetricCard {...m} loading={loading} valueSize="1.3rem" />
          </Grid>
        ))}
      </Grid>

      <Card sx={{ p: { xs: 1.5, sm: 2.5 } }}>
        <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
          <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
            {FILTERS.map((f) => (
              <Chip key={f.key} label={f.label} onClick={() => { setFilter(f.key); setShown(PAGE); }}
                color={filter === f.key ? 'primary' : 'default'} variant={filter === f.key ? 'filled' : 'outlined'}
                sx={{ fontWeight: 600 }} />
            ))}
          </Box>
          <Box sx={{ width: { xs: '100%', sm: 300 } }}>
            <SearchBar value={search} onChange={(ev) => { setSearch(ev.target.value); setShown(PAGE); }}
              width="100%" placeholder="Component, invoice, supplier or person" />
          </Box>
        </Box>
        {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
        {loading ? (
          <Box sx={{ py: 6, display: 'grid', placeItems: 'center' }}><CircularProgress size={24} /></Box>
        ) : visible.length === 0 ? (
          <EmptyState dense icon={Boxes} title="Nothing in this period"
            description="Nothing matches this period and filter. Try a longer period or another filter." />
        ) : (
          <>
            <Typography sx={{ fontSize: '0.78rem', color: colors.textMuted, mb: 0.5 }}>
              {num(visible.length)} event{visible.length === 1 ? '' : 's'}, newest first
            </Typography>
            {page.map((e, i) => (
              <Box key={e.id}>
                {(i === 0 || dayKey(page[i - 1].at) !== dayKey(e.at)) && (
                  <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: colors.textSecondary, pt: i === 0 ? 0.5 : 2, pb: 0.5 }}>
                    {dayLabel(e.at)}
                  </Typography>
                )}
                <EventRow e={e} />
              </Box>
            ))}
            {visible.length > shown && (
              <Box sx={{ textAlign: 'center', pt: 2 }}>
                <Button variant="outlined" onClick={() => setShown((s) => s + PAGE)}>
                  Show more ({num(visible.length - shown)} left)
                </Button>
              </Box>
            )}
          </>
        )}
      </Card>

      <PurchaseBinDialog open={binOpen} onClose={() => setBinOpen(false)}
        onRestored={(msg) => { setSnack(msg); load(); }} />
      <Snackbar open={!!snack} autoHideDuration={4000} onClose={() => setSnack('')}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
        <Alert severity="success" variant="filled" onClose={() => setSnack('')}>{snack}</Alert>
      </Snackbar>
    </Box>
  );
};

export default InventoryReportPage;
