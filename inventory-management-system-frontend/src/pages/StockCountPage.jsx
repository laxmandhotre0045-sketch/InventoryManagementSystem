import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box, Grid, Card, Typography, Button, TextField, InputAdornment, ToggleButtonGroup, ToggleButton, Table, TableHead,
  TableRow, TableCell, TableBody, Alert, Snackbar, IconButton, Tooltip, Skeleton, Chip,
} from '@mui/material';
import { keyframes } from '@mui/system';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ClipboardCheck, ScanLine, CheckCircle2, ArrowUpCircle, ArrowDownCircle, CircleDashed, Send, Ban, Trash2, EyeOff,
  MapPin, Download, Equal, Camera,
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip as RTooltip, Cell, ReferenceLine,
} from 'recharts';
import {
  cancelStockCount, deleteStockCount, getStockCount, postStockCount, scanIntoCount, updateCountLines,
} from '../api/stockCountApi';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import { PageHeader, AnimatedNumber, EmptyState } from '../components/ui';
import ProgressRing from '../components/ui/ProgressRing';
import ConfirmDialog from '../components/common/ConfirmDialog';
import CameraScanner from '../components/scan/CameraScanner';
import { COUNT_STATUS } from '../components/stockCount/countStatus';
import { formatCurrency } from '../utils/currency';
import { colors, fade } from '../theme/tokens';

const flash = keyframes`0% { background-color: var(--flash); } 100% { background-color: transparent; }`;
const pop = keyframes`0% { transform: scale(.9); opacity: 0; } 60% { transform: scale(1.04); } 100% { transform: none; opacity: 1; }`;

const beep = (ok = true) => {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = ok ? 1150 : 320;
    g.gain.value = 0.08;
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + (ok ? 0.09 : 0.25));
  } catch { /* no audio */ }
};

const errorText = (err, fallback) => err?.response?.data?.message || fallback;

const Stat = ({ icon: Icon, label, value, color }) => (
  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, p: 1.5, borderRadius: 2, bgcolor: fade(color, 0.1), border: `1px solid ${fade(color, 0.22)}`, animation: `${pop} .4s ease both` }}>
    <Box sx={{ width: 34, height: 34, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: color, color: '#fff' }}><Icon size={17} /></Box>
    <Box>
      <Typography sx={{ fontSize: '1.25rem', fontWeight: 700, lineHeight: 1.1 }}><AnimatedNumber value={value} /></Typography>
      <Typography sx={{ fontSize: '0.6875rem', color: colors.textSecondary }}>{label}</Typography>
    </Box>
  </Box>
);

const StockCountPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const canCount = can(P.STOCK_ADJUST);
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [qty, setQty] = useState(1);
  const [mode, setMode] = useState('ADD');
  const [filter, setFilter] = useState('ALL');
  const [draft, setDraft] = useState({});
  const [lastHit, setLastHit] = useState(null);
  const [toast, setToast] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [camera, setCamera] = useState(false);
  const scanRef = useRef(null);

  const load = useCallback(() => getStockCount(id).then(setD).catch((err) => setError(errorText(err, 'Could not load the count'))), [id]);
  useEffect(() => { load(); }, [load]);

  const s = d?.summary;
  const open = s?.status === 'OPEN' && canCount;
  const blindOpen = s?.blind && s?.status === 'OPEN';
  const t = s?.totals;

  const lines = useMemo(() => (d?.lines || []).filter((l) => {
    if (filter === 'TODO') return l.counted == null;
    if (filter === 'DIFF') return l.variance != null && l.variance !== 0;
    if (filter === 'DONE') return l.counted != null;
    return true;
  }), [d, filter]);

  const varianceBars = useMemo(() => (d?.lines || [])
    .filter((l) => l.variance)
    .sort((a, b) => Math.abs(Number(b.varianceValue || b.variance)) - Math.abs(Number(a.varianceValue || a.variance)))
    .slice(0, 12)
    .map((l) => ({ name: l.componentName.length > 16 ? `${l.componentName.slice(0, 15)}…` : l.componentName, v: l.variance, value: Number(l.varianceValue || 0) })), [d]);

  const submitScan = async (raw) => {
    const value = (raw ?? code).trim();
    if (!value) return;
    setCode('');
    try {
      const res = await scanIntoCount(id, { code: value, quantity: Number(qty) || 1, mode });
      beep(true);
      setLastHit({ ...res, at: Date.now() });
      await load();
    } catch (err) {
      beep(false);
      setToast({ severity: 'error', text: errorText(err, 'Not found') });
    } finally {
      scanRef.current?.focus();
    }
  };

  const saveLine = async (line) => {
    const raw = draft[line.componentId];
    if (raw === undefined) return;
    const counted = raw === '' ? null : Number(raw);
    if (counted === line.counted) return;
    try {
      setD(await updateCountLines(id, [{ componentId: line.componentId, counted, note: line.note }]));
      setDraft((x) => { const n = { ...x }; delete n[line.componentId]; return n; });
    } catch (err) {
      setToast({ severity: 'error', text: errorText(err, 'Could not save') });
    }
  };

  const matchAll = async () => {
    const todo = (d?.lines || []).filter((l) => l.counted == null && l.expected != null);
    if (!todo.length) return;
    setD(await updateCountLines(id, todo.map((l) => ({ componentId: l.componentId, counted: l.expected, note: l.note }))));
    setToast({ severity: 'success', text: `${todo.length} uncounted lines set to the expected quantity` });
  };

  const exportCsv = () => {
    const rows = [['Part', 'Item code', 'Location', 'Expected', 'Counted', 'Difference', 'Value', 'Counted by', 'Note'],
      ...(d?.lines || []).map((l) => [l.componentName, l.itemCode, l.rack || '', l.expected ?? '', l.counted ?? '', l.variance ?? '', l.varianceValue ?? '', l.countedBy || '', l.note || ''])];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `${s.countNumber}.csv`;
    a.click();
  };

  const run = async (fn, ok, after) => {
    setBusy(true);
    try {
      const res = await fn();
      setToast({ severity: 'success', text: typeof ok === 'function' ? ok(res) : ok });
      if (after) after(res); else load();
    } catch (err) {
      setToast({ severity: 'error', text: errorText(err, 'That did not work') });
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  if (error) return <Alert severity="error">{error}</Alert>;
  if (!d) return <Box><Skeleton height={60} /><Skeleton variant="rounded" height={140} sx={{ my: 2 }} /><Skeleton variant="rounded" height={400} /></Box>;
  const st = COUNT_STATUS[s.status];

  return (
    <Box>
      <PageHeader
        title={s.name}
        subtitle={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>{s.countNumber} · <MapPin size={13} /> {s.warehouseName || 'Default location'} · {s.scope}{s.blind && <> · <EyeOff size={13} /> blind</>}</span>}
        icon={ClipboardCheck}
        breadcrumbs={[{ label: 'Home', href: '/dashboard' }, { label: 'Stock Counts', href: '/stock-counts' }, { label: s.countNumber }]}
        actions={(
          <>
            <Chip label={st.label} sx={{ bgcolor: fade(st.color, 0.15), color: st.color, height: 32, fontSize: '0.8125rem' }} />
            <Button startIcon={<Download size={15} />} onClick={exportCsv}>CSV</Button>
            {open && <Button color="error" startIcon={<Ban size={15} />} onClick={() => setConfirm({ title: 'Cancel this count?', message: 'Nothing will be adjusted. The sheet stays for reference.', confirmText: 'Cancel count', run: () => run(() => cancelStockCount(id), 'Count cancelled') })}>Cancel</Button>}
            {s.status !== 'POSTED' && canCount && <Tooltip title="Delete sheet"><IconButton color="error" onClick={() => setConfirm({ title: `Delete ${s.countNumber}?`, message: 'The sheet and everything counted on it will be removed.', confirmText: 'Delete', run: () => run(() => deleteStockCount(id), 'Count deleted', () => navigate('/stock-counts')) })}><Trash2 size={17} /></IconButton></Tooltip>}
            {open && (
              <Button variant="contained" color="success" startIcon={<Send size={15} />} disabled={!t.counted || busy}
                onClick={() => setConfirm({
                  title: 'Post this count?',
                  message: blindOpen
                    ? `${t.counted} of ${t.lines} lines are counted. Every difference becomes a stock-count correction in the ledger; uncounted lines are left as they are.`
                    : `${t.over + t.short_} lines differ (net ${t.netUnits > 0 ? '+' : ''}${t.netUnits} units, ${formatCurrency(t.netValue)}). They become stock-count corrections in the ledger; uncounted lines are left as they are.`,
                  confirmText: 'Post adjustments',
                  run: () => run(() => postStockCount(id), (r) => `Posted — ${r.adjusted} part${r.adjusted === 1 ? '' : 's'} corrected, net ${r.netUnits > 0 ? '+' : ''}${r.netUnits} units`),
                })}>
                Post count
              </Button>
            )}
          </>
        )}
      />

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={12} md={open ? 7 : 12} lg={open ? 8 : 12}>
          <Card sx={{ p: 2.25, height: '100%', display: 'flex', gap: 2.5, alignItems: 'center', flexWrap: 'wrap' }}>
            <ProgressRing value={t.progress} size={104} stroke={10} color={st.color} />
            <Box sx={{ flex: 1, display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(4, 1fr)' }, gap: 1.25, minWidth: 260 }}>
              <Stat icon={CircleDashed} label="Still to count" value={t.lines - t.counted} color="#7B8494" />
              <Stat icon={CheckCircle2} label="Match" value={blindOpen ? 0 : t.matched} color={colors.success} />
              <Stat icon={ArrowUpCircle} label="More than expected" value={blindOpen ? 0 : t.over} color={colors.warning} />
              <Stat icon={ArrowDownCircle} label="Less than expected" value={blindOpen ? 0 : t.short_} color={colors.danger} />
            </Box>
            {!blindOpen && (
              <Box sx={{ minWidth: 150, textAlign: 'right' }}>
                <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>Net difference</Typography>
                <Typography sx={{ fontSize: '1.5rem', fontWeight: 700, color: Number(t.netValue) < 0 ? colors.danger : Number(t.netValue) > 0 ? colors.warning : colors.success }}>
                  <AnimatedNumber value={t.netValue} format={formatCurrency} />
                </Typography>
                <Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary }}>{t.netUnits > 0 ? '+' : ''}{t.netUnits} units · accuracy {t.accuracy}%</Typography>
              </Box>
            )}
          </Card>
        </Grid>
        {open && (
          <Grid item xs={12} md={5} lg={4}>
            <Card sx={{ p: 2.25, height: '100%', background: `linear-gradient(135deg, ${fade(colors.primary, 0.12)}, transparent)` }}>
              <Typography sx={{ fontWeight: 650, mb: 1, display: 'flex', alignItems: 'center', gap: 1 }}><ScanLine size={17} color={colors.primary} /> Scan to count</Typography>
              <Box sx={{ display: 'flex', gap: 1 }}>
                <TextField inputRef={scanRef} autoFocus fullWidth size="small" value={code} placeholder="Scan or type barcode / item code"
                  inputProps={{ 'data-barcode-input': true }}
                  onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submitScan()}
                  InputProps={{ startAdornment: <InputAdornment position="start"><ScanLine size={15} /></InputAdornment> }} />
                <TextField size="small" type="number" value={qty} onChange={(e) => setQty(e.target.value)} sx={{ width: 76 }} inputProps={{ min: 0 }} label="Qty" />
                <Tooltip title="Use the camera"><IconButton onClick={() => setCamera((c) => !c)} color={camera ? 'primary' : 'default'}><Camera size={18} /></IconButton></Tooltip>
              </Box>
              <ToggleButtonGroup size="small" exclusive value={mode} onChange={(_, v) => v && setMode(v)} sx={{ mt: 1 }}>
                <ToggleButton value="ADD">Add to count</ToggleButton>
                <ToggleButton value="SET">Set count</ToggleButton>
              </ToggleButtonGroup>
              {camera && <Box sx={{ mt: 1.5 }}><CameraScanner onResult={(c) => submitScan(String(c))} /></Box>}
              {lastHit && (
                <Box key={lastHit.at} sx={{ mt: 1.5, p: 1.25, borderRadius: 2, bgcolor: fade(colors.success, 0.12), border: `1px solid ${fade(colors.success, 0.3)}`, animation: `${pop} .35s ease` }}>
                  <Typography sx={{ fontSize: '0.8125rem', fontWeight: 650 }}>{lastHit.line.componentName}</Typography>
                  <Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary }}>{lastHit.message}</Typography>
                </Box>
              )}
            </Card>
          </Grid>
        )}
      </Grid>

      {!blindOpen && varianceBars.length > 0 && (
        <Card sx={{ p: 2.25, mb: 2 }}>
          <Typography sx={{ fontWeight: 650 }}>Biggest differences</Typography>
          <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, mb: 1 }}>Units found above (orange) or below (red) what the system expected</Typography>
          <Box sx={{ height: 220 }}>
            <ResponsiveContainer>
              <BarChart data={varianceBars} margin={{ left: -10, right: 10 }}>
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: colors.textSecondary }} axisLine={false} tickLine={false} interval={0} />
                <YAxis domain={[(min) => Math.min(0, min), (max) => Math.max(0, max)]} allowDecimals={false} tick={{ fontSize: 11, fill: colors.textMuted }} axisLine={false} tickLine={false} />
                <ReferenceLine y={0} stroke={colors.borderStrong} />
                <RTooltip formatter={(v, n, p) => [`${v > 0 ? '+' : ''}${v} units · ${formatCurrency(p.payload.value)}`, 'Difference']} cursor={{ fill: colors.hover }} />
                <Bar dataKey="v" radius={[5, 5, 5, 5]} animationDuration={900}>
                  {varianceBars.map((b) => <Cell key={b.name} fill={b.v > 0 ? colors.warning : colors.danger} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </Box>
        </Card>
      )}

      <Card>
        <Box sx={{ p: 2, display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
          <ToggleButtonGroup size="small" exclusive value={filter} onChange={(_, v) => v && setFilter(v)}>
            <ToggleButton value="ALL">All · {d.lines.length}</ToggleButton>
            <ToggleButton value="TODO">To count · {t.lines - t.counted}</ToggleButton>
            <ToggleButton value="DONE">Counted · {t.counted}</ToggleButton>
            {!blindOpen && <ToggleButton value="DIFF">Differences · {t.over + t.short_}</ToggleButton>}
          </ToggleButtonGroup>
          <Box sx={{ flex: 1 }} />
          {open && !blindOpen && t.lines > t.counted && (
            <Tooltip title="Set every uncounted line to the expected quantity — for shelves you checked and found correct">
              <Button size="small" startIcon={<Equal size={14} />} onClick={matchAll}>Mark rest as matching</Button>
            </Tooltip>
          )}
        </Box>
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Part</TableCell>
                <TableCell>Where</TableCell>
                {!blindOpen && <TableCell align="right">Expected</TableCell>}
                <TableCell align="right" sx={{ width: 120 }}>Counted</TableCell>
                {!blindOpen && <TableCell align="right">Difference</TableCell>}
                {!blindOpen && <TableCell align="right">Value</TableCell>}
                <TableCell>By</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {lines.map((l) => {
                const v = l.variance;
                const tone = v == null ? null : v === 0 ? colors.success : v > 0 ? colors.warning : colors.danger;
                const fresh = lastHit?.line?.componentId === l.componentId;
                return (
                  <TableRow key={`${l.componentId}-${fresh ? lastHit.at : 0}`} sx={{
                    '--flash': fade(colors.success, 0.25), animation: fresh ? `${flash} 1.6s ease` : 'none',
                    boxShadow: tone ? `inset 3px 0 0 ${tone}` : 'none',
                  }}>
                    <TableCell>
                      <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{l.componentName}</Typography>
                      <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>{l.itemCode}{l.barcode ? ` · ${l.barcode}` : ''}</Typography>
                    </TableCell>
                    <TableCell sx={{ color: colors.textSecondary, whiteSpace: 'nowrap' }}>{l.rack || '—'}</TableCell>
                    {!blindOpen && <TableCell align="right">{l.expected}</TableCell>}
                    <TableCell align="right">
                      {open ? (
                        <TextField size="small" type="number" sx={{ width: 96 }} inputProps={{ min: 0, style: { textAlign: 'right' } }}
                          value={draft[l.componentId] ?? l.counted ?? ''} placeholder="—"
                          onChange={(e) => setDraft((x) => ({ ...x, [l.componentId]: e.target.value }))}
                          onBlur={() => saveLine(l)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
                      ) : (l.counted ?? '—')}
                    </TableCell>
                    {!blindOpen && (
                      <TableCell align="right" sx={{ fontWeight: 700, color: tone || colors.textMuted }}>
                        {v == null ? '—' : v === 0 ? '✓' : `${v > 0 ? '+' : ''}${v}`}
                      </TableCell>
                    )}
                    {!blindOpen && <TableCell align="right" sx={{ color: tone || colors.textMuted }}>{l.varianceValue != null && v ? formatCurrency(l.varianceValue) : '—'}</TableCell>}
                    <TableCell sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{l.countedBy ? l.countedBy.split('@')[0] : ''}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {!lines.length && <Box sx={{ py: 5 }}><EmptyState icon={CheckCircle2} title="Nothing here" description="No lines match this filter." /></Box>}
        </Box>
      </Card>

      <ConfirmDialog open={!!confirm} title={confirm?.title} message={confirm?.message} confirmText={confirm?.confirmText}
        loading={busy} onConfirm={() => confirm?.run()} onCancel={() => setConfirm(null)} />
      <Snackbar open={!!toast} autoHideDuration={4500} onClose={() => setToast(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        {toast ? <Alert severity={toast.severity} variant="filled" onClose={() => setToast(null)}>{toast.text}</Alert> : undefined}
      </Snackbar>
    </Box>
  );
};

export default StockCountPage;
