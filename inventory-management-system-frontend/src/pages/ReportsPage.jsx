import { useEffect, useMemo, useState } from 'react';
import {
  Box, Grid, Card, Typography, Button, Tabs, Tab, ToggleButtonGroup, ToggleButton, Table, TableHead, TableRow,
  TableCell, TableBody, LinearProgress, Alert, Tooltip,
} from '@mui/material';
import { keyframes } from '@mui/system';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3, Boxes, AlertTriangle, ShoppingCart, FolderKanban, ArrowRight, Cpu, Wallet, RefreshCcw, Hourglass,
  PackageMinus, Download, Layers, Skull, BookOpenCheck, ClipboardList,
} from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as RTooltip, Legend, BarChart, Bar,
  ComposedChart, Line, PieChart, Pie, Cell, Treemap,
} from 'recharts';
import { getAnalytics } from '../api/reportApi';
import { PageHeader, MetricCard, ChartCard, AnimatedNumber, EmptyState } from '../components/ui';
import { formatCurrency } from '../utils/currency';
import { colors, fade } from '../theme/tokens';

const ABC_COLORS = { A: '#3466B5', B: '#3C8C6A', C: '#C08536' };
const CAT_COLORS = ['#3466B5', '#3C8C6A', '#C08536', '#6B5CA5', '#C1524A', '#2E8FA3', '#8A6D3B', '#5B8FD6', '#9C5B8F', '#6B7280'];
const REASON_LABEL = {
  PICK: 'Picked', PROJECT_ISSUE: 'Issued to project', USED: 'Used', MANUAL_OUT: 'Manual stock-out',
  ADJUST_DAMAGED: 'Damaged', ADJUST_COUNT: 'Count correction', ADJUST_LOST: 'Lost', OTHER: 'Other',
  SCRAP: 'Scrapped', RETURN_SUPPLIER: 'Returned to supplier', REPLACEMENT: 'Replacement',
};

const rise = keyframes`from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; }`;

const compact = (n) => {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1e7) return `₹${(v / 1e7).toFixed(1)}Cr`;
  if (Math.abs(v) >= 1e5) return `₹${(v / 1e5).toFixed(1)}L`;
  if (Math.abs(v) >= 1e3) return `₹${(v / 1e3).toFixed(1)}k`;
  return `₹${Math.round(v)}`;
};
const shortDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });

const downloadCsv = (name, rows) => {
  if (!rows.length) return;
  const head = Object.keys(rows[0]);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [head.map(esc).join(','), ...rows.map((r) => head.map((h) => esc(r[h])).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `${name}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
};

const CsvButton = ({ name, rows }) => (
  <Button size="small" startIcon={<Download size={14} />} disabled={!rows?.length} onClick={() => downloadCsv(name, rows)}>CSV</Button>
);

const legacyReports = [
  { title: 'Inventory activity', description: 'Stock in/out, purchases and parts added or deleted — and who did it.', icon: Boxes, to: '/reports/inventory', color: colors.primary },
  { title: 'Stock ledger', description: 'Every movement with running balance and valuation.', icon: BookOpenCheck, to: '/stock-ledger', color: '#6B5CA5' },
  { title: 'Reorder planner', description: 'What will run out and what to order now.', icon: AlertTriangle, to: '/reorder', color: colors.warning },
  { title: 'Purchase orders', description: 'Open orders, approvals and deliveries.', icon: ClipboardList, to: '/purchase-orders', color: colors.success },
  { title: 'Purchases', description: 'Invoices and procurement spend.', icon: ShoppingCart, to: '/purchases', color: '#2E8FA3' },
  { title: 'Equipment', description: 'Registered assets and their status.', icon: Cpu, to: '/equipment', color: '#8A6D3B' },
  { title: 'Project usage', description: 'Parts consumed by each project.', icon: FolderKanban, to: '/projects', color: '#9C5B8F' },
];

/** Category treemap cell with a label when there's room. */
const TreeCell = (props) => {
  const { x, y, width, height, index, name, value } = props;
  if (width <= 0 || height <= 0) return null;
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} rx={6} fill={CAT_COLORS[index % CAT_COLORS.length]} stroke="#fff" strokeWidth={2} />
      {width > 70 && height > 34 && (
        <>
          <text x={x + 8} y={y + 18} fill="#fff" fontSize={12} fontWeight={600}>{name}</text>
          <text x={x + 8} y={y + 33} fill="rgba(255,255,255,.85)" fontSize={11}>{compact(value)}</text>
        </>
      )}
    </g>
  );
};

const Overview = ({ a }) => {
  const s = a.summary;
  const trend = a.trend.map((p) => ({ ...p, label: shortDate(p.date), inValue: Number(p.inValue), outValue: Number(p.outValue) }));
  const cats = a.categories.filter((c) => Number(c.value) > 0).map((c) => ({ name: c.category, size: Number(c.value) }));
  const reasons = a.reasons.map((r) => ({ name: REASON_LABEL[r.name] || r.name, value: Number(r.value) }));
  return (
    <Grid container spacing={2}>
      <Grid item xs={12} lg={8}>
        <ChartCard title="Stock flow" subtitle={`Value received vs issued, per ${a.bucket === 'WEEK' ? 'week' : 'day'}`}
          action={<CsvButton name="stock-flow" rows={a.trend} />}>
          <Box sx={{ height: 290 }}>
            <ResponsiveContainer>
              <AreaChart data={trend} margin={{ left: 0, right: 8, top: 8 }}>
                <defs>
                  <linearGradient id="gIn" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={colors.success} stopOpacity={0.45} /><stop offset="100%" stopColor={colors.success} stopOpacity={0} /></linearGradient>
                  <linearGradient id="gOut" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={colors.danger} stopOpacity={0.4} /><stop offset="100%" stopColor={colors.danger} stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke={colors.border} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: colors.textMuted }} axisLine={false} tickLine={false} minTickGap={20} />
                <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: colors.textMuted }} axisLine={false} tickLine={false} width={56} />
                <RTooltip formatter={(v, n) => [formatCurrency(v), n]} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="inValue" name="Received" stroke={colors.success} strokeWidth={2} fill="url(#gIn)" animationDuration={1200} />
                <Area type="monotone" dataKey="outValue" name="Issued" stroke={colors.danger} strokeWidth={2} fill="url(#gOut)" animationDuration={1200} />
              </AreaChart>
            </ResponsiveContainer>
          </Box>
        </ChartCard>
      </Grid>
      <Grid item xs={12} lg={4}>
        <ChartCard title="Where stock goes" subtitle="Units issued, by reason">
          {reasons.length ? (
            <Box sx={{ height: 290 }}>
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={reasons} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2} stroke="none" animationDuration={1000}>
                    {reasons.map((r, i) => <Cell key={r.name} fill={CAT_COLORS[i % CAT_COLORS.length]} />)}
                  </Pie>
                  <RTooltip formatter={(v) => `${v} units`} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 11.5 }} />
                </PieChart>
              </ResponsiveContainer>
            </Box>
          ) : <EmptyState title="No stock issued" description="Nothing left the store in this period." />}
        </ChartCard>
      </Grid>
      <Grid item xs={12} lg={7}>
        <ChartCard title="Stock value by category" subtitle={`${formatCurrency(s.stockValue)} across ${s.parts} parts`}
          action={<CsvButton name="value-by-category" rows={a.categories} />}>
          {cats.length ? (
            <Box sx={{ height: 280 }}>
              <ResponsiveContainer>
                <Treemap data={cats} dataKey="size" nameKey="name" content={<TreeCell />} animationDuration={900} />
              </ResponsiveContainer>
            </Box>
          ) : <EmptyState title="No stock value" description="Add unit prices to parts to see valuation." />}
        </ChartCard>
      </Grid>
      <Grid item xs={12} lg={5}>
        <ChartCard title="Category table" subtitle="Parts, units and value">
          <Box sx={{ maxHeight: 280, overflowY: 'auto' }}>
            {a.categories.map((c, i) => {
              const pct = Number(s.stockValue) ? (Number(c.value) / Number(s.stockValue)) * 100 : 0;
              return (
                <Box key={c.category} sx={{ py: 0.75, animation: `${rise} .4s ease both`, animationDelay: `${i * 0.04}s` }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                      <Box sx={{ width: 9, height: 9, borderRadius: 0.5, bgcolor: CAT_COLORS[i % CAT_COLORS.length] }} />
                      <b>{c.category}</b><span style={{ color: colors.textMuted }}>{c.parts} parts · {c.units} units</span>
                    </Box>
                    <span style={{ fontWeight: 600 }}>{formatCurrency(c.value)}</span>
                  </Box>
                  <LinearProgress variant="determinate" value={pct} sx={{ mt: 0.5, height: 5, borderRadius: 3, bgcolor: colors.border,
                    '& .MuiLinearProgress-bar': { bgcolor: CAT_COLORS[i % CAT_COLORS.length], borderRadius: 3 } }} />
                </Box>
              );
            })}
          </Box>
        </ChartCard>
      </Grid>
      {a.topConsumed.length > 0 && (
        <Grid item xs={12}>
          <ChartCard title="Most consumed parts" subtitle="By value issued in the period">
            <Box sx={{ height: 260 }}>
              <ResponsiveContainer>
                <BarChart data={a.topConsumed.map((t) => ({ name: t.componentName.length > 18 ? `${t.componentName.slice(0, 17)}…` : t.componentName, value: Number(t.basis), used: t.used }))}>
                  <defs><linearGradient id="gTop" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#5B8FD6" /><stop offset="100%" stopColor={colors.primary} /></linearGradient></defs>
                  <CartesianGrid vertical={false} stroke={colors.border} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: colors.textSecondary }} axisLine={false} tickLine={false} interval={0} />
                  <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: colors.textMuted }} axisLine={false} tickLine={false} width={56} />
                  <RTooltip formatter={(v, n, p) => [`${formatCurrency(v)} · ${p.payload.used} units`, 'Consumed']} cursor={{ fill: colors.primarySoft }} />
                  <Bar dataKey="value" fill="url(#gTop)" radius={[6, 6, 0, 0]} animationDuration={1000} />
                </BarChart>
              </ResponsiveContainer>
            </Box>
          </ChartCard>
        </Grid>
      )}
    </Grid>
  );
};

const AbcView = ({ a }) => {
  const [cls, setCls] = useState('');
  const abc = a.abc;
  const pareto = abc.items.slice(0, 40).map((i, n) => ({ n: n + 1, name: i.componentName, value: Number(i.basis), cum: i.cumulativeShare, cls: i.cls }));
  const rows = abc.items.filter((i) => !cls || i.cls === cls);
  if (!abc.items.length) return <EmptyState icon={Layers} title="Nothing to classify" description="Add unit prices to parts, or issue stock, to see the ABC split." />;
  return (
    <Grid container spacing={2}>
      {abc.basis === 'STOCK_VALUE' && (
        <Grid item xs={12}><Alert severity="info">Too few parts were issued in this period to rank by consumption, so parts are ranked by the value held in stock.</Alert></Grid>
      )}
      {abc.classes.map((c, i) => (
        <Grid item xs={12} md={4} key={c.cls}>
          <Card onClick={() => setCls(cls === c.cls ? '' : c.cls)} sx={{
            p: 2.25, cursor: 'pointer', position: 'relative', overflow: 'hidden', animation: `${rise} .5s ease both`, animationDelay: `${i * 0.08}s`,
            border: `2px solid ${cls === c.cls ? ABC_COLORS[c.cls] : 'transparent'}`, transition: 'transform .2s', '&:hover': { transform: 'translateY(-3px)' },
          }}>
            <Box sx={{ position: 'absolute', right: -10, top: -24, fontSize: 110, fontWeight: 800, color: ABC_COLORS[c.cls], opacity: 0.08 }}>{c.cls}</Box>
            <Typography sx={{ fontWeight: 700, color: ABC_COLORS[c.cls] }}>Class {c.cls}</Typography>
            <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, mb: 1 }}>
              {c.cls === 'A' ? 'Few parts, most of the value — count often, never run out' : c.cls === 'B' ? 'Middle ground — review monthly' : 'Many cheap parts — keep simple, order in bulk'}
            </Typography>
            <Box sx={{ display: 'flex', gap: 3 }}>
              <Box><Typography sx={{ fontSize: '1.5rem', fontWeight: 700 }}><AnimatedNumber value={c.parts} /></Typography><Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>parts ({c.partShare}%)</Typography></Box>
              <Box><Typography sx={{ fontSize: '1.5rem', fontWeight: 700 }}><AnimatedNumber value={c.valueShare} format={(n) => `${Math.round(n)}%`} /></Typography><Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>of value · {compact(c.basis)}</Typography></Box>
            </Box>
            <LinearProgress variant="determinate" value={c.valueShare} sx={{ mt: 1.25, height: 6, borderRadius: 3, bgcolor: colors.border, '& .MuiLinearProgress-bar': { bgcolor: ABC_COLORS[c.cls] } }} />
          </Card>
        </Grid>
      ))}
      <Grid item xs={12}>
        <ChartCard title="Pareto curve" subtitle={`Top ${pareto.length} parts — bars are ${abc.basis === 'CONSUMPTION' ? 'consumption' : 'stock'} value, the line is the running share`}>
          <Box sx={{ height: 300 }}>
            <ResponsiveContainer>
              <ComposedChart data={pareto} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} stroke={colors.border} />
                <XAxis dataKey="n" tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="v" tickFormatter={compact} tick={{ fontSize: 11, fill: colors.textMuted }} axisLine={false} tickLine={false} width={56} />
                <YAxis yAxisId="c" orientation="right" domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: colors.textMuted }} axisLine={false} tickLine={false} />
                <RTooltip labelFormatter={(n) => pareto[n - 1]?.name} formatter={(v, k) => (k === 'Running share' ? `${v}%` : formatCurrency(v))} />
                <Bar yAxisId="v" dataKey="value" name="Value" radius={[4, 4, 0, 0]} animationDuration={1000}>
                  {pareto.map((p) => <Cell key={p.n} fill={ABC_COLORS[p.cls]} />)}
                </Bar>
                <Line yAxisId="c" type="monotone" dataKey="cum" name="Running share" stroke={colors.textPrimary} strokeWidth={2} dot={false} animationDuration={1400} />
              </ComposedChart>
            </ResponsiveContainer>
          </Box>
        </ChartCard>
      </Grid>
      <Grid item xs={12}>
        <Card>
          <Box sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography sx={{ fontWeight: 650 }}>{cls ? `Class ${cls} parts` : 'All classified parts'} · {rows.length}</Typography>
            <CsvButton name={`abc-${cls || 'all'}`} rows={rows.map((r) => ({ class: r.cls, part: r.componentName, code: r.itemCode, category: r.category, onHand: r.onHand, used: r.used, unitPrice: r.unitPrice, value: r.basis, sharePct: r.share, cumulativePct: r.cumulativeShare }))} />
          </Box>
          <Box sx={{ maxHeight: 460, overflowY: 'auto' }}>
            <Table size="small" stickyHeader>
              <TableHead><TableRow>
                <TableCell>Class</TableCell><TableCell>Part</TableCell><TableCell>Category</TableCell><TableCell align="right">On hand</TableCell>
                <TableCell align="right">Used</TableCell><TableCell align="right">Value</TableCell><TableCell align="right">Share</TableCell><TableCell sx={{ minWidth: 120 }}>Cumulative</TableCell>
              </TableRow></TableHead>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.componentId} hover>
                    <TableCell><Box sx={{ width: 24, height: 24, borderRadius: 1, display: 'grid', placeItems: 'center', bgcolor: ABC_COLORS[r.cls], color: '#fff', fontWeight: 700, fontSize: 12 }}>{r.cls}</Box></TableCell>
                    <TableCell><Typography sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{r.componentName}</Typography><Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>{r.itemCode}</Typography></TableCell>
                    <TableCell>{r.category}</TableCell>
                    <TableCell align="right">{r.onHand}</TableCell>
                    <TableCell align="right">{r.used || '—'}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600 }}>{formatCurrency(r.basis)}</TableCell>
                    <TableCell align="right">{r.share}%</TableCell>
                    <TableCell><LinearProgress variant="determinate" value={r.cumulativeShare} sx={{ height: 5, borderRadius: 3, bgcolor: colors.border, '& .MuiLinearProgress-bar': { bgcolor: ABC_COLORS[r.cls] } }} /><Typography sx={{ fontSize: '0.625rem', color: colors.textMuted }}>{r.cumulativeShare}%</Typography></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
        </Card>
      </Grid>
    </Grid>
  );
};

const DeadStock = ({ a }) => {
  const navigate = useNavigate();
  const s = a.summary;
  if (!a.deadStock.length) return <EmptyState icon={Skull} title="No dead stock" description={`Every part in stock was used in the last ${a.days} days.`} />;
  const max = Math.max(...a.deadStock.map((d) => Number(d.value)), 1);
  return (
    <Card>
      <Box sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
        <Box>
          <Typography sx={{ fontWeight: 650 }}>{s.deadParts} parts with no use in {a.days} days · {formatCurrency(s.deadValue)} tied up</Typography>
          <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>Consider returning, selling, or using these before buying more. Top 25 by value.</Typography>
        </Box>
        <CsvButton name="dead-stock" rows={a.deadStock.map((d) => ({ part: d.componentName, code: d.itemCode, category: d.category, onHand: d.onHand, value: d.value, lastUsed: d.lastOut || 'never' }))} />
      </Box>
      <Table size="small">
        <TableHead><TableRow><TableCell>Part</TableCell><TableCell>Category</TableCell><TableCell align="right">On hand</TableCell><TableCell>Last used</TableCell><TableCell sx={{ minWidth: 220 }}>Value tied up</TableCell></TableRow></TableHead>
        <TableBody>
          {a.deadStock.map((d, i) => (
            <TableRow key={d.componentId} hover sx={{ cursor: 'pointer', animation: `${rise} .35s ease both`, animationDelay: `${Math.min(i, 15) * 0.03}s` }}
              onClick={() => navigate(`/components?component=${d.componentId}`)}>
              <TableCell><Typography sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{d.componentName}</Typography><Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>{d.itemCode}</Typography></TableCell>
              <TableCell>{d.category}</TableCell>
              <TableCell align="right">{d.onHand}</TableCell>
              <TableCell sx={{ color: d.lastOut ? undefined : colors.textMuted }}>{d.lastOut ? new Date(d.lastOut).toLocaleDateString('en-IN') : 'Never'}</TableCell>
              <TableCell>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Box sx={{ flex: 1, height: 8, borderRadius: 4, bgcolor: colors.border, overflow: 'hidden' }}>
                    <Box sx={{ height: '100%', width: `${(Number(d.value) / max) * 100}%`, background: `linear-gradient(90deg, ${colors.warning}, ${colors.danger})`, borderRadius: 4 }} />
                  </Box>
                  <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, minWidth: 80, textAlign: 'right' }}>{formatCurrency(d.value)}</Typography>
                </Box>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
};

const Spend = ({ a }) => {
  const months = a.monthlySpend.map((m) => ({ ...m, value: Number(m.value) }));
  const suppliers = a.supplierSpend.map((m) => ({ ...m, value: Number(m.value) }));
  return (
    <Grid container spacing={2}>
      <Grid item xs={12} lg={7}>
        <ChartCard title="Monthly purchase spend" subtitle="Last 12 months of recorded purchases" action={<CsvButton name="monthly-spend" rows={a.monthlySpend} />}>
          <Box sx={{ height: 300 }}>
            <ResponsiveContainer>
              <ComposedChart data={months} margin={{ left: 0, right: 8, top: 8 }}>
                <defs><linearGradient id="gSpend" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6B5CA5" /><stop offset="100%" stopColor="#A99BDB" /></linearGradient></defs>
                <CartesianGrid vertical={false} stroke={colors.border} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: colors.textMuted }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: colors.textMuted }} axisLine={false} tickLine={false} width={56} />
                <RTooltip formatter={(v, n, p) => [`${formatCurrency(v)} · ${p.payload.count} purchases`, 'Spend']} cursor={{ fill: '#F6F3FB' }} />
                <Bar dataKey="value" fill="url(#gSpend)" radius={[6, 6, 0, 0]} animationDuration={1000} />
                <Line type="monotone" dataKey="value" stroke={colors.accent} strokeWidth={2} dot={{ r: 3 }} animationDuration={1400} />
              </ComposedChart>
            </ResponsiveContainer>
          </Box>
        </ChartCard>
      </Grid>
      <Grid item xs={12} lg={5}>
        <ChartCard title="Top suppliers" subtitle={`Spend in the last ${a.days} days`} action={<CsvButton name="supplier-spend" rows={a.supplierSpend} />}>
          {suppliers.length ? suppliers.map((s, i) => {
            const pct = (s.value / suppliers[0].value) * 100;
            return (
              <Box key={s.name} sx={{ py: 0.9, animation: `${rise} .4s ease both`, animationDelay: `${i * 0.06}s` }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', mb: 0.5 }}>
                  <span><b>{i + 1}.</b> {s.name} <span style={{ color: colors.textMuted }}>· {s.count} purchase{s.count === 1 ? '' : 's'}</span></span>
                  <b>{formatCurrency(s.value)}</b>
                </Box>
                <Box sx={{ height: 8, borderRadius: 4, bgcolor: colors.border, overflow: 'hidden' }}>
                  <Box sx={{ height: '100%', width: `${pct}%`, borderRadius: 4, background: `linear-gradient(90deg, ${CAT_COLORS[i % CAT_COLORS.length]}, ${CAT_COLORS[(i + 7) % CAT_COLORS.length]})`, transition: 'width .9s ease' }} />
                </Box>
              </Box>
            );
          }) : <EmptyState title="No purchases" description="No purchases were recorded in this period." />}
        </ChartCard>
      </Grid>
    </Grid>
  );
};

const ReportsPage = () => {
  const navigate = useNavigate();
  const [days, setDays] = useState(90);
  const [tab, setTab] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    getAnalytics(days)
      .then((d) => { if (live) { setData(d); setError(''); } })
      .catch(() => { if (live) setError('Could not load the analytics'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [days]);

  const s = data?.summary;
  const kpis = useMemo(() => [
    { title: 'Stock value', icon: Wallet, tone: 'primary', value: <AnimatedNumber value={s?.stockValue} format={formatCurrency} />, caption: s ? `${s.units.toLocaleString('en-IN')} units · ${s.parts} parts` : '' },
    { title: 'Consumed', icon: PackageMinus, tone: 'danger', value: <AnimatedNumber value={s?.outValue} format={formatCurrency} />, caption: s ? `${s.outUnits.toLocaleString('en-IN')} units issued` : '' },
    { title: 'Turnover', icon: RefreshCcw, tone: 'success', value: <AnimatedNumber value={s?.turnover} format={(n) => `${n.toFixed(2)}×`} />, caption: s?.daysOfCover != null ? `${Math.round(s.daysOfCover)} days of cover` : 'per year, at this rate' },
    { title: 'Dead stock', icon: Hourglass, tone: 'warning', value: <AnimatedNumber value={s?.deadValue} format={formatCurrency} />, caption: s ? `${s.deadParts} parts unused in ${days} days` : '' },
  ], [s, days]);

  return (
    <Box>
      <PageHeader
        title="Reports & Analytics"
        subtitle="Valuation, flow, ABC classes, dead stock and spend — for any period"
        icon={BarChart3}
        breadcrumbs={[{ label: 'Home', href: '/dashboard' }, { label: 'Reports' }]}
        actions={(
          <ToggleButtonGroup size="small" exclusive value={days} onChange={(_, v) => v && setDays(v)}>
            {[30, 90, 180, 365].map((d) => <ToggleButton key={d} value={d}>{d === 365 ? '1 year' : `${d} days`}</ToggleButton>)}
          </ToggleButtonGroup>
        )}
      />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Grid container spacing={2} sx={{ mb: 2 }}>
        {kpis.map((k) => <Grid item xs={6} md={3} key={k.title}><MetricCard glow loading={!s} {...k} /></Grid>)}
      </Grid>
      <Card sx={{ mb: 2 }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" sx={{ px: 1 }}>
          <Tab label="Overview" icon={<BarChart3 size={15} />} iconPosition="start" />
          <Tab label="ABC analysis" icon={<Layers size={15} />} iconPosition="start" />
          <Tab label={`Dead stock${s ? ` (${s.deadParts})` : ''}`} icon={<Hourglass size={15} />} iconPosition="start" />
          <Tab label="Spend" icon={<ShoppingCart size={15} />} iconPosition="start" />
        </Tabs>
        {loading && <LinearProgress sx={{ height: 2 }} />}
      </Card>
      {data && (
        <Box key={`${tab}-${days}`} sx={{ animation: `${rise} .35s ease both` }}>
          {tab === 0 && <Overview a={data} />}
          {tab === 1 && <AbcView a={data} />}
          {tab === 2 && <DeadStock a={data} />}
          {tab === 3 && <Spend a={data} />}
        </Box>
      )}

      <Typography sx={{ fontWeight: 650, mt: 3, mb: 1.5 }}>More reports</Typography>
      <Grid container spacing={1.5}>
        {legacyReports.map((r) => {
          const Icon = r.icon;
          return (
            <Grid item xs={12} sm={6} lg={3} key={r.title}>
              <Tooltip title={r.description}>
                <Card onClick={() => navigate(r.to)} sx={{
                  p: 1.75, display: 'flex', alignItems: 'center', gap: 1.5, cursor: 'pointer', height: '100%',
                  transition: 'transform .2s, box-shadow .2s', '&:hover': { transform: 'translateY(-2px)', boxShadow: '0 8px 20px rgba(16,24,40,.08)' },
                }}>
                  <Box sx={{ width: 38, height: 38, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: `${fade(r.color, 0.09)}`, color: r.color, flexShrink: 0 }}><Icon size={18} /></Box>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography sx={{ fontSize: '0.875rem', fontWeight: 600 }}>{r.title}</Typography>
                    <Typography noWrap sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{r.description}</Typography>
                  </Box>
                  <ArrowRight size={15} color={colors.textMuted} />
                </Card>
              </Tooltip>
            </Grid>
          );
        })}
      </Grid>
    </Box>
  );
};

export default ReportsPage;
