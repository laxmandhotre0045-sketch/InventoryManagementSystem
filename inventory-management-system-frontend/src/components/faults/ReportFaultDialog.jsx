import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, CircularProgress, Collapse, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControlLabel, MenuItem, Switch, TextField, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import { CircuitBoard, Cpu, ShieldAlert } from 'lucide-react';
import { searchComponents } from '../../api/componentApi';
import { getEquipment } from '../../api/equipmentApi';
import { getProjects } from '../../api/projectApi';
import { getMovements } from '../../api/ledgerApi';
import { newRequestId, reportFault } from '../../api/faultApi';
import { useAuth } from '../../auth/AuthContext';
import { P } from '../../auth/permissions';
import { colors } from '../../theme/tokens';

const when = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const partLabel = (c) => (c ? `${c.componentName}${c.itemCode ? ` · ${c.itemCode}` : ''}` : '');
const stockOf = (c) => (c?.quantity ?? 0);

/** Live component search for an Autocomplete (debounced). */
function useComponentSearch(text) {
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await searchComponents({ keyword: text || '', page: 0, size: 20, sortBy: 'componentName', sortDir: 'asc' });
        if (live) setOptions((res?.data?.content || []).filter((c) => c.status !== 'ARCHIVED'));
      } catch {
        if (live) setOptions([]);
      } finally {
        if (live) setLoading(false);
      }
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [text]);
  return { options, loading };
}

/**
 * Report a faulty component or piece of equipment, and (optionally) take the replacement in
 * the same step. Opened from the Faults page, the dashboard, a drawer in Storage 3D and the
 * Equipment page.
 *
 * initial: { itemType?: 'COMPONENT'|'EQUIPMENT', component?: {...}, equipment?: {...} }
 * onDone(message, fault)
 */
const ReportFaultDialog = ({ open, onClose, onDone, initial }) => {
  const { can } = useAuth();
  const canTakeStock = can([P.STOCK_ADJUST, P.PROJECTS_EDIT]);
  const canComponents = can([P.STOCK_ADJUST, P.PROJECTS_EDIT, P.COMPONENTS_EDIT]);
  const canEquipment = can(P.EQUIPMENT_EDIT);

  const [itemType, setItemType] = useState('COMPONENT');
  const [component, setComponent] = useState(null);
  const [compText, setCompText] = useState('');
  const [equipment, setEquipment] = useState(null);
  const [equipmentList, setEquipmentList] = useState([]);
  const [quantity, setQuantity] = useState(1);
  const [description, setDescription] = useState('');
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState('');
  const [issues, setIssues] = useState([]);
  const [sourceId, setSourceId] = useState('');
  const [removeFromStock, setRemoveFromStock] = useState(false);
  const [replace, setReplace] = useState(true);
  const [repComponent, setRepComponent] = useState(null);
  const [repText, setRepText] = useState('');
  const [repQty, setRepQty] = useState(1);
  const [repEquipment, setRepEquipment] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(newRequestId());

  const parts = useComponentSearch(compText);
  const repParts = useComponentSearch(repText);

  // Reset for every open.
  useEffect(() => {
    if (!open) return;
    const type = initial?.itemType || (initial?.equipment ? 'EQUIPMENT' : (canComponents ? 'COMPONENT' : 'EQUIPMENT'));
    setItemType(type);
    setComponent(initial?.component || null);
    setEquipment(initial?.equipment || null);
    setQuantity(1);
    setDescription('');
    setProjectId('');
    setSourceId('');
    setIssues([]);
    setRemoveFromStock(false);
    setReplace(canTakeStock);
    setRepComponent(null);
    setRepQty(1);
    setRepEquipment(null);
    setError('');
    requestId.current = newRequestId();
    getProjects({ page: 0, size: 100, sortBy: 'startDate', sortDir: 'desc' })
      .then((res) => setProjects(res?.data?.content || []))
      .catch(() => setProjects([]));
    getEquipment({ page: 0, size: 500, sortBy: 'name', sortDir: 'asc' })
      .then((res) => setEquipmentList(res?.data?.content || []))
      .catch(() => setEquipmentList([]));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // The last stock-outs of the chosen part: "which issue were the faulty ones from?"
  useEffect(() => {
    if (!open || itemType !== 'COMPONENT' || !component?.id) { setIssues([]); return; }
    let live = true;
    getMovements({ componentId: component.id, direction: 'OUT', size: 12 })
      .then((res) => { if (live) setIssues((res?.items || []).filter((m) => m.direction === 'OUT')); })
      .catch(() => { if (live) setIssues([]); });
    setSourceId('');
    return () => { live = false; };
  }, [open, itemType, component?.id]);

  useEffect(() => { setRepQty(Number(quantity) || 1); }, [quantity]);

  const replacementPart = repComponent || component;
  const sameRep = !repComponent || repComponent.id === component?.id;
  const stockNeeded = itemType === 'COMPONENT'
    ? (removeFromStock ? Number(quantity) || 0 : 0) + (replace && sameRep ? Number(repQty) || 0 : 0)
    : 0;
  const shortFaulty = itemType === 'COMPONENT' && component && stockNeeded > stockOf(component);
  const shortRep = itemType === 'COMPONENT' && replace && !sameRep && repComponent && (Number(repQty) || 0) > stockOf(repComponent);

  const ready = useMemo(() => {
    if (!description.trim()) return false;
    if (itemType === 'COMPONENT') return !!component && Number(quantity) >= 1 && (!replace || Number(repQty) >= 1);
    return !!equipment;
  }, [description, itemType, component, quantity, replace, repQty, equipment]);

  const submit = async () => {
    setSaving(true);
    setError('');
    const payload = {
      clientRequestId: requestId.current,
      itemType,
      description: description.trim(),
      projectId: projectId || null,
    };
    if (itemType === 'COMPONENT') {
      Object.assign(payload, {
        componentId: component.id,
        quantity: Number(quantity),
        sourceTransactionId: sourceId || null,
        removeFromStock: canTakeStock && removeFromStock,
        replacement: canTakeStock && replace ? { componentId: replacementPart?.id, quantity: Number(repQty) } : null,
      });
    } else {
      Object.assign(payload, {
        equipmentId: equipment.id,
        replacement: repEquipment ? { equipmentId: repEquipment.id } : null,
      });
    }
    try {
      const res = await reportFault(payload);
      onDone?.(res?.message || 'Fault reported', res?.data);
    } catch (err) {
      const data = err.response?.data;
      setError(data?.message === 'Validation failed' && data?.data
        ? Object.values(data.data).join(' · ')
        : (data?.message || 'Could not save the report'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={() => !saving && onClose()} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <ShieldAlert size={20} color={colors.danger} /> Report a faulty item
      </DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2, pt: '8px !important' }}>
        <ToggleButtonGroup exclusive size="small" value={itemType} onChange={(_, v) => v && setItemType(v)} fullWidth>
          <ToggleButton value="COMPONENT" disabled={!canComponents} sx={{ textTransform: 'none', gap: 1 }}>
            <CircuitBoard size={15} /> Component
          </ToggleButton>
          <ToggleButton value="EQUIPMENT" disabled={!canEquipment} sx={{ textTransform: 'none', gap: 1 }}>
            <Cpu size={15} /> Equipment
          </ToggleButton>
        </ToggleButtonGroup>

        {itemType === 'COMPONENT' ? (
          <>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 110px' }, gap: 1.5 }}>
              <Autocomplete
                value={component}
                onChange={(_, v) => setComponent(v)}
                inputValue={compText}
                onInputChange={(_, v) => setCompText(v)}
                options={component && !parts.options.some((o) => o.id === component.id) ? [component, ...parts.options] : parts.options}
                getOptionLabel={partLabel}
                isOptionEqualToValue={(a, b) => a.id === b.id}
                filterOptions={(x) => x}
                loading={parts.loading}
                renderOption={(props, c) => (
                  <li {...props} key={c.id}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography noWrap sx={{ fontSize: '0.85rem', fontWeight: 600 }}>{c.componentName}</Typography>
                      <Typography noWrap sx={{ fontSize: '0.72rem', color: colors.textSecondary }}>
                        {[c.itemCode, `${stockOf(c)} ${c.unit || 'pcs'} in stock`, c.rackNo && `${c.rackNo}${c.shelfNo ? `-S${c.shelfNo}-B${c.binNo}` : ''}`].filter(Boolean).join(' · ')}
                      </Typography>
                    </Box>
                  </li>
                )}
                renderInput={(params) => (
                  <TextField {...params} label="Faulty component" required placeholder="Search name or code"
                    InputProps={{ ...params.InputProps, endAdornment: (<>{parts.loading ? <CircularProgress size={16} /> : null}{params.InputProps.endAdornment}</>) }} />
                )}
              />
              <TextField label="Faulty qty" type="number" required value={quantity} inputProps={{ min: 1 }}
                onChange={(e) => setQuantity(e.target.value)} />
            </Box>
            {component && (
              <TextField select label="Which issue were they from? (optional)" value={sourceId} onChange={(e) => setSourceId(e.target.value)}
                helperText={issues.length ? 'Links the report to the stock-out that issued the faulty units.' : 'No stock-outs of this part are recorded yet.'}>
                <MenuItem value="">Not sure / not recorded</MenuItem>
                {issues.map((m) => (
                  <MenuItem key={m.id} value={m.id}>
                    {when(m.at)} · {m.quantity} pcs · {m.reasonLabel}{m.by ? ` · ${m.by}` : ''}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </>
        ) : (
          <Autocomplete
            value={equipment}
            onChange={(_, v) => setEquipment(v)}
            options={equipmentList}
            getOptionLabel={(e) => (e ? `${e.name}${e.itemCode ? ` · ${e.itemCode}` : ''}${e.serialNumber ? ` · S/N ${e.serialNumber}` : ''}` : '')}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            renderInput={(params) => <TextField {...params} label="Faulty equipment" required />}
          />
        )}

        <TextField label="What is wrong?" required multiline minRows={2} value={description}
          onChange={(e) => setDescription(e.target.value)} inputProps={{ maxLength: 1000 }}
          placeholder={itemType === 'COMPONENT' ? 'e.g. Open circuit, reads 0L · wrong value · cracked body' : 'e.g. Display dead · fails self-test'} />

        <TextField select label="Project (optional)" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <MenuItem value="">No project</MenuItem>
          {projects.map((p) => <MenuItem key={p.id} value={p.id}>{p.projectName}</MenuItem>)}
        </TextField>

        {itemType === 'COMPONENT' && canTakeStock && (
          <FormControlLabel
            control={<Switch checked={removeFromStock} onChange={(e) => setRemoveFromStock(e.target.checked)} />}
            label={(
              <Box>
                <Typography sx={{ fontSize: '0.85rem' }}>The faulty units are still counted in stock</Typography>
                <Typography sx={{ fontSize: '0.72rem', color: colors.textSecondary }}>
                  Found in the drawer (not taken out yet): take them out of stock as damaged.
                </Typography>
              </Box>
            )}
          />
        )}

        {itemType === 'COMPONENT' && canTakeStock && (
          <Box sx={{ p: 1.5, borderRadius: 2, border: `1px solid ${replace ? colors.primary : colors.border}`, bgcolor: replace ? colors.primarySoft : 'transparent' }}>
            <FormControlLabel
              control={<Switch checked={replace} onChange={(e) => setReplace(e.target.checked)} />}
              label={<Typography sx={{ fontSize: '0.875rem', fontWeight: 600 }}>Take a replacement now</Typography>}
            />
            <Collapse in={replace}>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 110px' }, gap: 1.5, mt: 1 }}>
                <Autocomplete
                  value={repComponent}
                  onChange={(_, v) => setRepComponent(v)}
                  inputValue={repText}
                  onInputChange={(_, v) => setRepText(v)}
                  options={repParts.options}
                  getOptionLabel={partLabel}
                  isOptionEqualToValue={(a, b) => a.id === b.id}
                  filterOptions={(x) => x}
                  loading={repParts.loading}
                  renderInput={(params) => (
                    <TextField {...params} size="small" label="Replacement part" placeholder={component ? `Same part — ${component.componentName}` : 'Same part'} />
                  )}
                />
                <TextField size="small" label="Qty" type="number" value={repQty} inputProps={{ min: 1 }} onChange={(e) => setRepQty(e.target.value)} />
              </Box>
              {replacementPart && (
                <Typography sx={{ mt: 1, fontSize: '0.75rem', color: colors.textSecondary }}>
                  {stockOf(replacementPart)} {replacementPart.unit || 'pcs'} of {replacementPart.componentName} in stock — the replacement is taken out of stock and recorded against this report.
                </Typography>
              )}
            </Collapse>
          </Box>
        )}

        {itemType === 'EQUIPMENT' && (
          <Autocomplete
            value={repEquipment}
            onChange={(_, v) => setRepEquipment(v)}
            options={equipmentList.filter((e) => e.id !== equipment?.id)}
            getOptionLabel={(e) => (e ? `${e.name}${e.itemCode ? ` · ${e.itemCode}` : ''}` : '')}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            renderInput={(params) => <TextField {...params} label="Unit given instead (optional)" helperText="The faulty unit goes to Maintenance until the report is closed." />}
          />
        )}

        {(shortFaulty || shortRep) && (
          <Alert severity="warning" sx={{ py: 0 }}>
            Not enough in stock: {shortFaulty
              ? `${stockOf(component)} of ${component.componentName} counted, ${stockNeeded} needed`
              : `${stockOf(repComponent)} of ${repComponent.componentName} counted, ${repQty} needed`}.
          </Alert>
        )}
        {error && <Alert severity="error">{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button variant="text" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" color="error" onClick={submit} disabled={!ready || saving || shortFaulty || shortRep}>
          {saving ? 'Saving…' : itemType === 'COMPONENT' && canTakeStock && replace ? 'Report & take replacement' : 'Report fault'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ReportFaultDialog;
