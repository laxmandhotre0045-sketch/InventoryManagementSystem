import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box, Grid, Button, Card, Typography, Table, TableHead, TableRow, TableCell, TableBody, Checkbox, TextField,
  Snackbar, Alert, ToggleButtonGroup, ToggleButton, LinearProgress, IconButton, Tooltip, Dialog, DialogTitle,
  DialogContent, DialogActions, MenuItem, Skeleton,
} from '@mui/material';
import { keyframes } from '@mui/system';
import {
  Sparkles, PackageX, Siren, TriangleAlert, ShieldCheck, ShoppingBasket, SlidersHorizontal, ClipboardList,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer, PieChart, Pie, Cell, Tooltip as RTooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  ReferenceLine, LabelList,
} from 'recharts';
import {
  createOrdersFromPlan, getReorderPlan, getSupplierList, updateReorderRule,
} from '../api/purchaseOrderApi';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import { PageHeader, MetricCard, ChartCard, AnimatedNumber, SearchBar, EmptyState } from '../components/ui';
import { errorText } from '../components/purchaseOrders/poStatus';
import { formatCurrency } from '../utils/currency';
import { colors, fade } from '../theme/tokens';

const RISK = {
  OUT: { label: 'Out of stock', color: '#C1524A', soft: fade('#C1524A', 0.14), icon: PackageX },
  CRITICAL: { label: 'Critical', color: '#E07B39', soft: fade('#E07B39', 0.14), icon: Siren },
  LOW: { label: 'Low', color: '#C9A227', soft: fade('#C9A227', 0.14), icon: TriangleAlert },
  OK: { label: 'Healthy', color: '#3C8C6A', soft: fade('#3C8C6A', 0.14), icon: ShieldCheck },
};

const blink = keyframes`
  0%, 100% { opacity: 1; }
  50% { opacity: .35; }
`;

const RiskDot = ({ risk }) => {
  const r = RISK[risk] || RISK.OK;
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, px: 0.9, py: 0.2, borderRadius: 999, bgcolor: r.soft, color: r.color, fontSize: '0.6875rem', fontWeight: 650, whiteSpace: 'nowrap' }}>
      <Box component="span" sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: r.color,
        animation: risk === 'OUT' || risk === 'CRITICAL' ? `${blink} 1.4s ease-in-out infinite` : 'none' }} />
      {r.label}
    </Box>
  );
};

/** Stock gauge: on hand vs reorder point vs max, plus what's on the way. */
const StockGauge = ({ s }) => {
  const top = Math.max(s.maxQuantity || 0, s.reorderPoint * 2, s.onHand + s.onOrder, 1);
  const pct = (v) => `${Math.min(100, (v / top) * 100)}%`;
  const r = RISK[s.risk] || RISK.OK;
  return (
    <Tooltip title={`On hand ${s.onHand} · on order ${s.onOrder} · reorder at ${s.reorderPoint}${s.maxQuantity ? ` · max ${s.maxQuantity}` : ''}`}>
      <Box sx={{ position: 'relative', height: 8, borderRadius: 4, bgcolor: colors.border, minWidth: 120 }}>
        <Box sx={{ position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 4, width: pct(s.onHand + s.onOrder),
          backgroundImage: `repeating-linear-gradient(45deg, ${fade(r.color, 0.33)} 0 4px, transparent 4px 8px)`, transition: 'width .8s ease' }} />
        <Box sx={{ position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 4, width: pct(s.onHand), bgcolor: r.color, transition: 'width .8s ease' }} />
        {s.reorderPoint > 0 && <Box sx={{ position: 'absolute', top: -3, bottom: -3, width: 2, bgcolor: colors.textPrimary, left: pct(s.reorderPoint) }} />}
      </Box>
    </Tooltip>
  );
};

const RuleDialog = ({ item, suppliers, onClose, onSaved }) => {
  const [f, setF] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (item) {
      setF({
        minimumQuantity: item.reorderPoint ?? 0, maxQuantity: item.maxQuantity ?? '', reorderQty: item.reorderQty ?? '',
        preferredSupplierId: item.supplierId ?? '', leadTimeDays: item.leadTimeDays ?? '',
      });
      setError('');
    }
  }, [item]);
  if (!item || !f) return null;
  const num = (v) => (v === '' || v == null ? null : Number(v));
  const save = async () => {
    setSaving(true);
    try {
      onSaved(await updateReorderRule(item.componentId, {
        minimumQuantity: num(f.minimumQuantity), maxQuantity: num(f.maxQuantity), reorderQty: num(f.reorderQty),
        preferredSupplierId: num(f.preferredSupplierId), leadTimeDays: num(f.leadTimeDays),
      }));
    } catch (err) {
      setError(errorText(err, 'Could not save the rule'));
    } finally {
      setSaving(false);
    }
  };
  const field = (key, label, helper) => (
    <TextField size="small" type="number" fullWidth label={label} helperText={helper} value={f[key]}
      inputProps={{ min: 0 }} onChange={(e) => setF({ ...f, [key]: e.target.value })} />
  );
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <SlidersHorizontal size={18} color={colors.primary} /> Reorder rule
      </DialogTitle>
      <DialogContent dividers sx={{ display: 'grid', gap: 2, pt: 2.5 }}>
        <Typography sx={{ fontSize: '0.875rem', fontWeight: 600 }}>{item.componentName} <span style={{ color: colors.textMuted, fontWeight: 400 }}>{item.itemCode}</span></Typography>
        {error && <Alert severity="error">{error}</Alert>}
        {field('minimumQuantity', 'Reorder point (minimum)', 'Order when stock + on order falls to this')}
        {field('maxQuantity', 'Maximum stock', 'Orders fill up to this level (blank = none)')}
        {field('reorderQty', 'Fixed order quantity', 'Used when there is no maximum')}
        {field('leadTimeDays', 'Lead time (days)', 'How long the supplier takes — default 7')}
        <TextField size="small" select fullWidth label="Preferred supplier" value={f.preferredSupplierId}
          InputLabelProps={{ shrink: true }} SelectProps={{ displayEmpty: true }}
          onChange={(e) => setF({ ...f, preferredSupplierId: e.target.value })}>
          <MenuItem value="">Last supplier used</MenuItem>
          {suppliers.map((s) => <MenuItem key={s.id} value={s.id}>{s.supplierName}</MenuItem>)}
        </TextField>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save rule'}</Button>
      </DialogActions>
    </Dialog>
  );
};

const ReorderPlannerPage = () => {
  const { can } = useAuth();
  const canOrder = can(P.PURCHASES_EDIT);
  const canRule = can(P.COMPONENTS_EDIT);
  const navigate = useNavigate();
  const [plan, setPlan] = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [filter, setFilter] = useState('NEEDS');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState({});
  const [qty, setQty] = useState({});
  const [rule, setRule] = useState(null);
  const [toast, setToast] = useState(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const p = await getReorderPlan();
      setPlan(p);
      const pk = {};
      const qt = {};
      p.items.forEach((s) => { if (s.needsOrder) pk[s.componentId] = true; qt[s.componentId] = s.suggestedQty || s.reorderQty || Math.max(1, s.reorderPoint); });
      setPicked(pk);
      setQty(qt);
    } catch (err) {
      setToast({ severity: 'error', text: errorText(err, 'Could not load the plan') });
    }
  }, []);

  useEffect(() => {
    load();
    getSupplierList().then((s) => setSuppliers(Array.isArray(s) ? s : [])).catch(() => {});
  }, [load]);

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (plan?.items || []).filter((s) => {
      if (filter === 'NEEDS' && !s.needsOrder) return false;
      if (filter !== 'NEEDS' && filter !== 'ALL' && s.risk !== filter) return false;
      return !needle || `${s.componentName} ${s.itemCode} ${s.category} ${s.supplierName}`.toLowerCase().includes(needle);
    });
  }, [plan, filter, q]);

  const donut = useMemo(() => (plan ? ['OUT', 'CRITICAL', 'LOW', 'OK'].map((k) => ({
    key: k, name: RISK[k].label, value: plan[k.toLowerCase()], color: RISK[k].color,
  })).filter((d) => d.value > 0) : []), [plan]);

  const runway = useMemo(() => (plan?.items || [])
    .filter((s) => s.daysLeft != null)
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .slice(0, 10)
    .map((s) => ({ name: s.componentName.length > 22 ? `${s.componentName.slice(0, 21)}…` : s.componentName,
      days: Math.min(s.daysLeft, 120), real: s.daysLeft, lead: s.leadTimeDays ?? 7, color: RISK[s.risk].color })), [plan]);

  const chosen = (plan?.items || []).filter((s) => picked[s.componentId] && Number(qty[s.componentId]) > 0);
  const chosenValue = chosen.reduce((a, s) => a + Number(s.unitPrice || 0) * Number(qty[s.componentId] || 0), 0);
  const supplierCount = new Set(chosen.map((s) => s.supplierId ?? 'none')).size;

  const createPos = async () => {
    setCreating(true);
    try {
      const res = await createOrdersFromPlan({
        lines: chosen.map((s) => ({ componentId: s.componentId, quantity: Number(qty[s.componentId]), supplierId: s.supplierId, unitPrice: s.unitPrice })),
      });
      setToast({ severity: 'success', text: `${res.length} draft purchase order${res.length === 1 ? '' : 's'} created: ${res.map((r) => r.poNumber).join(', ')}` });
      load();
      if (res.length === 1) setTimeout(() => navigate(`/purchase-orders?po=${res[0].id}`), 900);
    } catch (err) {
      setToast({ severity: 'error', text: errorText(err, 'Could not create the orders') });
    } finally {
      setCreating(false);
    }
  };

  const allShownPicked = items.length > 0 && items.every((s) => picked[s.componentId]);

  return (
    <Box sx={{ pb: chosen.length ? 10 : 0 }}>
      <PageHeader
        title="Reorder Planner"
        subtitle="What will run out, when — and what to order today"
        icon={Sparkles}
        breadcrumbs={[{ label: 'Home', href: '/dashboard' }, { label: 'Reorder Planner' }]}
        actions={<Button variant="outlined" startIcon={<ClipboardList size={16} />} onClick={() => navigate('/purchase-orders')}>Purchase orders</Button>}
      />

      <Grid container spacing={2} sx={{ mb: 2 }}>
        {[
          { k: 'out', title: 'Out of stock', icon: PackageX, tone: 'danger', caption: 'Nothing left on the shelf' },
          { k: 'critical', title: 'Critical', icon: Siren, tone: 'warning', caption: 'Runs out within lead time' },
          { k: 'needsOrder', title: 'To order now', icon: ShoppingBasket, tone: 'primary', caption: 'Below reorder point or running out' },
          { k: 'suggestedValue', title: 'Suggested spend', icon: Sparkles, tone: 'purple', caption: 'At last purchase prices', money: true },
        ].map((c) => (
          <Grid item xs={6} md={3} key={c.k}>
            <MetricCard glow loading={!plan} title={c.title} icon={c.icon} tone={c.tone} caption={c.caption}
              value={<AnimatedNumber value={plan?.[c.k]} format={c.money ? formatCurrency : undefined} />} />
          </Grid>
        ))}
      </Grid>

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={12} md={4}>
          <ChartCard title="Stock health" subtitle="Every part with a rule or recent use">
            {plan ? (
              <Box sx={{ height: 230, position: 'relative' }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={donut} dataKey="value" nameKey="name" innerRadius={62} outerRadius={92} paddingAngle={2} stroke="none" animationDuration={1000}
                      onClick={(d) => setFilter(d.key)} cursor="pointer">
                      {donut.map((d) => <Cell key={d.key} fill={d.color} />)}
                    </Pie>
                    <RTooltip />
                  </PieChart>
                </ResponsiveContainer>
                <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>
                  <Box sx={{ textAlign: 'center' }}>
                    <Typography sx={{ fontSize: '1.75rem', fontWeight: 700, color: RISK.OK.color }}>
                      <AnimatedNumber value={plan.items.length ? (plan.ok / plan.items.length) * 100 : 100} format={(n) => `${Math.round(n)}%`} />
                    </Typography>
                    <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>healthy</Typography>
                  </Box>
                </Box>
              </Box>
            ) : <Skeleton variant="circular" width={180} height={180} sx={{ mx: 'auto' }} />}
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, justifyContent: 'center' }}>
              {donut.map((d) => (
                <Box key={d.key} onClick={() => setFilter(d.key)} sx={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 0.5, fontSize: '0.75rem', color: colors.textSecondary }}>
                  <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: d.color }} />{d.name} · {d.value}
                </Box>
              ))}
            </Box>
          </ChartCard>
        </Grid>
        <Grid item xs={12} md={8}>
          <ChartCard title="Run-out forecast" subtitle="Days of stock left at the last 90 days' usage — the dashed line is a 7-day lead time">
            {runway.length ? (
              <Box sx={{ height: 270 }}>
                <ResponsiveContainer>
                  <BarChart data={runway} layout="vertical" margin={{ left: 8, right: 36 }}>
                    <CartesianGrid horizontal={false} stroke={colors.border} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: colors.textMuted }} axisLine={false} tickLine={false} unit="d" />
                    <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 11.5, fill: colors.textSecondary }} axisLine={false} tickLine={false} />
                    <RTooltip formatter={(v, n, p) => [`${p.payload.real} days`, 'Stock lasts']} cursor={{ fill: colors.primarySoft }} />
                    <ReferenceLine x={7} stroke={colors.danger} strokeDasharray="4 4" />
                    <Bar dataKey="days" radius={[0, 6, 6, 0]} barSize={16} animationDuration={1100}>
                      {runway.map((d) => <Cell key={d.name} fill={d.color} />)}
                      <LabelList dataKey="real" position="right" formatter={(v) => `${v}d`} style={{ fontSize: 11, fill: colors.textSecondary }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            ) : (
              <EmptyState title="No usage yet" description="Once parts are issued or picked, the planner forecasts when each one runs out." />
            )}
          </ChartCard>
        </Grid>
      </Grid>

      <Card>
        <Box sx={{ p: 2, display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
          <ToggleButtonGroup size="small" exclusive value={filter} onChange={(_, v) => v && setFilter(v)}>
            <ToggleButton value="NEEDS">To order</ToggleButton>
            <ToggleButton value="OUT">Out</ToggleButton>
            <ToggleButton value="CRITICAL">Critical</ToggleButton>
            <ToggleButton value="LOW">Low</ToggleButton>
            <ToggleButton value="OK">Healthy</ToggleButton>
            <ToggleButton value="ALL">All</ToggleButton>
          </ToggleButtonGroup>
          <Box sx={{ flex: 1, minWidth: 220 }}>
            <SearchBar value={q} onChange={(e) => setQ(e.target.value)} width="100%" placeholder="Search part, category, supplier…" />
          </Box>
        </Box>
        {!plan && <LinearProgress sx={{ height: 2 }} />}
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                {canOrder && (
                  <TableCell padding="checkbox">
                    <Checkbox size="small" checked={allShownPicked}
                      onChange={(e) => setPicked((p) => ({ ...p, ...Object.fromEntries(items.map((s) => [s.componentId, e.target.checked])) }))} />
                  </TableCell>
                )}
                <TableCell>Part</TableCell>
                <TableCell>Health</TableCell>
                <TableCell sx={{ minWidth: 150 }}>Stock</TableCell>
                <TableCell align="right">Use / day</TableCell>
                <TableCell align="right">Days left</TableCell>
                <TableCell align="right">On order</TableCell>
                <TableCell>Supplier</TableCell>
                <TableCell align="right">Order qty</TableCell>
                <TableCell align="right">Value</TableCell>
                {canRule && <TableCell />}
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((s) => (
                <TableRow key={s.componentId} hover selected={!!picked[s.componentId]}>
                  {canOrder && (
                    <TableCell padding="checkbox">
                      <Checkbox size="small" checked={!!picked[s.componentId]}
                        onChange={(e) => setPicked((p) => ({ ...p, [s.componentId]: e.target.checked }))} />
                    </TableCell>
                  )}
                  <TableCell>
                    <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, cursor: 'pointer', '&:hover': { color: colors.primary } }}
                      onClick={() => navigate(`/components?component=${s.componentId}`)}>{s.componentName}</Typography>
                    <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>{s.itemCode}{s.category ? ` · ${s.category}` : ''}</Typography>
                  </TableCell>
                  <TableCell><RiskDot risk={s.risk} /></TableCell>
                  <TableCell>
                    <StockGauge s={s} />
                    <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted, mt: 0.25 }}>
                      {s.onHand} {s.unit || ''} · min {s.reorderPoint}{s.maxQuantity ? ` · max ${s.maxQuantity}` : ''}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">{s.dailyUse || '—'}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 650, color: s.daysLeft != null && s.daysLeft <= (s.leadTimeDays ?? 7) ? colors.danger : undefined }}>
                    {s.daysLeft != null ? `${s.daysLeft}d` : '—'}
                  </TableCell>
                  <TableCell align="right">
                    {s.onOrder || '—'}
                    {s.inDraft > 0 && <Typography sx={{ fontSize: '0.625rem', color: colors.textMuted }}>+{s.inDraft} in draft</Typography>}
                  </TableCell>
                  <TableCell sx={{ fontSize: '0.8125rem' }}>{s.supplierName || <span style={{ color: colors.textMuted }}>—</span>}</TableCell>
                  <TableCell align="right">
                    {canOrder ? (
                      <TextField size="small" type="number" value={qty[s.componentId] ?? ''} sx={{ width: 84 }} inputProps={{ min: 0 }}
                        onChange={(e) => setQty((x) => ({ ...x, [s.componentId]: e.target.value }))} />
                    ) : s.suggestedQty}
                    {s.purchaseFactor > 1 && (() => {
                      const q = Number(qty[s.componentId] ?? s.suggestedQty) || 0;
                      const packs = q / s.purchaseFactor;
                      const whole = Number.isInteger(packs);
                      return (
                        <Typography sx={{ fontSize: '0.625rem', fontWeight: 600, mt: 0.25, color: whole ? colors.primary : colors.warning }}>
                          {whole ? `= ${packs} ${s.purchaseUnit}${packs === 1 ? '' : 's'}` : `${Math.floor(packs)} ${s.purchaseUnit}s + ${q % s.purchaseFactor} loose`}
                        </Typography>
                      );
                    })()}
                  </TableCell>
                  <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {s.unitPrice != null ? formatCurrency(Number(s.unitPrice) * Number(qty[s.componentId] || 0)) : '—'}
                  </TableCell>
                  {canRule && (
                    <TableCell align="right">
                      <Tooltip title="Reorder rule"><IconButton size="small" onClick={() => setRule(s)}><SlidersHorizontal size={15} /></IconButton></Tooltip>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {plan && !items.length && (
            <Box sx={{ py: 5 }}>
              <EmptyState icon={ShieldCheck} title={filter === 'NEEDS' ? 'Nothing to order right now' : 'No parts here'}
                description={filter === 'NEEDS' ? 'Every part is above its reorder point or already on order.' : 'Try another filter.'} />
            </Box>
          )}
        </Box>
      </Card>

      {canOrder && chosen.length > 0 && (
        <Card sx={{
          position: 'fixed', bottom: 20, left: '50%', transform: 'translateX(-50%)', zIndex: 20, px: 2.5, py: 1.5,
          display: 'flex', alignItems: 'center', gap: 2.5, borderRadius: 3, boxShadow: '0 18px 40px -12px rgba(16,24,40,.35)',
          background: `linear-gradient(135deg, ${colors.primary}, #3A6DB0)`, color: '#fff', animation: 'slideUp .35s ease',
          '@keyframes slideUp': { from: { opacity: 0, transform: 'translate(-50%, 20px)' }, to: { opacity: 1, transform: 'translate(-50%, 0)' } },
        }}>
          <Box>
            <Typography sx={{ fontWeight: 700 }}>{chosen.length} part{chosen.length === 1 ? '' : 's'} · {formatCurrency(chosenValue)}</Typography>
            <Typography sx={{ fontSize: '0.75rem', opacity: 0.85 }}>Becomes {supplierCount} draft PO{supplierCount === 1 ? '' : 's'} — one per supplier</Typography>
          </Box>
          <Button variant="contained" onClick={createPos} disabled={creating}
            sx={{ bgcolor: '#fff', color: colors.primary, '&:hover': { bgcolor: '#EEF3FA' } }} startIcon={<ShoppingBasket size={16} />}>
            {creating ? 'Creating…' : 'Create purchase orders'}
          </Button>
        </Card>
      )}

      <RuleDialog item={rule} suppliers={suppliers} onClose={() => setRule(null)}
        onSaved={() => { setRule(null); setToast({ severity: 'success', text: 'Reorder rule saved' }); load(); }} />

      <Snackbar open={!!toast} autoHideDuration={5000} onClose={() => setToast(null)} anchorOrigin={{ vertical: 'top', horizontal: 'center' }}>
        {toast ? <Alert severity={toast.severity} variant="filled" onClose={() => setToast(null)}>{toast.text}</Alert> : undefined}
      </Snackbar>
    </Box>
  );
};

export default ReorderPlannerPage;
