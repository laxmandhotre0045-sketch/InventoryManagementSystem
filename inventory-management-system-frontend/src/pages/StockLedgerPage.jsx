import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert, Autocomplete, Box, Button, Card, Chip, CircularProgress, Dialog, DialogActions, DialogContent,
  DialogTitle, InputAdornment, MenuItem, Snackbar, Tab, Table, TableBody, TableCell, TableHead, TablePagination,
  TableRow, Tabs, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import {
  BookOpenCheck, ArrowDownLeft, ArrowUpRight, SlidersHorizontal, Search, Download, X, Scale,
} from 'lucide-react';
import { PageHeader } from '../components/ui';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import { getComponents } from '../api/componentApi';
import { adjustStock, getMovements, getStockReasons, getStockSummary } from '../api/ledgerApi';
import { getLocations, getPartLocations } from '../api/warehouseApi';
import { formatCurrency } from '../utils/currency';
import { colors } from '../theme/tokens';
import { formatDateTime } from '../utils/dates';

const isoDay = (d) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};
const today = () => isoDay(new Date());
const daysAgo = (n) => isoDay(new Date(Date.now() - n * 86400000));

const when = (iso) => formatDateTime(iso);

const REASON_COLORS = {
  OPENING: 'default', PURCHASE: 'success', PURCHASE_RESTORED: 'success', PROJECT_PURCHASE: 'success',
  MANUAL_IN: 'success', PURCHASE_REMOVED: 'warning', PROJECT_ISSUE: 'info', PICK: 'info', USED: 'info',
  MANUAL_OUT: 'info', EDIT: 'warning', ADJUST_COUNT: 'warning', ADJUST_DAMAGED: 'error', ADJUST_LOST: 'error',
  ADJUST_FOUND: 'success', ADJUST_EXPIRED: 'error', ADJUST_OTHER: 'warning', TRANSFER_IN: 'secondary', TRANSFER_OUT: 'secondary',
  RETURN_SUPPLIER: 'warning', RETURN_REPLACEMENT: 'success', RETURN_REJECTED: 'success', SCRAP: 'error', REPLACEMENT: 'info',
};

const errorText = (err, fallback) => {
  const data = err.response?.data;
  if (data?.data && typeof data.data === 'object' && !Array.isArray(data.data)) return Object.values(data.data).join(' · ');
  return data?.message || fallback;
};

const downloadCsv = (filename, rows) => {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const blob = new Blob([`\uFEFF${rows.map((r) => r.map(esc).join(',')).join('\n')}`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
};

/** Filter bar shared by both tabs. */
const Filters = ({ children }) => (
  <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center', mb: 2 }}>{children}</Box>
);

// ---------------------------------------------------------------------------------------
// Adjust stock dialog
// ---------------------------------------------------------------------------------------
const AdjustDialog = ({ open, onClose, components, reasons, locations, initial, onDone }) => {
  const [component, setComponent] = useState(null);
  const [locationId, setLocationId] = useState('');
  const [partStock, setPartStock] = useState([]);
  const [mode, setMode] = useState('SET');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('ADJUST_COUNT');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setComponent(initial || null);
    setMode('SET');
    setQuantity('');
    setReason('ADJUST_COUNT');
    setNote('');
    setError('');
    setLocationId('');
  }, [open, initial]);

  // Stock of the chosen part at each location.
  useEffect(() => {
    if (!open || !component || locations.length < 2) return undefined;
    let live = true;
    getPartLocations(component.id).then((p) => { if (live) setPartStock(p); }).catch(() => {});
    return () => { live = false; };
  }, [open, component, locations.length]);

  const multi = locations.length > 1;
  const defaultLocation = locations.find((l) => l.isDefault);
  const chosenId = locationId || defaultLocation?.id;
  const atLocation = partStock.find((p) => p.warehouseId === chosenId && p.warehouseId != null);
  const current = multi && component ? (atLocation?.quantity ?? 0) : (component?.quantity ?? 0);
  const q = quantity === '' ? null : Number(quantity);
  const after = q == null || Number.isNaN(q) ? null : mode === 'SET' ? q : current + q;
  const change = after == null ? null : after - current;
  const invalid = !component || after == null || after < 0 || change === 0;

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await adjustStock({ componentId: component.id, mode, quantity: q, reason, note,
        ...(locationId ? { warehouseId: Number(locationId) } : {}) });
      onDone(res);
    } catch (err) {
      setError(errorText(err, 'Could not adjust the stock'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Adjust stock</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2, pt: '8px !important' }}>
        {error && <Alert severity="error">{error}</Alert>}
        <Autocomplete
          options={components} value={component} onChange={(_, v) => setComponent(v)}
          getOptionLabel={(o) => `${o.componentName}${o.itemCode ? ` (${o.itemCode})` : ''}`}
          isOptionEqualToValue={(a, b) => a.id === b.id}
          renderInput={(params) => <TextField {...params} label="Part" autoFocus={!initial} />}
          renderOption={(props, o) => (
            <li {...props} key={o.id}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 2 }}>
                <span>{o.componentName} <Typography component="span" sx={{ color: colors.textMuted, fontSize: 12 }}>{o.itemCode}</Typography></span>
                <Typography component="span" sx={{ color: colors.textSecondary, fontSize: 13 }}>{o.quantity} in stock</Typography>
              </Box>
            </li>
          )}
        />
        {multi && (
          <TextField select label="Location" value={chosenId || ''} onChange={(e) => setLocationId(e.target.value)}>
            {locations.map((l) => (
              <MenuItem key={l.id} value={l.id}>
                {l.name}{l.isDefault ? ' (default)' : ''}
                {component && partStock.length > 0 && ` — ${partStock.find((p) => p.warehouseId === l.id)?.quantity ?? 0} here`}
              </MenuItem>
            ))}
          </TextField>
        )}
        <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
          <ToggleButtonGroup exclusive size="small" value={mode} onChange={(_, v) => v && setMode(v)}>
            <ToggleButton value="SET">I counted</ToggleButton>
            <ToggleButton value="DELTA">Add / remove</ToggleButton>
          </ToggleButtonGroup>
          <TextField
            type="number" size="small" label={mode === 'SET' ? 'Counted quantity' : 'Change (+ or −)'} value={quantity}
            onChange={(e) => setQuantity(e.target.value)} sx={{ width: 190 }} autoFocus={!!initial}
          />
        </Box>
        {component && (
          <Box sx={{ display: 'flex', gap: 3, p: 1.5, borderRadius: '10px', bgcolor: colors.canvas, flexWrap: 'wrap' }}>
            <Box><Typography sx={{ fontSize: 12, color: colors.textMuted }}>{multi ? 'On record here' : 'On record'}</Typography><Typography sx={{ fontWeight: 700 }}>{current}</Typography></Box>
            <Box><Typography sx={{ fontSize: 12, color: colors.textMuted }}>After</Typography><Typography sx={{ fontWeight: 700 }}>{after ?? '—'}</Typography></Box>
            <Box>
              <Typography sx={{ fontSize: 12, color: colors.textMuted }}>Change</Typography>
              <Typography sx={{ fontWeight: 700, color: change > 0 ? colors.success : change < 0 ? colors.danger : colors.textPrimary }}>
                {change == null ? '—' : change > 0 ? `+${change}` : change}
              </Typography>
            </Box>
            {after != null && after < 0 && <Typography sx={{ color: colors.danger, fontSize: 13, alignSelf: 'center' }}>Stock cannot go below zero</Typography>}
          </Box>
        )}
        <TextField select label="Reason" value={reason} onChange={(e) => setReason(e.target.value)}>
          {reasons.filter((r) => r.code.startsWith('ADJUST_')).map((r) => <MenuItem key={r.code} value={r.code}>{r.label}</MenuItem>)}
        </TextField>
        <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} inputProps={{ maxLength: 500 }}
          placeholder="e.g. Yearly stock count, drawer R1-S2-B3" />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={submit} disabled={busy || invalid}>
          {busy ? <CircularProgress size={18} color="inherit" /> : 'Save adjustment'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

// ---------------------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------------------
const StockLedgerPage = () => {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') === 'summary' ? 1 : 0);
  const [components, setComponents] = useState([]);
  const [reasons, setReasons] = useState([]);
  const [from, setFrom] = useState(daysAgo(30));
  const [to, setTo] = useState(today());
  const [q, setQ] = useState('');
  const [direction, setDirection] = useState('');
  const [reason, setReason] = useState('');
  const componentId = params.get('componentId') ? Number(params.get('componentId')) : null;
  const warehouseId = params.get('warehouseId') ? Number(params.get('warehouseId')) : null;
  const [locations, setLocations] = useState([]);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(25);
  const [movements, setMovements] = useState(null);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    getStockReasons().then(setReasons).catch(() => {});
    getLocations().then(setLocations).catch(() => {});
    getComponents({ page: 0, size: 2000, sortBy: 'componentName', sortDir: 'asc' })
      .then((res) => setComponents(res?.data?.content || res?.content || []))
      .catch(() => {});
  }, []);

  const selected = useMemo(() => components.find((c) => c.id === componentId) || null, [components, componentId]);

  const loadMovements = useCallback(() => {
    setError('');
    getMovements({ componentId: componentId || undefined, warehouseId: warehouseId || undefined, from, to, q: q || undefined,
      direction: direction || undefined, reason: reason || undefined, page, size })
      .then(setMovements)
      .catch((err) => setError(errorText(err, 'Could not load the ledger')));
  }, [componentId, warehouseId, from, to, q, direction, reason, page, size]);

  const loadSummary = useCallback(() => {
    setError('');
    getStockSummary({ from, to, q: q || undefined })
      .then(setSummary)
      .catch((err) => setError(errorText(err, 'Could not load the summary')));
  }, [from, to, q]);

  useEffect(() => {
    const t = setTimeout(() => (tab === 0 ? loadMovements() : loadSummary()), 250);
    return () => clearTimeout(t);
  }, [tab, loadMovements, loadSummary]);

  const pickComponent = (c) => {
    const next = new URLSearchParams(params);
    if (c) next.set('componentId', c.id); else next.delete('componentId');
    setParams(next, { replace: true });
    setPage(0);
  };

  const pickLocation = (id) => {
    const next = new URLSearchParams(params);
    if (id) next.set('warehouseId', id); else next.delete('warehouseId');
    setParams(next, { replace: true });
    setPage(0);
  };
  const multiLocation = locations.length > 1;

  const exportMovements = async () => {
    const all = await getMovements({ componentId: componentId || undefined, warehouseId: warehouseId || undefined, from, to, q: q || undefined,
      direction: direction || undefined, reason: reason || undefined, page: 0, size: 500 });
    downloadCsv(`stock-ledger-${from}-to-${to}.csv`, [
      ['Date', 'Item code', 'Part', 'Location', 'Reason', 'In', 'Out', 'Balance after', 'Unit cost', 'Value', 'By', 'Remarks'],
      ...all.items.map((m) => [new Date(m.at).toLocaleString(), m.itemCode, m.componentName, m.warehouseName || '', m.reasonLabel,
        m.direction === 'IN' ? m.quantity : '', m.direction === 'OUT' ? m.quantity : '', m.balanceAfter,
        m.unitCost ?? '', m.value ?? '', m.by, m.remarks]),
    ]);
  };

  const exportSummary = () => downloadCsv(`stock-summary-${from}-to-${to}.csv`, [
    ['Item code', 'Part', 'Opening', 'In', 'Out', 'Adjustments', 'Closing', 'Unit price', 'Closing value'],
    ...summary.items.map((s) => [s.itemCode, s.componentName, s.opening, s.in, s.out, s.adjustments, s.closing,
      s.unitPrice ?? '', s.closingValue ?? '']),
  ]);

  const dateFilters = (
    <>
      <TextField type="date" size="small" label="From" value={from} onChange={(e) => { setFrom(e.target.value); setPage(0); }}
        InputLabelProps={{ shrink: true }} sx={{ width: 160 }} />
      <TextField type="date" size="small" label="To" value={to} onChange={(e) => { setTo(e.target.value); setPage(0); }}
        InputLabelProps={{ shrink: true }} sx={{ width: 160 }} />
      <Box sx={{ display: 'flex', gap: 0.5 }}>
        {[['7 days', 7], ['30 days', 30], ['90 days', 90], ['1 year', 365]].map(([label, n]) => (
          <Chip key={label} size="small" label={label} variant={from === daysAgo(n) && to === today() ? 'filled' : 'outlined'}
            onClick={() => { setFrom(daysAgo(n)); setTo(today()); setPage(0); }} />
        ))}
      </Box>
    </>
  );

  return (
    <Box>
      <PageHeader
        icon={BookOpenCheck}
        title="Stock Ledger"
        subtitle="Every movement of every part: why it moved, who moved it, what it was worth, and the balance after."
        breadcrumbs={[{ label: 'Inventory' }, { label: 'Stock Ledger' }]}
        actions={can(P.STOCK_ADJUST) && (
          <Button variant="contained" startIcon={<SlidersHorizontal size={16} />} onClick={() => setAdjustOpen(true)}>
            Adjust stock
          </Button>
        )}
      />

      <Card sx={{ borderRadius: '14px', border: `1px solid ${colors.border}`, boxShadow: 'none' }}>
        <Tabs value={tab} onChange={(_, v) => { setTab(v); setPage(0); }} sx={{ px: 2, borderBottom: `1px solid ${colors.border}` }}>
          <Tab label="Movements" />
          <Tab label="Stock summary" />
        </Tabs>
        <Box sx={{ p: { xs: 1.5, sm: 2.5 } }}>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

          {tab === 0 && (
            <>
              <Filters>
                <Autocomplete
                  size="small" options={components} value={selected} onChange={(_, v) => pickComponent(v)}
                  getOptionLabel={(o) => `${o.componentName}${o.itemCode ? ` (${o.itemCode})` : ''}`}
                  isOptionEqualToValue={(a, b) => a.id === b.id}
                  renderInput={(p) => <TextField {...p} label="Part" placeholder="All parts" />}
                  sx={{ width: 280 }}
                />
                {multiLocation && (
                  <TextField select size="small" label="Location" value={warehouseId || ''} onChange={(e) => pickLocation(e.target.value)} sx={{ width: 180 }}>
                    <MenuItem value="">All locations</MenuItem>
                    {locations.map((l) => <MenuItem key={l.id} value={l.id}>{l.name}{l.active ? '' : ' (off)'}</MenuItem>)}
                  </TextField>
                )}
                {dateFilters}
                <TextField select size="small" label="Direction" value={direction} onChange={(e) => { setDirection(e.target.value); setPage(0); }} sx={{ width: 130 }}>
                  <MenuItem value="">In &amp; out</MenuItem>
                  <MenuItem value="IN">In only</MenuItem>
                  <MenuItem value="OUT">Out only</MenuItem>
                </TextField>
                <TextField select size="small" label="Reason" value={reason} onChange={(e) => { setReason(e.target.value); setPage(0); }} sx={{ width: 200 }}>
                  <MenuItem value="">Any reason</MenuItem>
                  <MenuItem value="ADJUSTMENTS">All adjustments</MenuItem>
                  {multiLocation && <MenuItem value="TRANSFERS">All transfers</MenuItem>}
                  {reasons.map((r) => <MenuItem key={r.code} value={r.code}>{r.label}</MenuItem>)}
                </TextField>
                <TextField size="small" placeholder="Search remarks, person…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }}
                  InputProps={{ startAdornment: <InputAdornment position="start"><Search size={15} /></InputAdornment> }} sx={{ width: 220 }} />
                <Box sx={{ flex: 1 }} />
                <Tooltip title="Download these movements (up to 500) as CSV">
                  <span><Button size="small" startIcon={<Download size={15} />} onClick={exportMovements} disabled={!movements?.total}>CSV</Button></span>
                </Tooltip>
              </Filters>

              {selected && (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2, p: 1.5, borderRadius: '10px', bgcolor: colors.primarySoft, flexWrap: 'wrap' }}>
                  <Scale size={18} color={colors.primary} />
                  <Typography sx={{ fontWeight: 650 }}>{selected.componentName}</Typography>
                  <Typography sx={{ color: colors.textSecondary, fontSize: 13 }}>{selected.itemCode}</Typography>
                  <Typography sx={{ fontSize: 13 }}>On the shelf now: <b>{selected.quantity}</b> {selected.unit || ''}</Typography>
                  <Box sx={{ flex: 1 }} />
                  <Button size="small" startIcon={<X size={14} />} onClick={() => pickComponent(null)}>Show all parts</Button>
                </Box>
              )}

              {!movements ? <Box sx={{ py: 6, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box> : (
                <Box sx={{ overflowX: 'auto' }}>
                  <Table size="small" sx={{ minWidth: 900 }}>
                    <TableHead>
                      <TableRow>
                        <TableCell>When</TableCell>
                        <TableCell>Part</TableCell>
                        {multiLocation && <TableCell>Location</TableCell>}
                        <TableCell>Reason</TableCell>
                        <TableCell align="right">In</TableCell>
                        <TableCell align="right">Out</TableCell>
                        <TableCell align="right">Balance after</TableCell>
                        <TableCell align="right">Value</TableCell>
                        <TableCell>By</TableCell>
                        <TableCell>Details</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {movements.items.length === 0 && (
                        <TableRow><TableCell colSpan={multiLocation ? 10 : 9} sx={{ py: 5, textAlign: 'center', color: colors.textSecondary }}>
                          No stock movements match these filters.
                        </TableCell></TableRow>
                      )}
                      {movements.items.map((m) => (
                        <TableRow key={m.id} hover>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>{when(m.at)}</TableCell>
                          <TableCell>
                            <Box component="button" onClick={() => pickComponent({ id: m.componentId })}
                              sx={{ all: 'unset', cursor: 'pointer', fontWeight: 600, '&:hover': { color: colors.primary, textDecoration: 'underline' } }}>
                              {m.componentName}
                            </Box>
                            <Typography sx={{ fontSize: 12, color: colors.textMuted }}>{m.itemCode}</Typography>
                          </TableCell>
                          {multiLocation && <TableCell sx={{ fontSize: 13, whiteSpace: 'nowrap' }}>{m.warehouseName || '—'}</TableCell>}
                          <TableCell><Chip size="small" variant="outlined" color={REASON_COLORS[m.reason] || 'default'} label={m.reasonLabel} /></TableCell>
                          <TableCell align="right" sx={{ color: colors.success, fontWeight: 650 }}>
                            {m.direction === 'IN' && <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25 }}><ArrowDownLeft size={13} />{m.quantity}</Box>}
                          </TableCell>
                          <TableCell align="right" sx={{ color: colors.danger, fontWeight: 650 }}>
                            {m.direction === 'OUT' && <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25 }}><ArrowUpRight size={13} />{m.quantity}</Box>}
                          </TableCell>
                          <TableCell align="right" sx={{ fontWeight: 700 }}>{m.balanceAfter}</TableCell>
                          <TableCell align="right" sx={{ color: colors.textSecondary }}>{m.value != null ? formatCurrency(m.value) : '—'}</TableCell>
                          <TableCell sx={{ fontSize: 13 }}>{m.by || '—'}</TableCell>
                          <TableCell sx={{ fontSize: 12.5, color: colors.textSecondary, maxWidth: 280 }}>{m.remarks}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  <TablePagination
                    component="div" count={movements.total} page={page} rowsPerPage={size}
                    onPageChange={(_, p) => setPage(p)} onRowsPerPageChange={(e) => { setSize(Number(e.target.value)); setPage(0); }}
                    rowsPerPageOptions={[25, 50, 100]}
                  />
                </Box>
              )}
            </>
          )}

          {tab === 1 && (
            <>
              <Filters>
                {dateFilters}
                <TextField size="small" placeholder="Search parts…" value={q} onChange={(e) => setQ(e.target.value)}
                  InputProps={{ startAdornment: <InputAdornment position="start"><Search size={15} /></InputAdornment> }} sx={{ width: 220 }} />
                <Box sx={{ flex: 1 }} />
                <Button size="small" startIcon={<Download size={15} />} onClick={exportSummary} disabled={!summary?.items?.length}>CSV</Button>
              </Filters>
              {!summary ? <Box sx={{ py: 6, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box> : (
                <>
                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' }, gap: 1.5, mb: 2 }}>
                    {[
                      ['Received', `+${summary.totalIn}`, colors.success],
                      ['Issued', `−${summary.totalOut}`, colors.danger],
                      ['Adjustments', summary.totalAdjustments > 0 ? `+${summary.totalAdjustments}` : String(summary.totalAdjustments), colors.warning],
                      ['Closing stock value', formatCurrency(summary.closingValue), colors.primary],
                    ].map(([label, value, color]) => (
                      <Box key={label} sx={{ p: 1.75, borderRadius: '12px', border: `1px solid ${colors.border}` }}>
                        <Typography sx={{ fontSize: 12.5, color: colors.textSecondary }}>{label}</Typography>
                        <Typography sx={{ fontSize: 22, fontWeight: 700, color }}>{value}</Typography>
                      </Box>
                    ))}
                  </Box>
                  <Box sx={{ overflowX: 'auto' }}>
                    <Table size="small" sx={{ minWidth: 820 }}>
                      <TableHead>
                        <TableRow>
                          <TableCell>Part</TableCell>
                          <TableCell align="right">Opening</TableCell>
                          <TableCell align="right">In</TableCell>
                          <TableCell align="right">Out</TableCell>
                          <TableCell align="right">Adjustments</TableCell>
                          <TableCell align="right">Closing</TableCell>
                          <TableCell align="right">Closing value</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {summary.items.length === 0 && (
                          <TableRow><TableCell colSpan={7} sx={{ py: 5, textAlign: 'center', color: colors.textSecondary }}>No stock in this period.</TableCell></TableRow>
                        )}
                        {summary.items.map((s) => (
                          <TableRow key={s.componentId} hover sx={{ cursor: 'pointer' }}
                            onClick={() => { setTab(0); pickComponent({ id: s.componentId }); }}>
                            <TableCell>
                              <Typography sx={{ fontWeight: 600, fontSize: 13.5 }}>{s.componentName}</Typography>
                              <Typography sx={{ fontSize: 12, color: colors.textMuted }}>{s.itemCode}</Typography>
                            </TableCell>
                            <TableCell align="right">{s.opening}</TableCell>
                            <TableCell align="right" sx={{ color: s.in ? colors.success : colors.textMuted }}>{s.in ? `+${s.in}` : '0'}</TableCell>
                            <TableCell align="right" sx={{ color: s.out ? colors.danger : colors.textMuted }}>{s.out ? `−${s.out}` : '0'}</TableCell>
                            <TableCell align="right" sx={{ color: s.adjustments ? colors.warning : colors.textMuted }}>
                              {s.adjustments > 0 ? `+${s.adjustments}` : s.adjustments}
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700 }}>{s.closing}</TableCell>
                            <TableCell align="right">{s.closingValue != null ? formatCurrency(s.closingValue) : '—'}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </Box>
                </>
              )}
            </>
          )}
        </Box>
      </Card>

      <AdjustDialog
        open={adjustOpen} onClose={() => setAdjustOpen(false)} components={components} reasons={reasons} initial={selected}
        locations={locations.filter((l) => l.active)}
        onDone={(res) => {
          setAdjustOpen(false);
          // Approval rules (F24) may hold a large adjustment until someone approves it.
          if (res?.pending) { setToast(`${res.message}. You'll see it in Approvals.`); return; }
          setToast(`Stock adjusted: ${res.before} → ${res.after}`);
          setComponents((list) => list.map((c) => (c.id === res.componentId ? { ...c, quantity: res.after } : c)));
          if (tab === 0) loadMovements(); else loadSummary();
        }}
      />
      <Snackbar open={!!toast} autoHideDuration={4000} onClose={() => setToast('')} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity="success" variant="filled" onClose={() => setToast('')}>{toast}</Alert>
      </Snackbar>
    </Box>
  );
};

export default StockLedgerPage;
