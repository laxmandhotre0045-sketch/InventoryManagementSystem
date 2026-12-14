import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert, Box, Button, Card, Chip, Drawer, IconButton, InputAdornment, MenuItem, Skeleton, Table, TableBody, TableCell, TableHead,
  TableRow, TableSortLabel, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import { keyframes } from '@mui/system';
import { Scale, Coins, RefreshCw, Hourglass, PackageOpen, Search, Download, X, ExternalLink, Layers } from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip as RTooltip, CartesianGrid, PieChart, Pie, Cell, Legend,
} from 'recharts';
import axiosClient from '../api/axiosClient';
import { PageHeader, AnimatedNumber } from '../components/ui';
import { formatCurrency } from '../utils/currency';
import { formatShortDateTime } from '../utils/dates';
import { colors, fade } from '../theme/tokens';

const rise = keyframes`from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; }`;
const data = (r) => r.data?.data;
const getValuation = (method, days) => axiosClient.get('/valuation', { params: { method, days } }).then(data);
const getItemValuation = (id) => axiosClient.get(`/valuation/item/${id}`).then(data);

const METHODS = {
  FIFO: { label: 'FIFO', long: 'First in, first out', color: '#3466B5', hint: 'Stock is valued at the most recent purchase costs; the oldest units are issued first.' },
  AVERAGE: { label: 'Weighted average', long: 'Weighted average cost', color: '#7E6CC4', hint: 'Every unit carries the running average cost of all units received.' },
  LATEST: { label: 'Latest price', long: 'Current unit price', color: '#3C8C6A', hint: 'Quantity × today’s unit price on the item. Quick, but not a cost method.' },
};
const AGE_COLORS = ['#3C8C6A', '#7DAF5A', '#C9A23A', '#D9822B', '#C1524A'];
const CAT_COLORS = ['#3466B5', '#7E6CC4', '#3C9C9C', '#D9822B', '#B45FA8', '#3C8C6A', '#C1524A', '#B8A13A', '#7B8494'];
const money = (v) => formatCurrency(Number(v || 0));
const short = (v) => {
  const n = Number(v || 0);
  if (Math.abs(n) >= 1e7) return `${(n / 1e7).toFixed(1)}Cr`;
  if (Math.abs(n) >= 1e5) return `${(n / 1e5).toFixed(1)}L`;
  if (Math.abs(n) >= 1e3) return `${(n / 1e3).toFixed(0)}k`;
  return String(Math.round(n));
};
const REASONS = {
  PURCHASE: 'Purchase', OPENING: 'Opening', MANUAL_IN: 'Stock in', MANUAL_OUT: 'Stock out', RESERVATION: 'Reservation delivered',
  KIT_BUILD: 'Kit build', KIT_BREAK: 'Kit breakdown', PROJECT_ISSUE: 'Issued to project', USED: 'Used', SCRAP: 'Scrapped',
};

const Kpi = ({ icon: Icon, label, value, hint, color, delay }) => (
  <Card sx={{ p: 2, flex: '1 1 200px', animation: `${rise} .45s ease both`, animationDelay: `${delay}s`,
    background: `linear-gradient(135deg, ${fade(color, 0.1)}, transparent 70%)` }}>
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: colors.textSecondary }}>{label}</Typography>
      <Box sx={{ width: 34, height: 34, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: fade(color, 0.14), color }}><Icon size={17} /></Box>
    </Box>
    <Typography sx={{ fontSize: '1.6rem', fontWeight: 800, mt: 0.5, color }}>{value}</Typography>
    <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{hint}</Typography>
  </Card>
);

const Panel = ({ title, sub, children, delay, sx }) => (
  <Card sx={{ p: 2.25, animation: `${rise} .45s ease both`, animationDelay: `${delay}s`, minWidth: 0, ...sx }}>
    <Typography sx={{ fontWeight: 750 }}>{title}</Typography>
    {sub && <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, mb: 1 }}>{sub}</Typography>}
    {children}
  </Card>
);

const ItemDrawer = ({ id, onClose }) => {
  const navigate = useNavigate();
  const [d, setD] = useState(null);
  useEffect(() => { if (id) { setD(null); getItemValuation(id).then(setD).catch(() => setD(false)); } }, [id]);
  const maxLayer = d?.layers?.length ? Math.max(...d.layers.map((l) => Number(l.value))) : 1;
  return (
    <Drawer anchor="right" open={!!id} onClose={onClose} PaperProps={{ sx: { width: { xs: '100%', sm: 520 } } }}>
      <Box sx={{ p: 2.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
          <Layers size={20} color={colors.primary} />
          <Typography sx={{ fontWeight: 750, flex: 1 }} noWrap>{d ? d.name : 'Cost layers'}</Typography>
          {d && <Tooltip title="Open item"><IconButton size="small" onClick={() => navigate(`/components/${d.id}`)}><ExternalLink size={16} /></IconButton></Tooltip>}
          <IconButton size="small" onClick={onClose}><X size={18} /></IconButton>
        </Box>
        {d === false && <Alert severity="error">Could not load this item.</Alert>}
        {!d && d !== false && <Skeleton variant="rounded" height={300} />}
        {d && (
          <>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 1, mb: 2 }}>
              {Object.entries(METHODS).map(([k, m]) => (
                <Box key={k} sx={{ p: 1.25, borderRadius: 2, bgcolor: fade(m.color, 0.08) }}>
                  <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted }}>{m.label}</Typography>
                  <Typography sx={{ fontWeight: 800, color: m.color }}>{money(d[k === 'FIFO' ? 'fifo' : k === 'AVERAGE' ? 'average' : 'latest'])}</Typography>
                </Box>
              ))}
            </Box>
            <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary, mb: 2 }}>
              {d.quantity} {d.unit} on hand · average cost {money(d.avgCost)}
            </Typography>
            <Typography sx={{ fontWeight: 700, mb: 1 }}>FIFO layers <span style={{ fontWeight: 500, color: colors.textMuted }}>— oldest is issued first</span></Typography>
            {d.layers.length === 0 && <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>No stock.</Typography>}
            {d.layers.map((l, i) => (
              <Box key={i} sx={{ mb: 1 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem' }}>
                  <span><b>{l.quantity}</b> × {money(l.cost)} <span style={{ color: colors.textMuted }}>· {l.ageDays} days old</span></span>
                  <b>{money(l.value)}</b>
                </Box>
                <Box sx={{ height: 6, borderRadius: 3, bgcolor: fade(colors.primary, 0.1), overflow: 'hidden', mt: 0.5 }}>
                  <Box sx={{ height: '100%', width: `${(Number(l.value) / maxLayer) * 100}%`, bgcolor: AGE_COLORS[Math.min(Math.floor(l.ageDays / 90), 4)], borderRadius: 3 }} />
                </Box>
              </Box>
            ))}
            <Typography sx={{ fontWeight: 700, mt: 3, mb: 1 }}>Cost history</Typography>
            {d.history.map((h, i) => (
              <Box key={i} sx={{ display: 'grid', gridTemplateColumns: '54px minmax(0,1fr) auto', gap: 1, py: 0.75, borderTop: `1px solid ${colors.border}`, fontSize: '0.78rem' }}>
                <b style={{ color: h.quantity > 0 ? colors.success : colors.danger }}>{h.quantity > 0 ? '+' : ''}{h.quantity}</b>
                <Box sx={{ minWidth: 0 }}>
                  <div>{REASONS[h.reason] || h.reason?.replace(/_/g, ' ').toLowerCase()}{h.unitCost != null && ` at ${money(h.unitCost)}`}
                    {h.fifoCost != null && <span style={{ color: colors.textMuted }}> · cost {money(h.fifoCost)} FIFO / {money(h.avgCostOut)} avg</span>}</div>
                  <div style={{ color: colors.textMuted }}>{formatShortDateTime(h.at)}</div>
                </Box>
                <Box sx={{ textAlign: 'right' }}>
                  <div>{h.balance} left</div>
                  <div style={{ color: colors.textMuted }}>avg {money(h.avgAfter)}</div>
                </Box>
              </Box>
            ))}
          </>
        )}
      </Box>
    </Drawer>
  );
};

/** Stock valuation (F19). */
const ValuationPage = () => {
  const [method, setMethod] = useState(() => localStorage.getItem('sv-valuation-method') || 'FIFO');
  const [days, setDays] = useState(90);
  const [d, setD] = useState(null);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState({ by: 'value', dir: 'desc' });
  const [open, setOpen] = useState(null);

  useEffect(() => {
    localStorage.setItem('sv-valuation-method', method);
    getValuation(method, days).then(setD).catch(() => setD(false));
  }, [method, days]);

  const rows = useMemo(() => {
    if (!d) return [];
    const t = q.trim().toLowerCase();
    const list = t ? d.items.filter((r) => [r.name, r.itemCode, r.category].some((v) => v && v.toLowerCase().includes(t))) : d.items;
    const k = sort.by;
    return [...list].sort((a, b) => {
      const x = typeof a[k] === 'string' ? a[k].localeCompare(b[k]) : Number(a[k] || 0) - Number(b[k] || 0);
      return sort.dir === 'asc' ? x : -x;
    });
  }, [d, q, sort]);

  if (d === false) return <Alert severity="error">Could not work out the stock value.</Alert>;
  const m = METHODS[method];
  const total = d ? Number(d.totals[method]) : 0;
  const cogs = d ? Number(method === 'AVERAGE' ? d.period.cogsAverage : d.period.cogsFifo) : 0;
  const maxMethod = d ? Math.max(...Object.keys(METHODS).map((k) => Number(d.totals[k])), 1) : 1;
  const trend = d ? d.trend.map((t) => ({ ...t, label: new Date(`${t.month}-01T00:00:00`).toLocaleDateString(undefined, { month: 'short', year: '2-digit' }) })) : [];
  const head = (key, label, align) => (
    <TableCell align={align} sortDirection={sort.by === key ? sort.dir : false}>
      <TableSortLabel active={sort.by === key} direction={sort.by === key ? sort.dir : 'desc'}
        onClick={() => setSort((s) => ({ by: key, dir: s.by === key && s.dir === 'desc' ? 'asc' : 'desc' }))}>{label}</TableSortLabel>
    </TableCell>
  );
  const exportCsv = () => {
    const cols = ['itemCode', 'name', 'category', 'quantity', 'unit', 'avgCost', 'lastCost', 'fifo', 'average', 'latest'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `stock-valuation-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  return (
    <Box>
      <PageHeader title="Stock valuation" subtitle="What your stock is worth — FIFO, weighted average or latest price — and how fast it turns."
        icon={Scale} breadcrumbs={[{ label: 'Reports' }, { label: 'Stock valuation' }]}
        actions={<>
          <TextField select size="small" value={days} onChange={(e) => setDays(Number(e.target.value))} sx={{ width: 150 }}>
            {[30, 90, 180, 365].map((n) => <MenuItem key={n} value={n}>Last {n} days</MenuItem>)}
          </TextField>
          <ToggleButtonGroup size="small" exclusive value={method} onChange={(_, v) => v && setMethod(v)}>
            {Object.entries(METHODS).map(([k, x]) => <ToggleButton key={k} value={k} sx={{ textTransform: 'none', px: 1.5 }}>{x.label}</ToggleButton>)}
          </ToggleButtonGroup>
        </>} />

      {!d ? <Skeleton variant="rounded" height={460} /> : (
        <>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 2 }}>
            <Kpi icon={Scale} label={`Stock value · ${m.label}`} color={m.color} delay={0}
              value={<AnimatedNumber value={total} format={money} />} hint={`${d.totals.units.toLocaleString()} units in ${d.totals.items} items`} />
            <Kpi icon={Coins} label={`Cost of goods issued · ${days} d`} color="#D9822B" delay={0.05}
              value={<AnimatedNumber value={cogs} format={money} />} hint={`${d.period.unitsIssued.toLocaleString()} units issued${method === 'LATEST' ? ' (at FIFO cost)' : ''}`} />
            <Kpi icon={RefreshCw} label="Stock turnover" color="#3C9C9C" delay={0.1}
              value={`${d.period.turnover}×`} hint={d.period.daysOfStock != null ? `a year · about ${Number(d.period.daysOfStock).toLocaleString()} days of stock` : 'a year · nothing issued yet'} />
            <Kpi icon={PackageOpen} label={`Received · ${days} d`} color="#3C8C6A" delay={0.15}
              value={<AnimatedNumber value={Number(d.period.receivedValue)} format={money} />} hint="Value of stock that came in" />
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1fr) minmax(0,1.5fr)' }, gap: 2, mb: 2 }}>
            <Panel title="Three ways to value the same stock" sub={m.hint} delay={0.1}>
              {Object.entries(METHODS).map(([k, x]) => {
                const v = Number(d.totals[k]);
                const diff = v - total;
                return (
                  <Box key={k} onClick={() => setMethod(k)} sx={{ mt: 1.75, cursor: 'pointer', opacity: k === method ? 1 : 0.75, '&:hover': { opacity: 1 } }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', mb: 0.5 }}>
                      <Typography sx={{ fontSize: '0.8125rem', fontWeight: k === method ? 800 : 600 }}>{x.long}</Typography>
                      <Typography sx={{ fontSize: '0.875rem', fontWeight: 800, color: x.color }}>
                        {money(v)}{k !== method && Math.abs(diff) >= 0.01 && <span style={{ fontSize: '0.72rem', fontWeight: 600, color: colors.textMuted }}> ({diff > 0 ? '+' : ''}{short(diff)})</span>}
                      </Typography>
                    </Box>
                    <Box sx={{ height: 12, borderRadius: 6, bgcolor: fade(x.color, 0.1), overflow: 'hidden' }}>
                      <Box sx={{ height: '100%', width: `${(v / maxMethod) * 100}%`, bgcolor: x.color, borderRadius: 6, transition: 'width .8s ease',
                        boxShadow: k === method ? `0 0 12px ${fade(x.color, 0.5)}` : 'none' }} />
                    </Box>
                  </Box>
                );
              })}
              <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted, mt: 2 }}>
                {d.openingItems > 0 && `${d.openingItems} items had stock from before the ledger started — counted at their current price. `}
                Transfers between locations don’t change value.
              </Typography>
            </Panel>
            <Panel title="Stock value, last 12 months" sub="FIFO and weighted average at the end of each month" delay={0.15}>
              <Box sx={{ height: 230 }}>
                <ResponsiveContainer>
                  <AreaChart data={trend} margin={{ left: -4, right: 8, top: 8 }}>
                    <defs>
                      <linearGradient id="vf" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3466B5" stopOpacity={0.35} /><stop offset="100%" stopColor="#3466B5" stopOpacity={0} /></linearGradient>
                      <linearGradient id="va" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#7E6CC4" stopOpacity={0.25} /><stop offset="100%" stopColor="#7E6CC4" stopOpacity={0} /></linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke={colors.border} strokeDasharray="3 3" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} width={52} tickFormatter={short} />
                    <RTooltip formatter={(v, n) => [money(v), n]} />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                    <Area type="monotone" dataKey="fifo" name="FIFO" stroke="#3466B5" strokeWidth={2.5} fill="url(#vf)" animationDuration={1200} />
                    <Area type="monotone" dataKey="average" name="Weighted average" stroke="#7E6CC4" strokeWidth={2} strokeDasharray="5 4" fill="url(#va)" animationDuration={1400} />
                  </AreaChart>
                </ResponsiveContainer>
              </Box>
            </Panel>
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1.3fr) minmax(0,1fr)' }, gap: 2, mb: 2 }}>
            <Panel title="How old is the stock?" sub="FIFO layers by age — older stock ties up cash and may expire" delay={0.2}>
              <Box sx={{ height: 210 }}>
                <ResponsiveContainer>
                  <BarChart data={d.aging} margin={{ left: -4, right: 8, top: 8 }}>
                    <CartesianGrid vertical={false} stroke={colors.border} strokeDasharray="3 3" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} width={52} tickFormatter={short} />
                    <RTooltip cursor={{ fill: fade(colors.primary, 0.06) }} formatter={(v, n, p) => [`${money(v)} · ${p.payload.units} units`, 'Value']} />
                    <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={56} animationDuration={1100}>
                      {d.aging.map((a, i) => <Cell key={a.label} fill={AGE_COLORS[i]} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            </Panel>
            <Panel title="Value by category" sub={m.long} delay={0.25}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, height: 210 }}>
                <Box sx={{ width: 170, height: 170, flexShrink: 0, position: 'relative' }}>
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie data={d.categories.slice(0, 8)} dataKey="value" nameKey="name" innerRadius={52} outerRadius={80} paddingAngle={2} animationDuration={1100}>
                        {d.categories.slice(0, 8).map((c, i) => <Cell key={c.name} fill={CAT_COLORS[i % CAT_COLORS.length]} />)}
                      </Pie>
                      <RTooltip formatter={(v, n) => [money(v), n]} />
                    </PieChart>
                  </ResponsiveContainer>
                  <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none', textAlign: 'center' }}>
                    <Box><Typography sx={{ fontWeight: 800, fontSize: '0.95rem' }}>{short(total)}</Typography><Typography sx={{ fontSize: '0.65rem', color: colors.textMuted }}>total</Typography></Box>
                  </Box>
                </Box>
                <Box sx={{ flex: 1, minWidth: 0, maxHeight: 200, overflowY: 'auto' }}>
                  {d.categories.slice(0, 8).map((c, i) => (
                    <Box key={c.name} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.4, fontSize: '0.78rem' }}>
                      <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: CAT_COLORS[i % CAT_COLORS.length], flexShrink: 0 }} />
                      <Typography noWrap sx={{ flex: 1, fontSize: '0.78rem' }}>{c.name}</Typography>
                      <b>{total ? Math.round((Number(c.value) / total) * 100) : 0}%</b>
                    </Box>
                  ))}
                </Box>
              </Box>
            </Panel>
          </Box>

          <Card sx={{ animation: `${rise} .45s ease both`, animationDelay: '.3s', overflow: 'hidden' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, p: 2, flexWrap: 'wrap' }}>
              <Typography sx={{ fontWeight: 750 }}>Items</Typography>
              <Chip size="small" label={`${rows.length}`} />
              <Box sx={{ flex: 1 }} />
              <TextField size="small" placeholder="Search items" value={q} onChange={(e) => setQ(e.target.value)} sx={{ width: 260 }}
                InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> }} />
              <Button size="small" variant="outlined" startIcon={<Download size={15} />} onClick={exportCsv}>Export CSV</Button>
            </Box>
            <Box sx={{ overflowX: 'auto' }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    {head('name', 'Item')}
                    {head('quantity', 'Qty', 'right')}
                    {head('avgCost', 'Avg cost', 'right')}
                    {head('lastCost', 'Last cost', 'right')}
                    {head('fifo', 'FIFO', 'right')}
                    {head('average', 'Average', 'right')}
                    {head('latest', 'Latest', 'right')}
                    {head('oldestDays', 'Oldest', 'right')}
                    <TableCell sx={{ width: 120 }}>Share</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.slice(0, 200).map((r) => (
                    <TableRow key={r.id} hover onClick={() => setOpen(r.id)} sx={{ cursor: 'pointer' }}>
                      <TableCell>
                        <Typography sx={{ fontSize: '0.8125rem', fontWeight: 650 }}>{r.name}</Typography>
                        <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted }}>{r.itemCode}{r.category ? ` · ${r.category}` : ''}</Typography>
                      </TableCell>
                      <TableCell align="right">{r.quantity.toLocaleString()} <span style={{ color: colors.textMuted, fontSize: '0.72rem' }}>{r.unit}</span></TableCell>
                      <TableCell align="right">{money(r.avgCost)}</TableCell>
                      <TableCell align="right" sx={{ color: Number(r.lastCost) > Number(r.avgCost) ? colors.danger : Number(r.lastCost) < Number(r.avgCost) ? colors.success : 'inherit' }}>{money(r.lastCost)}</TableCell>
                      {['fifo', 'average', 'latest'].map((k) => (
                        <TableCell key={k} align="right" sx={{ fontWeight: (method === 'FIFO' && k === 'fifo') || (method === 'AVERAGE' && k === 'average') || (method === 'LATEST' && k === 'latest') ? 800 : 400 }}>{money(r[k])}</TableCell>
                      ))}
                      <TableCell align="right" sx={{ color: r.oldestDays > 180 ? colors.danger : r.oldestDays > 90 ? colors.warning : colors.textSecondary }}>
                        {r.oldestDays != null ? <><Hourglass size={11} style={{ verticalAlign: -1 }} /> {r.oldestDays} d</> : '—'}
                      </TableCell>
                      <TableCell>
                        <Box sx={{ height: 6, borderRadius: 3, bgcolor: fade(m.color, 0.1), overflow: 'hidden' }}>
                          <Box sx={{ height: '100%', width: `${total ? Math.max((Number(r.value) / total) * 100 * 4, 2) : 0}%`, maxWidth: '100%', bgcolor: m.color, borderRadius: 3 }} />
                        </Box>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
            {rows.length > 200 && <Typography sx={{ p: 2, fontSize: '0.75rem', color: colors.textMuted }}>Showing the top 200 — export for all {rows.length}.</Typography>}
          </Card>
        </>
      )}
      <ItemDrawer id={open} onClose={() => setOpen(null)} />
    </Box>
  );
};

export default ValuationPage;
