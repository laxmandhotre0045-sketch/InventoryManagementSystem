import { useEffect, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  MenuItem, TextField, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import { PackageMinus } from 'lucide-react';
import { getComponents } from '../../api/componentApi';
import { getProjects } from '../../api/projectApi';
import { recordUsedComponent, USAGE_REASONS } from '../../api/usedComponentApi';
import useDebouncedValue from '../../hooks/useDebouncedValue';
import { colors } from '../../theme/tokens';
import { companyToday } from '../../utils/dates';

const GENERAL = 'general';
const todayLocal = () => companyToday(); // yyyy-mm-dd in the company's time zone

/**
 * Records units of a component as used, broken/damaged or taken out for another reason.
 * Stock goes down by the quantity. Opened from a project (the project is fixed), from a
 * component row in a project (both fixed), or from the used-components folder (pick both;
 * "No project" takes the units from general stock).
 *
 * `component` is { componentId, componentName, inStock, remaining? } when fixed.
 */
const UseComponentDialog = ({ open, onClose, onDone, project = null, component = null }) => {
  const [picked, setPicked] = useState(null);
  const [options, setOptions] = useState([]);
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 250);
  const [searching, setSearching] = useState(false);
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState(GENERAL);
  const [reason, setReason] = useState('USED');
  const [qty, setQty] = useState('');
  const [date, setDate] = useState(todayLocal());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setPicked(component
      ? { id: component.componentId, componentName: component.componentName, quantity: component.inStock }
      : null);
    setSearch(''); setReason('USED'); setQty(''); setDate(todayLocal()); setNote(''); setError('');
    setProjectId(project ? project.id : GENERAL);
    if (!project) {
      getProjects({ page: 0, size: 200, sortBy: 'projectName', sortDir: 'asc' })
        .then((r) => setProjects(r.data?.content || [])).catch(() => setProjects([]));
    }
  }, [open, project, component]);

  // Server-side search: the same search as the Components page (names, part numbers, specs).
  useEffect(() => {
    if (!open || component) return undefined;
    let live = true;
    setSearching(true);
    getComponents({ page: 0, size: 50, keyword: debounced.trim() })
      .then((r) => { if (live) setOptions((r.data?.content || []).filter((c) => c.status !== 'ARCHIVED')); })
      .catch(() => { if (live) setOptions([]); })
      .finally(() => { if (live) setSearching(false); });
    return () => { live = false; };
  }, [open, component, debounced]);

  const inStock = picked ? Number(picked.quantity || 0) : 0;
  const q = Number(qty);
  const qtyOk = Number.isInteger(q) && q >= 1;
  const tooMany = picked && qtyOk && q > inStock;
  const general = projectId === GENERAL;
  const noteMissing = reason === 'OTHER' && !note.trim();
  const futureDate = !general && date && date > todayLocal();
  const canSave = picked && qtyOk && !tooMany && !noteMissing && !futureDate && !busy;
  const projectName = project ? project.projectName : projects.find((p) => p.id === projectId)?.projectName;
  const reasonInfo = USAGE_REASONS.find((r) => r.value === reason);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await recordUsedComponent({
        componentId: picked.id, quantity: q, reason, note: note.trim() || null,
        projectId: general ? null : projectId,
        usageDate: general ? null : date || null,
      });
      onDone(res.message || `${q} × ${picked.componentName} recorded`, res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not record this.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <PackageMinus size={20} color={colors.primary} />
        Record used component{project ? ` · ${project.projectName}` : ''}
      </DialogTitle>
      <DialogContent>
        <Typography sx={{ fontSize: '0.8rem', color: colors.textSecondary, mb: 2 }}>
          The quantity is taken out of the inventory and listed under Used components.
        </Typography>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

        {component ? (
          <Box sx={{ mb: 2 }}>
            <Typography sx={{ fontWeight: 600, fontSize: '0.9rem', wordBreak: 'break-word' }}>{component.componentName}</Typography>
            <Typography sx={{ fontSize: '0.8rem', color: colors.textSecondary }}>
              {component.remaining != null ? `${component.remaining} left in this project · ` : ''}{inStock} in stock overall
            </Typography>
          </Box>
        ) : (
          <Autocomplete
            options={options} value={picked} onChange={(_, c) => setPicked(c)}
            inputValue={search} onInputChange={(_, v, why) => why !== 'reset' && setSearch(v)}
            filterOptions={(x) => x} loading={searching}
            getOptionLabel={(c) => c.componentName || ''}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            renderOption={(props, c) => {
              const { key, ...rest } = props;
              return (
                <Box component="li" key={key} {...rest} sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontSize: '0.875rem', fontWeight: 600 }} noWrap>{c.componentName}</Typography>
                    <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }} noWrap>
                      {[c.itemCode, c.category, c.type, c.value].filter(Boolean).join(' · ')}
                    </Typography>
                  </Box>
                  <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, whiteSpace: 'nowrap', color: colors.textSecondary }}>
                    {Number(c.quantity || 0).toLocaleString()} in stock
                  </Typography>
                </Box>
              );
            }}
            renderInput={(params) => (
              <TextField {...params} label="Component" required placeholder="Name, part number, value…"
                helperText={picked ? `${inStock.toLocaleString()} in stock` : ' '} />
            )}
            sx={{ mb: 2 }}
          />
        )}

        {!project && (
          <TextField select fullWidth label="Used in" value={projectId} onChange={(e) => setProjectId(e.target.value)}
            sx={{ mb: 2 }} helperText={general ? 'Taken from general stock, not for a project' : 'Shown in this project’s Used components'}>
            <MenuItem value={GENERAL}><em>No project — general stock</em></MenuItem>
            {projects.map((p) => <MenuItem key={p.id} value={p.id}>{p.projectName}</MenuItem>)}
          </TextField>
        )}

        <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: colors.textSecondary, mb: 0.75 }}>Reason</Typography>
        <ToggleButtonGroup exclusive fullWidth size="small" value={reason} onChange={(_, v) => v && setReason(v)}>
          {USAGE_REASONS.map((r) => (
            <ToggleButton key={r.value} value={r.value} sx={{ textTransform: 'none', fontWeight: 600 }}>{r.label}</ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, mt: 0.5, mb: 2 }}>{reasonInfo?.hint}</Typography>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: general ? '1fr' : '1fr 1fr' }, gap: 2 }}>
          <TextField label="Quantity" type="number" required value={qty} onChange={(e) => setQty(e.target.value)}
            inputProps={{ min: 1, max: inStock || undefined }} error={Boolean(tooMany) || (qty !== '' && !qtyOk)}
            helperText={tooMany ? `Only ${inStock} in stock`
              : qty !== '' && !qtyOk ? 'A whole number, 1 or more'
                : component?.remaining != null && qtyOk && q > component.remaining
                  ? `More than the ${component.remaining} kept for this project — the rest comes from general stock` : ' '} />
          {!general && (
            <TextField label="Date used" type="date" InputLabelProps={{ shrink: true }} value={date}
              inputProps={{ max: todayLocal() }} onChange={(e) => setDate(e.target.value)}
              error={Boolean(futureDate)} helperText={futureDate ? 'Cannot be in the future' : ' '} />
          )}
        </Box>
        <TextField label={reason === 'OTHER' ? 'Note (required)' : 'Note (optional)'} fullWidth value={note}
          onChange={(e) => setNote(e.target.value)} inputProps={{ maxLength: 1000 }} required={reason === 'OTHER'}
          error={noteMissing && note !== ''} sx={{ mt: 1 }}
          placeholder={reason === 'BROKEN' ? 'e.g. burnt during testing' : reason === 'OTHER' ? 'e.g. given as a sample to the client' : 'e.g. assembled 10 boards'} />

        {picked && qtyOk && !tooMany && (
          <Box sx={{ mt: 2, p: 1.5, borderRadius: 2, bgcolor: reason === 'BROKEN' ? colors.dangerSoft : colors.primarySoft }}>
            <Typography sx={{ fontSize: '0.8125rem' }}>
              {q} × {picked.componentName} — {reasonInfo?.label.toLowerCase()}{general ? ' (general stock)' : ` in ${projectName || 'the project'}`}
            </Typography>
            <Typography sx={{ fontSize: '0.875rem', fontWeight: 700 }}>
              Stock: {inStock.toLocaleString()} → {(inStock - q).toLocaleString()}
            </Typography>
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="contained" color={reason === 'BROKEN' ? 'error' : 'primary'} onClick={save} disabled={!canSave}
          startIcon={busy ? <CircularProgress size={14} color="inherit" /> : <PackageMinus size={15} />}>
          Record and reduce stock
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default UseComponentDialog;
