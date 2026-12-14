import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert, Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, InputAdornment, LinearProgress,
  Skeleton, Snackbar, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import { keyframes } from '@mui/system';
import {
  BookmarkCheck, Boxes, CalendarClock, AlertTriangle, PackageCheck, Plus, Search, Truck, Pencil, Undo2, RotateCcw, Wallet,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip as RTooltip, CartesianGrid, Legend } from 'recharts';
import {
  fulfilReservation, getReservations, releaseReservation, reopenReservation,
} from '../api/reservationApi';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import ConfirmDialog from '../components/common/ConfirmDialog';
import ReserveDialog from '../components/reservations/ReserveDialog';
import { PageHeader, AnimatedNumber } from '../components/ui';
import { formatCurrency } from '../utils/currency';
import { formatDate, formatShortDateTime } from '../utils/dates';
import { colors, fade } from '../theme/tokens';

const rise = keyframes`from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; }`;
const errText = (e) => e?.response?.data?.message || 'Something went wrong';

const STATUS = {
  ACTIVE: { label: 'Active', color: '#3D74C4' },
  FULFILLED: { label: 'Delivered', color: '#3C8C6A' },
  RELEASED: { label: 'Released', color: '#7B8494' },
  EXPIRED: { label: 'Expired', color: '#C98A2E' },
};

const Kpi = ({ icon: Icon, label, value, hint, color, delay }) => (
  <Card sx={{ p: 2, flex: '1 1 190px', position: 'relative', overflow: 'hidden', animation: `${rise} .45s ease both`, animationDelay: `${delay}s`,
    background: `linear-gradient(135deg, ${fade(color, 0.1)}, transparent 70%)` }}>
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: colors.textSecondary }}>{label}</Typography>
      <Box sx={{ width: 34, height: 34, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: fade(color, 0.14), color }}><Icon size={17} /></Box>
    </Box>
    <Typography sx={{ fontSize: '1.75rem', fontWeight: 800, mt: 0.5, color }}>{typeof value === 'number' ? <AnimatedNumber value={value} /> : value}</Typography>
    <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{hint}</Typography>
  </Card>
);

/** "Due in 3 days" / "2 days late" for a needed-by date. */
const dueText = (r) => {
  if (!r.neededBy) return { text: 'No date', color: colors.textMuted };
  const d = r.daysToNeed;
  if (r.status !== 'ACTIVE') return { text: formatDate(r.neededBy), color: colors.textMuted };
  if (d < 0) return { text: `${-d} day${d === -1 ? '' : 's'} late`, color: colors.danger };
  if (d === 0) return { text: 'Due today', color: colors.warning };
  if (d <= 7) return { text: `Due in ${d} day${d === 1 ? '' : 's'}`, color: colors.warning };
  return { text: `Due ${formatDate(r.neededBy)}`, color: colors.textSecondary };
};

const Row = ({ r, canEdit, onOpen, onDeliver, onEdit, onRelease, onReopen, delay }) => {
  const st = STATUS[r.status] || STATUS.ACTIVE;
  const due = dueText(r);
  const pct = r.quantity ? (r.fulfilledQty / r.quantity) * 100 : 0;
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0,2.2fr) minmax(0,1.6fr) minmax(0,1.6fr) minmax(0,1fr) auto' }, gap: 2, alignItems: 'center',
      px: 2, py: 1.5, borderTop: `1px solid ${colors.border}`, borderLeft: `3px solid ${st.color}`, animation: `${rise} .4s ease both`, animationDelay: `${delay}s`,
      '&:hover': { bgcolor: fade(st.color, 0.04) } }}>
      <Box sx={{ minWidth: 0, cursor: 'pointer' }} onClick={onOpen}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography sx={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: '0.75rem', fontWeight: 800, color: st.color }}>{r.refNo}</Typography>
          <Chip size="small" label={st.label} sx={{ height: 19, fontSize: '0.66rem', fontWeight: 700, bgcolor: fade(st.color, 0.12), color: st.color }} />
          {r.atRisk && (
            <Tooltip title={`Only ${r.onHand} on hand — not enough for every hold on this item`}>
              <Chip size="small" icon={<AlertTriangle size={11} />} label="Short" sx={{ height: 19, fontSize: '0.66rem', fontWeight: 700, bgcolor: fade(colors.danger, 0.12), color: colors.danger }} />
            </Tooltip>
          )}
        </Box>
        <Typography noWrap sx={{ fontWeight: 650, fontSize: '0.875rem', mt: 0.25 }}>{r.componentName}</Typography>
        <Typography noWrap sx={{ fontSize: '0.72rem', color: colors.textMuted }}>{r.itemCode} · {r.onHand} {r.unit} on hand</Typography>
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography noWrap sx={{ fontWeight: 650, fontSize: '0.8125rem' }}>{r.reservedFor}</Typography>
        <Typography noWrap sx={{ fontSize: '0.72rem', color: colors.textMuted }}>{r.reference || 'No order no.'}{r.note ? ` · ${r.note}` : ''}</Typography>
      </Box>
      <Box>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', mb: 0.5 }}>
          <span><b>{r.fulfilledQty}</b> of {r.quantity} {r.unit} delivered</span>
          {r.status === 'ACTIVE' && <span style={{ color: colors.textMuted }}>{formatCurrency(r.value)}</span>}
        </Box>
        <LinearProgress variant="determinate" value={pct} sx={{ height: 6, borderRadius: 3, bgcolor: fade(st.color, 0.14), '& .MuiLinearProgress-bar': { bgcolor: st.color, borderRadius: 3 } }} />
      </Box>
      <Box>
        <Typography sx={{ fontSize: '0.8125rem', fontWeight: 650, color: due.color }}>{due.text}</Typography>
        <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted }}>
          {r.status === 'ACTIVE' ? (r.holdUntil ? `Held until ${formatDate(r.holdUntil)}` : 'Held until delivered')
            : r.closedAt ? `${st.label} ${formatShortDateTime(r.closedAt)}` : ''}
        </Typography>
      </Box>
      <Box sx={{ display: 'flex', gap: 0.5, justifyContent: 'flex-end' }}>
        {canEdit && r.status === 'ACTIVE' && (
          <>
            <Button size="small" variant="contained" startIcon={<Truck size={14} />} onClick={onDeliver} disabled={r.onHand <= 0}>Deliver</Button>
            <Tooltip title="Change"><IconButton size="small" onClick={onEdit}><Pencil size={15} /></IconButton></Tooltip>
            <Tooltip title="Release — let the units go"><IconButton size="small" onClick={onRelease}><Undo2 size={15} /></IconButton></Tooltip>
          </>
        )}
        {canEdit && (r.status === 'RELEASED' || r.status === 'EXPIRED') && r.remaining > 0 && (
          <Button size="small" startIcon={<RotateCcw size={14} />} onClick={onReopen}>Reopen</Button>
        )}
      </Box>
    </Box>
  );
};

const DeliverDialog = ({ r, onClose, onDone }) => {
  const [qty, setQty] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const max = r ? Math.min(r.remaining, r.onHand) : 0;
  useEffect(() => { if (r) { setQty(String(Math.min(r.remaining, r.onHand))); setError(''); } }, [r]);
  const go = async () => {
    setBusy(true); setError('');
    try { onDone(await fulfilReservation(r.id, { quantity: Number(qty) })); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={!!r} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Truck size={19} color={colors.success} /> Deliver {r?.refNo}</DialogTitle>
      <DialogContent>
        <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary, mb: 2 }}>
          Takes the units out of stock for <b>{r?.reservedFor}</b>. {r?.remaining} left to deliver, {r?.onHand} on hand.
        </Typography>
        <TextField fullWidth size="small" type="number" label={`Quantity (${r?.unit || 'units'})`} value={qty} onChange={(e) => setQty(e.target.value)}
          inputProps={{ min: 1, max }} helperText={Number(qty) < (r?.remaining || 0) ? 'Part delivery — the rest stays reserved' : 'Completes the reservation'} />
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" color="success" onClick={go} disabled={busy || !(Number(qty) > 0) || Number(qty) > max}>Deliver {qty}</Button>
      </DialogActions>
    </Dialog>
  );
};

/** Reservations (F14): stock set aside for customers, orders and jobs. */
const ReservationsPage = () => {
  const navigate = useNavigate();
  const { can } = useAuth();
  const canEdit = can(P.STOCK_ADJUST);
  const [status, setStatus] = useState('ACTIVE');
  const [d, setD] = useState(null);
  const [q, setQ] = useState('');
  const [dialog, setDialog] = useState(null); // {edit?}
  const [deliver, setDeliver] = useState(null);
  const [release, setRelease] = useState(null);
  const [toast, setToast] = useState('');

  const load = useCallback(() => getReservations(status).then(setD).catch(() => setD(false)), [status]);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    if (!d) return [];
    const t = q.trim().toLowerCase();
    if (!t) return d.reservations;
    return d.reservations.filter((r) => [r.refNo, r.componentName, r.itemCode, r.reservedFor, r.reference].some((v) => v && v.toLowerCase().includes(t)));
  }, [d, q]);

  const done = (msg) => { setToast(msg); load(); };

  if (d === false) return <Alert severity="error">Could not load reservations.</Alert>;
  const k = d?.kpi;
  const weeks = d ? d.weeks.map((w) => ({ ...w, label: new Date(`${w.week}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) })) : [];
  const counts = d?.counts || {};

  return (
    <Box>
      <PageHeader title="Reservations" subtitle="Stock set aside for customers, orders and jobs — so nobody uses it by mistake."
        icon={BookmarkCheck} breadcrumbs={[{ label: 'Manage' }, { label: 'Reservations' }]}
        actions={canEdit && <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setDialog({})}>Reserve stock</Button>} />

      {!d ? <Skeleton variant="rounded" height={420} /> : (
        <>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 2 }}>
            <Kpi icon={BookmarkCheck} label="Active reservations" value={k.active} color="#3D74C4" delay={0}
              hint={`${k.items} item${k.items === 1 ? '' : 's'}`} />
            <Kpi icon={Boxes} label="Units held" value={k.unitsHeld} color="#7E6CC4" delay={0.05}
              hint={<span><Wallet size={11} style={{ verticalAlign: -1 }} /> {formatCurrency(k.valueHeld)} of stock</span>} />
            <Kpi icon={CalendarClock} label="Due this week" value={k.dueThisWeek} color={colors.warning} delay={0.1}
              hint={k.overdue ? `${k.overdue} already late` : 'Nothing late'} />
            <Kpi icon={AlertTriangle} label="Short of stock" value={k.short} color={k.short ? colors.danger : colors.success} delay={0.15}
              hint={k.short ? 'Holds that on-hand stock can’t cover' : 'Every hold is covered'} />
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1.6fr) minmax(0,1fr)' }, gap: 2, mb: 2 }}>
            <Card sx={{ p: 2.25, animation: `${rise} .45s ease both`, animationDelay: '.1s' }}>
              <Typography sx={{ fontWeight: 750 }}>Last 8 weeks</Typography>
              <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, mb: 1 }}>Reservations made and units delivered against them</Typography>
              <Box sx={{ height: 210 }}>
                <ResponsiveContainer>
                  <BarChart data={weeks} margin={{ left: -18, right: 4, top: 8 }}>
                    <CartesianGrid vertical={false} stroke={colors.border} strokeDasharray="3 3" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} />
                    <RTooltip cursor={{ fill: fade(colors.primary, 0.06) }} />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="created" name="Reservations made" fill="#3D74C4" radius={[4, 4, 0, 0]} maxBarSize={22} animationDuration={1000} />
                    <Bar dataKey="delivered" name="Units delivered" fill="#3C8C6A" radius={[4, 4, 0, 0]} maxBarSize={22} animationDuration={1200} />
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            </Card>
            <Card sx={{ p: 2.25, animation: `${rise} .45s ease both`, animationDelay: '.15s' }}>
              <Typography sx={{ fontWeight: 750, mb: 1.5 }}>All reservations</Typography>
              {Object.entries(STATUS).map(([key, s]) => {
                const n = counts[key] || 0;
                const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
                return (
                  <Box key={key} onClick={() => setStatus(key)} sx={{ mb: 1.5, cursor: 'pointer', '&:hover .lbl': { color: s.color } }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', mb: 0.5 }}>
                      <span className="lbl" style={{ fontWeight: 600 }}>{s.label}</span><b style={{ color: s.color }}>{n}</b>
                    </Box>
                    <LinearProgress variant="determinate" value={(n / total) * 100}
                      sx={{ height: 7, borderRadius: 4, bgcolor: fade(s.color, 0.12), '& .MuiLinearProgress-bar': { bgcolor: s.color, borderRadius: 4 } }} />
                  </Box>
                );
              })}
              <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted, mt: 1 }}>
                Reserved units still count as on hand but are not free to use. Delivering takes them out of stock.
              </Typography>
            </Card>
          </Box>

          <Card sx={{ animation: `${rise} .45s ease both`, animationDelay: '.2s', overflow: 'hidden' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, p: 2, flexWrap: 'wrap' }}>
              <TextField size="small" placeholder="Search item, customer or order no." value={q} onChange={(e) => setQ(e.target.value)} sx={{ flex: '1 1 260px', maxWidth: 380 }}
                InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> }} />
              <Box sx={{ flex: 1 }} />
              <ToggleButtonGroup size="small" exclusive value={status} onChange={(_, v) => v && setStatus(v)}>
                {['ACTIVE', 'FULFILLED', 'EXPIRED', 'RELEASED', 'ALL'].map((s) => (
                  <ToggleButton key={s} value={s} sx={{ textTransform: 'none' }}>{STATUS[s]?.label || 'All'}</ToggleButton>
                ))}
              </ToggleButtonGroup>
            </Box>
            {rows.length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 6, color: colors.textMuted }}>
                <PackageCheck size={30} />
                <Typography sx={{ mt: 1, fontSize: '0.875rem' }}>
                  {status === 'ACTIVE' ? 'Nothing reserved right now.' : 'No reservations here.'}
                </Typography>
                {canEdit && status === 'ACTIVE' && <Button sx={{ mt: 1 }} startIcon={<Plus size={15} />} onClick={() => setDialog({})}>Reserve stock for a customer</Button>}
              </Box>
            ) : rows.map((r, i) => (
              <Row key={r.id} r={r} canEdit={canEdit} delay={Math.min(i * 0.03, 0.4)}
                onOpen={() => navigate(`/components/${r.componentId}`)}
                onDeliver={() => setDeliver(r)} onEdit={() => setDialog({ edit: r })} onRelease={() => setRelease(r)}
                onReopen={() => reopenReservation(r.id).then(() => done(`${r.refNo} is active again`)).catch((e) => setToast(errText(e)))} />
            ))}
          </Card>
        </>
      )}

      <ReserveDialog open={!!dialog} edit={dialog?.edit} onClose={() => setDialog(null)}
        onSaved={(r) => { setDialog(null); done(dialog?.edit ? `${r.refNo} saved` : `Reserved ${r.quantity} ${r.unit} as ${r.refNo}`); }} />
      <DeliverDialog r={deliver} onClose={() => setDeliver(null)}
        onDone={(r) => { setDeliver(null); done(r.status === 'FULFILLED' ? `${r.refNo} delivered in full` : `Delivered — ${r.remaining} still reserved`); }} />
      <ConfirmDialog open={!!release} title={`Release ${release?.refNo}?`} confirmText="Release"
        message={`The ${release?.remaining} ${release?.unit} held for ${release?.reservedFor} become free to use again. Nothing leaves stock.`}
        onCancel={() => setRelease(null)}
        onConfirm={() => releaseReservation(release.id).then(() => { done(`${release.refNo} released`); setRelease(null); }).catch((e) => { setToast(errText(e)); setRelease(null); })} />
      <Snackbar open={!!toast} autoHideDuration={3500} onClose={() => setToast('')} message={toast} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
    </Box>
  );
};

export default ReservationsPage;
