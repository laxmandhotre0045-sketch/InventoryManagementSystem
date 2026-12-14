import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert, Autocomplete, Box, Button, Card, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, LinearProgress,
  Skeleton, Snackbar, Tab, Tabs, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import { keyframes } from '@mui/system';
import {
  Blocks, Combine, Split, Pencil, Trash2, Plus, Puzzle, Grid3x3, WandSparkles, Link2, X, Wallet, Hammer,
} from 'lucide-react';
import {
  addVariant, breakKit, buildKit, createItemGroup, createKit, deleteItemGroup, deleteKit, generateVariants, getItemGroups, getKits,
  removeVariant, updateItemGroup, updateKit,
} from '../api/kitApi';
import { getComponents } from '../api/componentApi';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { PageHeader, AnimatedNumber } from '../components/ui';
import { formatCurrency } from '../utils/currency';
import { formatShortDateTime } from '../utils/dates';
import { colors, fade } from '../theme/tokens';

const rise = keyframes`from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; }`;
const errText = (e) => e?.response?.data?.message || 'Something went wrong';
const KIT = '#2E8FA3';
const GROUP = '#7E6CC4';

const loadItems = () => getComponents({ page: 0, size: 500 }).then((r) => r.data?.content || []);
const itemLabel = (o) => `${o.componentName}${o.itemCode ? ` · ${o.itemCode}` : ''}`;

const Kpi = ({ icon: Icon, label, value, hint, color, delay }) => (
  <Card sx={{ p: 2, flex: '1 1 190px', animation: `${rise} .45s ease both`, animationDelay: `${delay}s`,
    background: `linear-gradient(135deg, ${fade(color, 0.1)}, transparent 70%)` }}>
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: colors.textSecondary }}>{label}</Typography>
      <Box sx={{ width: 34, height: 34, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: fade(color, 0.14), color }}><Icon size={17} /></Box>
    </Box>
    <Typography sx={{ fontSize: '1.75rem', fontWeight: 800, mt: 0.5, color }}>{typeof value === 'number' ? <AnimatedNumber value={value} /> : value}</Typography>
    <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{hint}</Typography>
  </Card>
);

// ============================================================================================
// Kits
// ============================================================================================

const KitCard = ({ k, canEdit, canBuild, onBuild, onBreak, onEdit, onDelete, onOpen, delay }) => {
  const max = Math.max(k.buildable, 1);
  return (
    <Card sx={{ p: 0, overflow: 'hidden', animation: `${rise} .45s ease both`, animationDelay: `${delay}s`, display: 'flex', flexDirection: 'column' }}>
      <Box sx={{ p: 2, display: 'flex', gap: 2, alignItems: 'center', background: `linear-gradient(120deg, ${fade(KIT, 0.12)}, transparent 75%)` }}>
        <Box sx={{ width: 46, height: 46, borderRadius: 2.5, display: 'grid', placeItems: 'center', bgcolor: fade(KIT, 0.16), color: KIT, flexShrink: 0 }}><Blocks size={22} /></Box>
        <Box sx={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={onOpen}>
          <Typography noWrap sx={{ fontWeight: 750 }}>{k.name}</Typography>
          <Typography noWrap sx={{ fontSize: '0.75rem', color: colors.textMuted }}>
            {k.itemCode} · {k.lines.length} part{k.lines.length === 1 ? '' : 's'} · parts cost {formatCurrency(k.partsCost)}
          </Typography>
        </Box>
        <Box sx={{ textAlign: 'right' }}>
          <Typography sx={{ fontSize: '1.5rem', fontWeight: 800, color: colors.textPrimary, lineHeight: 1 }}>{k.onHand}</Typography>
          <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted }}>in stock</Typography>
        </Box>
      </Box>
      <Box sx={{ px: 2, pt: 1.5, pb: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, mb: 1 }}>
          <Typography sx={{ fontSize: '1.25rem', fontWeight: 800, color: k.buildable ? colors.success : colors.danger }}>{k.buildable}</Typography>
          <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary }}>
            more can be built now{k.limitedBy && k.lines.length > 1 ? <> · limited by <b>{k.limitedBy}</b></> : ''}
          </Typography>
        </Box>
        {k.lines.map((l) => {
          const pct = Math.min((l.canMake / Math.max(max * 2, 1)) * 100, 100);
          const tight = l.canMake === k.buildable;
          return (
            <Box key={l.componentId} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.4fr) minmax(0,1fr) 64px', gap: 1, alignItems: 'center', py: 0.5 }}>
              <Typography noWrap sx={{ fontSize: '0.8125rem' }}><b>{l.quantity}×</b> {l.name}</Typography>
              <LinearProgress variant="determinate" value={pct} sx={{ height: 6, borderRadius: 3, bgcolor: fade(tight ? colors.warning : KIT, 0.14),
                '& .MuiLinearProgress-bar': { bgcolor: tight ? colors.warning : KIT, borderRadius: 3 } }} />
              <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted, textAlign: 'right' }}>{l.free} free</Typography>
            </Box>
          );
        })}
      </Box>
      {k.builds.length > 0 && (
        <Box sx={{ px: 2, pb: 1, display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
          {k.builds.slice(0, 4).map((b) => (
            <Tooltip key={b.refNo} title={`${b.by} · ${formatShortDateTime(b.at)}${b.note ? ` · ${b.note}` : ''}`}>
              <Chip size="small" icon={b.quantity > 0 ? <Combine size={12} /> : <Split size={12} />}
                label={`${b.refNo} ${b.quantity > 0 ? '+' : ''}${b.quantity}`}
                sx={{ height: 22, fontSize: '0.68rem', fontWeight: 600, bgcolor: fade(b.quantity > 0 ? colors.success : colors.warning, 0.1),
                  color: b.quantity > 0 ? colors.success : colors.warning, '& svg': { color: 'inherit' } }} />
            </Tooltip>
          ))}
        </Box>
      )}
      <Box sx={{ flex: 1 }} />
      <Box sx={{ display: 'flex', gap: 1, p: 1.5, borderTop: `1px solid ${colors.border}`, alignItems: 'center' }}>
        {canBuild && <Button size="small" variant="contained" startIcon={<Combine size={14} />} disabled={!k.buildable} onClick={onBuild}>Build</Button>}
        {canBuild && <Button size="small" variant="outlined" startIcon={<Split size={14} />} disabled={!k.onHand} onClick={onBreak}>Break down</Button>}
        <Box sx={{ flex: 1 }} />
        {canEdit && <Tooltip title="Change parts"><IconButton size="small" onClick={onEdit}><Pencil size={15} /></IconButton></Tooltip>}
        {canEdit && <Tooltip title="Stop treating as a kit"><IconButton size="small" onClick={onDelete}><Trash2 size={15} /></IconButton></Tooltip>}
      </Box>
    </Card>
  );
};

const KitDialog = ({ open, edit, items, onClose, onSaved }) => {
  const [mode, setMode] = useState('NEW');
  const [name, setName] = useState('');
  const [item, setItem] = useState(null);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError(''); setMode('NEW'); setName(''); setItem(null);
    setNote(edit?.note || '');
    setLines(edit ? edit.lines.map((l) => ({ item: { id: l.componentId, componentName: l.name, itemCode: l.itemCode }, quantity: String(l.quantity) }))
      : [{ item: null, quantity: '1' }]);
  }, [open, edit]);

  const setLine = (i, patch) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const valid = lines.some((l) => l.item && Number(l.quantity) > 0) && (edit || (mode === 'NEW' ? name.trim() : item));
  const cost = lines.reduce((a, l) => {
    const full = l.item && items.find((x) => x.id === l.item.id);
    return a + (full?.unitPrice ? Number(full.unitPrice) * (Number(l.quantity) || 0) : 0);
  }, 0);

  const save = async () => {
    setBusy(true); setError('');
    const body = {
      componentId: edit ? undefined : mode === 'EXISTING' ? item?.id : null, newName: mode === 'NEW' ? name : null, note,
      lines: lines.filter((l) => l.item).map((l) => ({ componentId: l.item.id, quantity: Number(l.quantity) })),
    };
    try { onSaved(edit ? await updateKit(edit.id, body) : await createKit(body)); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      {busy && <LinearProgress />}
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Blocks size={20} color={KIT} /> {edit ? `Parts of ${edit.name}` : 'New kit'}</DialogTitle>
      <DialogContent>
        {!edit && (
          <>
            <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary, mb: 1.5 }}>
              A kit is an item made of other items. Building kits takes the parts out of stock and puts the kits in.
            </Typography>
            <ToggleButtonGroup size="small" exclusive value={mode} onChange={(_, v) => v && setMode(v)} sx={{ mb: 1.5 }}>
              <ToggleButton value="NEW" sx={{ textTransform: 'none' }}>New kit item</ToggleButton>
              <ToggleButton value="EXISTING" sx={{ textTransform: 'none' }}>Use an existing item</ToggleButton>
            </ToggleButtonGroup>
            {mode === 'NEW'
              ? <TextField fullWidth size="small" label="Kit name" placeholder="e.g. Sensor starter kit" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
              : <Autocomplete options={items} value={item} onChange={(_, v) => setItem(v)} getOptionLabel={itemLabel} isOptionEqualToValue={(a, b) => a.id === b.id}
                  renderInput={(p) => <TextField {...p} size="small" label="Item that is the kit" />} />}
          </>
        )}
        <Typography sx={{ fontWeight: 700, mt: 2.5, mb: 1 }}>Parts for one kit</Typography>
        {lines.map((l, i) => (
          <Box key={i} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 110px 36px', gap: 1, mb: 1 }}>
            <Autocomplete options={items} value={l.item} onChange={(_, v) => setLine(i, { item: v })} getOptionLabel={itemLabel}
              isOptionEqualToValue={(a, b) => a.id === b.id}
              renderOption={(p, o) => <li {...p} key={o.id}><Box sx={{ flex: 1 }}>{itemLabel(o)}</Box><Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{o.quantity} {o.unit || ''}</Typography></li>}
              renderInput={(p) => <TextField {...p} size="small" placeholder="Part" />} />
            <TextField size="small" type="number" label="Qty" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} inputProps={{ min: 1 }} />
            <IconButton size="small" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} disabled={lines.length === 1}><X size={16} /></IconButton>
          </Box>
        ))}
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Button size="small" startIcon={<Plus size={15} />} onClick={() => setLines((ls) => [...ls, { item: null, quantity: '1' }])}>Another part</Button>
          <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary }}>Parts cost per kit: <b>{formatCurrency(cost)}</b></Typography>
        </Box>
        <TextField fullWidth size="small" label="Note" value={note} onChange={(e) => setNote(e.target.value)} sx={{ mt: 2 }} />
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={busy || !valid}>{edit ? 'Save parts' : 'Create kit'}</Button>
      </DialogActions>
    </Dialog>
  );
};

const BuildDialog = ({ job, onClose, onDone }) => {
  const [qty, setQty] = useState('1');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (job) { setQty('1'); setNote(''); setError(''); } }, [job]);
  if (!job) return null;
  const { kit: k, kind } = job;
  const n = Number(qty) || 0;
  const building = kind === 'BUILD';
  const max = building ? k.buildable : k.onHand;
  const go = async () => {
    setBusy(true); setError('');
    try { onDone(await (building ? buildKit : breakKit)(k.id, { quantity: n, note }), building, n); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      {busy && <LinearProgress />}
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        {building ? <Combine size={20} color={colors.success} /> : <Split size={20} color={colors.warning} />}
        {building ? `Build ${k.name}` : `Break down ${k.name}`}
      </DialogTitle>
      <DialogContent>
        <TextField size="small" type="number" label="How many kits" value={qty} onChange={(e) => setQty(e.target.value)} inputProps={{ min: 1, max }}
          helperText={building ? `Up to ${k.buildable} with the parts free now` : `${k.onHand} in stock`} sx={{ mt: 1, mb: 2, width: 220 }} autoFocus />
        <Box sx={{ border: `1px solid ${colors.border}`, borderRadius: 2, overflow: 'hidden' }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 90px 90px', px: 1.5, py: 1, bgcolor: colors.canvas, fontSize: '0.72rem', fontWeight: 700, color: colors.textMuted }}>
            <span>ITEM</span><span style={{ textAlign: 'right' }}>{building ? 'TAKES' : 'RETURNS'}</span><span style={{ textAlign: 'right' }}>FREE AFTER</span>
          </Box>
          {k.lines.map((l) => {
            const use = l.quantity * n;
            const after = building ? l.free - use : l.free + use;
            return (
              <Box key={l.componentId} sx={{ display: 'grid', gridTemplateColumns: '1fr 90px 90px', px: 1.5, py: 0.75, borderTop: `1px solid ${colors.border}`, fontSize: '0.8125rem' }}>
                <span>{l.name}</span>
                <span style={{ textAlign: 'right', color: building ? colors.danger : colors.success, fontWeight: 700 }}>{building ? '−' : '+'}{use}</span>
                <span style={{ textAlign: 'right', color: after < 0 ? colors.danger : colors.textSecondary }}>{after}</span>
              </Box>
            );
          })}
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 90px 90px', px: 1.5, py: 0.75, borderTop: `1px solid ${colors.border}`, fontSize: '0.8125rem', bgcolor: fade(KIT, 0.06) }}>
            <b>{k.name}</b>
            <span style={{ textAlign: 'right', color: building ? colors.success : colors.danger, fontWeight: 700 }}>{building ? '+' : '−'}{n}</span>
            <span style={{ textAlign: 'right' }}>{building ? k.onHand + n : k.onHand - n} in stock</span>
          </Box>
        </Box>
        <TextField fullWidth size="small" label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} sx={{ mt: 2 }} />
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" color={building ? 'success' : 'warning'} onClick={go} disabled={busy || n <= 0 || n > max}>
          {building ? `Build ${n}` : `Break down ${n}`}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

// ============================================================================================
// Item groups (variants)
// ============================================================================================

/** Two attributes → a grid (rows × columns) of stock; otherwise a list. */
const VariantGrid = ({ g, onOpen, onRemove, canEdit }) => {
  const [a, b] = g.attributes;
  if (g.variants.length === 0) {
    return <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted, py: 2, textAlign: 'center' }}>No variants yet.</Typography>;
  }
  const tone = (v) => (v.quantity <= 0 ? colors.danger : v.quantity <= v.minimumQuantity ? colors.warning : colors.success);
  if (g.attributes.length === 2) {
    const rows = [...new Set(g.variants.map((v) => v.values[a]))];
    const cols = [...new Set(g.variants.map((v) => v.values[b]))];
    const at = (r, c) => g.variants.find((v) => v.values[a] === r && v.values[b] === c);
    return (
      <Box sx={{ overflowX: 'auto' }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: `minmax(70px,auto) repeat(${cols.length}, minmax(78px,1fr))`, gap: 0.75, minWidth: 'fit-content' }}>
          <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: colors.textMuted, alignSelf: 'end' }}>{a} ↓ {b} →</Typography>
          {cols.map((c) => <Typography key={c} sx={{ fontSize: '0.75rem', fontWeight: 700, textAlign: 'center' }}>{c}</Typography>)}
          {rows.map((r) => (
            <Box key={r} sx={{ display: 'contents' }}>
              <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, alignSelf: 'center' }}>{r}</Typography>
              {cols.map((c) => {
                const v = at(r, c);
                if (!v) return <Box key={c} sx={{ borderRadius: 1.5, border: `1px dashed ${colors.border}`, minHeight: 44 }} />;
                const t = tone(v);
                return (
                  <Tooltip key={c} title={`${v.name} · ${v.itemCode} · reorder at ${v.minimumQuantity}`}>
                    <Box onClick={() => onOpen(v.id)} sx={{ borderRadius: 1.5, minHeight: 44, display: 'grid', placeItems: 'center', cursor: 'pointer',
                      bgcolor: fade(t, 0.12), color: t, fontWeight: 800, transition: 'transform .15s', '&:hover': { transform: 'scale(1.05)', bgcolor: fade(t, 0.2) } }}>
                      {v.quantity}
                    </Box>
                  </Tooltip>
                );
              })}
            </Box>
          ))}
        </Box>
      </Box>
    );
  }
  return g.variants.map((v) => (
    <Box key={v.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.75, borderTop: `1px solid ${colors.border}` }}>
      <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: tone(v), flexShrink: 0 }} />
      <Box sx={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => onOpen(v.id)}>
        <Typography noWrap sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{Object.values(v.values).join(' · ') || v.name}</Typography>
        <Typography noWrap sx={{ fontSize: '0.7rem', color: colors.textMuted }}>{v.itemCode} · {v.name}</Typography>
      </Box>
      <Typography sx={{ fontWeight: 800, color: tone(v) }}>{v.quantity}</Typography>
      {canEdit && <IconButton size="small" onClick={() => onRemove(v)}><X size={14} /></IconButton>}
    </Box>
  ));
};

const GroupCard = ({ g, canEdit, onAdd, onEdit, onDelete, onOpen, onRemove, delay }) => (
  <Card sx={{ p: 0, overflow: 'hidden', animation: `${rise} .45s ease both`, animationDelay: `${delay}s` }}>
    <Box sx={{ p: 2, display: 'flex', gap: 2, alignItems: 'center', background: `linear-gradient(120deg, ${fade(GROUP, 0.12)}, transparent 75%)` }}>
      <Box sx={{ width: 46, height: 46, borderRadius: 2.5, display: 'grid', placeItems: 'center', bgcolor: fade(GROUP, 0.16), color: GROUP, flexShrink: 0 }}><Grid3x3 size={22} /></Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography noWrap sx={{ fontWeight: 750 }}>{g.name}</Typography>
        <Box sx={{ display: 'flex', gap: 0.5, mt: 0.5, flexWrap: 'wrap' }}>
          {g.attributes.map((a) => <Chip key={a} size="small" label={a} sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700, bgcolor: fade(GROUP, 0.12), color: GROUP }} />)}
        </Box>
      </Box>
      <Box sx={{ textAlign: 'right' }}>
        <Typography sx={{ fontSize: '1.25rem', fontWeight: 800, lineHeight: 1 }}>{g.variants.length}</Typography>
        <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted }}>variants</Typography>
      </Box>
    </Box>
    <Box sx={{ px: 2, py: 1.5 }}>
      <Box sx={{ display: 'flex', gap: 2, mb: 1.5, fontSize: '0.75rem', color: colors.textSecondary }}>
        <span><b>{g.units.toLocaleString()}</b> units</span>
        <span><b>{formatCurrency(g.value)}</b> value</span>
        {g.low > 0 && <span style={{ color: colors.warning }}><b>{g.low}</b> at or below reorder level</span>}
      </Box>
      <VariantGrid g={g} onOpen={onOpen} onRemove={onRemove} canEdit={canEdit} />
    </Box>
    {canEdit && (
      <Box sx={{ display: 'flex', gap: 1, p: 1.5, borderTop: `1px solid ${colors.border}` }}>
        <Button size="small" variant="contained" startIcon={<Plus size={14} />} onClick={onAdd}>Add variants</Button>
        <Box sx={{ flex: 1 }} />
        <Tooltip title="Rename / attributes"><IconButton size="small" onClick={onEdit}><Pencil size={15} /></IconButton></Tooltip>
        <Tooltip title="Remove group (items stay)"><IconButton size="small" onClick={onDelete}><Trash2 size={15} /></IconButton></Tooltip>
      </Box>
    )}
  </Card>
);

const GroupDialog = ({ open, edit, onClose, onSaved }) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [attrs, setAttrs] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    setError(''); setName(edit?.name || ''); setDescription(edit?.description || ''); setAttrs((edit?.attributes || ['Value']).join(', '));
  }, [open, edit]);
  const list = attrs.split(',').map((s) => s.trim()).filter(Boolean);
  const save = async () => {
    setBusy(true); setError('');
    const body = { name, description, attributes: list };
    try { onSaved(edit ? await updateItemGroup(edit.id, body) : await createItemGroup(body)); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Grid3x3 size={20} color={GROUP} /> {edit ? 'Edit group' : 'New item group'}</DialogTitle>
      <DialogContent>
        <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary, mb: 2 }}>
          Groups items that differ only by a few attributes — resistor values, cable lengths, T-shirt sizes. Each variant keeps its own stock and code.
        </Typography>
        <TextField fullWidth size="small" label="Group name" placeholder="e.g. Resistor 1/4W" value={name} onChange={(e) => setName(e.target.value)} sx={{ mb: 2 }} autoFocus />
        <TextField fullWidth size="small" label="Attributes, comma separated" placeholder="Value, Tolerance" value={attrs} onChange={(e) => setAttrs(e.target.value)}
          helperText="Up to 4. Two attributes show as a stock grid." sx={{ mb: 1 }} />
        <Box sx={{ display: 'flex', gap: 0.5, mb: 2 }}>{list.map((a) => <Chip key={a} size="small" label={a} sx={{ bgcolor: fade(GROUP, 0.12), color: GROUP, fontWeight: 700 }} />)}</Box>
        <TextField fullWidth size="small" label="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={busy || !name.trim() || list.length === 0}>{edit ? 'Save' : 'Create group'}</Button>
      </DialogActions>
    </Dialog>
  );
};

const cartesian = (lists) => lists.reduce((acc, l) => acc.flatMap((a) => l.map((x) => [...a, x])), [[]]);

const VariantsDialog = ({ group, items, onClose, onSaved }) => {
  const [mode, setMode] = useState('GENERATE');
  const [vals, setVals] = useState({});
  const [template, setTemplate] = useState(null);
  const [off, setOff] = useState({});
  const [link, setLink] = useState(null);
  const [linkVals, setLinkVals] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (group) { setMode('GENERATE'); setVals({}); setTemplate(null); setOff({}); setLink(null); setLinkVals({}); setError(''); } }, [group]);

  const combos = useMemo(() => {
    if (!group) return [];
    const lists = group.attributes.map((a) => (vals[a] || '').split(',').map((s) => s.trim()).filter(Boolean));
    if (lists.some((l) => l.length === 0)) return [];
    const have = new Set(group.variants.map((v) => JSON.stringify(group.attributes.map((a) => v.values[a]))));
    return cartesian(lists).map((c) => ({ key: JSON.stringify(c), values: Object.fromEntries(group.attributes.map((a, i) => [a, c[i]])), exists: have.has(JSON.stringify(c)) }));
  }, [group, vals]);
  if (!group) return null;
  const chosen = combos.filter((c) => !c.exists && !off[c.key]);

  const save = async () => {
    setBusy(true); setError('');
    try {
      const g = mode === 'GENERATE'
        ? await generateVariants(group.id, { templateId: template.id, combos: chosen.map((c) => c.values) })
        : await addVariant(group.id, { componentId: link.id, values: linkVals });
      onSaved(g, mode === 'GENERATE' ? chosen.length : 1);
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  const ok = mode === 'GENERATE' ? template && chosen.length > 0 : link && group.attributes.every((a) => linkVals[a]?.trim());

  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      {busy && <LinearProgress />}
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Plus size={20} color={GROUP} /> Add variants to {group.name}</DialogTitle>
      <DialogContent>
        <ToggleButtonGroup size="small" exclusive value={mode} onChange={(_, v) => v && setMode(v)} sx={{ mb: 2 }}>
          <ToggleButton value="GENERATE" sx={{ textTransform: 'none', gap: 0.75 }}><WandSparkles size={14} /> Create new items</ToggleButton>
          <ToggleButton value="LINK" sx={{ textTransform: 'none', gap: 0.75 }}><Link2 size={14} /> Add an existing item</ToggleButton>
        </ToggleButtonGroup>
        {mode === 'GENERATE' ? (
          <>
            <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(group.attributes.length, 2)}, minmax(0,1fr))`, gap: 1.5, mb: 2 }}>
              {group.attributes.map((a) => (
                <TextField key={a} size="small" label={`${a} values`} placeholder="comma separated, e.g. 1k, 10k, 100k" value={vals[a] || ''}
                  onChange={(e) => setVals((s) => ({ ...s, [a]: e.target.value }))} />
              ))}
            </Box>
            <Autocomplete options={items} value={template} onChange={(_, v) => setTemplate(v)} getOptionLabel={itemLabel} isOptionEqualToValue={(x, y) => x.id === y.id}
              renderInput={(p) => <TextField {...p} size="small" label="Copy category, unit, price and reorder level from" />} sx={{ mb: 2 }} />
            {combos.length > 0 && (
              <>
                <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700, mb: 1 }}>{chosen.length} new item{chosen.length === 1 ? '' : 's'} will be created</Typography>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, maxHeight: 220, overflowY: 'auto' }}>
                  {combos.map((c) => (
                    <Chip key={c.key} label={`${group.name} ${Object.values(c.values).join(' / ')}`} disabled={c.exists}
                      onClick={() => setOff((s) => ({ ...s, [c.key]: !s[c.key] }))}
                      icon={<Checkbox size="small" checked={!c.exists && !off[c.key]} sx={{ p: 0 }} />}
                      sx={{ bgcolor: !c.exists && !off[c.key] ? fade(GROUP, 0.12) : 'transparent', border: `1px solid ${fade(GROUP, 0.3)}` }} />
                  ))}
                </Box>
                {combos.some((c) => c.exists) && <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted, mt: 1 }}>Greyed out ones already exist.</Typography>}
              </>
            )}
          </>
        ) : (
          <>
            <Autocomplete options={items.filter((i) => !group.variants.some((v) => v.id === i.id))} value={link} onChange={(_, v) => setLink(v)} getOptionLabel={itemLabel}
              isOptionEqualToValue={(x, y) => x.id === y.id} renderInput={(p) => <TextField {...p} size="small" label="Item" />} sx={{ mb: 2 }} />
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 1.5 }}>
              {group.attributes.map((a) => (
                <TextField key={a} size="small" label={a} value={linkVals[a] || ''} onChange={(e) => setLinkVals((s) => ({ ...s, [a]: e.target.value }))} />
              ))}
            </Box>
          </>
        )}
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={busy || !ok}>{mode === 'GENERATE' ? `Create ${chosen.length}` : 'Add to group'}</Button>
      </DialogActions>
    </Dialog>
  );
};

// ============================================================================================

const Empty = ({ icon: Icon, text, action }) => (
  <Card sx={{ textAlign: 'center', py: 6, color: colors.textMuted }}>
    <Icon size={30} />
    <Typography sx={{ mt: 1, fontSize: '0.875rem' }}>{text}</Typography>
    {action}
  </Card>
);

/** Variants & kits (F18). */
const KitsPage = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'groups' ? 1 : 0;
  const { can } = useAuth();
  const canEdit = can(P.COMPONENTS_EDIT);
  const canBuild = can(P.STOCK_ADJUST);
  const [kits, setKits] = useState(null);
  const [groups, setGroups] = useState(null);
  const [items, setItems] = useState([]);
  const [kitDialog, setKitDialog] = useState(null);
  const [job, setJob] = useState(null);
  const [groupDialog, setGroupDialog] = useState(null);
  const [variants, setVariants] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [toast, setToast] = useState('');

  const load = useCallback(() => {
    getKits().then(setKits).catch(() => setKits(false));
    getItemGroups().then(setGroups).catch(() => setGroups(false));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (canEdit) loadItems().then(setItems).catch(() => setItems([])); }, [canEdit, kits, groups]);

  if (kits === false || groups === false) return <Alert severity="error">Could not load variants and kits.</Alert>;
  const open = (id) => navigate(`/components/${id}`);
  const after = (msg) => { setToast(msg); load(); };

  const kitStock = kits ? kits.reduce((a, k) => a + k.onHand, 0) : 0;
  const buildable = kits ? kits.reduce((a, k) => a + k.buildable, 0) : 0;
  const kitValue = kits ? kits.reduce((a, k) => a + Number(k.partsCost || 0) * k.onHand, 0) : 0;
  const variantCount = groups ? groups.reduce((a, g) => a + g.variants.length, 0) : 0;

  return (
    <Box>
      <PageHeader title="Variants & kits" subtitle="Group look-alike items into one grid, and build kits from parts in one step."
        icon={Puzzle} breadcrumbs={[{ label: 'Manage' }, { label: 'Variants & kits' }]}
        actions={canEdit && (tab === 0
          ? <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setKitDialog({})}>New kit</Button>
          : <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setGroupDialog({})}>New item group</Button>)} />

      {!kits || !groups ? <Skeleton variant="rounded" height={420} /> : (
        <>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 2 }}>
            <Kpi icon={Blocks} label="Kits" value={kits.length} color={KIT} delay={0} hint={`${kitStock} built and in stock`} />
            <Kpi icon={Hammer} label="Can build now" value={buildable} color={buildable ? colors.success : colors.warning} delay={0.05} hint="From parts that are free (not reserved)" />
            <Kpi icon={Wallet} label="Parts value in kits" value={formatCurrency(kitValue)} color="#3C8C6A" delay={0.1} hint="Built kits at parts cost" />
            <Kpi icon={Grid3x3} label="Item groups" value={groups.length} color={GROUP} delay={0.15} hint={`${variantCount} variants`} />
          </Box>

          <Tabs value={tab} onChange={(_, v) => setParams(v === 1 ? { tab: 'groups' } : {})} sx={{ mb: 2 }}>
            <Tab icon={<Blocks size={16} />} iconPosition="start" label={`Kits (${kits.length})`} sx={{ textTransform: 'none', minHeight: 44 }} />
            <Tab icon={<Grid3x3 size={16} />} iconPosition="start" label={`Item groups (${groups.length})`} sx={{ textTransform: 'none', minHeight: 44 }} />
          </Tabs>

          {tab === 0 && (kits.length === 0
            ? <Empty icon={Blocks} text="No kits yet. A kit is an item built from other items — a starter pack, a cable set, a sub-assembly."
                action={canEdit && <Button sx={{ mt: 1 }} startIcon={<Plus size={15} />} onClick={() => setKitDialog({})}>Make the first kit</Button>} />
            : (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'repeat(2, minmax(0,1fr))', xl: 'repeat(3, minmax(0,1fr))' }, gap: 2 }}>
                {kits.map((k, i) => (
                  <KitCard key={k.id} k={k} canEdit={canEdit} canBuild={canBuild} delay={Math.min(i * 0.05, 0.4)} onOpen={() => open(k.componentId)}
                    onBuild={() => setJob({ kit: k, kind: 'BUILD' })} onBreak={() => setJob({ kit: k, kind: 'BREAK' })}
                    onEdit={() => setKitDialog({ edit: k })}
                    onDelete={() => setConfirm({ title: `Stop treating ${k.name} as a kit?`, message: 'The item and its stock stay. Only the parts list and build history go.',
                      run: () => deleteKit(k.id).then(() => after('Kit removed')) })} />
                ))}
              </Box>
            ))}

          {tab === 1 && (groups.length === 0
            ? <Empty icon={Grid3x3} text="No item groups yet. Group items that differ only by value, size or colour to see them as one grid."
                action={canEdit && <Button sx={{ mt: 1 }} startIcon={<Plus size={15} />} onClick={() => setGroupDialog({})}>Make the first group</Button>} />
            : (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'repeat(2, minmax(0,1fr))' }, gap: 2 }}>
                {groups.map((g, i) => (
                  <GroupCard key={g.id} g={g} canEdit={canEdit} delay={Math.min(i * 0.05, 0.4)} onOpen={open}
                    onAdd={() => setVariants(g)} onEdit={() => setGroupDialog({ edit: g })}
                    onRemove={(v) => removeVariant(v.id).then(() => after(`${v.name} taken out of the group`)).catch((e) => setToast(errText(e)))}
                    onDelete={() => setConfirm({ title: `Remove group ${g.name}?`, message: `Its ${g.variants.length} items stay as normal items.`,
                      run: () => deleteItemGroup(g.id).then(() => after('Group removed')) })} />
                ))}
              </Box>
            ))}
        </>
      )}

      <KitDialog open={!!kitDialog} edit={kitDialog?.edit} items={items} onClose={() => setKitDialog(null)}
        onSaved={(k) => { setKitDialog(null); after(`${k.name} saved — ${k.buildable} can be built now`); }} />
      <BuildDialog job={job} onClose={() => setJob(null)}
        onDone={(k, built, n) => { setJob(null); after(built ? `Built ${n} × ${k.name}` : `Broke down ${n} × ${k.name}, parts back in stock`); }} />
      <GroupDialog open={!!groupDialog} edit={groupDialog?.edit} onClose={() => setGroupDialog(null)}
        onSaved={(g) => { setGroupDialog(null); setParams({ tab: 'groups' }); after(`${g.name} saved`); }} />
      <VariantsDialog group={variants} items={items} onClose={() => setVariants(null)}
        onSaved={(g, n) => { setVariants(null); after(`${n} variant${n === 1 ? '' : 's'} added to ${g.name}`); }} />
      <ConfirmDialog open={!!confirm} title={confirm?.title} message={confirm?.message} confirmText="Remove"
        onCancel={() => setConfirm(null)}
        onConfirm={() => { const c = confirm; setConfirm(null); c.run().catch((e) => setToast(errText(e))); }} />
      <Snackbar open={!!toast} autoHideDuration={3500} onClose={() => setToast('')} message={toast} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
    </Box>
  );
};

export default KitsPage;
