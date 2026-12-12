import { useEffect, useState } from 'react';
import { Box, Grid, Typography, Skeleton } from '@mui/material';
import { keyframes } from '@mui/system';
import { useNavigate } from 'react-router-dom';
import { Sparkles, Hourglass, AlarmClock, Truck, ArrowRight, Layers } from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip as RTooltip, PieChart, Pie, Cell,
} from 'recharts';
import { getAnalytics } from '../../api/reportApi';
import { getPurchaseOrders, getReorderPlan } from '../../api/purchaseOrderApi';
import { useAuth } from '../../auth/AuthContext';
import { P } from '../../auth/permissions';
import ChartCard from '../ui/ChartCard';
import AnimatedNumber from '../ui/AnimatedNumber';
import { formatCurrency, formatCompact } from '../../utils/currency';
import { colors, fade } from '../../theme/tokens';
import { formatShortDate } from '../../utils/dates';
import { useCompanyPrefs } from '../../context/CompanyPrefsContext';

const ABC_COLORS = { A: '#3466B5', B: '#3C8C6A', C: '#C08536' };
const pop = keyframes`from { opacity: 0; transform: scale(.96) translateY(6px); } to { opacity: 1; transform: none; }`;
const glow = keyframes`0%,100% { box-shadow: 0 0 0 0 rgba(193,82,74,.0); } 50% { box-shadow: 0 0 0 6px rgba(193,82,74,.12); }`;
const compact = (v) => formatCompact(v);

/** Live action tiles: what needs doing today, each a shortcut. */
const ActionTile = ({ icon: Icon, label, value, color, to, hint, urgent, delay }) => {
  const navigate = useNavigate();
  return (
    <Box onClick={() => navigate(to)} sx={{
      display: 'flex', alignItems: 'center', gap: 1.5, p: 1.25, borderRadius: 2, cursor: 'pointer', bgcolor: `${fade(color, 0.06)}`,
      border: `1px solid ${fade(color, 0.15)}`, animation: `${pop} .45s ease both${urgent && value > 0 ? `, ${glow} 2.4s ease-in-out infinite` : ''}`,
      animationDelay: `${delay}s`, transition: 'transform .2s', '&:hover': { transform: 'translateX(3px)' },
    }}>
      <Box sx={{ width: 36, height: 36, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: color, color: '#fff', flexShrink: 0 }}><Icon size={17} /></Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{label}</Typography>
        <Typography noWrap sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>{hint}</Typography>
      </Box>
      <Typography sx={{ fontSize: '1.375rem', fontWeight: 700, color }}><AnimatedNumber value={value} /></Typography>
      <ArrowRight size={14} color={colors.textMuted} />
    </Box>
  );
};

const InsightsRow = ({ lowCount = 0, outCount = 0 }) => {
  const { can } = useAuth();
  const { moduleOn } = useCompanyPrefs();
  const showReports = can(P.REPORTS_VIEW);
  // Reorder planning and purchase orders belong to one module (F6).
  const poModule = moduleOn('PURCHASE_ORDERS');
  const showPo = can(P.PURCHASES_VIEW) && poModule;
  const [a, setA] = useState(null);
  const [plan, setPlan] = useState(null);
  const [po, setPo] = useState(null);

  useEffect(() => {
    if (showReports) getAnalytics(30).then(setA).catch(() => setA(false));
    if (poModule) getReorderPlan().then(setPlan).catch(() => setPlan(false));
    if (showPo) getPurchaseOrders({}).then(setPo).catch(() => setPo(false));
  }, [showReports, showPo, poModule]);

  const trend = a ? a.trend.map((p) => ({ d: formatShortDate(p.date), in: Number(p.inValue), out: Number(p.outValue) })) : [];
  const abc = a ? a.abc.classes.filter((c) => c.parts > 0).map((c) => ({ name: `Class ${c.cls}`, cls: c.cls, value: c.parts, share: c.valueShare })) : [];
  const stats = po?.stats;

  return (
    <Grid container spacing={2} sx={{ mb: 2 }}>
      {showReports && (
        <Grid item xs={12} lg={5}>
          <ChartCard title="Stock flow · 30 days" subtitle={a ? `${formatCurrency(a.summary.inValue)} in · ${formatCurrency(a.summary.outValue)} out` : 'Value received vs issued'}>
            {a ? (
              <Box sx={{ height: 255 }}>
                <ResponsiveContainer>
                  <AreaChart data={trend} margin={{ left: -10, right: 4, top: 6 }}>
                    <defs>
                      <linearGradient id="dIn" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={colors.success} stopOpacity={0.5} /><stop offset="100%" stopColor={colors.success} stopOpacity={0} /></linearGradient>
                      <linearGradient id="dOut" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={colors.danger} stopOpacity={0.45} /><stop offset="100%" stopColor={colors.danger} stopOpacity={0} /></linearGradient>
                    </defs>
                    <XAxis dataKey="d" tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} minTickGap={24} />
                    <YAxis tickFormatter={compact} tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} width={50} />
                    <RTooltip formatter={(v, n) => [formatCurrency(v), n === 'in' ? 'Received' : 'Issued']} />
                    <Area type="monotone" dataKey="in" stroke={colors.success} strokeWidth={2} fill="url(#dIn)" animationDuration={1400} />
                    <Area type="monotone" dataKey="out" stroke={colors.danger} strokeWidth={2} fill="url(#dOut)" animationDuration={1400} />
                  </AreaChart>
                </ResponsiveContainer>
              </Box>
            ) : <Skeleton variant="rounded" height={255} />}
          </ChartCard>
        </Grid>
      )}
      {showReports && (
        <Grid item xs={12} sm={6} lg={3}>
          <ChartCard title="ABC classes" subtitle="Parts by value impact">
            {a ? (
              abc.length ? (
                <Box sx={{ display: 'flex', alignItems: 'center', height: 255 }}>
                  <Box sx={{ width: 130, height: 150, position: 'relative' }}>
                    <ResponsiveContainer>
                      <PieChart>
                        <Pie data={abc} dataKey="value" innerRadius={40} outerRadius={64} paddingAngle={3} stroke="none" animationDuration={1100}>
                          {abc.map((c) => <Cell key={c.cls} fill={ABC_COLORS[c.cls]} />)}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                    <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}><Layers size={20} color={colors.textMuted} /></Box>
                  </Box>
                  <Box sx={{ flex: 1 }}>
                    {abc.map((c) => (
                      <Box key={c.cls} sx={{ mb: 1 }}>
                        <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: ABC_COLORS[c.cls] }}>{c.name}</Typography>
                        <Typography sx={{ fontSize: '0.6875rem', color: colors.textSecondary }}>{c.value} parts · {Math.round(c.share)}% of value</Typography>
                      </Box>
                    ))}
                  </Box>
                </Box>
              ) : <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>Add prices to parts to see the split.</Typography>
            ) : <Skeleton variant="circular" width={130} height={130} />}
          </ChartCard>
        </Grid>
      )}
      <Grid item xs={12} sm={showReports ? 6 : 12} lg={showReports ? 4 : 12}>
        <ChartCard title="Action centre" subtitle="What needs you today">
          <Box sx={{ display: 'grid', gap: 1 }}>
            {!poModule && (
              <>
                <ActionTile icon={Sparkles} label="Low on stock" value={lowCount} color={colors.warning} to="/components" delay={0} hint="At or below their reorder point" />
                <ActionTile icon={AlarmClock} label="Out of stock" value={outCount} color={colors.danger} to="/components" delay={0.08} hint="Nothing left on hand" urgent />
              </>
            )}
            {poModule && (plan === null ? <Skeleton variant="rounded" height={52} /> : plan && (
              <ActionTile icon={Sparkles} label="Parts to reorder" value={plan.needsOrder} color={colors.warning} to="/reorder" delay={0}
                hint={`${plan.out} out of stock · ${plan.critical} critical`} urgent={plan.out > 0} />
            ))}
            {showPo && (po === null ? <Skeleton variant="rounded" height={52} /> : stats && (
              <>
                <ActionTile icon={Hourglass} label="Orders awaiting approval" value={stats.awaitingApproval} color="#6B5CA5" to="/purchase-orders?status=DRAFT" delay={0.08} hint="Drafts to review and approve" />
                <ActionTile icon={AlarmClock} label="Overdue deliveries" value={stats.overdue} color={colors.danger} to="/purchase-orders" delay={0.16} hint="Past their expected date" urgent />
                <ActionTile icon={Truck} label="Arriving this week" value={stats.dueThisWeek} color={colors.success} to="/purchase-orders" delay={0.24} hint={`${formatCurrency(stats.openValue)} on order`} />
              </>
            ))}
          </Box>
        </ChartCard>
      </Grid>
    </Grid>
  );
};

export default InsightsRow;
