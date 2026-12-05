import { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Collapse, Dialog, DialogActions, DialogContent, DialogTitle, Skeleton, Typography,
} from '@mui/material';
import { ChevronDown, Download, History } from 'lucide-react';
import { getPicks } from '../../api/storagePickApi';
import { downloadPicksCsv } from './pickCsv';
import { colors } from '../../theme/tokens';

const PAGE = 20;
const when = (d) => (d ? new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');

/** Every confirmed pick, newest first: who took what, when, from which drawer, for which job. */
const PickHistoryDialog = ({ open, onClose }) => {
  const [picks, setPicks] = useState([]);
  const [page, setPage] = useState(0);
  const [last, setLast] = useState(true);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(null);

  const load = useCallback(async (p) => {
    setLoading(true); setError('');
    try {
      const res = await getPicks({ page: p, size: PAGE });
      const d = res.data;
      setPicks((prev) => (p === 0 ? d.content : [...prev, ...d.content]));
      setPage(d.page); setLast(d.last); setTotal(d.totalElements);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load the pick history.');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { if (open) { setExpanded(null); load(0); } }, [open, load]);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <History size={20} color={colors.primary} /> Pick history
        <Typography component="span" sx={{ ml: 1, fontSize: '0.8rem', color: colors.textMuted }}>{total ? `${total} pick${total === 1 ? '' : 's'}` : ''}</Typography>
      </DialogTitle>
      <DialogContent dividers sx={{ p: 0 }}>
        {error && <Alert severity="error" sx={{ m: 2 }}>{error}</Alert>}
        {!loading && !error && !picks.length && (
          <Typography sx={{ p: 3, fontSize: '0.85rem', color: colors.textMuted }}>
            No picks yet. Confirm a pick list to take parts out of stock — it will be listed here.
          </Typography>
        )}
        {picks.map((p) => {
          const open1 = expanded === p.id;
          return (
            <Box key={p.id} sx={{ borderBottom: `1px solid ${colors.border}` }}>
              <Box component="button" type="button" onClick={() => setExpanded(open1 ? null : p.id)} aria-expanded={open1}
                sx={{
                  width: '100%', display: 'grid', gridTemplateColumns: { xs: '1fr auto', sm: '110px 1fr 150px 90px 24px' },
                  alignItems: 'center', gap: 1.5, px: 2.5, py: 1.25, border: 0, bgcolor: open1 ? colors.canvas : 'transparent',
                  textAlign: 'left', cursor: 'pointer', font: 'inherit', '&:hover': { bgcolor: colors.hover },
                }}>
                <Typography sx={{ fontWeight: 700, fontSize: '0.8125rem', fontFamily: 'ui-monospace, Consolas, monospace' }}>{p.pickNumber}</Typography>
                <Box sx={{ minWidth: 0 }}>
                  <Typography noWrap sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{p.reference || 'No reference'}</Typography>
                  <Typography noWrap sx={{ fontSize: '0.72rem', color: colors.textSecondary }}>{p.pickedBy}{p.note ? ` · ${p.note}` : ''}</Typography>
                </Box>
                <Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary, display: { xs: 'none', sm: 'block' } }}>{when(p.createdAt)}</Typography>
                <Typography sx={{ fontSize: '0.75rem', textAlign: 'right', display: { xs: 'none', sm: 'block' } }}>
                  {p.lineCount} part{p.lineCount === 1 ? '' : 's'} · <b>{p.totalQuantity}</b>
                </Typography>
                <ChevronDown size={16} style={{ transform: open1 ? 'rotate(180deg)' : 'none', transition: 'transform .2s ease' }} />
              </Box>
              <Collapse in={open1} unmountOnExit>
                <Box sx={{ px: 2.5, pb: 1.5, bgcolor: colors.canvas }}>
                  <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem', '& td, & th': { py: 0.5, px: 0.75, borderBottom: `1px solid ${colors.border}` }, '& th': { textAlign: 'left', color: colors.textMuted, fontWeight: 600 } }}>
                    <thead><tr><th>Part</th><th>Drawer</th><th style={{ textAlign: 'right' }}>Taken</th><th style={{ textAlign: 'right' }}>Stock before → after</th></tr></thead>
                    <tbody>
                      {p.lines.map((l) => (
                        <tr key={l.lineNo}>
                          <td>{l.componentName}{l.itemCode ? <Box component="span" sx={{ color: colors.textMuted }}> · {l.itemCode}</Box> : ''}</td>
                          <td style={{ fontFamily: 'ui-monospace, Consolas, monospace' }}>{l.location || '—'}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>{l.quantity}</td>
                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{l.stockBefore} → {l.stockAfter}</td>
                        </tr>
                      ))}
                    </tbody>
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
                    <Button size="small" startIcon={<Download size={14} />} onClick={() => downloadPicksCsv([p], `${p.pickNumber}.csv`)}>CSV</Button>
                  </Box>
                </Box>
              </Collapse>
            </Box>
          );
        })}
        {loading && [0, 1, 2].map((i) => <Skeleton key={i} variant="rectangular" height={52} sx={{ m: 1.5, borderRadius: 1 }} />)}
      </DialogContent>
      <DialogActions sx={{ px: 3 }}>
        <Button startIcon={<Download size={15} />} disabled={!picks.length}
          onClick={() => downloadPicksCsv(picks, `storage-picks-${new Date().toISOString().slice(0, 10)}.csv`)}>
          Export {picks.length < total ? `${picks.length} loaded` : 'all'} to CSV
        </Button>
        <Box sx={{ flex: 1 }} />
        {!last && <Button onClick={() => load(page + 1)} disabled={loading}>Load more</Button>}
        <Button variant="contained" onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
};

export default PickHistoryDialog;
