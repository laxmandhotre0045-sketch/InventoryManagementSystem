import { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Skeleton, TextField, Tooltip, Typography,
} from '@mui/material';
import { keyframes } from '@mui/system';
import { Plus, Pencil, Trash2, Hash, Ruler, Weight, Droplet, Square, Clock, Shapes, Package } from 'lucide-react';
import { createUnit, deleteUnit, getUnits, updateUnit } from '../../api/unitApi';
import { colors, fade } from '../../theme/tokens';

const rise = keyframes`from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; }`;

const KINDS = {
  COUNT: { label: 'Count', icon: Hash, color: '#2F6DB5', hint: 'Things you count one by one' },
  LENGTH: { label: 'Length', icon: Ruler, color: '#3C8C6A', hint: 'Wire, cable, tubing' },
  WEIGHT: { label: 'Weight', icon: Weight, color: '#C08536', hint: 'Solder, chemicals, metal' },
  VOLUME: { label: 'Volume', icon: Droplet, color: '#3C9C9C', hint: 'Liquids and pastes' },
  AREA: { label: 'Area', icon: Square, color: '#7E6CC4', hint: 'Sheets and film' },
  TIME: { label: 'Time', icon: Clock, color: '#C1524A', hint: 'Labour and services' },
  OTHER: { label: 'Other', icon: Shapes, color: '#6B7A90', hint: 'Anything else your items use' },
};
const empty = { symbol: '', name: '', kind: 'COUNT' };

/** Settings → Units (F12): the company's units of measure. */
const UnitsManager = ({ notify }) => {
  const [units, setUnits] = useState(null);
  const [edit, setEdit] = useState(null); // {id?, symbol, name, kind}
  const [del, setDel] = useState(null);
  const [replaceWith, setReplaceWith] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => getUnits().then(setUnits).catch((e) => notify(e.response?.data?.message || 'Could not load units', 'error')), [notify]);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      if (edit.id) await updateUnit(edit.id, edit); else await createUnit(edit);
      notify(edit.id ? 'Unit saved — items using it were updated' : `Unit "${edit.symbol}" added`);
      setEdit(null);
      load();
    } catch (e) {
      notify(e.response?.data?.message || 'Could not save', 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setSaving(true);
    try {
      await deleteUnit(del.id, replaceWith);
      notify(replaceWith ? `Deleted — items moved to "${replaceWith}"` : 'Unit deleted');
      setDel(null);
      load();
    } catch (e) {
      notify(e.response?.data?.message || 'Could not delete', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!units) return <Skeleton variant="rounded" height={320} sx={{ borderRadius: 3 }} />;

  const groups = Object.keys(KINDS).map((k) => [k, units.filter((u) => u.kind === k)]).filter(([, l]) => l.length);
  const used = units.filter((u) => u.items + u.packs > 0).length;
  const delUses = del ? del.items + del.packs : 0;

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2, flexWrap: 'wrap', mb: 2.5 }}>
        <Box sx={{ flex: 1, minWidth: 260 }}>
          <Typography sx={{ fontSize: '0.9375rem', fontWeight: 650 }}>Units of measure</Typography>
          <Typography sx={{ color: colors.textMuted, fontSize: '0.8125rem' }}>
            {units.length} units, {used} in use. Renaming a unit renames it on every item; items can also be bought in packs (set on the item).
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setEdit({ ...empty })}>Add unit</Button>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'repeat(2, minmax(0,1fr))', xl: 'repeat(3, minmax(0,1fr))' }, gap: 2 }}>
        {groups.map(([k, list], gi) => {
          const K = KINDS[k];
          const Icon = K.icon;
          return (
            <Box key={k} sx={{ borderRadius: 3, border: `1px solid ${colors.border}`, bgcolor: colors.paper, overflow: 'hidden',
              animation: `${rise} .4s ease both`, animationDelay: `${gi * 0.05}s` }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, p: 1.5, borderBottom: `1px solid ${colors.border}`,
                background: `linear-gradient(90deg, ${fade(K.color, 0.1)}, transparent)` }}>
                <Box sx={{ width: 32, height: 32, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: K.color, color: '#fff' }}><Icon size={16} /></Box>
                <Box sx={{ flex: 1 }}>
                  <Typography sx={{ fontWeight: 750, fontSize: '0.875rem' }}>{K.label}</Typography>
                  <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted }}>{K.hint}</Typography>
                </Box>
                <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: K.color }}>{list.length}</Typography>
              </Box>
              {list.map((u) => (
                <Box key={u.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 1.5, py: 1, borderBottom: `1px solid ${colors.border}`,
                  '&:last-child': { borderBottom: 0 }, '&:hover .acts': { opacity: 1 } }}>
                  <Box sx={{ minWidth: 52, px: 1, py: 0.25, borderRadius: 1.5, textAlign: 'center', fontWeight: 800, fontSize: '0.8125rem',
                    fontFamily: 'ui-monospace, Consolas, monospace', bgcolor: fade(K.color, 0.1), color: K.color }}>{u.symbol}</Box>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography noWrap sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{u.name}</Typography>
                    <Typography sx={{ fontSize: '0.7rem', color: u.items + u.packs ? colors.textSecondary : colors.textMuted }}>
                      {u.items ? `${u.items} item${u.items === 1 ? '' : 's'}` : 'Not used yet'}
                      {u.packs ? ` · pack for ${u.packs}` : ''}
                    </Typography>
                  </Box>
                  {u.packs > 0 && <Tooltip title="Used as a purchase pack"><Package size={14} color={colors.textMuted} /></Tooltip>}
                  <Box className="acts" sx={{ display: 'flex', opacity: { xs: 1, md: 0.35 }, transition: 'opacity .2s' }}>
                    <IconButton size="small" onClick={() => setEdit({ id: u.id, symbol: u.symbol, name: u.name, kind: u.kind })}><Pencil size={15} /></IconButton>
                    <IconButton size="small" sx={{ color: colors.danger }} onClick={() => { setReplaceWith(''); setDel(u); }}><Trash2 size={15} /></IconButton>
                  </Box>
                </Box>
              ))}
            </Box>
          );
        })}
      </Box>

      <Dialog open={!!edit} onClose={() => setEdit(null)} maxWidth="xs" fullWidth>
        <DialogTitle>{edit?.id ? 'Edit unit' : 'Add a unit'}</DialogTitle>
        <DialogContent>
          {edit && (
            <Box sx={{ display: 'grid', gap: 2, mt: 1 }}>
              <TextField label="Short name" autoFocus placeholder="pcs, m, kg, reel" value={edit.symbol} inputProps={{ maxLength: 20 }}
                onChange={(e) => setEdit({ ...edit, symbol: e.target.value })} helperText="Shown next to quantities" />
              <TextField label="Full name" placeholder="Pieces, Metre, Kilogram" value={edit.name} inputProps={{ maxLength: 80 }}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
              <TextField select label="Kind" value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value })}>
                {Object.entries(KINDS).map(([k, K]) => <MenuItem key={k} value={k}>{K.label} — {K.hint.toLowerCase()}</MenuItem>)}
              </TextField>
              {edit.id && <Alert severity="info" sx={{ fontSize: '0.8125rem' }}>Changing the short name updates every item that uses it.</Alert>}
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setEdit(null)}>Cancel</Button>
          <Button variant="contained" disabled={saving || !edit?.symbol?.trim()} onClick={save}>{saving ? 'Saving…' : 'Save'}</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!del} onClose={() => setDel(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Delete “{del?.symbol}”?</DialogTitle>
        <DialogContent>
          {delUses > 0 ? (
            <>
              <Typography sx={{ fontSize: '0.875rem', mb: 2 }}>{delUses} item{delUses === 1 ? ' uses' : 's use'} this unit. Choose the unit to move {delUses === 1 ? 'it' : 'them'} to:</Typography>
              <TextField select fullWidth label="Move items to" value={replaceWith} onChange={(e) => setReplaceWith(e.target.value)}>
                {units.filter((u) => u.id !== del.id).map((u) => <MenuItem key={u.id} value={u.symbol}>{u.symbol} — {u.name}</MenuItem>)}
              </TextField>
            </>
          ) : <Typography sx={{ fontSize: '0.875rem' }}>No items use it, so nothing else changes.</Typography>}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDel(null)}>Cancel</Button>
          <Button variant="contained" color="error" disabled={saving || (delUses > 0 && !replaceWith)} onClick={remove}>Delete</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default UnitsManager;
