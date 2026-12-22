import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, Checkbox, Chip, CircularProgress, Dialog, DialogActions, DialogContent,
  DialogTitle, FormControlLabel, IconButton, LinearProgress, MenuItem, Step, StepLabel, Stepper, TextField, Tooltip, Typography,
} from '@mui/material';
import { CheckCheck, CircuitBoard, FileSpreadsheet, FileUp, Minus, PackageMinus, Plus, ScanText, TriangleAlert } from 'lucide-react';
import { getComponents } from '../../api/componentApi';
import { getProjects } from '../../api/projectApi';
import { extractBomForUsage, recordBomUsage, USAGE_REASONS } from '../../api/usedComponentApi';
import useDebouncedValue from '../../hooks/useDebouncedValue';
import { colors } from '../../theme/tokens';
import { companyToday } from '../../utils/dates';

const GENERAL = 'general';
const ACCEPT = '.xlsx,.xls,.csv,.tsv,.txt,.pdf,.png,.jpg,.jpeg,.webp';
const STEPS = ['Upload BOM', 'Verify each part', 'Confirm'];
const CONF = {
  HIGH: { label: 'Sure match', color: colors.success, bg: colors.successSoft },
  MEDIUM: { label: 'Likely', color: colors.info, bg: colors.infoSoft },
  LOW: { label: 'Check this', color: colors.warning, bg: colors.warningSoft },
  NONE: { label: 'Not found', color: colors.danger, bg: colors.dangerSoft },
};

const newRequestId = () => (globalThis.crypto?.randomUUID
  ? globalThis.crypto.randomUUID()
  : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

/** The chip under the picker: a stock-code match says so; a BUY line says why nothing is suggested. */
const confLabel = (r) => {
  if (!r.component && r.line.buy) return { label: 'BUY — not stocked', color: colors.textSecondary, bg: colors.canvas };
  const c = CONF[r.confidence] || CONF.LOW;
  if (r.line.matchType === 'STOCK_CODE' && r.component?.id === r.line.componentId) {
    return { ...c, label: r.confidence === 'HIGH' ? `Stock code ${r.line.bomStockCode}` : `Stock code ${r.line.bomStockCode} · check` };
  }
  return c;
};

/** What the part is: type, value, package, part number — the reference designators only say where it goes. */
const partText = (l) => [l.bomType, l.bomValue, l.bomPackage, l.bomPart, l.bomName && l.bomName !== l.bomValue ? l.bomName : null]
  .filter(Boolean).join(' · ');
/** Kept in the usage note: the part first, then where it sits on the board. */
const bomText = (l) => [partText(l), l.designators && `refs ${l.designators}`].filter(Boolean).join(' · ');

/** A line from the server → editable verify row. Nothing starts confirmed: the user checks every one. */
const toRow = (l, i) => {
  const options = [];
  if (l.componentId) {
    options.push({
      id: l.componentId, componentName: l.componentName, itemCode: l.itemCode, quantity: l.inStock, confidence: l.confidence,
      category: l.category, type: l.type, value: l.value, description: l.description, rackNo: l.rackNo,
      shelfNo: l.shelfNo, binNo: l.binNo, location: l.location, unit: l.unit, note: l.note,
    });
  }
  for (const a of l.alternatives || []) {
    if (!options.some((o) => o.id === a.componentId)) {
      options.push({
        id: a.componentId, componentName: a.componentName, itemCode: a.itemCode, quantity: a.inStock, confidence: a.confidence,
        category: a.category, type: a.type, value: a.value, description: a.description, rackNo: a.rackNo,
        shelfNo: a.shelfNo, binNo: a.binNo, location: a.location, unit: a.unit, note: a.note,
      });
    }
  }
  return {
    key: `${l.rowNumber}-${i}`,
    line: l,
    component: options[0] || null,
    suggestions: options,
    perBoard: l.quantityPerBoard || 1,
    qty: l.requiredQuantity || l.quantityPerBoard || 1,
    qtyEdited: false, // typed by hand: changing the board count leaves it alone
    confirmed: false,
    confidence: l.componentId ? (l.confidence || 'LOW') : 'NONE',
  };
};

/** "Capacitor › SMD › 0.1uF" — where the stock item is filed. */
const pathOf = (c) => [c.category || c.categoryName, c.type, c.value].filter(Boolean).join(' › ');
/** "Y-S3-B2" (drawer) or the free-text location. */
const whereOf = (c) => (c.rackNo
  ? (c.shelfNo && c.binNo ? `${c.rackNo}-S${c.shelfNo}-B${c.binNo}` : `Rack ${c.rackNo}`)
  : (c.location || null));

/** Everything about the stock item chosen for a line, so a generic name like "0.1UF" can be told apart. */
const PartDetails = ({ c }) => {
  const [more, setMore] = useState(false);
  if (!c) return null;
  const desc = (c.description || '').trim();
  const long = desc.length > 140;
  return (
    <Box sx={{ mt: 0.75, p: 1, borderRadius: 1.5, bgcolor: colors.canvas, border: `1px solid ${colors.border}` }}>
      <Typography sx={{ fontSize: '0.72rem', color: colors.textSecondary }}>
        {[pathOf(c), c.itemCode].filter(Boolean).join(' · ') || 'No category / type / value recorded'}
      </Typography>
      {desc ? (
        <Typography sx={{ fontSize: '0.74rem', color: colors.textPrimary, mt: 0.25, whiteSpace: 'pre-line' }}>
          {long && !more ? `${desc.slice(0, 140)}…` : desc}
          {long && (
            <Box component="span" onClick={() => setMore((v) => !v)}
              sx={{ ml: 0.5, color: colors.primary, cursor: 'pointer', fontWeight: 600 }}>{more ? 'less' : 'more'}</Box>
          )}
        </Typography>
      ) : (
        <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted, mt: 0.25, fontStyle: 'italic' }}>No description recorded for this item.</Typography>
      )}
      <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted, mt: 0.25 }}>
        {[whereOf(c) && `at ${whereOf(c)}`, `${c.quantity ?? 0} ${c.unit || 'pcs'} in stock`].filter(Boolean).join(' · ')}
      </Typography>
    </Box>
  );
};

/** Component chooser for one BOM line: the matcher's suggestions first, then a live search. */
const PartPicker = ({ value, suggestions, onChange }) => {
  const [text, setText] = useState('');
  const debounced = useDebouncedValue(text, 250);
  const [found, setFound] = useState([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!debounced.trim()) { setFound([]); return undefined; }
    let live = true;
    setLoading(true);
    getComponents({ page: 0, size: 25, keyword: debounced.trim() })
      .then((r) => { if (live) setFound((r.data?.content || []).filter((c) => c.status !== 'ARCHIVED')); })
      .catch(() => { if (live) setFound([]); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [debounced]);
  const options = useMemo(() => {
    const out = suggestions.map((s) => ({ ...s, group: 'Suggested by the BOM match' }));
    for (const c of found) if (!out.some((o) => o.id === c.id)) out.push({ ...c, group: 'Search results' });
    return out;
  }, [suggestions, found]);
  return (
    <Autocomplete
      size="small" value={value} options={options} groupBy={(o) => o.group || ''}
      onChange={(_, v) => onChange(v)} inputValue={text} onInputChange={(_, v, why) => why === 'input' && setText(v)}
      onClose={() => setText('')}
      getOptionLabel={(o) => (o ? `${o.componentName}${o.itemCode ? ` · ${o.itemCode}` : ''}` : '')}
      isOptionEqualToValue={(a, b) => a.id === b.id} filterOptions={(x) => x} loading={loading}
      renderOption={(props, o) => (
        <li {...props} key={`${o.group}-${o.id}`}>
          <Box sx={{ minWidth: 0 }}>
            <Typography noWrap sx={{ fontSize: '0.82rem', fontWeight: 600 }}>{o.componentName}</Typography>
            <Typography noWrap sx={{ fontSize: '0.7rem', color: colors.textSecondary }}>
              {[pathOf(o), o.itemCode, `${o.quantity ?? 0} in stock`, whereOf(o), o.confidence && CONF[o.confidence]?.label].filter(Boolean).join(' · ')}
            </Typography>
            {o.description && (
              <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                {o.description}
              </Typography>
            )}
          </Box>
        </li>
      )}
      renderInput={(params) => <TextField {...params} placeholder="Choose the inventory part" />}
      sx={{ minWidth: 240 }}
    />
  );
};

/**
 * Record used components from a BOM. 1) upload an Excel / CSV BOM, or a photo / PDF read by
 * OCR; 2) every line is matched to inventory and the user verifies each one — right part,
 * right quantity — and ticks it; 3) a final confirm marks the ticked lines as used, all or
 * nothing. Unticked lines are left alone.
 *
 * `project` fixes the project (opened from a project); otherwise the user chooses one or general stock.
 */
const BomUsageDialog = ({ open, onClose, onDone, project = null }) => {
  const [step, setStep] = useState(0);
  const [file, setFile] = useState(null);
  const [boards, setBoards] = useState(1);
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState(GENERAL);
  const [reason, setReason] = useState('USED');
  const [date, setDate] = useState(companyToday());
  const [note, setNote] = useState('');
  const [reading, setReading] = useState(false);
  const [result, setResult] = useState(null);
  const [rows, setRows] = useState([]);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [shortages, setShortages] = useState([]);
  const requestId = useRef(newRequestId());
  const fileRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setStep(0); setFile(null); setBoards(1); setReason('USED'); setDate(companyToday()); setNote('');
    setResult(null); setRows([]); setChecked(false); setError(''); setShortages([]);
    setProjectId(project ? project.id : GENERAL);
    requestId.current = newRequestId();
    if (!project) {
      getProjects({ page: 0, size: 200, sortBy: 'projectName', sortDir: 'asc' })
        .then((r) => setProjects(r.data?.content || [])).catch(() => setProjects([]));
    }
  }, [open, project]);

  const isPhoto = file && /\.(pdf|png|jpe?g|webp)$/i.test(file.name);

  const read = async () => {
    setReading(true); setError('');
    try {
      const res = await extractBomForUsage(file, Number(boards) || 1);
      const data = res?.data;
      setResult(data);
      setRows((data?.lines || []).map(toRow));
      setStep(1);
    } catch (err) {
      setError(err.response?.data?.message || (err.code === 'ECONNABORTED' ? 'Reading the BOM took too long — try a smaller or sharper file.' : 'Could not read this BOM.'));
    } finally {
      setReading(false);
    }
  };

  const update = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  /** Boards changed: every line becomes per-board quantity × boards (hand-typed ones stay). */
  const changeBoards = (value) => {
    const n = Math.max(1, Math.min(100000, Math.floor(Number(value)) || 1));
    setBoards(n);
    setRows((rs) => rs.map((r) => (r.qtyEdited ? r : { ...r, qty: r.perBoard * n })));
  };

  // Stock needed per part across all ticked lines (two lines may use the same part).
  const needByPart = useMemo(() => {
    const m = new Map();
    for (const r of rows) if (r.confirmed && r.component) m.set(r.component.id, (m.get(r.component.id) || 0) + (Number(r.qty) || 0));
    return m;
  }, [rows]);
  const short = (r) => r.component && (needByPart.get(r.component.id) || Number(r.qty) || 0) > (r.component.quantity ?? 0);

  const confirmed = rows.filter((r) => r.confirmed);
  const blockers = confirmed.filter((r) => !r.component || !(Number(r.qty) >= 1) || short(r));
  const totalPcs = confirmed.reduce((s, r) => s + (Number(r.qty) || 0), 0);
  const sureRows = rows.filter((r) => r.confidence === 'HIGH' && r.component && !short(r));

  const save = async () => {
    setSaving(true); setError(''); setShortages([]);
    try {
      const res = await recordBomUsage({
        clientRequestId: requestId.current,
        fileName: file?.name,
        extraction: result?.extraction,
        boards: Number(boards) || 1,
        projectId: projectId === GENERAL ? null : projectId,
        reason,
        note: note.trim() || null,
        usageDate: projectId === GENERAL ? null : date,
        lines: confirmed.map((r) => ({ componentId: r.component.id, quantity: Number(r.qty), bomRef: bomText(r.line).slice(0, 200) })),
      });
      onDone?.(res?.message || 'BOM recorded as used', res?.data);
    } catch (err) {
      const data = err.response?.data;
      if (err.response?.status === 409 && Array.isArray(data?.data)) {
        setShortages(data.data);
        setStep(1);
      }
      setError(data?.message === 'Validation failed' && data?.data ? Object.values(data.data).join(' · ') : (data?.message || 'Could not record the BOM'));
      // A real failure took nothing out, so a new attempt is a new request.
      if (err.response && err.response.status < 500) requestId.current = newRequestId();
    } finally {
      setSaving(false);
    }
  };

  const projectName = project ? project.projectName : (projects.find((p) => p.id === projectId)?.projectName);

  return (
    <Dialog open={open} onClose={() => !saving && !reading && onClose()} maxWidth={step === 1 ? 'lg' : 'sm'} fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <FileSpreadsheet size={20} /> Record used components from a BOM
      </DialogTitle>
      <DialogContent sx={{ pt: '4px !important' }}>
        <Stepper activeStep={step} sx={{ mb: 2.5 }}>
          {STEPS.map((s) => <Step key={s}><StepLabel>{s}</StepLabel></Step>)}
        </Stepper>

        {step === 0 && (
          <Box sx={{ display: 'grid', gap: 2 }}>
            <Box onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files?.[0]) setFile(e.dataTransfer.files[0]); }}
              sx={{
                p: 3, borderRadius: 2, border: `2px dashed ${file ? colors.primary : colors.borderStrong}`, textAlign: 'center',
                cursor: 'pointer', bgcolor: file ? colors.primarySoft : colors.canvas,
              }}>
              <input ref={fileRef} type="file" hidden accept={ACCEPT} onChange={(e) => e.target.files?.[0] && setFile(e.target.files[0])} />
              <FileUp size={26} color={colors.primary} />
              <Typography sx={{ fontWeight: 600, mt: 1 }}>{file ? file.name : 'Choose or drop the BOM'}</Typography>
              <Typography sx={{ fontSize: '0.78rem', color: colors.textSecondary }}>
                Excel / CSV is read by its columns. A photo, scan or PDF is read by OCR.
              </Typography>
              <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted, mt: 0.5 }}>
                Best layout: Qty · Reference(s) · Part / value · Package · Board side · Stock (your item code, or BUY) · Notes
              </Typography>
            </Box>
            {isPhoto && (
              <Alert severity="info" icon={<ScanText size={18} />} sx={{ py: 0 }}>
                This will be read by OCR (takes up to a minute). You check every line before anything leaves stock.
              </Alert>
            )}
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '120px 1fr' }, gap: 1.5 }}>
              <TextField label="Number of boards" type="number" value={boards} inputProps={{ min: 1, max: 100000 }}
                onChange={(e) => setBoards(e.target.value)} onBlur={(e) => setBoards(Math.max(1, Math.floor(Number(e.target.value)) || 1))}
                helperText="Each BOM qty × boards (can change later)" />
              {project ? (
                <TextField label="Project" value={project.projectName} disabled />
              ) : (
                <TextField select label="Used in" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                  <MenuItem value={GENERAL}>No project — general stock</MenuItem>
                  {projects.map((p) => <MenuItem key={p.id} value={p.id}>{p.projectName}</MenuItem>)}
                </TextField>
              )}
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
              <TextField select label="Reason" value={reason} onChange={(e) => setReason(e.target.value)}
                helperText={USAGE_REASONS.find((r) => r.value === reason)?.hint}>
                {USAGE_REASONS.map((r) => <MenuItem key={r.value} value={r.value}>{r.label}</MenuItem>)}
              </TextField>
              {projectId !== GENERAL && (
                <TextField label="Date used" type="date" value={date} onChange={(e) => setDate(e.target.value)}
                  inputProps={{ max: companyToday() }} InputLabelProps={{ shrink: true }} />
              )}
            </Box>
            <TextField label={reason === 'OTHER' ? 'Note (required)' : 'Note (optional)'} value={note} onChange={(e) => setNote(e.target.value)}
              inputProps={{ maxLength: 500 }} placeholder="e.g. EMS gateway rev B, 5 boards" />
            {reading && <LinearProgress />}
          </Box>
        )}

        {step === 1 && result && (
          <Box sx={{ display: 'grid', gap: 1.5 }}>
            <Box sx={{
              display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', p: 1.25, borderRadius: 2,
              border: `1px solid ${colors.primary}40`, bgcolor: colors.primarySoft,
            }}>
              <CircuitBoard size={18} color={colors.primary} />
              <Typography sx={{ fontWeight: 700, fontSize: '0.88rem' }}>Boards built</Typography>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <IconButton size="small" aria-label="One board less" disabled={Number(boards) <= 1}
                  onClick={() => changeBoards(Number(boards) - 1)}><Minus size={16} /></IconButton>
                <TextField size="small" type="number" value={boards} onChange={(e) => changeBoards(e.target.value)}
                  inputProps={{ min: 1, max: 100000, 'aria-label': 'Number of boards', style: { textAlign: 'center', width: 64 } }}
                  sx={{ bgcolor: '#fff' }} />
                <IconButton size="small" aria-label="One board more" onClick={() => changeBoards(Number(boards) + 1)}><Plus size={16} /></IconButton>
              </Box>
              {[5, 10, 25, 50, 100].map((n) => (
                <Chip key={n} size="small" label={`×${n}`} clickable onClick={() => changeBoards(n)}
                  color={Number(boards) === n ? 'primary' : 'default'} variant={Number(boards) === n ? 'filled' : 'outlined'} />
              ))}
              <Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary, flex: 1, minWidth: 180 }}>
                Every line's quantity = qty per board × {boards}. One resistor per board × {boards} boards takes {boards} out.
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
              <Chip size="small" icon={result.extraction === 'OCR' ? <ScanText size={13} /> : <FileSpreadsheet size={13} />}
                label={result.extraction === 'OCR' ? 'Read by OCR' : `Read from ${result.sheetName ? `sheet ${result.sheetName}` : 'file columns'}`} />
              <Typography sx={{ fontSize: '0.8rem', color: colors.textSecondary, flex: 1 }}>
                {rows.length} line(s) · <b>{confirmed.length} verified</b> · {totalPcs} pcs. Tick only the lines that are really the part used.
              </Typography>
              <Button size="small" startIcon={<CheckCheck size={15} />} disabled={!sureRows.length}
                onClick={() => setRows((rs) => rs.map((r) => (sureRows.includes(r) ? { ...r, confirmed: true } : r)))}>
                Tick the {sureRows.length} sure match(es)
              </Button>
              <Button size="small" color="inherit" onClick={() => setRows((rs) => rs.map((r) => ({ ...r, confirmed: false })))}>Untick all</Button>
            </Box>
            {(result.warnings || []).map((w) => <Alert key={w} severity="warning" sx={{ py: 0 }}>{w}</Alert>)}
            {shortages.length > 0 && (
              <Alert severity="error">
                Nothing was taken out. Fix these and confirm again:
                {shortages.map((s) => (
                  <Box key={s.componentId}>• {s.componentName}: {s.reason === 'ARCHIVED' ? 'deleted (archived)' : `need ${s.requested}, ${s.available} in stock`}</Box>
                ))}
              </Alert>
            )}
            <Box sx={{ maxHeight: '55vh', overflowY: 'auto', border: `1px solid ${colors.border}`, borderRadius: 2 }}>
              {rows.map((r) => {
                const c = confLabel(r);
                const bad = r.confirmed && (!r.component || short(r));
                return (
                  <Box key={r.key} sx={{
                    display: 'grid', gridTemplateColumns: { xs: '36px 1fr', md: '36px minmax(200px, 1.1fr) minmax(240px, 1.3fr) 90px 110px' },
                    gap: 1.25, alignItems: 'center', p: 1.25, borderBottom: `1px solid ${colors.border}`,
                    bgcolor: bad ? colors.dangerSoft : r.confirmed ? colors.successSoft : 'transparent',
                  }}>
                    <Tooltip title={r.component ? 'I checked: this is the part used' : 'Choose the inventory part first'}>
                      <span>
                        <Checkbox checked={r.confirmed} disabled={!r.component}
                          onChange={(e) => update(r.key, { confirmed: e.target.checked })} />
                      </span>
                    </Tooltip>
                    <Box sx={{ minWidth: 0 }}>
                      <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', alignItems: 'center' }}>
                        {r.line.bomType && <Chip size="small" label={r.line.bomType} sx={{ height: 18, fontSize: '0.65rem', fontWeight: 600 }} />}
                        {r.line.bomPackage && (
                          <Chip size="small" label={r.line.bomPackage}
                            sx={{ height: 18, fontSize: '0.65rem', fontWeight: 600, bgcolor: colors.primarySoft, color: colors.primary }} />
                        )}
                        {r.line.bomSide && (
                          <Chip size="small" variant="outlined" label={r.line.bomSide} sx={{ height: 18, fontSize: '0.65rem' }} />
                        )}
                        {r.line.bomStockCode && (
                          <Chip size="small" label={r.line.buy ? r.line.bomStockCode : `Stock ${r.line.bomStockCode}`}
                            sx={{ height: 18, fontSize: '0.65rem', fontWeight: 700, fontFamily: 'ui-monospace, Consolas, monospace',
                              bgcolor: r.line.buy ? colors.warningSoft : colors.successSoft, color: r.line.buy ? colors.warning : colors.success }} />
                        )}
                      </Box>
                      <Typography sx={{ fontSize: '0.85rem', fontWeight: 700, mt: 0.25 }}>
                        {r.line.bomValue || r.line.bomPart || r.line.bomName || '—'}
                      </Typography>
                      {(r.line.bomPart && r.line.bomPart !== r.line.bomValue) && (
                        <Typography sx={{ fontSize: '0.72rem', color: colors.textSecondary, fontFamily: 'ui-monospace, Consolas, monospace' }}>{r.line.bomPart}</Typography>
                      )}
                      <Typography sx={{ fontSize: '0.68rem', color: colors.textMuted }}>
                        Row {r.line.rowNumber}{r.line.designators ? ` · refs ${r.line.designators}` : ''}
                      </Typography>
                      {r.line.bomNote && (
                        <Typography title={r.line.bomNote} sx={{
                          fontSize: '0.7rem', color: colors.textSecondary, fontStyle: 'italic', mt: 0.25,
                          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                        }}>
                          BOM note: {r.line.bomNote}
                        </Typography>
                      )}
                    </Box>
                    <Box sx={{ minWidth: 0, gridColumn: { xs: '2', md: 'auto' } }}>
                      <PartPicker value={r.component} suggestions={r.suggestions}
                        onChange={(v) => update(r.key, { component: v, confirmed: false, confidence: v ? (v.confidence || 'MEDIUM') : 'NONE' })} />
                      <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center', mt: 0.5, flexWrap: 'wrap' }}>
                        <Chip size="small" label={c.label} sx={{ height: 18, fontSize: '0.65rem', bgcolor: c.bg, color: c.color, fontWeight: 600 }} />
                        {r.component && (
                          <Typography sx={{ fontSize: '0.7rem', color: short(r) ? colors.danger : colors.textSecondary }}>
                            {r.component.quantity ?? 0} in stock{short(r) ? ' — not enough' : ''}
                          </Typography>
                        )}
                        {r.component?.type && (
                          <Typography sx={{ fontSize: '0.7rem', color: colors.textSecondary }}>· stock: {r.component.type}</Typography>
                        )}
                      </Box>
                      <PartDetails c={r.component} />
                      {(r.component?.note || (r.line.note && (r.line.buy ? !r.component : r.component?.id === r.line.componentId))) && (
                        <Typography sx={{ fontSize: '0.7rem', color: colors.warning, mt: 0.25, display: 'flex', gap: 0.5, alignItems: 'flex-start' }}>
                          <TriangleAlert size={12} style={{ marginTop: 2, flex: 'none' }} /> {r.component?.note || r.line.note}
                        </Typography>
                      )}
                    </Box>
                    <TextField size="small" type="number" label="Qty" value={r.qty} inputProps={{ min: 1 }}
                      onChange={(e) => update(r.key, { qty: e.target.value, qtyEdited: true })}
                      sx={{ gridColumn: { xs: '2', md: 'auto' }, maxWidth: 110 }} />
                    <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted, gridColumn: { xs: '2', md: 'auto' } }}>
                      {r.qtyEdited
                        ? <>set by hand · <Box component="span" sx={{ cursor: 'pointer', textDecoration: 'underline' }}
                            onClick={() => update(r.key, { qty: r.perBoard * (Number(boards) || 1), qtyEdited: false })}>reset to {r.perBoard} × {boards}</Box></>
                        : `${r.perBoard} / board × ${boards} board${Number(boards) === 1 ? '' : 's'} = ${r.perBoard * (Number(boards) || 1)}`}
                    </Typography>
                  </Box>
                );
              })}
            </Box>
          </Box>
        )}

        {step === 2 && (
          <Box sx={{ display: 'grid', gap: 1.5 }}>
            <Alert severity="warning" icon={<PackageMinus size={18} />}>
              These <b>{confirmed.length}</b> part(s), <b>{totalPcs} pcs</b> for <b>{boards} board{Number(boards) === 1 ? '' : 's'}</b>, will be taken out of stock as
              {' '}<b>{USAGE_REASONS.find((x) => x.value === reason)?.label.toLowerCase()}</b>
              {projectName ? <> in <b>{projectName}</b></> : <> from <b>general stock</b></>}. {rows.length - confirmed.length} unticked line(s) are left alone.
            </Alert>
            <Box sx={{ maxHeight: '40vh', overflowY: 'auto', display: 'grid', gap: 0.5 }}>
              {confirmed.map((r) => (
                <Box key={r.key} sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, fontSize: '0.82rem', py: 0.5, borderBottom: `1px dashed ${colors.border}` }}>
                  <Box sx={{ minWidth: 0 }}>
                    <b>{r.component.componentName}</b>
                    {(pathOf(r.component) || r.component.description) && (
                      <Box sx={{ fontSize: '0.72rem', color: colors.textSecondary }}>
                        {[pathOf(r.component), r.component.description && r.component.description.slice(0, 120)].filter(Boolean).join(' — ')}
                      </Box>
                    )}
                    <Box sx={{ fontSize: '0.72rem', color: colors.textMuted }}>BOM: {partText(r.line) || `row ${r.line.rowNumber}`}</Box>
                  </Box>
                  <Box sx={{ whiteSpace: 'nowrap' }}>{r.qty} pcs <Box component="span" sx={{ color: colors.textMuted }}>({(r.component.quantity ?? 0) - (Number(r.qty) || 0)} left)</Box></Box>
                </Box>
              ))}
            </Box>
            <FormControlLabel control={<Checkbox checked={checked} onChange={(e) => setChecked(e.target.checked)} />}
              label="I have checked that these are the components that were used." />
          </Box>
        )}

        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions>
        {step > 0 && <Button variant="text" onClick={() => { setStep(step - 1); setChecked(false); }} disabled={saving}>Back</Button>}
        <Box sx={{ flex: 1 }} />
        <Button variant="text" onClick={onClose} disabled={saving || reading}>Cancel</Button>
        {step === 0 && (
          <Button variant="contained" onClick={read} disabled={!file || reading || (reason === 'OTHER' && !note.trim())}
            startIcon={reading ? <CircularProgress size={14} color="inherit" /> : <ScanText size={16} />}>
            {reading ? 'Reading…' : 'Read & match parts'}
          </Button>
        )}
        {step === 1 && (
          <Button variant="contained" onClick={() => { setError(''); setStep(2); }} disabled={!confirmed.length || blockers.length > 0}>
            {blockers.length ? `Fix ${blockers.length} line(s)` : `Review ${confirmed.length} verified line(s)`}
          </Button>
        )}
        {step === 2 && (
          <Button variant="contained" color="error" onClick={save} disabled={!checked || saving}
            startIcon={saving ? <CircularProgress size={14} color="inherit" /> : <PackageMinus size={16} />}>
            {saving ? 'Saving…' : `Mark ${confirmed.length} part(s) as used`}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};

export default BomUsageDialog;
