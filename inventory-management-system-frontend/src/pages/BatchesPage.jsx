import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box, Card, Chip, InputAdornment, LinearProgress, Skeleton, Table, TableBody, TableCell, TableHead, TableRow, TextField, ToggleButton,
  ToggleButtonGroup, Typography, Alert,
} from '@mui/material';
import { keyframes } from '@mui/system';
import { CalendarClock, AlertOctagon, Hourglass, Layers3, Tag, Barcode, ShieldBan } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip as RTooltip, Cell, CartesianGrid } from 'recharts';
import { findLots, getLotsOverview } from '../api/lotApi';
import { PageHeader, AnimatedNumber } from '../components/ui';
import { expiryTone, TRACKING_LABEL } from '../utils/expiry';
import { formatCurrency } from '../utils/currency';
import { formatDate, formatShortDateTime } from '../utils/dates';
import { colors, fade } from '../theme/tokens';

const rise = keyframes`from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; }`;

const Kpi = ({ icon: Icon, label, value, hint, color, delay }) => (
  <Card sx={{ p: 2, flex: '1 1 200px', position: 'relative', overflow: 'hidden', animation: `${rise} .45s ease both`, animationDelay: `${delay}s`,
    background: `linear-gradient(135deg, ${fade(color, 0.1)}, transparent 70%)` }}>
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: colors.textSecondary }}>{label}</Typography>
      <Box sx={{ width: 34, height: 34, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: fade(color, 0.14), color }}><Icon size={17} /></Box>
    </Box>
    <Typography sx={{ fontSize: '1.75rem', fontWeight: 800, mt: 0.5, color }}>{typeof value === 'number' ? <AnimatedNumber value={value} /> : value}</Typography>
    <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{hint}</Typography>
  </Card>
);

const monthLabel = (m) => new Date(`${m}-01T00:00:00`).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });

/** Batches & expiry (F13): what expires when, and every batch / serial number in stock. */
const BatchesPage = () => {
  const navigate = useNavigate();
  const [d, setD] = useState(null);
  const [filter, setFilter] = useState('SOON');
  const [q, setQ] = useState('');
  const [found, setFound] = useState(null);

  useEffect(() => { getLotsOverview().then(setD).catch(() => setD(false)); }, []);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setFound(null); return undefined; }
    const t = setTimeout(() => findLots(term).then(setFound).catch(() => setFound([])), 300);
    return () => clearTimeout(t);
  }, [q]);

  const lots = useMemo(() => {
    if (!d) return [];
    return d.lots.filter((l) => {
      const t = expiryTone(l.daysLeft, !!l.expiryDate).state;
      if (filter === 'EXPIRED') return t === 'EXPIRED';
      if (filter === 'SOON') return t === 'EXPIRED' || t === 'SOON';
      if (filter === 'HOLD') return l.status === 'QUARANTINE';
      return true;
    });
  }, [d, filter]);

  if (d === false) return <Alert severity="error">Could not load batches.</Alert>;

  const chart = d ? d.months.map((m) => ({ ...m, label: monthLabel(m.month), value: Number(m.value) })) : [];

  return (
    <Box>
      <PageHeader title="Batches & expiry" subtitle="Batch and serial numbers, what expires when, and what to use first."
        icon={CalendarClock} breadcrumbs={[{ label: 'Manage' }, { label: 'Batches & expiry' }]} />

      {!d ? <Skeleton variant="rounded" height={420} /> : (
        <>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 2 }}>
            <Kpi icon={AlertOctagon} label="Expired, still in stock" value={d.expired.quantity} color={colors.danger} delay={0}
              hint={`${d.expired.lots} batch${d.expired.lots === 1 ? '' : 'es'} · ${formatCurrency(d.expired.value)}`} />
            <Kpi icon={Hourglass} label={`Expiring in ${d.expiringSoon.days} days`} value={d.expiringSoon.quantity} color={colors.warning} delay={0.05}
              hint={`${d.expiringSoon.lots} batch${d.expiringSoon.lots === 1 ? '' : 'es'} · ${formatCurrency(d.expiringSoon.value)}`} />
            <Kpi icon={Layers3} label="Batches in stock" value={d.activeLots} color={colors.primary} delay={0.1}
              hint={`${d.unitsInLots.toLocaleString()} units across ${d.trackedItems} tracked item${d.trackedItems === 1 ? '' : 's'}`} />
            <Kpi icon={Tag} label="Without a batch" value={d.unassigned} color={d.unassigned ? '#7E6CC4' : colors.success} delay={0.15}
              hint={d.unassigned ? 'Label them on each item’s Batches tab' : 'Everything tracked is labelled'} />
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1.6fr) minmax(0,1fr)' }, gap: 2, mb: 2 }}>
            <Card sx={{ p: 2.25, animation: `${rise} .45s ease both`, animationDelay: '.1s' }}>
              <Typography sx={{ fontWeight: 750 }}>Expiring in the next 12 months</Typography>
              <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, mb: 1 }}>Stock value by month of expiry</Typography>
              <Box sx={{ height: 230 }}>
                <ResponsiveContainer>
                  <BarChart data={chart} margin={{ left: -6, right: 4, top: 8 }}>
                    <CartesianGrid vertical={false} stroke={colors.border} strokeDasharray="3 3" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} width={56} tickFormatter={(v) => formatCurrency(v).replace(/\.00$/, '')} />
                    <RTooltip cursor={{ fill: fade(colors.primary, 0.06) }} formatter={(v, n, p) => [`${formatCurrency(v)} · ${p.payload.quantity} units in ${p.payload.lots} batch(es)`, 'Expiring']} />
                    <Bar dataKey="value" radius={[5, 5, 0, 0]} maxBarSize={34} animationDuration={1100}>
                      {chart.map((m, i) => <Cell key={m.month} fill={i === 0 ? colors.danger : i < 3 ? colors.warning : '#5B7DB1'} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            </Card>
            <Card sx={{ p: 2.25, animation: `${rise} .45s ease both`, animationDelay: '.15s' }}>
              <Typography sx={{ fontWeight: 750, mb: 1 }}>Find a serial or batch number</Typography>
              <TextField fullWidth size="small" placeholder="Type or scan a number" value={q} onChange={(e) => setQ(e.target.value)}
                inputProps={{ 'data-barcode-input': true }}
                InputProps={{ startAdornment: <InputAdornment position="start"><Barcode size={16} /></InputAdornment> }} />
              <Box sx={{ mt: 1.5, maxHeight: 190, overflowY: 'auto' }}>
                {found === null && <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>Shows the item, where the batch stands, and its history.</Typography>}
                {found?.length === 0 && <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>Nothing found.</Typography>}
                {found?.map(({ lot, moves }) => (
                  <Box key={lot.id} onClick={() => navigate(`/components/${lot.componentId}`)} sx={{ p: 1.25, mb: 1, borderRadius: 2, border: `1px solid ${colors.border}`, cursor: 'pointer',
                    '&:hover': { borderColor: colors.primary } }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                      <Typography sx={{ fontWeight: 800, fontFamily: 'ui-monospace, Consolas, monospace', fontSize: '0.8125rem' }}>{lot.lotNo}</Typography>
                      <Chip size="small" label={lot.quantity > 0 ? `${lot.quantity} in stock` : 'Used up'}
                        sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700, bgcolor: fade(lot.quantity > 0 ? colors.success : colors.textMuted, 0.12), color: lot.quantity > 0 ? colors.success : colors.textMuted }} />
                    </Box>
                    <Typography sx={{ fontSize: '0.75rem' }}>{lot.componentName} <span style={{ color: colors.textMuted }}>· {lot.itemCode}</span></Typography>
                    <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted }}>
                      {moves.slice(0, 3).map((m) => `${m.quantity > 0 ? '+' : ''}${m.quantity || ''} ${m.kind.toLowerCase()} ${formatShortDateTime(m.at)}`).join(' · ')}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Card>
          </Box>

          <Card sx={{ animation: `${rise} .45s ease both`, animationDelay: '.2s' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, p: 2, flexWrap: 'wrap' }}>
              <Typography sx={{ fontWeight: 750, flex: 1 }}>Batches in stock</Typography>
              <ToggleButtonGroup size="small" exclusive value={filter} onChange={(_, v) => v && setFilter(v)}>
                <ToggleButton value="SOON" sx={{ textTransform: 'none' }}>Use first</ToggleButton>
                <ToggleButton value="EXPIRED" sx={{ textTransform: 'none' }}>Expired</ToggleButton>
                <ToggleButton value="HOLD" sx={{ textTransform: 'none' }}>On hold</ToggleButton>
                <ToggleButton value="ALL" sx={{ textTransform: 'none' }}>All</ToggleButton>
              </ToggleButtonGroup>
            </Box>
            {lots.length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 5, color: colors.textMuted }}>
                <CalendarClock size={28} />
                <Typography sx={{ mt: 1, fontSize: '0.875rem' }}>
                  {d.trackedItems === 0
                    ? 'No items are tracked yet. Edit an item and turn on batch or serial tracking.'
                    : filter === 'ALL' ? 'No batches in stock yet.' : 'Nothing here — good news.'}
                </Typography>
              </Box>
            ) : (
              <Box sx={{ overflowX: 'auto' }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>ITEM</TableCell><TableCell>BATCH / SERIAL</TableCell><TableCell>EXPIRY</TableCell>
                      <TableCell align="right">QTY</TableCell><TableCell align="right">VALUE</TableCell><TableCell>RECEIVED</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {lots.map((l) => {
                      const t = expiryTone(l.daysLeft, !!l.expiryDate);
                      return (
                        <TableRow key={l.id} hover sx={{ cursor: 'pointer' }} onClick={() => navigate(`/components/${l.componentId}`)}>
                          <TableCell>
                            <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{l.componentName}</Typography>
                            <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>{l.itemCode} · {TRACKING_LABEL[l.tracking] || ''}</Typography>
                          </TableCell>
                          <TableCell sx={{ fontFamily: 'ui-monospace, Consolas, monospace', fontWeight: 700 }}>
                            {l.lotNo} {l.status === 'QUARANTINE' && <Chip size="small" icon={<ShieldBan size={11} />} label="On hold" sx={{ ml: 0.5, height: 18, fontSize: '0.65rem' }} />}
                          </TableCell>
                          <TableCell>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                              <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: t.color }} />
                              <Box>
                                <Typography sx={{ fontSize: '0.8125rem' }}>{l.expiryDate ? formatDate(l.expiryDate) : '—'}</Typography>
                                <Typography sx={{ fontSize: '0.6875rem', color: t.color, fontWeight: 600 }}>{t.label}</Typography>
                              </Box>
                            </Box>
                          </TableCell>
                          <TableCell align="right" sx={{ fontWeight: 700 }}>{l.quantity} <span style={{ color: colors.textMuted, fontWeight: 400 }}>{l.unit || ''}</span></TableCell>
                          <TableCell align="right">{l.value != null ? formatCurrency(l.value) : '—'}</TableCell>
                          <TableCell sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{formatDate(l.createdAt)}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </Box>
            )}
          </Card>

          {d.items.length > 0 && (
            <Card sx={{ mt: 2, p: 2.25, animation: `${rise} .45s ease both`, animationDelay: '.25s' }}>
              <Typography sx={{ fontWeight: 750, mb: 1.5 }}>Tracked items</Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)', xl: 'repeat(3, 1fr)' }, gap: 1.25 }}>
                {d.items.map((it) => {
                  const pct = it.quantity > 0 ? Math.min(100, (it.inLots / it.quantity) * 100) : 100;
                  return (
                    <Box key={it.id} onClick={() => navigate(`/components/${it.id}`)} sx={{ p: 1.5, borderRadius: 2, border: `1px solid ${colors.border}`, cursor: 'pointer', '&:hover': { borderColor: colors.primary } }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                        <Typography noWrap sx={{ fontSize: '0.8125rem', fontWeight: 650 }}>{it.name}</Typography>
                        <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, whiteSpace: 'nowrap' }}>{it.lots} batch{Number(it.lots) === 1 ? '' : 'es'}</Typography>
                      </Box>
                      <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted, mb: 0.75 }}>{TRACKING_LABEL[it.tracking]}{it.trackExpiry ? ' · expiry' : ''} · {it.inLots}/{it.quantity} labelled</Typography>
                      <LinearProgress variant="determinate" value={pct} sx={{ height: 6, borderRadius: 9, bgcolor: fade('#7E6CC4', 0.15), '& .MuiLinearProgress-bar': { bgcolor: pct >= 100 ? colors.success : '#7E6CC4', borderRadius: 9 } }} />
                    </Box>
                  );
                })}
              </Box>
            </Card>
          )}
        </>
      )}
    </Box>
  );
};

export default BatchesPage;
