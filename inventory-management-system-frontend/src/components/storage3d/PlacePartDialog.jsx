import { useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography,
} from '@mui/material';
import { FolderInput, Search } from 'lucide-react';
import { searchComponents } from '../../api/componentApi';
import { placeComponent } from '../../api/storageRackApi';
import { slotCode } from './rackModel';
import { colors } from '../../theme/tokens';

const whereNow = (c) => {
  if (!c.rackNo) return 'no unit yet';
  return c.shelfNo && c.binNo ? slotCode(c.rackNo, c.shelfNo, c.binNo) : `${c.rackNo} · drawer not set`;
};

/**
 * "Move a part into this drawer" — or, with `component` given, "put this part in that
 * drawer" (just confirms). Parts of the same unit that have no drawer yet are listed first.
 *
 * slot: { rackCode, shelf, bin }   unplaced: [{ id, componentName, itemCode, quantity }]
 */
const PlacePartDialog = ({ open, slot, component, unplaced = [], onClose, onDone }) => {
  const [text, setText] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [chosen, setChosen] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setText(''); setResults([]); setError('');
    setChosen(component || null);
  }, [open, component]);

  useEffect(() => {
    if (!open || component) return undefined;
    if (!text.trim()) { setResults([]); return undefined; }
    let live = true;
    setLoading(true);
    const t = setTimeout(() => {
      searchComponents({ keyword: text.trim(), page: 0, size: 25, sortBy: 'componentName', sortDir: 'asc' })
        .then((res) => { if (live) setResults((res?.data?.content || []).filter((c) => c.status !== 'ARCHIVED')); })
        .catch(() => { if (live) setResults([]); })
        .finally(() => { if (live) setLoading(false); });
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [text, open, component]);

  const list = useMemo(() => {
    if (text.trim()) return results;
    return unplaced.map((u) => ({ ...u, rackNo: slot?.rackCode, shelfNo: null, binNo: null }));
  }, [text, results, unplaced, slot]);

  const target = slot ? slotCode(slot.rackCode, slot.shelf, slot.bin) : '';

  const save = async () => {
    if (!chosen || !slot) return;
    setSaving(true); setError('');
    try {
      const res = await placeComponent({ componentId: chosen.id, rackCode: slot.rackCode, shelf: slot.shelf, bin: slot.bin });
      onDone?.(res?.message || `${chosen.componentName} filed in ${target}`, chosen.id);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not move the part');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={() => !saving && onClose()} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <FolderInput size={19} /> {component ? 'Put this part in the drawer' : 'Move a part into'}
        <Box component="span" sx={{ fontFamily: 'ui-monospace, Consolas, monospace', color: colors.primary }}>{target}</Box>
      </DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 1.5, pt: '8px !important' }}>
        {component ? (
          <Typography sx={{ fontSize: '0.9rem' }}>
            <b>{component.componentName}</b> ({whereNow(component)}) will be filed in <b>{target}</b>.
          </Typography>
        ) : (
          <>
            <TextField autoFocus size="small" placeholder="Search any part by name or code" value={text} onChange={(e) => setText(e.target.value)}
              InputProps={{ startAdornment: <Search size={15} style={{ marginRight: 8, color: colors.textMuted }} />, endAdornment: loading ? <CircularProgress size={16} /> : null }} />
            {!text.trim() && (
              <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>
                {unplaced.length ? `Parts on unit ${slot?.rackCode} with no drawer yet:` : 'Type to find the part to move here.'}
              </Typography>
            )}
            <Box sx={{ display: 'grid', gap: 0.5, maxHeight: 320, overflowY: 'auto' }}>
              {list.map((c) => {
                const active = chosen?.id === c.id;
                return (
                  <Box key={c.id} component="button" type="button" onClick={() => setChosen(c)}
                    sx={{
                      textAlign: 'left', border: `1px solid ${active ? colors.primary : colors.border}`, bgcolor: active ? colors.primarySoft : 'transparent',
                      borderRadius: 1.5, p: 1, cursor: 'pointer', '&:hover': { borderColor: colors.borderStrong },
                    }}>
                    <Typography sx={{ fontSize: '0.82rem', fontWeight: 600 }}>{c.componentName}</Typography>
                    <Typography sx={{ fontSize: '0.72rem', color: colors.textSecondary }}>
                      {[c.itemCode, `${c.quantity ?? 0} in stock`, `now: ${whereNow(c)}`].filter(Boolean).join(' · ')}
                    </Typography>
                  </Box>
                );
              })}
              {text.trim() && !loading && results.length === 0 && (
                <Typography sx={{ fontSize: '0.8rem', color: colors.textMuted }}>No part matches “{text}”.</Typography>
              )}
            </Box>
          </>
        )}
        {chosen && !component && chosen.rackNo && chosen.shelfNo && (
          <Alert severity="info" sx={{ py: 0 }}>It moves out of {whereNow(chosen)}.</Alert>
        )}
        {error && <Alert severity="error">{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button variant="text" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={!chosen || saving}>{saving ? 'Saving…' : `File in ${target}`}</Button>
      </DialogActions>
    </Dialog>
  );
};

export default PlacePartDialog;
