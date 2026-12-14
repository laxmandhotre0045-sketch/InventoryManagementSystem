import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Box, Grid, Card, Typography, Button, Chip, Alert, Skeleton, Tabs, Tab, Tooltip, IconButton, LinearProgress, Snackbar,
} from '@mui/material';
import { keyframes } from '@mui/system';
import {
  ResponsiveContainer, ComposedChart, Area, Bar, XAxis, YAxis, Tooltip as RTooltip, ReferenceLine, PieChart, Pie, Cell,
  LineChart, Line,
} from 'recharts';
import {
  ArrowLeft, CircuitBoard, Pencil, Printer, Box as BoxIcon, MapPin, TrendingDown, TrendingUp, Timer, Wallet, Truck,
  ClipboardCheck, Barcode, ArrowDownLeft, ArrowUpRight, FolderOpen, ShieldAlert, Undo2, Flame, PackageCheck, History,
  ListChecks, ShoppingCart, Layers3, BookmarkCheck, Blocks,
} from 'lucide-react';
import LotsPanel from '../components/lots/LotsPanel';
import ReserveDialog from '../components/reservations/ReserveDialog';
import { getItemReservations } from '../api/reservationApi';
import { getItemKit } from '../api/kitApi';
import { useCompanyPrefs } from '../context/CompanyPrefsContext';
import { getComponentById } from '../api/componentApi';
import CustomFieldValue from '../components/customFields/CustomFieldValue';
import useCustomFields from '../hooks/useCustomFields';
import { fieldType } from '../utils/customFields';
import { getPartLocations } from '../api/warehouseApi';
import { getMovements } from '../api/ledgerApi';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import { StatusBadge, AnimatedNumber } from '../components/ui';
import ProgressRing from '../components/ui/ProgressRing';
import SpecificationsEditor from '../components/common/SpecificationsEditor';
import { printPartLabels } from '../utils/printPartLabels';
import { locateIn3dPath } from '../utils/location';
import { formatCurrency } from '../utils/currency';
import { colors, fade } from '../theme/tokens';
import { formatShortDateTime, formatDate, formatShortDate } from '../utils/dates';

const rise = keyframes`from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; }`;
const glow = keyframes`0%, 100% { opacity: .55; } 50% { opacity: 1; }`;

const getInsights = (id) => axiosClient.get(`/components/${id}/insights`).then((r) => r.data);
const day = (d) => formatShortDate(d, '—');
const dayYear = (d) => formatDate(d);
const when = (d) => formatShortDateTime(d);
const ago = (d) => {
  if (!d) return 'never';
  const n = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 60 ? `${n} days ago` : `${Math.round(n / 30)} months ago`;
};

const USAGE_COLORS = ['#3D74C4', '#7E6CC4', '#D9822B', '#3C9C9C', '#C1524A', '#B8A13A', '#7B8494'];
const LOCATION_COLORS = ['#3466B5', '#3C8C6A', '#C08536', '#6B5CA5', '#2E8FA3', '#C1524A'];

/** Icon and colour for one ledger movement. */
const moveMeta = (m) => {
  const r = m.reason || '';
  if (r.startsWith('TRANSFER')) return { icon: MapPin, color: '#7E6CC4' };
  if (r === 'RESERVATION') return { icon: BookmarkCheck, color: '#3D74C4' };
  if (r === 'SCRAP') return { icon: Flame, color: '#C1524A' };
  if (r.startsWith('RETURN')) return { icon: Undo2, color: '#C98A2E' };
  if (r === 'ADJUST_COUNT') return { icon: ClipboardCheck, color: '#C98A2E' };
  if (r.startsWith('PURCHASE') || r === 'OPENING') return { icon: ShoppingCart, color: '#3C8C6A' };
  return m.direction === 'IN' ? { icon: ArrowDownLeft, color: '#3C8C6A' } : { icon: ArrowUpRight, color: '#3D74C4' };
};

/** Stock health: where on-hand sits between empty, the reorder point and the max. */
const health = (qty, min, max) => {
  if (qty <= 0) return { label: 'Out of stock', color: colors.danger, pct: 0 };
  if (min && qty <= min) return { label: 'Low stock', color: colors.warning, pct: Math.max(8, (qty / (max || min * 3)) * 100) };
  const top = max || Math.max(min * 3, qty * 1.25, 1);
  return { label: max && qty > max ? 'Over max' : 'Healthy', color: max && qty > max ? '#7E6CC4' : colors.success, pct: Math.min(100, (qty / top) * 100) };
};

const Kpi = ({ icon: Icon, label, value, sub, color, delay = 0 }) => (
  <Card sx={{ p: 2, height: '100%', position: 'relative', overflow: 'hidden', animation: `${rise} .45s ease both`, animationDelay: `${delay}s` }}>
    <Box sx={{ position: 'absolute', inset: 0, background: `linear-gradient(135deg, ${fade(color, 0.12)}, transparent 65%)`, pointerEvents: 'none' }} />
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1, position: 'relative' }}>
      <Box sx={{ width: 28, height: 28, borderRadius: 1.5, display: 'grid', placeItems: 'center', bgcolor: fade(color, 0.16), color }}><Icon size={15} /></Box>
      <Typography sx={{ fontSize: '0.75rem', fontWeight: 650, color: colors.textSecondary }}>{label}</Typography>
    </Box>
    <Typography sx={{ fontSize: '1.375rem', fontWeight: 750, position: 'relative', fontVariantNumeric: 'tabular-nums' }}>{value}</Typography>
    {sub && <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, position: 'relative' }}>{sub}</Typography>}
  </Card>
);

const Section = ({ title, icon: Icon, action, children, sx }) => (
  <Card sx={{ p: 2.25, ...sx }}>
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
      {Icon && <Icon size={17} color={colors.primary} />}
      <Typography sx={{ fontWeight: 700, flex: 1 }}>{title}</Typography>
      {action}
    </Box>
    {children}
  </Card>
);

const ItemPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const canEdit = can(P.COMPONENTS_EDIT);
  const canLedger = can(P.STOCK_ADJUST);
  const [item, setItem] = useState(null);
  const { fields: customFields } = useCustomFields('ITEM');
  const [ins, setIns] = useState(null);
  const [locations, setLocations] = useState([]);
  const [moves, setMoves] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState(0);
  const [snack, setSnack] = useState(null);
  const { moduleOn } = useCompanyPrefs();
  const reserveOn = moduleOn('RESERVATIONS');
  const [avail, setAvail] = useState(null);
  const [reserving, setReserving] = useState(false);
  const kitsOn = moduleOn('KITS');
  const [kitInfo, setKitInfo] = useState(null);
  const notify = useCallback((message, severity = 'success') => setSnack({ message, severity }), []);

  const load = useCallback(() => {
    setError('');
    getComponentById(id).then((r) => setItem(r?.data || r)).catch((e) => setError(e?.response?.status === 404 ? 'This item does not exist.' : 'Could not load the item'));
    getInsights(id).then(setIns).catch(() => setIns(null));
    getPartLocations(id).then((l) => setLocations(l || [])).catch(() => setLocations([]));
    if (canLedger) getMovements({ componentId: id, page: 0, size: 40 }).then((r) => setMoves(r.items || [])).catch(() => setMoves([]));
    else setMoves([]);
    if (reserveOn) getItemReservations(id).then(setAvail).catch(() => setAvail(null));
    if (kitsOn) getItemKit(id).then(setKitInfo).catch(() => setKitInfo(null));
  }, [id, canLedger, reserveOn, kitsOn]);
  useEffect(() => { load(); }, [load]);

  const chart = useMemo(() => (ins?.daily || []).map((d) => ({ ...d, label: day(d.date), out: -d.out })), [ins]);
  const priceTrend = useMemo(() => [...(ins?.purchases || [])].reverse().filter((p) => p.unitPrice != null)
    .map((p) => ({ label: day(p.date), price: Number(p.unitPrice) })), [ins]);

  if (error) return <Alert severity="error" action={<Button onClick={() => navigate('/components')}>Back</Button>}>{error}</Alert>;
  if (!item) {
    return (
      <Box>
        <Skeleton variant="rounded" height={170} sx={{ mb: 2 }} />
        <Grid container spacing={2}>{[0, 1, 2, 3].map((i) => <Grid item xs={6} md={3} key={i}><Skeleton variant="rounded" height={100} /></Grid>)}</Grid>
      </Box>
    );
  }

  const qty = item.quantity || 0;
  const max = ins?.maxQuantity || 0;
  const h = health(qty, item.minimumQuantity || 0, max);
  const path = [item.category, item.type, item.value].filter(Boolean).join(' › ');
  const place = [item.rackNo && `Rack ${item.rackNo}`, item.shelfNo && `Shelf ${item.shelfNo}`, item.binNo && `Bin ${item.binNo}`].filter(Boolean).join(' · ');
  const totalLoc = locations.reduce((a, l) => a + Math.max(l.quantity, 0), 0);
  const cover = ins?.daysOfCover;
  const coverColor = cover == null ? colors.textMuted : cover < 14 ? colors.danger : cover < 45 ? colors.warning : colors.success;
  const lead = ins?.leadTimeDays;

  return (
    <Box>
      {/* ---- hero ---- */}
      <Card sx={{ p: 0, mb: 2, overflow: 'hidden', position: 'relative', animation: `${rise} .4s ease both` }}>
        <Box sx={{ position: 'absolute', inset: 0, background: `radial-gradient(circle at 92% 10%, ${fade(h.color, 0.22)}, transparent 42%), linear-gradient(120deg, ${fade(colors.primary, 0.1)}, transparent 60%)`, pointerEvents: 'none' }} />
        <Box sx={{ p: 2.5, display: 'flex', gap: 2.5, flexWrap: 'wrap', alignItems: 'center', position: 'relative' }}>
          <IconButton onClick={() => navigate(-1)} sx={{ alignSelf: 'flex-start', border: `1px solid ${colors.border}` }}><ArrowLeft size={18} /></IconButton>
          <Box sx={{ width: 64, height: 64, borderRadius: 3, display: 'grid', placeItems: 'center', bgcolor: fade(colors.primary, 0.14), color: colors.primary, flexShrink: 0 }}>
            <CircuitBoard size={30} />
          </Box>
          <Box sx={{ flex: 1, minWidth: 260 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700, color: colors.primary }}>{item.itemCode}</Typography>
              <StatusBadge status={item.status} />
              {item.barcode && <Chip size="small" icon={<Barcode size={13} />} label={item.barcode} variant="outlined" />}
              {kitInfo?.kit && (
                <Chip size="small" icon={<Blocks size={13} />} onClick={() => navigate('/kits')} label={`Kit of ${kitInfo.kit.lines.length} parts · ${kitInfo.kit.buildable} can be built`}
                  sx={{ bgcolor: fade('#2E8FA3', 0.12), color: '#2E8FA3', fontWeight: 600, '& svg': { color: 'inherit' } }} />
              )}
              {kitInfo?.usedIn?.length > 0 && (
                <Chip size="small" icon={<Blocks size={13} />} onClick={() => navigate('/kits')} label={`Part of ${kitInfo.usedIn.map((k) => k.name).join(', ')}`}
                  sx={{ maxWidth: 320, bgcolor: fade('#2E8FA3', 0.08), color: '#2E8FA3', '& svg': { color: 'inherit' } }} />
              )}
            </Box>
            <Typography sx={{ fontSize: '1.625rem', fontWeight: 750, letterSpacing: '-0.01em', lineHeight: 1.2, mt: 0.25 }}>{item.componentName}</Typography>
            <Typography sx={{ fontSize: '0.875rem', color: colors.textSecondary, mt: 0.25 }}>
              {path || 'No category'}{place ? ` · ${place}` : ''}{item.unit ? ` · per ${item.unit}` : ''}
            </Typography>
            <Box sx={{ display: 'flex', gap: 1, mt: 1.5, flexWrap: 'wrap' }}>
              {canEdit && <Button size="small" variant="contained" startIcon={<Pencil size={14} />} onClick={() => navigate(`/components?edit=${item.id}`)}>Edit</Button>}
              <Button size="small" variant="outlined" startIcon={<Printer size={14} />} onClick={() => printPartLabels([item])}>Print label</Button>
              <Button size="small" variant="outlined" startIcon={<BoxIcon size={14} />} onClick={() => navigate(locateIn3dPath(item.id))}>Show in 3D room</Button>
              {canLedger && reserveOn && <Button size="small" variant="outlined" startIcon={<BookmarkCheck size={14} />} onClick={() => setReserving(true)}>Reserve</Button>}
              {canLedger && <Button size="small" variant="text" startIcon={<History size={14} />} onClick={() => navigate(`/stock-ledger?componentId=${item.id}`)}>Full history</Button>}
            </Box>
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <Box sx={{ position: 'relative' }}>
              <Box sx={{ position: 'absolute', inset: -6, borderRadius: '50%', boxShadow: `0 0 28px ${fade(h.color, 0.45)}`, animation: `${glow} 2.8s ease-in-out infinite` }} />
              <ProgressRing value={h.pct} size={118} stroke={10} color={h.color} label={<AnimatedNumber value={qty} />} />
            </Box>
            <Box>
              <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>On hand{item.unit ? ` (${item.unit})` : ''}</Typography>
              <Typography sx={{ fontWeight: 750, color: h.color }}>{h.label}</Typography>
              <Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary, mt: 0.5 }}>Reorder at {item.minimumQuantity ?? 0}{max ? ` · max ${max}` : ''}</Typography>
              {avail && (avail.held > 0 || avail.forProjects > 0) ? (
                <Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary }}>
                  {avail.forProjects > 0 && `${avail.forProjects} for projects · `}
                  {avail.held > 0 && <span style={{ color: '#3D74C4', cursor: 'pointer' }} onClick={() => navigate('/reservations')}>{avail.held} reserved · </span>}
                  <b style={{ color: colors.success }}>{avail.free} free</b>
                </Typography>
              ) : item.reservedForProjects > 0 && (
                <Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary }}>{item.reservedForProjects} for projects · {Math.max(qty - item.reservedForProjects, 0)} free</Typography>
              )}
            </Box>
          </Box>
        </Box>
      </Card>

      {/* ---- KPIs ---- */}
      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={6} md={3}>
          <Kpi icon={Wallet} label="Stock value" color="#3C8C6A" delay={0.05}
            value={ins?.stockValue != null ? <AnimatedNumber value={Number(ins.stockValue)} format={formatCurrency} /> : '—'}
            sub={item.unitPrice != null ? `${formatCurrency(item.unitPrice)} each` : 'No price set'} />
        </Grid>
        <Grid item xs={6} md={3}>
          <Kpi icon={TrendingDown} label="Used in 90 days" color="#3D74C4" delay={0.1}
            value={ins ? <AnimatedNumber value={ins.used90} /> : '—'} sub={ins ? `${ins.usedPerDay} a day on average` : ''} />
        </Grid>
        <Grid item xs={6} md={3}>
          <Kpi icon={Timer} label="Lasts about" color={coverColor} delay={0.15}
            value={cover == null ? 'No recent use' : `${cover} days`}
            sub={cover == null ? 'Not used in 90 days' : `Runs out around ${dayYear(ins.runsOutOn)}${lead && cover < lead ? ` · lead time ${lead} d!` : ''}`} />
        </Grid>
        <Grid item xs={6} md={3}>
          <Kpi icon={Truck} label="On order" color="#7E6CC4" delay={0.2}
            value={ins ? <AnimatedNumber value={ins.onOrder} /> : '—'}
            sub={ins?.preferredSupplier ? `Usually from ${ins.preferredSupplier}` : `${ins?.openOrders?.length || 0} open purchase orders`} />
        </Grid>
      </Grid>

      <Grid container spacing={2} sx={{ mb: 2 }}>
        {/* ---- stock chart ---- */}
        <Grid item xs={12} md={8}>
          <Section title="Stock over the last 90 days" icon={TrendingUp}
            action={<Box sx={{ display: 'flex', gap: 1.5, fontSize: '0.75rem', color: colors.textSecondary }}>
              <span style={{ color: colors.primary }}>━ Balance</span><span style={{ color: colors.success }}>▮ In</span><span style={{ color: colors.danger }}>▮ Out</span>
            </Box>}>
            <Box sx={{ height: 260 }}>
              {ins ? (
                <ResponsiveContainer>
                  <ComposedChart data={chart} margin={{ left: -12, right: 8, top: 8 }} stackOffset="sign">
                    <defs>
                      <linearGradient id="balFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={colors.primary} stopOpacity={0.35} />
                        <stop offset="100%" stopColor={colors.primary} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} interval={13} />
                    <YAxis tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} allowDecimals={false} />
                    <RTooltip formatter={(v, n) => [Math.abs(v), { balance: 'Balance', in: 'In', out: 'Out' }[n] || n]} />
                    {item.minimumQuantity > 0 && <ReferenceLine y={item.minimumQuantity} stroke={colors.warning} strokeDasharray="5 4" label={{ value: 'Reorder point', fontSize: 10, fill: colors.warning, position: 'insideTopRight' }} />}
                    <Bar dataKey="in" stackId="m" fill={fade(colors.success, 0.75)} radius={[3, 3, 0, 0]} animationDuration={900} />
                    <Bar dataKey="out" stackId="m" fill={fade(colors.danger, 0.7)} radius={[3, 3, 0, 0]} animationDuration={900} />
                    <Area type="stepAfter" dataKey="balance" stroke={colors.primary} strokeWidth={2.2} fill="url(#balFill)" animationDuration={1400} />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : <Skeleton variant="rounded" height={250} />}
            </Box>
          </Section>
        </Grid>

        {/* ---- locations ---- */}
        <Grid item xs={12} md={4}>
          <Section title="Where it is" icon={MapPin} sx={{ height: '100%' }}>
            {locations.length === 0 && <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>No stock at any location.</Typography>}
            {totalLoc > 0 && (
              <Box sx={{ display: 'flex', height: 12, borderRadius: 6, overflow: 'hidden', mb: 2 }}>
                {locations.filter((l) => l.quantity > 0).map((l, i) => (
                  <Tooltip key={l.warehouseId} title={`${l.name}: ${l.quantity}`}>
                    <Box sx={{ width: `${(100 * l.quantity) / totalLoc}%`, bgcolor: LOCATION_COLORS[i % LOCATION_COLORS.length], transition: 'width .8s ease' }} />
                  </Tooltip>
                ))}
              </Box>
            )}
            {locations.map((l, i) => (
              <Box key={l.warehouseId} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, py: 0.9, borderTop: i ? `1px solid ${colors.border}` : 'none' }}>
                <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: l.quantity > 0 ? LOCATION_COLORS[locations.filter((x) => x.quantity > 0).indexOf(l) % LOCATION_COLORS.length] : colors.border }} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography noWrap sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{l.name}{l.isDefault ? ' · main' : ''}</Typography>
                  {l.isDefault && place && <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>{place}</Typography>}
                </Box>
                <Typography sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{l.quantity}</Typography>
              </Box>
            ))}
            <Box sx={{ mt: 1.5, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
              {[
                ['Last received', ago(ins?.lastIn)],
                ['Last issued', ago(ins?.lastOut)],
                ['Last counted', ago(ins?.lastCounted)],
                ['Faults / returns', ins ? `${ins.faults} / ${ins.returnedUnits}` : '—'],
              ].map(([k, v]) => (
                <Box key={k} sx={{ p: 1, borderRadius: 1.5, bgcolor: colors.canvas, border: `1px solid ${colors.border}` }}>
                  <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>{k}</Typography>
                  <Typography sx={{ fontSize: '0.8125rem', fontWeight: 650, color: k === 'Last counted' && (!ins?.lastCounted) ? colors.warning : colors.textPrimary }}>{v}</Typography>
                </Box>
              ))}
            </Box>
          </Section>
        </Grid>
      </Grid>

      {/* ---- tabs ---- */}
      <Card sx={{ p: 0 }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ px: 2, borderBottom: `1px solid ${colors.border}` }}>
          <Tab icon={<History size={15} />} iconPosition="start" label="Movements" />
          <Tab icon={<ShoppingCart size={15} />} iconPosition="start" label={`Purchases${ins?.purchases?.length ? ` · ${ins.purchases.length}` : ''}`} />
          <Tab icon={<FolderOpen size={15} />} iconPosition="start" label={`Projects & usage${item.projects?.length ? ` · ${item.projects.length}` : ''}`} />
          <Tab icon={<ListChecks size={15} />} iconPosition="start" label="Details & specs" />
          {(item.tracking && item.tracking !== 'NONE') || item.trackExpiry
            ? <Tab icon={<Layers3 size={15} />} iconPosition="start" label={item.tracking === 'SERIAL' ? 'Serial numbers' : 'Batches & expiry'} />
            : null}
        </Tabs>
        <Box sx={{ p: 2.5 }}>
          {tab === 0 && (
            <Box>
              {!canLedger && <Alert severity="info">Stock movements need the Stock: Adjust permission.</Alert>}
              {canLedger && !moves && <LinearProgress />}
              {canLedger && moves?.length === 0 && <Typography sx={{ color: colors.textMuted }}>No stock movements yet.</Typography>}
              <Box sx={{ position: 'relative', pl: 3 }}>
                {moves?.length > 0 && <Box sx={{ position: 'absolute', left: 13, top: 6, bottom: 6, width: 2, bgcolor: colors.border }} />}
                {moves?.map((m, i) => {
                  const mm = moveMeta(m);
                  const isIn = m.direction === 'IN';
                  return (
                    <Box key={m.id} sx={{ display: 'flex', gap: 1.5, alignItems: 'flex-start', py: 1, position: 'relative', animation: `${rise} .35s ease both`, animationDelay: `${Math.min(i, 15) * 0.03}s` }}>
                      <Box sx={{ position: 'absolute', left: -24, top: 10, width: 24, height: 24, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: colors.paper, border: `2px solid ${mm.color}`, color: mm.color }}>
                        <mm.icon size={12} />
                      </Box>
                      <Box sx={{ flex: 1, minWidth: 0, pl: 1 }}>
                        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, flexWrap: 'wrap' }}>
                          <Typography sx={{ fontWeight: 700, color: isIn ? colors.success : colors.danger, fontVariantNumeric: 'tabular-nums' }}>{isIn ? '+' : '−'}{m.quantity}</Typography>
                          <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{m.reasonLabel}</Typography>
                          {m.warehouseName && <Chip size="small" label={m.warehouseName} sx={{ height: 18, fontSize: '0.6875rem' }} />}
                        </Box>
                        <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{m.remarks || ''}</Typography>
                      </Box>
                      <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
                        <Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary }}>{when(m.at)}</Typography>
                        <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>{m.by} · balance {m.balanceAfter}</Typography>
                      </Box>
                    </Box>
                  );
                })}
              </Box>
            </Box>
          )}

          {tab === 1 && (
            <Grid container spacing={2.5}>
              <Grid item xs={12} md={4}>
                <Box sx={{ display: 'grid', gap: 1.25 }}>
                  {[
                    ['Last price', ins?.lastPrice != null ? formatCurrency(ins.lastPrice) : '—', ins?.priceChangePct != null ? `${ins.priceChangePct > 0 ? '▲' : ins.priceChangePct < 0 ? '▼' : ''} ${Math.abs(ins.priceChangePct)}% vs previous` : null,
                      ins?.priceChangePct > 0 ? colors.danger : colors.success],
                    ['Average paid', ins?.averagePrice != null ? formatCurrency(ins.averagePrice) : '—', 'Weighted by quantity', null],
                  ].map(([k, v, s, c]) => (
                    <Box key={k} sx={{ p: 1.5, borderRadius: 2, border: `1px solid ${colors.border}` }}>
                      <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{k}</Typography>
                      <Typography sx={{ fontSize: '1.25rem', fontWeight: 750 }}>{v}</Typography>
                      {s && <Typography sx={{ fontSize: '0.75rem', color: c || colors.textMuted, fontWeight: 600 }}>{s}</Typography>}
                    </Box>
                  ))}
                  {priceTrend.length > 1 && (
                    <Box sx={{ height: 90 }}>
                      <ResponsiveContainer>
                        <LineChart data={priceTrend}>
                          <RTooltip formatter={(v) => [formatCurrency(v), 'Price']} />
                          <Line dataKey="price" stroke={colors.primary} strokeWidth={2} dot={{ r: 3 }} animationDuration={1000} />
                        </LineChart>
                      </ResponsiveContainer>
                    </Box>
                  )}
                </Box>
              </Grid>
              <Grid item xs={12} md={8}>
                {ins?.openOrders?.length > 0 && (
                  <Box sx={{ mb: 2 }}>
                    <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700, mb: 1 }}>Open purchase orders</Typography>
                    {ins.openOrders.map((o) => (
                      <Box key={o.id} onClick={() => navigate('/purchase-orders')} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, p: 1.25, mb: 0.75, borderRadius: 2, border: `1px solid ${fade('#7E6CC4', 0.4)}`, bgcolor: fade('#7E6CC4', 0.06), cursor: 'pointer' }}>
                        <PackageCheck size={16} color="#7E6CC4" />
                        <Typography sx={{ fontWeight: 700, fontSize: '0.8125rem' }}>{o.poNumber}</Typography>
                        <Typography sx={{ fontSize: '0.8125rem', flex: 1 }}>{o.supplierName || 'No supplier'} · {o.status.toLowerCase()}</Typography>
                        <Typography sx={{ fontSize: '0.8125rem', fontWeight: 650 }}>{o.received}/{o.ordered}</Typography>
                        <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{o.expectedDate ? `due ${day(o.expectedDate)}` : ''}</Typography>
                      </Box>
                    ))}
                  </Box>
                )}
                <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700, mb: 1 }}>Bought before</Typography>
                {!ins?.purchases?.length && <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>No purchases recorded for this item.</Typography>}
                {ins?.purchases?.map((p, i) => (
                  <Box key={`${p.purchaseId}-${i}`} sx={{ display: 'grid', gridTemplateColumns: '90px 1fr 1.2fr 70px 90px', gap: 1, py: 1, borderTop: i ? `1px solid ${colors.border}` : 'none', fontSize: '0.8125rem', alignItems: 'center' }}>
                    <span style={{ color: colors.textSecondary }}>{dayYear(p.date)}</span>
                    <span style={{ fontWeight: 600 }}>{p.invoiceNumber}</span>
                    <span>{p.supplierName || '—'}</span>
                    <span style={{ textAlign: 'right' }}>× {p.quantity}</span>
                    <span style={{ textAlign: 'right', fontWeight: 650 }}>{p.unitPrice != null ? formatCurrency(p.unitPrice) : '—'}</span>
                  </Box>
                ))}
              </Grid>
            </Grid>
          )}

          {tab === 2 && (
            <Grid container spacing={2.5}>
              <Grid item xs={12} md={5}>
                <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700, mb: 1 }}>What it was used for (90 days)</Typography>
                {ins?.usage?.length ? (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <Box sx={{ width: 150, height: 150 }}>
                      <ResponsiveContainer>
                        <PieChart>
                          <Pie data={ins.usage} dataKey="units" nameKey="label" innerRadius={42} outerRadius={68} paddingAngle={3} stroke="none" animationDuration={1000}>
                            {ins.usage.map((u, i) => <Cell key={u.reason} fill={USAGE_COLORS[i % USAGE_COLORS.length]} />)}
                          </Pie>
                          <RTooltip />
                        </PieChart>
                      </ResponsiveContainer>
                    </Box>
                    <Box sx={{ display: 'grid', gap: 0.75 }}>
                      {ins.usage.map((u, i) => (
                        <Box key={u.reason} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontSize: '0.8125rem' }}>
                          <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: USAGE_COLORS[i % USAGE_COLORS.length] }} />
                          {u.label} <b>{u.units}</b>
                        </Box>
                      ))}
                    </Box>
                  </Box>
                ) : <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>Not used in the last 90 days.</Typography>}
                {ins && (ins.faults > 0 || ins.returnedUnits > 0 || ins.scrappedUnits > 0) && (
                  <Box sx={{ display: 'flex', gap: 1, mt: 2, flexWrap: 'wrap' }}>
                    {ins.faults > 0 && <Chip size="small" icon={<ShieldAlert size={13} />} label={`${ins.faults} fault report${ins.faults === 1 ? '' : 's'}`} onClick={() => navigate('/faults')} />}
                    {ins.returnedUnits > 0 && <Chip size="small" icon={<Undo2 size={13} />} label={`${ins.returnedUnits} returned to supplier`} onClick={() => navigate('/returns')} />}
                    {ins.scrappedUnits > 0 && <Chip size="small" icon={<Flame size={13} />} label={`${ins.scrappedUnits} scrapped`} onClick={() => navigate('/returns')} />}
                  </Box>
                )}
              </Grid>
              <Grid item xs={12} md={7}>
                <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700, mb: 1 }}>In project folders</Typography>
                {!item.projects?.length && <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>Not set aside for any project.</Typography>}
                {item.projects?.map((p) => {
                  const used = Math.max((p.allocated || 0) - (p.remaining || 0), 0);
                  const pct = p.allocated ? (used / p.allocated) * 100 : 0;
                  return (
                    <Box key={p.projectId} onClick={() => navigate(`/projects/${p.projectId}`)} sx={{ p: 1.25, mb: 1, borderRadius: 2, border: `1px solid ${colors.border}`, cursor: 'pointer', '&:hover': { bgcolor: colors.rowHover } }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                        <Typography sx={{ fontWeight: 650, fontSize: '0.8125rem', color: colors.primary }}>{p.projectName}</Typography>
                        <Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary }}>{used} used of {p.allocated} · {p.remaining} left</Typography>
                      </Box>
                      <LinearProgress variant="determinate" value={pct} sx={{ height: 6, borderRadius: 3, bgcolor: colors.border, '& .MuiLinearProgress-bar': { bgcolor: colors.accent || colors.primary } }} />
                    </Box>
                  );
                })}
              </Grid>
            </Grid>
          )}

          {tab === 4 && <LotsPanel componentId={Number(id)} unit={item.unit} canAdjust={canLedger} onChanged={load} notify={notify} />}
          <Snackbar open={!!snack} autoHideDuration={3500} onClose={() => setSnack(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
            {snack ? <Alert severity={snack.severity} variant="filled" onClose={() => setSnack(null)}>{snack.message}</Alert> : <span />}
          </Snackbar>
          <ReserveDialog open={reserving} item={item}
            onClose={() => setReserving(false)}
            onSaved={(r) => { setReserving(false); notify(`Reserved ${r.quantity} ${r.unit} for ${r.reservedFor} (${r.refNo})`); load(); }} />
          {tab === 3 && (
            <Grid container spacing={2.5}>
              <Grid item xs={12} md={5}>
                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                  {[
                    ['Category', item.category], ['Type', item.type], ['Value', item.value], ['Unit', item.unit],
                    ['Unit price', item.unitPrice != null ? formatCurrency(item.unitPrice) : null], ['Barcode', item.barcode],
                    ['Reorder point', item.minimumQuantity], ['Max stock', ins?.maxQuantity], ['Reorder qty', ins?.reorderQty],
                    ['Lead time', ins?.leadTimeDays != null ? `${ins.leadTimeDays} days` : null], ['Preferred supplier', ins?.preferredSupplier],
                    ['Added', dayYear(item.createdAt)],
                  ].map(([k, v]) => (
                    <Box key={k} sx={{ p: 1.1, borderRadius: 1.5, bgcolor: colors.canvas, border: `1px solid ${colors.border}` }}>
                      <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>{k}</Typography>
                      <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, wordBreak: 'break-word' }}>{v ?? '—'}</Typography>
                    </Box>
                  ))}
                </Box>
                {item.description && <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary, mt: 1.5, whiteSpace: 'pre-wrap' }}>{item.description}</Typography>}
                {customFields.length > 0 && (
                  <>
                    <Typography sx={{ fontSize: '0.75rem', fontWeight: 800, letterSpacing: '.05em', color: colors.textMuted, mt: 2.25, mb: 1 }}>YOUR FIELDS</Typography>
                    <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                      {customFields.map((f) => {
                        const t = fieldType(f.type);
                        return (
                          <Box key={f.key} sx={{ p: 1.1, borderRadius: 1.5, bgcolor: colors.canvas, border: `1px solid ${colors.border}`, borderLeft: `3px solid ${t.color}`,
                            gridColumn: f.type === 'LONG_TEXT' ? '1 / -1' : undefined }}>
                            <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                              <t.icon size={11} color={t.color} />{f.label}
                            </Typography>
                            <Typography component="div" sx={{ fontSize: '0.8125rem', fontWeight: 600, wordBreak: 'break-word' }}>
                              <CustomFieldValue field={f} value={item.customFields?.[f.key]} />
                            </Typography>
                          </Box>
                        );
                      })}
                    </Box>
                  </>
                )}
              </Grid>
              <Grid item xs={12} md={7}>
                <SpecificationsEditor itemType="components" itemId={item.id} canEdit={canEdit} />
              </Grid>
            </Grid>
          )}
        </Box>
      </Card>
    </Box>
  );
};

export default ItemPage;
