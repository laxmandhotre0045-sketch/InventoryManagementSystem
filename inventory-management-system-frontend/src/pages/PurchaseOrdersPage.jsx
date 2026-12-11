import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box, Grid, Button, Card, Typography, Table, TableHead, TableRow, TableCell, TableBody, LinearProgress,
  Snackbar, Alert, ToggleButtonGroup, ToggleButton, Skeleton, Fade,
} from '@mui/material';
import { keyframes } from '@mui/system';
import {
  ClipboardList, Plus, Wallet, Hourglass, AlarmClock, CalendarClock, Sparkles, Search, ChevronRight,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ResponsiveContainer, PieChart, Pie, Cell, Tooltip as RTooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from 'recharts';
import {
  approvePurchaseOrder, cancelPurchaseOrder, deletePurchaseOrder, getPurchaseOrder, getPurchaseOrders, sendPurchaseOrder,
} from '../api/purchaseOrderApi';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import { PageHeader, MetricCard, ChartCard, AnimatedNumber, SearchBar, EmptyState } from '../components/ui';
import ConfirmDialog from '../components/common/ConfirmDialog';
import PoStatusChip from '../components/purchaseOrders/PoStatusChip';
import PurchaseOrderDrawer from '../components/purchaseOrders/PurchaseOrderDrawer';
import PurchaseOrderFormDialog from '../components/purchaseOrders/PurchaseOrderFormDialog';
import ReceivePoDialog from '../components/purchaseOrders/ReceivePoDialog';
import { printPurchaseOrder } from '../components/purchaseOrders/printPurchaseOrder';
import { PIPELINE, PO_STATUS, errorText, fmtDate, statusMeta } from '../components/purchaseOrders/poStatus';
import { formatCurrency, formatCompact } from '../utils/currency';
import { colors } from '../theme/tokens';
import { useCompanyPrefs } from '../context/CompanyPrefsContext';

const flow = keyframes`
  from { background-position: 0 0; }
  to { background-position: 40px 0; }
`;
const rise = keyframes`
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: none; }
`;

const compactMoney = (n) => {
  const v = Number(n) || 0;
  return v >= 1e5 ? formatCompact(v, 2) : formatCurrency(v);
};

/** The order pipeline as connected stages; each stage is a filter. Arrows animate while work is in flight. */
const Pipeline = ({ byStatus, active, onPick }) => {
  const max = Math.max(1, ...PIPELINE.map((s) => byStatus[s] || 0));
  return (
    <Box sx={{ display: 'flex', alignItems: 'stretch', gap: 0, overflowX: 'auto', pb: 0.5 }}>
      {PIPELINE.map((s, i) => {
        const m = statusMeta(s);
        const Icon = m.icon;
        const n = byStatus[s] || 0;
        const on = active === s;
        return (
          <Box key={s} sx={{ display: 'flex', alignItems: 'center', flex: 1, minWidth: 130 }}>
            <Box
              onClick={() => onPick(on ? '' : s)}
              sx={{
                flex: 1, cursor: 'pointer', p: 1.5, borderRadius: 2.5, position: 'relative', overflow: 'hidden',
                bgcolor: on ? m.color : m.soft, color: on ? '#fff' : m.color,
                border: `1.5px solid ${on ? m.color : 'transparent'}`,
                transition: 'all .25s ease', animation: `${rise} .5s ease both`, animationDelay: `${i * 0.07}s`,
                '&:hover': { transform: 'translateY(-2px)', boxShadow: `0 10px 22px -12px ${m.color}` },
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                <Icon size={15} />
                <Typography sx={{ fontSize: '0.75rem', fontWeight: 650 }}>{m.label}</Typography>
              </Box>
              <Typography sx={{ fontSize: '1.625rem', fontWeight: 700, lineHeight: 1.2, mt: 0.5 }}>
                <AnimatedNumber value={n} />
              </Typography>
              <Box sx={{ mt: 0.75, height: 4, borderRadius: 2, bgcolor: on ? 'rgba(255,255,255,.3)' : 'rgba(255,255,255,.8)' }}>
                <Box sx={{ height: '100%', borderRadius: 2, width: `${(n / max) * 100}%`, bgcolor: on ? '#fff' : m.color, transition: 'width .8s ease' }} />
              </Box>
            </Box>
            {i < PIPELINE.length - 1 && (
              <Box sx={{
                width: 28, height: 4, mx: 0.5, flexShrink: 0, borderRadius: 2,
                backgroundImage: `repeating-linear-gradient(90deg, ${colors.borderStrong} 0 8px, transparent 8px 20px)`,
                backgroundSize: '40px 4px',
                animation: n > 0 ? `${flow} 1.2s linear infinite` : 'none',
                '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
              }} />
            )}
          </Box>
        );
      })}
    </Box>
  );
};

const PurchaseOrdersPage = () => {
  const { can, companyName } = useAuth();
  const { prefs } = useCompanyPrefs();
  const canEdit = can(P.PURCHASES_EDIT);
  const canApprove = can(P.PURCHASES_APPROVE);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState(params.get('status') || 'OPEN');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 300);
    return () => clearTimeout(t);
  }, [qInput]);
  const [toast, setToast] = useState(null);
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [form, setForm] = useState({ open: false, order: null });
  const [receiving, setReceiving] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [filtered, everything] = await Promise.all([
        getPurchaseOrders({ status: status || undefined, q: q || undefined }),
        getPurchaseOrders({}),
      ]);
      setData(filtered);
      setAll(everything);
    } catch (err) {
      setToast({ severity: 'error', text: errorText(err, 'Could not load purchase orders') });
    } finally {
      setLoading(false);
    }
  }, [status, q]);

  useEffect(() => { load(); }, [load]);

  const openDetail = useCallback(async (id) => {
    setSelected(id);
    setDetailLoading(true);
    try {
      setDetail(await getPurchaseOrder(id));
    } catch (err) {
      setToast({ severity: 'error', text: errorText(err, 'Could not open the order') });
      setSelected(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = params.get('po');
    if (id) {
      openDetail(Number(id));
      params.delete('po');
      setParams(params, { replace: true });
    }
  }, [params, setParams, openDetail]);

  const stats = all?.stats;
  const byStatus = stats?.byStatus || {};

  const supplierBars = useMemo(() => {
    const m = new Map();
    (all?.items || []).filter((p) => ['APPROVED', 'SENT', 'PARTIAL', 'DRAFT'].includes(p.status)).forEach((p) => {
      const k = p.supplierName || 'Unassigned';
      m.set(k, (m.get(k) || 0) + Number(p.total || 0));
    });
    return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 6);
  }, [all]);

  const donut = useMemo(() => Object.keys(PO_STATUS)
    .map((s) => ({ key: s, name: statusMeta(s).label, value: byStatus[s] || 0, color: statusMeta(s).color }))
    .filter((d) => d.value > 0), [byStatus]);

  const act = async (fn, okText) => {
    setBusy(true);
    try {
      const res = await fn();
      if (res?.summary) setDetail(res);
      setToast({ severity: 'success', text: okText });
      load();
      return res;
    } catch (err) {
      setToast({ severity: 'error', text: errorText(err, 'That did not work') });
      return null;
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const items = data?.items || [];

  return (
    <Box>
      <PageHeader
        title="Purchase Orders"
        subtitle="Order from suppliers, get approval, and receive stock against the order"
        icon={ClipboardList}
        breadcrumbs={[{ label: 'Home', href: '/dashboard' }, { label: 'Purchase Orders' }]}
        actions={(
          <>
            <Button variant="outlined" startIcon={<Sparkles size={16} />} onClick={() => navigate('/reorder')}>Reorder planner</Button>
            {canEdit && <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setForm({ open: true, order: null })}>New order</Button>}
          </>
        )}
      />

      <Grid container spacing={2} sx={{ mb: 2 }}>
        {[
          { title: 'Open order value', icon: Wallet, tone: 'primary', value: <AnimatedNumber value={stats?.openValue} format={compactMoney} />, caption: 'Approved, sent or partly received' },
          { title: 'Awaiting approval', icon: Hourglass, tone: 'purple', value: <AnimatedNumber value={stats?.awaitingApproval} />, caption: 'Drafts to review' },
          { title: 'Overdue', icon: AlarmClock, tone: 'danger', value: <AnimatedNumber value={stats?.overdue} />, caption: 'Past the expected date' },
          { title: 'Due this week', icon: CalendarClock, tone: 'success', value: <AnimatedNumber value={stats?.dueThisWeek} />, caption: 'Expected in the next 7 days' },
        ].map((k) => (
          <Grid item xs={6} md={3} key={k.title}>
            <MetricCard glow loading={!stats} {...k} />
          </Grid>
        ))}
      </Grid>

      <Card sx={{ p: 2, mb: 2 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
          <Typography sx={{ fontWeight: 650 }}>Order pipeline</Typography>
          <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>Click a stage to filter</Typography>
        </Box>
        <Pipeline byStatus={byStatus} active={status} onPick={(s) => setStatus(s || 'OPEN')} />
      </Card>

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={12} md={5}>
          <ChartCard title="Orders by status" subtitle="All purchase orders">
            {donut.length ? (
              <Box sx={{ height: 220, position: 'relative' }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={donut} dataKey="value" nameKey="name" innerRadius={58} outerRadius={88} paddingAngle={2}
                      animationDuration={900} stroke="none">
                      {donut.map((d) => <Cell key={d.key} fill={d.color} />)}
                    </Pie>
                    <RTooltip />
                  </PieChart>
                </ResponsiveContainer>
                <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>
                  <Box sx={{ textAlign: 'center' }}>
                    <Typography sx={{ fontSize: '1.75rem', fontWeight: 700 }}><AnimatedNumber value={all?.items?.length} /></Typography>
                    <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>orders</Typography>
                  </Box>
                </Box>
              </Box>
            ) : <EmptyState title="No orders yet" description="Create one, or let the reorder planner draft them." />}
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
              {donut.map((d) => (
                <Box key={d.key} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, fontSize: '0.75rem', color: colors.textSecondary }}>
                  <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: d.color }} />{d.name} · {d.value}
                </Box>
              ))}
            </Box>
          </ChartCard>
        </Grid>
        <Grid item xs={12} md={7}>
          <ChartCard title="Open value by supplier" subtitle="Drafts and orders not yet fully received">
            {supplierBars.length ? (
              <Box sx={{ height: 250 }}>
                <ResponsiveContainer>
                  <BarChart data={supplierBars} layout="vertical" margin={{ left: 10, right: 20 }}>
                    <defs>
                      <linearGradient id="poBar" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor={colors.primary} />
                        <stop offset="100%" stopColor="#5B8FD6" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid horizontal={false} stroke={colors.border} />
                    <XAxis type="number" tickFormatter={compactMoney} tick={{ fontSize: 11, fill: colors.textMuted }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 12, fill: colors.textSecondary }} axisLine={false} tickLine={false} />
                    <RTooltip formatter={(v) => formatCurrency(v)} cursor={{ fill: colors.primarySoft }} />
                    <Bar dataKey="value" fill="url(#poBar)" radius={[0, 6, 6, 0]} barSize={18} animationDuration={900} />
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            ) : <EmptyState title="Nothing open" description="No money is committed to suppliers right now." />}
          </ChartCard>
        </Grid>
      </Grid>

      <Card>
        <Box sx={{ p: 2, display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
          <ToggleButtonGroup size="small" exclusive value={status} onChange={(_, v) => v !== null && setStatus(v)}>
            <ToggleButton value="OPEN">Open</ToggleButton>
            <ToggleButton value="DRAFT">Drafts</ToggleButton>
            <ToggleButton value="RECEIVED">Received</ToggleButton>
            <ToggleButton value="">All</ToggleButton>
          </ToggleButtonGroup>
          <Box sx={{ flex: 1, minWidth: 220 }}>
            <SearchBar value={qInput} onChange={(e) => setQInput(e.target.value)} width="100%" placeholder="Search PO number, supplier, part…" />
          </Box>
        </Box>
        {loading && <LinearProgress sx={{ height: 2 }} />}
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>PO</TableCell>
                <TableCell>Supplier</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Ordered</TableCell>
                <TableCell>Expected</TableCell>
                <TableCell sx={{ minWidth: 150 }}>Received</TableCell>
                <TableCell align="right">Total</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {!data && [0, 1, 2].map((i) => (
                <TableRow key={i}><TableCell colSpan={8}><Skeleton height={28} /></TableCell></TableRow>
              ))}
              {items.map((p, i) => {
                const pct = p.units ? (p.receivedUnits / p.units) * 100 : 0;
                return (
                  <Fade in key={p.id} style={{ transitionDelay: `${Math.min(i, 12) * 25}ms` }}>
                    <TableRow hover sx={{ cursor: 'pointer' }} onClick={() => openDetail(p.id)}>
                      <TableCell sx={{ fontWeight: 650, color: colors.primary }}>{p.poNumber}</TableCell>
                      <TableCell>
                        <Typography sx={{ fontSize: '0.8125rem', fontWeight: 550 }}>{p.supplierName || '—'}</Typography>
                        <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>{p.lineCount} line{p.lineCount === 1 ? '' : 's'} · {p.units} units</Typography>
                      </TableCell>
                      <TableCell><PoStatusChip status={p.status} size="sm" /></TableCell>
                      <TableCell>{fmtDate(p.orderDate)}</TableCell>
                      <TableCell sx={{ color: p.overdue ? colors.danger : undefined, fontWeight: p.overdue ? 650 : undefined }}>
                        {fmtDate(p.expectedDate)}{p.overdue ? ' ⚠' : ''}
                      </TableCell>
                      <TableCell>
                        <LinearProgress variant="determinate" value={pct}
                          sx={{ height: 6, borderRadius: 3, bgcolor: colors.border, '& .MuiLinearProgress-bar': { bgcolor: pct >= 100 ? colors.success : colors.warning } }} />
                        <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>{p.receivedUnits}/{p.units}</Typography>
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 650, fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(p.total)}</TableCell>
                      <TableCell align="right"><ChevronRight size={16} color={colors.textMuted} /></TableCell>
                    </TableRow>
                  </Fade>
                );
              })}
            </TableBody>
          </Table>
          {data && !items.length && (
            <Box sx={{ py: 5 }}>
              <EmptyState icon={Search} title="No purchase orders here"
                description={canEdit ? 'Create one, or open the reorder planner to draft orders for low stock.' : 'Nothing matches this filter.'} />
            </Box>
          )}
        </Box>
      </Card>

      <PurchaseOrderDrawer
        open={!!selected}
        po={detail}
        loading={detailLoading}
        canEdit={canEdit}
        canApprove={canApprove}
        onClose={() => { setSelected(null); setDetail(null); }}
        onEdit={() => setForm({ open: true, order: detail })}
        onApprove={() => act(() => approvePurchaseOrder(detail.summary.id), `${detail.summary.poNumber} approved`)}
        onSend={() => act(() => sendPurchaseOrder(detail.summary.id), `${detail.summary.poNumber} marked as sent`)}
        onReceive={() => setReceiving(true)}
        onCancel={() => setConfirm({
          title: detail.summary.status === 'PARTIAL' ? 'Close this order short?' : 'Cancel this order?',
          message: detail.summary.status === 'PARTIAL'
            ? 'What has arrived stays in stock; the rest will no longer be expected.'
            : 'The supplier will no longer be expected to deliver it.',
          confirmText: detail.summary.status === 'PARTIAL' ? 'Close order' : 'Cancel order',
          run: () => act(() => cancelPurchaseOrder(detail.summary.id), 'Order closed'),
        })}
        onDelete={() => setConfirm({
          title: `Delete ${detail.summary.poNumber}?`, message: 'This draft will be removed.', confirmText: 'Delete',
          run: async () => {
            const ok = await act(() => deletePurchaseOrder(detail.summary.id), 'Draft deleted');
            if (ok) { setSelected(null); setDetail(null); }
          },
        })}
        onPrint={() => printPurchaseOrder(detail, companyName, prefs)}
      />

      <PurchaseOrderFormDialog
        open={form.open}
        order={form.order}
        onClose={() => setForm({ open: false, order: null })}
        onSaved={(saved) => {
          setForm({ open: false, order: null });
          setToast({ severity: 'success', text: `${saved.summary.poNumber} saved` });
          load();
          openDetail(saved.summary.id);
        }}
      />

      <ReceivePoDialog
        open={receiving}
        order={detail}
        onClose={() => setReceiving(false)}
        onDone={(res) => {
          setReceiving(false);
          setDetail(res);
          setToast({ severity: 'success', text: res.summary.status === 'RECEIVED' ? 'All goods received — stock updated' : 'Delivery recorded — stock updated' });
          load();
        }}
      />

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.title}
        message={confirm?.message}
        confirmText={confirm?.confirmText}
        loading={busy}
        onConfirm={() => confirm?.run()}
        onCancel={() => setConfirm(null)}
      />

      <Snackbar open={!!toast} autoHideDuration={4000} onClose={() => setToast(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        {toast ? <Alert severity={toast.severity} variant="filled" onClose={() => setToast(null)}>{toast.text}</Alert> : undefined}
      </Snackbar>
    </Box>
  );
};

export default PurchaseOrdersPage;
