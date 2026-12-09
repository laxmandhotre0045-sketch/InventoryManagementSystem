import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert, Autocomplete, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  IconButton, InputAdornment, MenuItem, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import {
  ScanLine, Camera, CameraOff, Search, X, ArrowDownToLine, ArrowUpFromLine, BookOpenCheck, Printer,
  Link2, Minus, Plus, Trash2, PackageSearch, AlertTriangle,
} from 'lucide-react';
import CameraScanner from './CameraScanner';
import { useAuth } from '../../auth/AuthContext';
import { P } from '../../auth/permissions';
import { assignBarcode, lookupScan } from '../../api/scanApi';
import { stockIn, stockOut } from '../../api/inventoryApi';
import { getLocations } from '../../api/warehouseApi';
import { getComponents } from '../../api/componentApi';
import { printPartLabels } from '../../utils/printPartLabels';
import { formatCurrency } from '../../utils/currency';
import { colors } from '../../theme/tokens';

const errorText = (err, fallback) => {
  const data = err.response?.data;
  if (data?.data && typeof data.data === 'object' && !Array.isArray(data.data)) return Object.values(data.data).join(' · ');
  return data?.message || fallback;
};

const MATCHED = { BARCODE: 'Barcode', ITEM_CODE: 'Item code', LINK: 'Label QR' };

/** Short beep so people know a scan registered without looking at the screen. */
const beep = (ok = true) => {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = ok ? 1150 : 300;
    g.gain.value = 0.06;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + (ok ? 0.08 : 0.25));
    o.onended = () => ctx.close();
  } catch { /* no audio: fine */ }
};

const Fact = ({ label, children }) => (
  <Box>
    <Typography sx={{ fontSize: 11.5, color: colors.textMuted }}>{label}</Typography>
    <Typography component="div" sx={{ fontWeight: 650, fontSize: 14 }}>{children}</Typography>
  </Box>
);

/**
 * The Scan window (F17). Look up a part, or scan parts one after another to receive or issue
 * them in one go. Works with the camera, a USB / Bluetooth scanner (it types into the box and
 * presses Enter) or typing the code.
 */
const ScanDialog = ({ open, onClose, initialCode, initialMode = 'LOOKUP' }) => {
  const { can } = useAuth();
  const navigate = useNavigate();
  const canMove = can(P.STOCK_ADJUST);
  const canEdit = can(P.COMPONENTS_EDIT);
  const input = useRef(null);
  const [mode, setMode] = useState('LOOKUP');
  const [text, setText] = useState('');
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [lines, setLines] = useState([]);
  const [locations, setLocations] = useState([]);
  const [locationId, setLocationId] = useState('');
  const [allParts, setAllParts] = useState(null);
  const [attachTo, setAttachTo] = useState(null);

  const focus = () => setTimeout(() => input.current?.focus(), 50);

  const addLine = useCallback((part) => {
    setLines((ls) => {
      const i = ls.findIndex((l) => l.part.id === part.id);
      if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, qty: l.qty + 1 } : l));
      return [{ part, qty: 1 }, ...ls];
    });
  }, []);

  const handleCode = useCallback(async (raw, forMode) => {
    const code = String(raw || '').trim();
    if (!code) return;
    const m = forMode || mode;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await lookupScan(code);
      setResult(res);
      setAttachTo(null);
      const found = res.matchedBy !== 'NONE';
      beep(found);
      if (found && m !== 'LOOKUP') {
        if (res.part.status === 'ARCHIVED') setError(`${res.part.componentName} is deleted. Restore it on the Components page first.`);
        else { addLine(res.part); setNotice(`+1 ${res.part.componentName}`); }
      }
    } catch (err) {
      beep(false);
      setError(errorText(err, 'Could not look that up'));
    } finally {
      setBusy(false);
      focus();
    }
  }, [mode, addLine]);

  // Fresh state every time the window opens; run the code it was opened with.
  useEffect(() => {
    if (!open) return;
    const startMode = initialMode !== 'LOOKUP' && !canMove ? 'LOOKUP' : initialMode;
    setMode(startMode);
    setText('');
    setResult(null);
    setError('');
    setNotice('');
    setLines([]);
    setAttachTo(null);
    getLocations().then((l) => setLocations(l.filter((x) => x.active))).catch(() => setLocations([]));
    if (initialCode) handleCode(initialCode, startMode);
    focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCode, initialMode]);

  const loadAllParts = () => {
    if (allParts) return;
    getComponents({ page: 0, size: 2000, sortBy: 'componentName', sortDir: 'asc' })
      .then((res) => setAllParts(res?.data?.content || res?.content || []))
      .catch(() => setAllParts([]));
  };

  const attach = async (part) => {
    setBusy(true);
    setError('');
    try {
      const res = await assignBarcode(part.id, result.code);
      setResult(res);
      setNotice(`Barcode ${res.code} is now on ${res.part.componentName}. Next time it scans straight to this part.`);
      if (mode !== 'LOOKUP') addLine(res.part);
    } catch (err) {
      setError(errorText(err, 'Could not attach the barcode'));
    } finally {
      setBusy(false);
      focus();
    }
  };

  const submitBatch = async () => {
    setBusy(true);
    setError('');
    const failed = [];
    let done = 0;
    for (const l of lines) {
      try {
        const payload = {
          componentId: l.part.id, quantity: l.qty,
          remarks: mode === 'IN' ? 'Received by scanning' : 'Issued by scanning',
          ...(locationId ? { warehouseId: Number(locationId) } : {}),
        };
        if (mode === 'IN') await stockIn(payload); else await stockOut(payload);
        done += 1;
      } catch (err) {
        failed.push({ ...l, error: errorText(err, 'Failed') });
      }
    }
    setBusy(false);
    window.dispatchEvent(new Event('inventory:changed'));
    setLines(failed);
    if (failed.length) setError(`${failed.length} line${failed.length === 1 ? '' : 's'} could not be saved — see below.`);
    if (done) setNotice(`${mode === 'IN' ? 'Received' : 'Issued'} ${done} part${done === 1 ? '' : 's'}.`);
    focus();
  };

  const part = result?.part;
  const multi = locations.length > 1;
  const low = part && part.minimumQuantity != null && part.quantity <= part.minimumQuantity;
  const totalUnits = lines.reduce((s, l) => s + l.qty, 0);
  const go = (path) => { onClose(); navigate(path); };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <ScanLine size={20} color={colors.primary} /> Scan
        <Box sx={{ flex: 1 }} />
        <IconButton size="small" onClick={onClose} aria-label="Close"><X size={18} /></IconButton>
      </DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2, pt: '4px !important' }}>
        <ToggleButtonGroup exclusive fullWidth size="small" value={mode}
          onChange={(_, v) => { if (v) { setMode(v); setNotice(''); setError(''); focus(); } }}>
          <ToggleButton value="LOOKUP"><PackageSearch size={15} style={{ marginRight: 6 }} />Look up</ToggleButton>
          <ToggleButton value="IN" disabled={!canMove}><ArrowDownToLine size={15} style={{ marginRight: 6 }} />Receive</ToggleButton>
          <ToggleButton value="OUT" disabled={!canMove}><ArrowUpFromLine size={15} style={{ marginRight: 6 }} />Issue</ToggleButton>
        </ToggleButtonGroup>

        <Box sx={{ display: 'flex', gap: 1 }}>
          <TextField
            inputRef={input} fullWidth autoFocus value={text} placeholder="Scan, or type a barcode / item code and press Enter"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleCode(text); setText(''); } }}
            InputProps={{
              startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment>,
              endAdornment: busy ? <CircularProgress size={18} /> : null,
            }}
          />
          <Tooltip title={camera ? 'Turn the camera off' : 'Scan with the camera'}>
            <Button variant={camera ? 'contained' : 'outlined'} onClick={() => { setCamera((c) => !c); focus(); }} sx={{ minWidth: 48 }}
              aria-label="Camera">
              {camera ? <CameraOff size={18} /> : <Camera size={18} />}
            </Button>
          </Tooltip>
        </Box>
        {camera && <CameraScanner onResult={(t) => handleCode(t)} />}

        {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
        {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}

        {/* ---- found ---- */}
        {mode === 'LOOKUP' && part && (
          <Box sx={{ p: 2, borderRadius: '12px', border: `1px solid ${colors.border}`, display: 'grid', gap: 1.5 }}>
            <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontWeight: 700, fontSize: 16.5 }}>{part.componentName}</Typography>
                <Typography sx={{ fontSize: 12.5, color: colors.textSecondary }}>
                  {[part.itemCode, part.category, part.barcode && `Barcode ${part.barcode}`].filter(Boolean).join(' · ')}
                </Typography>
              </Box>
              <Chip size="small" variant="outlined" label={`Matched by ${MATCHED[result.matchedBy] || result.matchedBy}`} />
            </Box>
            {part.status === 'ARCHIVED' && <Alert severity="warning" sx={{ py: 0 }}>This part is deleted (archived).</Alert>}
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1.5 }}>
              <Fact label="In stock">
                <Box component="span" sx={{ color: low ? colors.danger : undefined }}>{part.quantity} {part.unit || ''}</Box>
                {low && <AlertTriangle size={13} color={colors.danger} style={{ marginLeft: 6, verticalAlign: -1 }} />}
              </Fact>
              <Fact label="Minimum">{part.minimumQuantity ?? '—'}</Fact>
              <Fact label="Unit price">{part.unitPrice != null ? formatCurrency(part.unitPrice) : '—'}</Fact>
              <Fact label="Rack / shelf / bin">
                {[part.rackNo && `Rack ${part.rackNo}`, part.shelfNo && `S${part.shelfNo}`, part.binNo && `B${part.binNo}`].filter(Boolean).join(' · ') || '—'}
              </Fact>
            </Box>
            {multi && result.locations.length > 0 && (
              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                {result.locations.map((l) => (
                  <Chip key={l.warehouseId} size="small" variant={l.quantity > 0 ? 'filled' : 'outlined'}
                    label={`${l.name}: ${l.quantity}`} />
                ))}
              </Box>
            )}
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              {canMove && part.status !== 'ARCHIVED' && (
                <>
                  <Button size="small" variant="contained" color="success" startIcon={<ArrowDownToLine size={14} />}
                    onClick={() => { setMode('IN'); addLine(part); focus(); }}>Receive</Button>
                  <Button size="small" variant="contained" color="warning" startIcon={<ArrowUpFromLine size={14} />}
                    onClick={() => { setMode('OUT'); addLine(part); focus(); }}>Issue</Button>
                </>
              )}
              <Button size="small" startIcon={<BookOpenCheck size={14} />} onClick={() => go(`/stock-ledger?componentId=${part.id}`)}>Movements</Button>
              <Button size="small" startIcon={<Link2 size={14} />} onClick={() => go(`/components?component=${part.id}`)}>Open part</Button>
              <Button size="small" startIcon={<Printer size={14} />} onClick={() => printPartLabels([part]).catch((e) => setError(e.message))}>Label</Button>
            </Box>
          </Box>
        )}

        {/* ---- not found ---- */}
        {result && result.matchedBy === 'NONE' && (
          <Box sx={{ p: 2, borderRadius: '12px', border: `1px dashed ${colors.border}`, display: 'grid', gap: 1.25 }}>
            <Typography sx={{ fontWeight: 650 }}>
              No part has the code <Box component="span" sx={{ fontFamily: 'ui-monospace, Consolas, monospace' }}>{result.code}</Box>
            </Typography>
            {canEdit ? (
              <>
                <Typography sx={{ fontSize: 13, color: colors.textSecondary }}>
                  If it is the maker&apos;s barcode on a part you already have, attach it once and every later scan finds the part.
                </Typography>
                {result.suggestions.map((s) => (
                  <Box key={s.id} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Typography sx={{ flex: 1, fontSize: 13.5 }}>{s.componentName}
                      <Typography component="span" sx={{ color: colors.textMuted, fontSize: 12 }}> {s.itemCode} · {s.quantity} in stock</Typography>
                    </Typography>
                    <Button size="small" onClick={() => attach(s)} disabled={busy}>Attach here</Button>
                  </Box>
                ))}
                <Box sx={{ display: 'flex', gap: 1 }}>
                  <Autocomplete
                    sx={{ flex: 1 }} size="small" options={allParts || []} loading={!allParts} onOpen={loadAllParts}
                    value={attachTo} onChange={(_, v) => setAttachTo(v)}
                    getOptionLabel={(o) => `${o.componentName}${o.itemCode ? ` (${o.itemCode})` : ''}`}
                    isOptionEqualToValue={(a, b) => a.id === b.id}
                    renderInput={(params) => <TextField {...params} label="Attach to another part…" />}
                  />
                  <Button variant="outlined" disabled={!attachTo || busy} onClick={() => attach(attachTo)}>Attach</Button>
                </Box>
              </>
            ) : (
              <Typography sx={{ fontSize: 13, color: colors.textSecondary }}>Check the code, or ask someone who can edit parts to attach it.</Typography>
            )}
          </Box>
        )}

        {/* ---- receive / issue batch ---- */}
        {mode !== 'LOOKUP' && (
          <Box sx={{ display: 'grid', gap: 1 }}>
            {multi && (
              <TextField select size="small" label={mode === 'IN' ? 'Receive into' : 'Issue from'}
                value={locationId || locations.find((l) => l.isDefault)?.id || ''} onChange={(e) => setLocationId(e.target.value)}>
                {locations.map((l) => <MenuItem key={l.id} value={l.id}>{l.name}{l.isDefault ? ' (default)' : ''}</MenuItem>)}
              </TextField>
            )}
            {lines.length === 0 ? (
              <Box sx={{ py: 3, textAlign: 'center', color: colors.textSecondary, fontSize: 13.5, border: `1px dashed ${colors.border}`, borderRadius: '12px' }}>
                Scan each part — scanning the same part again adds one more.
              </Box>
            ) : lines.map((l) => (
              <Box key={l.part.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1, pl: 1.5, borderRadius: '10px', bgcolor: colors.canvas }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 600, fontSize: 13.5 }} noWrap>{l.part.componentName}</Typography>
                  <Typography sx={{ fontSize: 12, color: l.error ? colors.danger : colors.textMuted }} noWrap>
                    {l.error || `${l.part.itemCode} · ${l.part.quantity} in stock`}
                  </Typography>
                </Box>
                <IconButton size="small" aria-label="One less" onClick={() => setLines((ls) => ls.map((x) => (x.part.id === l.part.id ? { ...x, qty: Math.max(1, x.qty - 1) } : x)))}>
                  <Minus size={15} />
                </IconButton>
                <TextField size="small" type="number" value={l.qty} sx={{ width: 76 }} inputProps={{ min: 1, 'aria-label': 'Quantity' }}
                  onChange={(e) => setLines((ls) => ls.map((x) => (x.part.id === l.part.id ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x)))} />
                <IconButton size="small" aria-label="One more" onClick={() => setLines((ls) => ls.map((x) => (x.part.id === l.part.id ? { ...x, qty: x.qty + 1 } : x)))}>
                  <Plus size={15} />
                </IconButton>
                <IconButton size="small" aria-label="Remove" onClick={() => setLines((ls) => ls.filter((x) => x.part.id !== l.part.id))}>
                  <Trash2 size={15} />
                </IconButton>
              </Box>
            ))}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        {mode === 'LOOKUP' ? <Button onClick={onClose}>Close</Button> : (
          <>
            <Typography sx={{ flex: 1, pl: 1, fontSize: 13, color: colors.textSecondary }}>
              {lines.length ? `${lines.length} part${lines.length === 1 ? '' : 's'} · ${totalUnits} units` : ''}
            </Typography>
            <Button onClick={() => setLines([])} disabled={!lines.length || busy}>Clear</Button>
            <Button variant="contained" color={mode === 'IN' ? 'success' : 'warning'} disabled={!lines.length || busy} onClick={submitBatch}>
              {busy ? <CircularProgress size={18} color="inherit" /> : mode === 'IN' ? 'Receive all' : 'Issue all'}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
};

export default ScanDialog;
