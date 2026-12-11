import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box, Grid, Card, Typography, Button, Alert, Skeleton, ToggleButtonGroup, ToggleButton,
} from '@mui/material';
import { keyframes } from '@mui/system';
import {
  ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip as RTooltip, Legend, PieChart, Pie, Cell, BarChart,
} from 'recharts';
import { Undo2, Flame, Truck, BadgeIndianRupee, Recycle, PackageX, ArrowRight, MapPin } from 'lucide-react';
import { getReturnsOverview, getStockReturn } from '../api/stockReturnApi';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import { PageHeader, MetricCard, AnimatedNumber, EmptyState, ChartCard, SearchBar } from '../components/ui';
import ProgressRing from '../components/ui/ProgressRing';
import NewReturnDialog from '../components/returns/NewReturnDialog';
import ReturnDrawer from '../components/returns/ReturnDrawer';
import { KIND_META, REASON_COLORS, RETURN_STATUS } from '../components/returns/returnStatus';
import { formatCurrency } from '../utils/currency';
import { colors, fade } from '../theme/tokens';

const rise = keyframes`from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; }`;
const pulse = keyframes`0%, 100% { box-shadow: 0 0 0 0 rgba(201,138,46,.45); } 50% { box-shadow: 0 0 0 5px rgba(201,138,46,0); }`;
const compact = (v) => (Math.abs(v) >= 100000 ? `₹${(v / 100000).toFixed(1)}L` : Math.abs(v) >= 1000 ? `₹${(v / 1000).toFixed(1)}k` : `₹${Math.round(v)}`);
const day = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '');
const daysSince = (d) => (d ? Math.floor((Date.now() - new Date(d).getTime()) / 86400000) : 0);

const FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'OPEN', label: 'Awaiting supplier' },
  { value: 'SETTLED', label: 'Settled' },
  { value: 'SCRAP', label: 'Scrap' },
];

const ReturnsPage = () => {
  const { can } = useAuth();
  const canEdit = can(P.STOCK_ADJUST);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);
  const [detail, setDetail] = useState(null);

  const load = useCallback(() => {
    getReturnsOverview().then(setData).catch((err) => setError(err?.response?.data?.message || 'Could not load returns'));
  }, []);
  useEffect(() => { load(); }, [load]);

  const open = (id) => {
    setOpenId(id);
    setDetail(null);
    getStockReturn(id).then(setDetail).catch(() => setOpenId(null));
  };

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data?.items || []).filter((s) => {
      if (filter === 'OPEN' && s.status !== 'SENT') return false;
      if (filter === 'SETTLED' && !(s.kind === 'SUPPLIER' && s.status !== 'SENT')) return false;
      if (filter === 'SCRAP' && s.kind !== 'SCRAP') return false;
      if (!needle) return true;
      return [s.number, s.supplierName, s.reference, s.reasonLabel, s.preview].some((x) => x && x.toLowerCase().includes(needle));
    });
  }, [data, filter, q]);

  const counts = useMemo(() => {
    const all = data?.items || [];
    return {
      ALL: all.length,
      OPEN: all.filter((s) => s.status === 'SENT').length,
      SETTLED: all.filter((s) => s.kind === 'SUPPLIER' && s.status !== 'SENT').length,
      SCRAP: all.filter((s) => s.kind === 'SCRAP').length,
    };
  }, [data]);

  const reasons = (data?.reasons || []).filter((r) => Number(r.value) > 0 || r.units > 0);
  const reasonTotal = reasons.reduce((a, r) => a + Number(r.value), 0);
  const hasTrend = (data?.months || []).some((m) => Number(m.scrap) || Number(m.returned) || Number(m.credited));

  return (
    <Box>
      <PageHeader
        title="Returns & Scrap"
        subtitle="Send faulty or wrong parts back to suppliers, track the credit, and write off what can't be used"
        icon={Undo2}
        breadcrumbs={[{ label: 'Home', href: '/dashboard' }, { label: 'Returns & Scrap' }]}
        actions={canEdit && (
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button variant="outlined" color="error" startIcon={<Flame size={16} />} onClick={() => setCreating('SCRAP')}>Scrap parts</Button>
            <Button variant="contained" startIcon={<Truck size={16} />} onClick={() => setCreating('SUPPLIER')}>Return to supplier</Button>
          </Box>
        )}
      />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Grid container spacing={2} sx={{ mb: 2 }}>
        {[
          { title: 'Awaiting supplier', icon: Truck, tone: 'warning', value: <AnimatedNumber value={data?.openReturns} />, caption: data ? `${formatCurrency(data.openReturnValue)} out with suppliers` : '' },
          { title: 'Credit received', icon: BadgeIndianRupee, tone: 'success', value: <AnimatedNumber value={data?.creditedTotal} format={formatCurrency} />, caption: 'From settled returns' },
          { title: 'Scrapped this month', icon: Flame, tone: 'danger', value: <AnimatedNumber value={data?.scrapThisMonth} format={formatCurrency} />, caption: data ? `${formatCurrency(data.scrapTotal)} written off in all` : '' },
          { title: 'Recovery rate', icon: Recycle, tone: 'purple', value: <AnimatedNumber value={data?.recoveryRate} format={(n) => `${n.toFixed(1)}%`} />, caption: 'Value won back on settled returns' },
        ].map((k) => <Grid item xs={6} md={3} key={k.title}><MetricCard glow loading={!data} {...k} /></Grid>)}
      </Grid>

      {data && (data.items.length > 0) && (
        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Grid item xs={12} md={5}>
            <ChartCard title="Last 6 months" subtitle="Value scrapped and returned, and credit won back">
              <Box sx={{ height: 230 }}>
                {hasTrend ? (
                  <ResponsiveContainer>
                    <ComposedChart data={data.months} margin={{ left: -6, right: 8, top: 6 }}>
                      <XAxis dataKey="month" tick={{ fontSize: 11, fill: colors.textMuted }} axisLine={false} tickLine={false} />
                      <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: colors.textMuted }} axisLine={false} tickLine={false} width={52} />
                      <RTooltip formatter={(v, n) => [formatCurrency(v), n]} />
                      <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="scrap" name="Scrapped" stackId="v" fill={RETURN_STATUS.SCRAPPED.color} radius={[0, 0, 0, 0]} animationDuration={900} />
                      <Bar dataKey="returned" name="Returned" stackId="v" fill={KIND_META.SUPPLIER.color} radius={[5, 5, 0, 0]} animationDuration={900} />
                      <Line dataKey="credited" name="Credited" type="monotone" stroke={RETURN_STATUS.CREDITED.color} strokeWidth={2.5} dot={{ r: 3 }} animationDuration={1300} />
                    </ComposedChart>
                  </ResponsiveContainer>
                ) : <Typography sx={{ color: colors.textMuted, fontSize: '0.8125rem', pt: 8, textAlign: 'center' }}>Nothing yet in the last 6 months</Typography>}
              </Box>
            </ChartCard>
          </Grid>
          <Grid item xs={12} md={3}>
            <ChartCard title="Why parts leave" subtitle="By value">
              <Box sx={{ height: 230, position: 'relative' }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={reasons} dataKey="value" nameKey="label" innerRadius={52} outerRadius={78} paddingAngle={3} stroke="none" animationDuration={1100}>
                      {reasons.map((r) => <Cell key={r.reason} fill={REASON_COLORS[r.reason] || colors.textMuted} />)}
                    </Pie>
                    <RTooltip formatter={(v, n) => [formatCurrency(v), n]} />
                  </PieChart>
                </ResponsiveContainer>
                <Box sx={{ position: 'absolute', top: 0, left: 0, right: 0, height: 230, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>
                  <Box sx={{ textAlign: 'center' }}>
                    <Typography sx={{ fontWeight: 700, fontSize: '1rem' }}>{compact(reasonTotal)}</Typography>
                    <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>total</Typography>
                  </Box>
                </Box>
              </Box>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 0.5 }}>
                {reasons.slice(0, 5).map((r) => (
                  <Box key={r.reason} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, fontSize: '0.6875rem', color: colors.textSecondary }}>
                    <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: REASON_COLORS[r.reason] }} />{r.label}
                  </Box>
                ))}
              </Box>
            </ChartCard>
          </Grid>
          <Grid item xs={12} md={4}>
            <ChartCard title="Returns by supplier" subtitle="Value sent back vs credit received">
              <Box sx={{ height: 260 }}>
                {data.suppliers.length ? (
                  <ResponsiveContainer>
                    <BarChart data={data.suppliers} layout="vertical" margin={{ left: 0, right: 10 }}>
                      <XAxis type="number" tickFormatter={compact} tick={{ fontSize: 11, fill: colors.textMuted }} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="supplierName" width={110} tick={{ fontSize: 11, fill: colors.textSecondary }} axisLine={false} tickLine={false} />
                      <RTooltip formatter={(v, n) => [formatCurrency(v), n]} />
                      <Bar dataKey="value" name="Returned" fill={fade(KIND_META.SUPPLIER.color, 0.85)} radius={[0, 5, 5, 0]} barSize={10} animationDuration={900} />
                      <Bar dataKey="credited" name="Credited" fill={RETURN_STATUS.CREDITED.color} radius={[0, 5, 5, 0]} barSize={10} animationDuration={1100} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : <Typography sx={{ color: colors.textMuted, fontSize: '0.8125rem', pt: 8, textAlign: 'center' }}>No supplier returns yet</Typography>}
              </Box>
            </ChartCard>
          </Grid>
        </Grid>
      )}

      <Card sx={{ p: 2 }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
          <ToggleButtonGroup size="small" exclusive value={filter} onChange={(_, v) => v && setFilter(v)}>
            {FILTERS.map((f) => <ToggleButton key={f.value} value={f.value}>{f.label} · {counts[f.value]}</ToggleButton>)}
          </ToggleButtonGroup>
          <Box sx={{ width: { xs: '100%', sm: 300 } }}>
            <SearchBar value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search number, supplier, part…" />
          </Box>
        </Box>

        {!data && [0, 1, 2].map((i) => <Skeleton key={i} variant="rounded" height={64} sx={{ mb: 1 }} />)}
        {data && !data.items.length && (
          <EmptyState icon={PackageX} title="No returns or scrap yet"
            description={canEdit ? 'Send faulty parts back with “Return to supplier”, or write off damaged and expired parts with “Scrap parts”.' : 'Nothing has been returned or scrapped yet.'} />
        )}
        {data && data.items.length > 0 && !items.length && (
          <Typography sx={{ py: 4, textAlign: 'center', color: colors.textMuted }}>Nothing matches.</Typography>
        )}
        <Box sx={{ display: 'grid', gap: 1 }}>
          {items.map((s, i) => {
            const st = RETURN_STATUS[s.status] || RETURN_STATUS.SENT;
            const kind = KIND_META[s.kind];
            const waiting = s.status === 'SENT';
            const age = daysSince(s.createdAt);
            const recovery = s.kind === 'SUPPLIER' && !waiting
              ? (s.status === 'CREDITED' ? (Number(s.value) ? Math.min(100, (Number(s.creditAmount || 0) / Number(s.value)) * 100) : 0) : 100)
              : null;
            return (
              <Box key={s.id} onClick={() => open(s.id)} sx={{
                display: 'flex', alignItems: 'center', gap: 2, p: 1.5, pl: 2, borderRadius: 2, cursor: 'pointer', position: 'relative', overflow: 'hidden',
                border: `1px solid ${colors.border}`, animation: `${rise} .4s ease both`, animationDelay: `${Math.min(i, 12) * 0.035}s`,
                transition: 'background .15s, transform .15s', '&:hover': { bgcolor: colors.rowHover, transform: 'translateX(2px)' },
                '&::before': { content: '""', position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, bgcolor: st.color },
              }}>
                <Box sx={{ width: 40, height: 40, borderRadius: 2, display: 'grid', placeItems: 'center', flexShrink: 0, bgcolor: fade(kind.color, 0.13), color: kind.color }}>
                  {s.kind === 'SCRAP' ? <Flame size={18} /> : <Truck size={18} />}
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                    <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: kind.color }}>{s.number}</Typography>
                    <Box sx={{
                      px: 0.9, borderRadius: 999, bgcolor: fade(st.color, 0.14), color: st.color, fontSize: '0.6875rem', fontWeight: 650,
                      animation: waiting ? `${pulse} 2.2s ease-in-out infinite` : 'none',
                    }}>
                      {st.label}{waiting && age > 0 ? ` · ${age}d` : ''}
                    </Box>
                    <Box sx={{ px: 0.9, borderRadius: 999, border: `1px solid ${fade(REASON_COLORS[s.reason] || colors.textMuted, 0.5)}`, color: REASON_COLORS[s.reason], fontSize: '0.6875rem', fontWeight: 600 }}>
                      {s.reasonLabel}
                    </Box>
                  </Box>
                  <Typography noWrap sx={{ fontWeight: 600, fontSize: '0.875rem' }}>
                    {s.kind === 'SCRAP' ? 'Scrapped' : s.supplierName}<Box component="span" sx={{ color: colors.textMuted, fontWeight: 400 }}> · {s.preview}</Box>
                  </Typography>
                  <Typography noWrap sx={{ fontSize: '0.75rem', color: colors.textMuted, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <MapPin size={11} /> {s.warehouseName || 'Default'} · {day(s.createdAt)} by {s.createdBy}{s.reference ? ` · ref ${s.reference}` : ''}
                  </Typography>
                </Box>
                {recovery != null && (
                  <Box sx={{ display: { xs: 'none', sm: 'block' } }}>
                    <ProgressRing value={recovery} size={50} stroke={5} color={st.color} label={`${Math.round(recovery)}%`} />
                  </Box>
                )}
                <Box sx={{ textAlign: 'right', minWidth: 96 }}>
                  <Typography sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(s.value)}</Typography>
                  <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{s.units} unit{s.units === 1 ? '' : 's'}</Typography>
                </Box>
                <ArrowRight size={16} color={colors.textMuted} />
              </Box>
            );
          })}
        </Box>
      </Card>

      <NewReturnDialog open={!!creating} kind={creating || 'SUPPLIER'} reasonOptions={data?.reasonOptions}
        onClose={() => setCreating(null)}
        onCreated={(d) => { setCreating(null); load(); setOpenId(d.summary.id); setDetail(d); }} />
      <ReturnDrawer open={!!openId} detail={detail} loading={!detail} canSettle={canEdit}
        onClose={() => setOpenId(null)} onSettled={(d) => { setDetail(d); load(); }} />
    </Box>
  );
};

export default ReturnsPage;
