import { useCallback, useEffect, useState } from 'react';
import {
  Box, Grid, Card, Typography, Button, Dialog, DialogTitle, DialogContent, DialogActions, TextField, MenuItem,
  FormControlLabel, Switch, Alert, LinearProgress, Skeleton, ToggleButtonGroup, ToggleButton,
} from '@mui/material';
import { keyframes } from '@mui/system';
import { useNavigate } from 'react-router-dom';
import {
  ClipboardCheck, Plus, Target, CalendarCheck, Scale, Hourglass, MapPin, EyeOff, ArrowRight,
} from 'lucide-react';
import { getStockCounts, createStockCount } from '../api/stockCountApi';
import { getLocations } from '../api/warehouseApi';
import { getComponentCategories } from '../api/componentCategoryApi';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import { PageHeader, MetricCard, AnimatedNumber, EmptyState } from '../components/ui';
import ProgressRing from '../components/ui/ProgressRing';
import { COUNT_STATUS } from '../components/stockCount/countStatus';
import { formatCurrency } from '../utils/currency';
import { colors, fade } from '../theme/tokens';

const rise = keyframes`from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; }`;

const errorText = (err, fallback) => err?.response?.data?.message || fallback;

const NewCountDialog = ({ open, onClose, onCreated }) => {
  const [locations, setLocations] = useState([]);
  const [categories, setCategories] = useState([]);
  const [f, setF] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    getLocations().then((l) => setLocations((l || []).filter((x) => x.active))).catch(() => setLocations([]));
    getComponentCategories().then((c) => setCategories(c?.data || [])).catch(() => setCategories([]));
    const d = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
    setF({ name: `Cycle count ${d}`, warehouseId: '', categoryId: '', abcClass: '', onlyInStock: true, blind: false, notes: '' });
    setError('');
  }, [open]);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await createStockCount({
        ...f, warehouseId: f.warehouseId || null, categoryId: f.categoryId || null, abcClass: f.abcClass || null,
      });
      onCreated(res);
    } catch (err) {
      setError(errorText(err, 'Could not start the count'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><ClipboardCheck size={18} color={colors.primary} /> Start a stock count</DialogTitle>
      <DialogContent dividers sx={{ display: 'grid', gap: 2, pt: 2.5 }}>
        {error && <Alert severity="error">{error}</Alert>}
        <TextField size="small" label="Name" value={f.name || ''} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
          <TextField size="small" select label="Location" value={f.warehouseId ?? ''} InputLabelProps={{ shrink: true }} SelectProps={{ displayEmpty: true }}
            onChange={(e) => setF({ ...f, warehouseId: e.target.value })}>
            <MenuItem value="">Default location</MenuItem>
            {locations.map((l) => <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>)}
          </TextField>
          <TextField size="small" select label="Category" value={f.categoryId ?? ''} InputLabelProps={{ shrink: true }} SelectProps={{ displayEmpty: true }}
            onChange={(e) => setF({ ...f, categoryId: e.target.value })}>
            <MenuItem value="">All categories</MenuItem>
            {categories.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
          </TextField>
        </Box>
        <Box>
          <Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary, mb: 0.75 }}>ABC class — count A parts often, C parts rarely</Typography>
          <ToggleButtonGroup size="small" exclusive value={f.abcClass ?? ''} onChange={(_, v) => v !== null && setF({ ...f, abcClass: v })}>
            <ToggleButton value="">All</ToggleButton>
            <ToggleButton value="A">Class A</ToggleButton>
            <ToggleButton value="B">Class B</ToggleButton>
            <ToggleButton value="C">Class C</ToggleButton>
          </ToggleButtonGroup>
        </Box>
        <FormControlLabel control={<Switch checked={!!f.onlyInStock} onChange={(e) => setF({ ...f, onlyInStock: e.target.checked })} />}
          label="Only parts the system says are in stock here" />
        <FormControlLabel control={<Switch checked={!!f.blind} onChange={(e) => setF({ ...f, blind: e.target.checked })} />}
          label={<span>Blind count <span style={{ color: colors.textMuted, fontSize: 12 }}>— counters don&apos;t see the expected quantity</span></span>} />
        <TextField size="small" label="Notes" value={f.notes || ''} onChange={(e) => setF({ ...f, notes: e.target.value })} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={saving || !f.name?.trim()}>{saving ? 'Preparing sheet…' : 'Start counting'}</Button>
      </DialogActions>
    </Dialog>
  );
};

const StockCountsPage = () => {
  const { can } = useAuth();
  const canCount = can(P.STOCK_ADJUST);
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => {
    getStockCounts().then(setData).catch((err) => setError(errorText(err, 'Could not load stock counts')));
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <Box>
      <PageHeader
        title="Stock Counts"
        subtitle="Count what's really on the shelf, review the differences, and correct stock in one go"
        icon={ClipboardCheck}
        breadcrumbs={[{ label: 'Home', href: '/dashboard' }, { label: 'Stock Counts' }]}
        actions={canCount && <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setCreating(true)}>New count</Button>}
      />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Grid container spacing={2} sx={{ mb: 2 }}>
        {[
          { title: 'In progress', icon: Hourglass, tone: 'primary', value: <AnimatedNumber value={data?.open} />, caption: 'Open count sheets' },
          { title: 'Posted this month', icon: CalendarCheck, tone: 'success', value: <AnimatedNumber value={data?.postedThisMonth} />, caption: 'Counts completed' },
          { title: 'Count accuracy', icon: Target, tone: 'purple', value: <AnimatedNumber value={data?.averageAccuracy} format={(n) => `${n.toFixed(1)}%`} />, caption: 'Lines that matched, on average' },
          { title: 'Value corrected', icon: Scale, tone: 'warning', value: <AnimatedNumber value={data?.adjustedValue} format={formatCurrency} />, caption: 'Total of all differences posted' },
        ].map((k) => <Grid item xs={6} md={3} key={k.title}><MetricCard glow loading={!data} {...k} /></Grid>)}
      </Grid>

      {!data && <Grid container spacing={2}>{[0, 1, 2].map((i) => <Grid item xs={12} md={4} key={i}><Skeleton variant="rounded" height={170} /></Grid>)}</Grid>}
      {data && !data.items.length && (
        <Card sx={{ py: 6 }}>
          <EmptyState icon={ClipboardCheck} title="No stock counts yet"
            description={canCount ? 'Start one: pick a location, optionally a category or ABC class, and count with a scanner or by hand.' : 'Nobody has counted stock yet.'} />
        </Card>
      )}
      <Grid container spacing={2}>
        {data?.items.map((s, i) => {
          const st = COUNT_STATUS[s.status] || COUNT_STATUS.OPEN;
          const t = s.totals;
          return (
            <Grid item xs={12} md={6} lg={4} key={s.id}>
              <Card onClick={() => navigate(`/stock-counts/${s.id}`)} sx={{
                p: 2.25, cursor: 'pointer', height: '100%', position: 'relative', overflow: 'hidden',
                animation: `${rise} .45s ease both`, animationDelay: `${Math.min(i, 10) * 0.05}s`,
                transition: 'transform .2s, box-shadow .2s', '&:hover': { transform: 'translateY(-3px)', boxShadow: `0 14px 30px -16px ${fade(st.color, 0.6)}` },
                '&::before': { content: '""', position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, bgcolor: st.color },
              }}>
                <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
                  <ProgressRing value={s.status === 'POSTED' ? t.accuracy : t.progress} color={st.color}
                    label={s.status === 'POSTED' ? `${Math.round(t.accuracy)}%` : undefined} />
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: st.color }}>{s.countNumber}</Typography>
                      <Box sx={{ px: 0.75, borderRadius: 999, bgcolor: fade(st.color, 0.14), color: st.color, fontSize: '0.6875rem', fontWeight: 650 }}>{st.label}</Box>
                      {s.blind && <EyeOff size={13} color={colors.textMuted} />}
                    </Box>
                    <Typography noWrap sx={{ fontWeight: 650 }}>{s.name}</Typography>
                    <Typography noWrap sx={{ fontSize: '0.75rem', color: colors.textMuted, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                      <MapPin size={12} /> {s.warehouseName || 'Default'} · {s.scope}
                    </Typography>
                  </Box>
                  <ArrowRight size={16} color={colors.textMuted} />
                </Box>
                <Box sx={{ mt: 1.75 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: colors.textSecondary, mb: 0.5 }}>
                    <span>{t.counted} of {t.lines} counted</span>
                    {s.status !== 'OPEN' || !s.blind ? (
                      <span>
                        <b style={{ color: colors.success }}>{t.matched}</b> match · <b style={{ color: colors.warning }}>{t.over}</b> over · <b style={{ color: colors.danger }}>{t.short_}</b> short
                      </span>
                    ) : <span>Blind count</span>}
                  </Box>
                  <LinearProgress variant="determinate" value={t.progress}
                    sx={{ height: 6, borderRadius: 3, bgcolor: colors.border, '& .MuiLinearProgress-bar': { bgcolor: st.color } }} />
                  {s.status === 'POSTED' && (
                    <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, mt: 0.75 }}>
                      Posted by {s.postedBy} · net {t.netUnits > 0 ? '+' : ''}{t.netUnits} units ({formatCurrency(t.netValue)})
                    </Typography>
                  )}
                </Box>
              </Card>
            </Grid>
          );
        })}
      </Grid>

      <NewCountDialog open={creating} onClose={() => setCreating(false)}
        onCreated={(d) => { setCreating(false); navigate(`/stock-counts/${d.summary.id}`); }} />
    </Box>
  );
};

export default StockCountsPage;
