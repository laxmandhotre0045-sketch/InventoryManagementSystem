import { useCallback, useEffect, useState } from 'react';
import {
  Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, Skeleton, Switch,
  TextField, Tooltip, Typography,
} from '@mui/material';
import { keyframes } from '@mui/system';
import { Plus, Pencil, Trash2, ArrowUp, ArrowDown, Boxes, Store, Asterisk, Columns3, Wand2, Lock } from 'lucide-react';
import {
  getCustomFields, createCustomField, updateCustomField, deleteCustomField, reorderCustomFields,
} from '../../api/customFieldApi';
import { getBilling } from '../../api/billingApi';
import { FIELD_TYPES, fieldType } from '../../utils/customFields';
import { CustomFieldInput } from '../customFields/CustomFieldInputs';
import { colors, fade } from '../../theme/tokens';

const rise = keyframes`from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; }`;

const ENTITIES = [
  { key: 'ITEM', label: 'Items', icon: Boxes, where: 'the item form, item page, items list and spreadsheet import/export' },
  { key: 'SUPPLIER', label: 'Suppliers', icon: Store, where: 'the supplier form, suppliers list and spreadsheet import/export' },
];

// One-click starting points.
const IDEAS = {
  ITEM: [
    { label: 'Expiry date', type: 'DATE' }, { label: 'Warranty until', type: 'DATE' }, { label: 'Brand', type: 'TEXT' },
    { label: 'HSN code', type: 'TEXT' }, { label: 'Datasheet', type: 'URL' }, { label: 'Weight (kg)', type: 'NUMBER' },
    { label: 'Grade', type: 'DROPDOWN', options: ['A', 'B', 'C'] }, { label: 'Hazardous', type: 'CHECKBOX' },
  ],
  SUPPLIER: [
    { label: 'Payment terms', type: 'DROPDOWN', options: ['Advance', '15 days', '30 days', '45 days'] }, { label: 'Website', type: 'URL' },
    { label: 'Accounts email', type: 'EMAIL' }, { label: 'MSME registered', type: 'CHECKBOX' }, { label: 'Rating', type: 'DROPDOWN', options: ['Preferred', 'Approved', 'On watch'] },
    { label: 'Contract ends', type: 'DATE' },
  ],
};

const blank = { label: '', type: 'TEXT', options: [], required: false, showInList: false, helpText: '' };

/** Settings → Custom fields (F8): add your own fields to items and suppliers. */
const CustomFieldsManager = ({ notify }) => {
  const [entity, setEntity] = useState('ITEM');
  const [fields, setFields] = useState(null);
  const [usage, setUsage] = useState(null);
  const [editing, setEditing] = useState(null); // { id?, ...form }
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    setFields(null);
    try {
      const [list, billing] = await Promise.all([getCustomFields(entity), getBilling().catch(() => null)]);
      setFields(list);
      setUsage(billing?.usage?.CUSTOM_FIELDS || null);
    } catch {
      setFields([]);
    }
  }, [entity]);
  useEffect(() => { load(); }, [load]);

  const full = usage && usage.limit >= 0 && usage.used >= usage.limit;
  const ent = ENTITIES.find((e) => e.key === entity);

  const move = async (i, dir) => {
    const next = [...fields];
    const [f] = next.splice(i, 1);
    next.splice(i + dir, 0, f);
    setFields(next);
    try { setFields(await reorderCustomFields(entity, next.map((x) => x.id))); } catch { load(); }
  };

  const remove = async () => {
    try {
      const res = await deleteCustomField(deleting.id);
      notify(`"${deleting.label}" deleted${res?.valuesRemoved ? ` with ${res.valuesRemoved} saved value${res.valuesRemoved === 1 ? '' : 's'}` : ''}`);
      setDeleting(null);
      load();
    } catch (e) {
      notify(e.response?.data?.message || 'Could not delete', 'error');
    }
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap', mb: 2.5 }}>
        <Box>
          <Typography sx={{ fontSize: '0.9375rem', fontWeight: 650 }}>Custom fields</Typography>
          <Typography sx={{ color: colors.textMuted, fontSize: '0.75rem', maxWidth: 640 }}>
            Track what matters to your business — expiry dates, brands, grades, datasheets. Fields appear in {ent.where}.
          </Typography>
        </Box>
        {usage && (
          <Tooltip title={usage.limit < 0 ? 'Unlimited on your plan' : 'Custom fields on your plan (items and suppliers together)'}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 0.75, borderRadius: 999, border: `1px solid ${full ? fade(colors.warning, 0.5) : colors.border}`, bgcolor: full ? fade(colors.warning, 0.08) : colors.paper }}>
              <Box sx={{ width: 64, height: 6, borderRadius: 999, bgcolor: colors.border, overflow: 'hidden' }}>
                <Box sx={{ height: '100%', width: `${usage.limit < 0 ? 12 : Math.min(100, (usage.used / Math.max(usage.limit, 1)) * 100)}%`, bgcolor: full ? colors.warning : colors.primary, transition: 'width .4s' }} />
              </Box>
              <Typography sx={{ fontSize: '0.75rem', fontWeight: 650 }}>{usage.used} / {usage.limit < 0 ? '∞' : usage.limit} used</Typography>
            </Box>
          </Tooltip>
        )}
      </Box>

      <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap', mb: 2 }}>
        <Box sx={{ display: 'inline-flex', p: 0.5, borderRadius: 2.5, bgcolor: colors.canvas, border: `1px solid ${colors.border}` }}>
          {ENTITIES.map((e) => {
            const on = e.key === entity;
            return (
              <Box key={e.key} component="button" onClick={() => setEntity(e.key)}
                sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, px: 1.75, py: 0.75, border: 0, borderRadius: 2, cursor: 'pointer', fontFamily: 'inherit',
                  fontWeight: 650, fontSize: '0.8125rem', bgcolor: on ? colors.paper : 'transparent', color: on ? colors.primary : colors.textSecondary,
                  boxShadow: on ? '0 2px 8px -4px rgba(0,0,0,.25)' : 'none', transition: 'all .2s' }}>
                <e.icon size={15} />{e.label}
              </Box>
            );
          })}
        </Box>
        <Box sx={{ flex: 1 }} />
        <Button variant="contained" startIcon={full ? <Lock size={16} /> : <Plus size={17} />} onClick={() => setEditing({ ...blank })}>
          Add field
        </Button>
      </Box>

      {fields == null ? (
        [0, 1, 2].map((i) => <Skeleton key={i} variant="rounded" height={64} sx={{ mb: 1, borderRadius: 2.5 }} />)
      ) : fields.length === 0 ? (
        <Box sx={{ p: 4, borderRadius: 3, textAlign: 'center', border: `1.5px dashed ${colors.border}`, animation: `${rise} .4s ease both` }}>
          <Box sx={{ width: 56, height: 56, mx: 'auto', borderRadius: 3, display: 'grid', placeItems: 'center', bgcolor: fade(colors.primary, 0.1), color: colors.primary }}>
            <Wand2 size={26} />
          </Box>
          <Typography sx={{ fontWeight: 700, mt: 1.5 }}>No custom fields for {ent.label.toLowerCase()} yet</Typography>
          <Typography sx={{ color: colors.textMuted, fontSize: '0.8125rem', mt: 0.5 }}>Start from an idea, or add your own.</Typography>
          <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center', flexWrap: 'wrap', mt: 2 }}>
            {IDEAS[entity].map((idea) => {
              const t = fieldType(idea.type);
              return (
                <Chip key={idea.label} icon={<t.icon size={14} />} label={idea.label} onClick={() => setEditing({ ...blank, ...idea })}
                  sx={{ fontWeight: 600, bgcolor: fade(t.color, 0.1), color: t.color, '& .MuiChip-icon': { color: t.color }, '&:hover': { bgcolor: fade(t.color, 0.18) } }} />
              );
            })}
          </Box>
        </Box>
      ) : (
        <Box sx={{ display: 'grid', gap: 1 }}>
          {fields.map((f, i) => {
            const t = fieldType(f.type);
            return (
              <Box key={f.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, p: 1.25, pl: 1.5, borderRadius: 2.5, bgcolor: colors.paper,
                border: `1px solid ${colors.border}`, animation: `${rise} .35s ease both`, animationDelay: `${i * 0.04}s`,
                transition: 'box-shadow .2s, border-color .2s', '&:hover': { borderColor: fade(t.color, 0.45), boxShadow: `0 8px 20px -14px ${fade(t.color, 0.9)}` } }}>
                <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                  <IconButton size="small" disabled={i === 0} onClick={() => move(i, -1)} sx={{ p: 0.25 }}><ArrowUp size={14} /></IconButton>
                  <IconButton size="small" disabled={i === fields.length - 1} onClick={() => move(i, 1)} sx={{ p: 0.25 }}><ArrowDown size={14} /></IconButton>
                </Box>
                <Box sx={{ width: 38, height: 38, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: fade(t.color, 0.12), color: t.color, flexShrink: 0 }}>
                  <t.icon size={18} />
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                    <Typography sx={{ fontWeight: 700, fontSize: '0.9rem' }}>{f.label}</Typography>
                    {f.required && <Chip size="small" icon={<Asterisk size={11} />} label="Required" sx={{ height: 20, fontSize: '0.6875rem', fontWeight: 700, bgcolor: fade(colors.danger, 0.1), color: colors.danger, '& .MuiChip-icon': { color: colors.danger } }} />}
                    {f.showInList && <Chip size="small" icon={<Columns3 size={11} />} label="In list" sx={{ height: 20, fontSize: '0.6875rem', fontWeight: 700, bgcolor: fade(colors.primary, 0.1), color: colors.primary, '& .MuiChip-icon': { color: colors.primary } }} />}
                  </Box>
                  <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }} noWrap>
                    {t.label}{f.type === 'DROPDOWN' ? `: ${f.options.join(' · ')}` : ''} · filled on {f.filled} {entity === 'ITEM' ? 'item' : 'supplier'}{f.filled === 1 ? '' : 's'}
                  </Typography>
                </Box>
                <Tooltip title="Edit"><IconButton size="small" onClick={() => setEditing({ ...f, helpText: f.helpText || '' })}><Pencil size={16} /></IconButton></Tooltip>
                <Tooltip title="Delete"><IconButton size="small" onClick={() => setDeleting(f)} sx={{ color: colors.danger }}><Trash2 size={16} /></IconButton></Tooltip>
              </Box>
            );
          })}
        </Box>
      )}

      <FieldDialog value={editing} entity={entity} onClose={() => setEditing(null)} notify={notify}
        onSaved={(f, isNew) => { notify(isNew ? `"${f.label}" added` : `"${f.label}" updated`); setEditing(null); load(); }} />

      <Dialog open={!!deleting} onClose={() => setDeleting(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Delete “{deleting?.label}”?</DialogTitle>
        <DialogContent>
          <Typography sx={{ color: colors.textSecondary }}>
            {deleting?.filled
              ? `${deleting.filled} ${entity === 'ITEM' ? 'item' : 'supplier'}${deleting.filled === 1 ? ' has' : 's have'} a value in this field. Those values will be deleted too — this can't be undone.`
              : 'Nothing is stored in this field yet.'}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleting(null)}>Cancel</Button>
          <Button variant="contained" color="error" onClick={remove}>Delete field</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

/** Add / edit a field, with a live preview of the input people will see. */
const FieldDialog = ({ value, entity, onClose, onSaved, notify }) => {
  const [form, setForm] = useState(blank);
  const [optionDraft, setOptionDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState('');
  useEffect(() => { if (value) { setForm({ ...blank, ...value }); setOptionDraft(''); setPreview(''); } }, [value]);
  if (!value) return null;
  const isEdit = !!value.id;
  const t = fieldType(form.type);

  const addOption = () => {
    const parts = optionDraft.split(',').map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    setForm((f) => ({ ...f, options: [...f.options, ...parts.filter((p) => !f.options.some((o) => o.toLowerCase() === p.toLowerCase()))] }));
    setOptionDraft('');
  };

  const save = async () => {
    setSaving(true);
    try {
      const body = { entityType: entity, label: form.label, type: form.type, options: form.options, required: form.required, showInList: form.showInList, helpText: form.helpText };
      const saved = isEdit ? await updateCustomField(value.id, body) : await createCustomField(body);
      onSaved(saved, !isEdit);
    } catch (e) {
      if (e.response?.status !== 402) notify(e.response?.data?.message || 'Could not save the field', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
        <Box sx={{ width: 34, height: 34, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: fade(t.color, 0.12), color: t.color, transition: 'all .25s' }}>
          <t.icon size={18} />
        </Box>
        {isEdit ? `Edit “${value.label}”` : `New ${entity === 'ITEM' ? 'item' : 'supplier'} field`}
      </DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1.35fr 1fr' }, gap: 3, pt: 1 }}>
          <Box>
            <TextField label="Field name" fullWidth autoFocus value={form.label} inputProps={{ maxLength: 80 }}
              onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="e.g. Expiry date" />
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: colors.textSecondary, mt: 2.25, mb: 1 }}>
              Type {isEdit && <Box component="span" sx={{ fontWeight: 500, color: colors.textMuted }}>(fixed once created, so saved values stay valid)</Box>}
            </Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 1 }}>
              {FIELD_TYPES.map((ft) => {
                const on = ft.key === form.type;
                return (
                  <Tooltip key={ft.key} title={ft.hint}>
                    <Box component="button" disabled={isEdit && !on} onClick={() => setForm({ ...form, type: ft.key })}
                      sx={{ p: 1.1, borderRadius: 2, cursor: isEdit ? 'default' : 'pointer', fontFamily: 'inherit', textAlign: 'center',
                        border: `1.5px solid ${on ? ft.color : colors.border}`, bgcolor: on ? fade(ft.color, 0.08) : colors.paper,
                        color: on ? ft.color : colors.textSecondary, opacity: isEdit && !on ? 0.35 : 1, transition: 'all .2s',
                        '&:hover:not(:disabled)': { borderColor: ft.color, transform: 'translateY(-1px)' } }}>
                      <ft.icon size={18} />
                      <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, mt: 0.25 }}>{ft.label}</Typography>
                    </Box>
                  </Tooltip>
                );
              })}
            </Box>
            {form.type === 'DROPDOWN' && (
              <Box sx={{ mt: 2.25 }}>
                <TextField label="Choices" size="small" fullWidth value={optionDraft} onChange={(e) => setOptionDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOption(); } }}
                  helperText="Type a choice and press Enter (or paste several separated by commas)"
                  InputProps={{ endAdornment: <Button size="small" onClick={addOption}>Add</Button> }} />
                <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mt: 1 }}>
                  {form.options.map((o) => (
                    <Chip key={o} label={o} size="small" onDelete={() => setForm({ ...form, options: form.options.filter((x) => x !== o) })}
                      sx={{ fontWeight: 600, bgcolor: fade(t.color, 0.12), color: t.color }} />
                  ))}
                </Box>
              </Box>
            )}
            <TextField label="Help text (optional)" fullWidth size="small" sx={{ mt: 2.25 }} value={form.helpText} inputProps={{ maxLength: 160 }}
              onChange={(e) => setForm({ ...form, helpText: e.target.value })} placeholder="Shown under the field" />
            <Box sx={{ display: 'flex', gap: 2, mt: 1.5, flexWrap: 'wrap' }}>
              <FormControlLabel control={<Switch checked={form.required} onChange={(e) => setForm({ ...form, required: e.target.checked })} />}
                label={<Typography sx={{ fontSize: '0.8125rem' }}>Required</Typography>} />
              <FormControlLabel control={<Switch checked={form.showInList} onChange={(e) => setForm({ ...form, showInList: e.target.checked })} />}
                label={<Typography sx={{ fontSize: '0.8125rem' }}>Show as a column in the list</Typography>} />
            </Box>
          </Box>

          <Box sx={{ p: 2.25, borderRadius: 3, bgcolor: colors.canvas, border: `1px solid ${colors.border}`, alignSelf: 'start' }}>
            <Typography sx={{ fontSize: '0.6875rem', fontWeight: 800, letterSpacing: '.06em', color: colors.textMuted, mb: 1.5 }}>LIVE PREVIEW</Typography>
            <Box key={form.type} sx={{ animation: `${rise} .3s ease both` }}>
              <CustomFieldInput field={{ ...form, key: 'preview', label: form.label || 'Field name', options: form.options.length ? form.options : ['Choice 1', 'Choice 2'] }}
                value={preview} onChange={setPreview} />
            </Box>
            <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, mt: 1.5 }}>
              e.g. <i>{t.example}</i>
            </Typography>
          </Box>
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={saving || !form.label.trim() || (form.type === 'DROPDOWN' && form.options.length < 2)}>
          {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Add field'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default CustomFieldsManager;
