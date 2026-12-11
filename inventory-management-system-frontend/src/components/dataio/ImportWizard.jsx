import { useMemo, useRef, useState } from 'react';
import {
  Dialog, DialogContent, DialogActions, Box, Typography, Button, IconButton, MenuItem, TextField, Alert, LinearProgress,
  ToggleButtonGroup, ToggleButton, Tooltip,
} from '@mui/material';
import { keyframes } from '@mui/system';
import {
  X, UploadCloud, FileSpreadsheet, Columns3, ListChecks, PartyPopper, Check, AlertTriangle, Plus, RefreshCw, Minus, Download, ArrowRight,
} from 'lucide-react';
import { previewImport, runImport, downloadTemplate } from '../../api/dataIoApi';
import { downloadCsv } from '../../utils/csv';
import { colors, fade } from '../../theme/tokens';

const float = keyframes`0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); }`;
const pop = keyframes`0% { transform: scale(.4); opacity: 0; } 60% { transform: scale(1.15); } 100% { transform: scale(1); opacity: 1; }`;
const rise = keyframes`from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; }`;

const ACTIONS = {
  CREATE: { label: 'New', color: '#3C8C6A', icon: Plus },
  UPDATE: { label: 'Update', color: '#3D74C4', icon: RefreshCw },
  UNCHANGED: { label: 'No change', color: '#7B8494', icon: Minus },
  ERROR: { label: 'Error', color: '#C1524A', icon: AlertTriangle },
};

const STEPS = [
  { label: 'Upload', icon: UploadCloud },
  { label: 'Match columns', icon: Columns3 },
  { label: 'Check', icon: ListChecks },
  { label: 'Done', icon: PartyPopper },
];

const errorText = (err, fallback) => err?.response?.data?.message || fallback;

const Stepper = ({ step, color }) => (
  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 3, py: 2, borderBottom: `1px solid ${colors.border}` }}>
    {STEPS.map((s, i) => {
      const done = i < step;
      const on = i === step;
      return (
        <Box key={s.label} sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: i < STEPS.length - 1 ? 1 : 'none' }}>
          <Box sx={{
            width: 30, height: 30, borderRadius: '50%', display: 'grid', placeItems: 'center', flexShrink: 0,
            bgcolor: done || on ? color : colors.hover, color: done || on ? '#fff' : colors.textMuted,
            boxShadow: on ? `0 0 0 4px ${fade(color, 0.2)}` : 'none', transition: 'all .3s',
          }}>
            {done ? <Check size={15} /> : <s.icon size={15} />}
          </Box>
          <Typography sx={{ fontSize: '0.8125rem', fontWeight: on ? 700 : 550, color: on ? colors.textPrimary : colors.textMuted, whiteSpace: 'nowrap' }}>{s.label}</Typography>
          {i < STEPS.length - 1 && (
            <Box sx={{ flex: 1, height: 3, borderRadius: 2, bgcolor: colors.border, overflow: 'hidden', minWidth: 20 }}>
              <Box sx={{ height: '100%', width: done ? '100%' : 0, bgcolor: color, transition: 'width .5s ease' }} />
            </Box>
          )}
        </Box>
      );
    })}
  </Box>
);

/**
 * Four-step import: upload a file, check which column feeds each field (pre-matched by the
 * server), see what every row will do, then import. Nothing is saved until the last step.
 */
const ImportWizard = ({ open, dataset, onClose, onImported }) => {
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const [mapping, setMapping] = useState({});
  const [check, setCheck] = useState(null);
  const [result, setResult] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const [drag, setDrag] = useState(false);
  const inputRef = useRef(null);
  const color = dataset?.color || colors.primary;

  const reset = () => {
    setStep(0); setBusy(false); setError(''); setPreview(null); setMapping({}); setCheck(null); setResult(null); setFilter('ALL');
  };
  const close = () => { if (!busy) { reset(); onClose(); } };

  const upload = async (file) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const p = await previewImport(dataset.type, file);
      setPreview(p);
      setMapping(p.mapping);
      setStep(1);
    } catch (err) {
      setError(errorText(err, 'Could not read the file'));
    } finally {
      setBusy(false);
    }
  };

  const payload = (dryRun) => ({ type: dataset.type, mapping, rows: preview.rows, rowNumbers: preview.rowNumbers, dryRun });

  const runCheck = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await runImport(payload(true));
      setCheck(r);
      setFilter(r.errors ? 'ERROR' : 'ALL');
      setStep(2);
    } catch (err) {
      setError(errorText(err, 'Could not check the file'));
    } finally {
      setBusy(false);
    }
  };

  const runReal = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await runImport(payload(false));
      setResult(r);
      setStep(3);
      onImported?.(r);
    } catch (err) {
      setError(errorText(err, 'Import failed: nothing was saved'));
    } finally {
      setBusy(false);
    }
  };

  const missing = (preview?.fields || []).filter((f) => f.required && (mapping[f.key] ?? -1) < 0);
  const rows = useMemo(() => (check?.rows || []).filter((r) => filter === 'ALL' || r.action === filter), [check, filter]);
  const errorReport = () => downloadCsv(`${dataset.type.toLowerCase()}-import-errors.csv`, [
    ['Row', 'Item', 'Problem'],
    ...check.rows.filter((r) => r.action === 'ERROR').map((r) => [r.row, r.label, r.messages.join('; ')]),
  ]);

  const willSave = check ? check.creates + check.updates : 0;

  return (
    <Dialog open={open} onClose={close} maxWidth="lg" fullWidth PaperProps={{ sx: { height: { md: '86vh' }, display: 'flex', flexDirection: 'column' } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 3, py: 2, background: `linear-gradient(120deg, ${fade(color, 0.16)}, transparent 70%)` }}>
        <Box sx={{ width: 38, height: 38, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: color, color: '#fff' }}>
          {dataset && <dataset.icon size={19} />}
        </Box>
        <Box sx={{ flex: 1 }}>
          <Typography sx={{ fontWeight: 700, fontSize: '1.0625rem' }}>Import {dataset?.title.toLowerCase()}</Typography>
          <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{preview ? `${preview.fileName} · ${preview.rows.length} rows` : 'Excel (.xlsx, .xls) or CSV'}</Typography>
        </Box>
        <IconButton onClick={close} disabled={busy}><X size={18} /></IconButton>
      </Box>
      <Stepper step={step} color={color} />
      {busy && <LinearProgress sx={{ '& .MuiLinearProgress-bar': { bgcolor: color } }} />}

      <DialogContent sx={{ flex: 1, overflowY: 'auto', p: 3 }}>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

        {step === 0 && (
          <Box>
            <Box
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files?.[0]); }}
              sx={{
                border: `2px dashed ${drag ? color : colors.border}`, borderRadius: 3, py: 7, textAlign: 'center', cursor: 'pointer',
                bgcolor: drag ? fade(color, 0.08) : colors.canvas, transition: 'all .2s', '&:hover': { borderColor: color, bgcolor: fade(color, 0.05) },
              }}>
              <Box sx={{ display: 'inline-grid', placeItems: 'center', width: 72, height: 72, borderRadius: '50%', bgcolor: fade(color, 0.14), color, animation: `${float} 2.6s ease-in-out infinite` }}>
                <FileSpreadsheet size={34} />
              </Box>
              <Typography sx={{ fontWeight: 700, mt: 2 }}>{busy ? 'Reading the file…' : 'Drop your file here, or click to choose'}</Typography>
              <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted, mt: 0.5 }}>Excel or CSV, up to 5,000 rows. The first row should hold the column names.</Typography>
              <input ref={inputRef} type="file" hidden accept=".xlsx,.xls,.xlsm,.csv,.tsv,.txt" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mt: 2.5, p: 1.5, borderRadius: 2, border: `1px solid ${colors.border}` }}>
              <Download size={18} color={color} />
              <Typography sx={{ flex: 1, fontSize: '0.8125rem' }}>
                Starting from scratch? Download the template: it has the right columns, an example row and a &quot;How to fill&quot; sheet.
              </Typography>
              <Button size="small" variant="outlined" onClick={() => downloadTemplate(dataset.type)}>Template</Button>
            </Box>
          </Box>
        )}

        {step === 1 && preview && (
          <Box>
            <Typography sx={{ fontSize: '0.875rem', color: colors.textSecondary, mb: 2 }}>
              We matched your columns automatically. Check each field and change anything that&apos;s wrong. Fields set to &quot;Don&apos;t import&quot; are left as they are.
            </Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 1.25 }}>
              {preview.fields.map((f, i) => {
                const col = mapping[f.key] ?? -1;
                const samples = col >= 0 ? preview.rows.slice(0, 3).map((r) => r[col]).filter(Boolean) : [];
                const bad = f.required && col < 0;
                return (
                  <Box key={f.key} sx={{
                    display: 'grid', gridTemplateColumns: '150px 1fr', gap: 1.5, alignItems: 'center', p: 1.25, borderRadius: 2,
                    border: `1px solid ${bad ? colors.danger : col >= 0 ? fade(color, 0.45) : colors.border}`,
                    bgcolor: col >= 0 ? fade(color, 0.05) : 'transparent', animation: `${rise} .35s ease both`, animationDelay: `${i * 0.025}s`,
                  }}>
                    <Box>
                      <Typography sx={{ fontSize: '0.8125rem', fontWeight: 650 }}>
                        {f.label}{f.required && <span style={{ color: colors.danger }}> *</span>}
                      </Typography>
                      {f.hint && <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted, lineHeight: 1.3 }}>{f.hint}</Typography>}
                    </Box>
                    <Box sx={{ minWidth: 0 }}>
                      <TextField select size="small" fullWidth value={col} error={bad}
                        onChange={(e) => setMapping({ ...mapping, [f.key]: Number(e.target.value) })}>
                        <MenuItem value={-1}><em>Don&apos;t import</em></MenuItem>
                        {preview.headers.map((h, idx) => <MenuItem key={idx} value={idx}>{h}</MenuItem>)}
                      </TextField>
                      {samples.length > 0 && (
                        <Typography noWrap sx={{ fontSize: '0.6875rem', color: colors.textMuted, mt: 0.4 }}>e.g. {samples.join(' · ')}</Typography>
                      )}
                    </Box>
                  </Box>
                );
              })}
            </Box>
          </Box>
        )}

        {step === 2 && check && (
          <Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 1.5, mb: 2 }}>
              {[['CREATE', check.creates], ['UPDATE', check.updates], ['UNCHANGED', check.unchanged], ['ERROR', check.errors]].map(([k, n], i) => {
                const a = ACTIONS[k];
                return (
                  <Box key={k} onClick={() => setFilter(filter === k ? 'ALL' : k)} sx={{
                    p: 1.75, borderRadius: 2.5, cursor: 'pointer', border: `1.5px solid ${filter === k ? a.color : colors.border}`,
                    background: `linear-gradient(140deg, ${fade(a.color, 0.14)}, transparent 75%)`, animation: `${pop} .45s ease both`, animationDelay: `${i * 0.08}s`,
                  }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: a.color }}>
                      <a.icon size={15} /><Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>{a.label}</Typography>
                    </Box>
                    <Typography sx={{ fontSize: '1.75rem', fontWeight: 750, lineHeight: 1.2 }}>{n}</Typography>
                  </Box>
                );
              })}
            </Box>
            <Box sx={{ display: 'flex', height: 10, borderRadius: 5, overflow: 'hidden', mb: 2, bgcolor: colors.border }}>
              {['CREATE', 'UPDATE', 'UNCHANGED', 'ERROR'].map((k) => {
                const n = { CREATE: check.creates, UPDATE: check.updates, UNCHANGED: check.unchanged, ERROR: check.errors }[k];
                return <Box key={k} sx={{ width: `${(100 * n) / Math.max(check.total, 1)}%`, bgcolor: ACTIONS[k].color, transition: 'width .8s ease' }} />;
              })}
            </Box>
            {check.newCategories?.length > 0 && (
              <Alert severity="info" sx={{ mb: 1.5 }}>New categories will be created: {check.newCategories.join(', ')}</Alert>
            )}
            {check.errors > 0 && (
              <Alert severity="warning" sx={{ mb: 1.5 }} action={<Button size="small" onClick={errorReport}>Error report</Button>}>
                {check.errors} row{check.errors === 1 ? '' : 's'} can&apos;t be imported and will be skipped. Fix them in your file and import again, or go ahead with the rest.
              </Alert>
            )}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
              <ToggleButtonGroup size="small" exclusive value={filter} onChange={(_, v) => v && setFilter(v)}>
                <ToggleButton value="ALL">All · {check.total}</ToggleButton>
                {Object.entries(ACTIONS).map(([k, a]) => <ToggleButton key={k} value={k}>{a.label}</ToggleButton>)}
              </ToggleButtonGroup>
            </Box>
            <Box sx={{ border: `1px solid ${colors.border}`, borderRadius: 2, overflow: 'hidden' }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: '70px 110px 1.2fr 2fr', px: 1.5, py: 1, bgcolor: colors.tableHead, fontSize: '0.6875rem', fontWeight: 700, color: colors.textMuted, letterSpacing: '.06em', textTransform: 'uppercase' }}>
                <span>Row</span><span>Result</span><span>Item</span><span>Details</span>
              </Box>
              {rows.slice(0, 300).map((r) => {
                const a = ACTIONS[r.action];
                return (
                  <Box key={r.row} sx={{ display: 'grid', gridTemplateColumns: '70px 110px 1.2fr 2fr', px: 1.5, py: 0.9, borderTop: `1px solid ${colors.border}`, alignItems: 'center', fontSize: '0.8125rem' }}>
                    <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{r.row}</Typography>
                    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, color: a.color, fontWeight: 650, fontSize: '0.75rem' }}><a.icon size={13} />{a.label}</Box>
                    <Typography noWrap sx={{ fontSize: '0.8125rem', fontWeight: 550, pr: 1 }}>{r.label}</Typography>
                    <Typography sx={{ fontSize: '0.75rem', color: r.action === 'ERROR' ? colors.danger : colors.textSecondary }}>{r.messages.join(' · ') || '—'}</Typography>
                  </Box>
                );
              })}
              {rows.length > 300 && <Typography sx={{ p: 1.5, fontSize: '0.75rem', color: colors.textMuted }}>…and {rows.length - 300} more rows</Typography>}
              {!rows.length && <Typography sx={{ p: 2, fontSize: '0.8125rem', color: colors.textMuted, textAlign: 'center' }}>No rows here.</Typography>}
            </Box>
          </Box>
        )}

        {step === 3 && result && (
          <Box sx={{ textAlign: 'center', py: 5 }}>
            <Box sx={{ display: 'inline-grid', placeItems: 'center', width: 96, height: 96, borderRadius: '50%', bgcolor: fade(ACTIONS.CREATE.color, 0.15), color: ACTIONS.CREATE.color, animation: `${pop} .6s ease both` }}>
              <Check size={48} strokeWidth={2.5} />
            </Box>
            <Typography sx={{ fontSize: '1.5rem', fontWeight: 750, mt: 2 }}>Import complete</Typography>
            <Typography sx={{ color: colors.textSecondary, mt: 0.5 }}>
              {result.creates} added · {result.updates} updated · {result.unchanged} unchanged{result.errors ? ` · ${result.errors} skipped` : ''}
            </Typography>
            {result.newCategories?.length > 0 && (
              <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted, mt: 1 }}>New categories: {result.newCategories.join(', ')}</Typography>
            )}
            <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted, mt: 1 }}>Every quantity change is in the Stock Ledger, and every record change is in the Audit Log.</Typography>
          </Box>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 1.75, borderTop: `1px solid ${colors.border}` }}>
        {step === 1 && <Button onClick={() => { setPreview(null); setStep(0); }} disabled={busy}>Choose another file</Button>}
        {step === 2 && <Button onClick={() => setStep(1)} disabled={busy}>Back to columns</Button>}
        <Box sx={{ flex: 1 }} />
        {step === 1 && (
          <Tooltip title={missing.length ? `Choose a column for: ${missing.map((m) => m.label).join(', ')}` : ''}>
            <span>
              <Button variant="contained" onClick={runCheck} disabled={busy || missing.length > 0} endIcon={<ArrowRight size={16} />}>Check {preview?.rows.length} rows</Button>
            </span>
          </Tooltip>
        )}
        {step === 2 && (
          <Button variant="contained" color="success" onClick={runReal} disabled={busy || willSave === 0} startIcon={<Check size={16} />}>
            {willSave === 0 ? 'Nothing to import' : `Import ${willSave} row${willSave === 1 ? '' : 's'}`}
          </Button>
        )}
        {step === 3 && <Button variant="contained" onClick={close}>Done</Button>}
      </DialogActions>
    </Dialog>
  );
};

export default ImportWizard;
