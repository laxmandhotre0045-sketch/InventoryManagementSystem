import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Card, Chip, CircularProgress, IconButton, InputAdornment, MenuItem, Table, TableBody, TableCell,
  TableHead, TablePagination, TableRow, TextField, Tooltip, Typography,
} from '@mui/material';
import { ScrollText, Search, ChevronDown, ChevronRight, PlusCircle, Pencil, Trash2, Activity } from 'lucide-react';
import { PageHeader } from '../components/ui';
import { getAuditFacets, getAuditLogs } from '../api/auditApi';
import { colors } from '../theme/tokens';

const ACTIONS = {
  CREATE: { label: 'Created', color: 'success', icon: PlusCircle },
  UPDATE: { label: 'Changed', color: 'info', icon: Pencil },
  DELETE: { label: 'Deleted', color: 'error', icon: Trash2 },
};

/** "STORAGE_RACK" -> "Storage rack" */
const typeLabel = (t) => {
  if (!t) return '—';
  const s = t.replace(/_/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** "minimumQuantity" -> "Minimum quantity" */
const fieldLabel = (f) => {
  const s = f.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/Id$/, '').toLowerCase().trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, {
  day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
}) : '—');

const isoDay = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

const Value = ({ v, strike }) => (
  <Box component="span" sx={{
    px: 0.75, py: 0.25, borderRadius: '6px', fontSize: 12.5, fontFamily: 'ui-monospace, Consolas, monospace',
    bgcolor: strike ? colors.dangerSoft : colors.successSoft, color: strike ? colors.danger : colors.success,
    textDecoration: strike ? 'line-through' : 'none', wordBreak: 'break-word',
  }}>
    {v == null || v === '' ? '(empty)' : v}
  </Box>
);

const defaultFilters = () => ({ q: '', user: '', entityType: '', action: '', from: isoDay(new Date(Date.now() - 30 * 86400000)), to: '' });

const AuditLogPage = () => {
  const [facets, setFacets] = useState({ users: [], entityTypes: [], actions: [] });
  const [filters, setFilters] = useState(defaultFilters);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(25);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState({});

  useEffect(() => { getAuditFacets().then(setFacets).catch(() => {}); }, []);

  const load = useCallback(() => {
    setError('');
    const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== ''));
    getAuditLogs({ ...params, page, size })
      .then(setData)
      .catch((err) => setError(err.response?.data?.message || 'Could not load the audit log'));
  }, [filters, page, size]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const set = (k) => (e) => { setFilters((f) => ({ ...f, [k]: e.target.value })); setPage(0); };

  return (
    <Box>
      <PageHeader
        icon={ScrollText}
        title="Audit Log"
        subtitle="Who created, changed or deleted what — and exactly which values changed. Entries cannot be edited or removed."
        breadcrumbs={[{ label: 'System' }, { label: 'Audit Log' }]}
      />

      <Card sx={{ borderRadius: '14px', border: `1px solid ${colors.border}`, boxShadow: 'none', p: { xs: 1.5, sm: 2.5 } }}>
        <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 2 }}>
          <TextField size="small" placeholder="Search name, value, person…" value={filters.q} onChange={set('q')}
            InputProps={{ startAdornment: <InputAdornment position="start"><Search size={15} /></InputAdornment> }} sx={{ width: 230 }} />
          <TextField select size="small" label="Person" value={filters.user} onChange={set('user')} sx={{ width: 200 }}>
            <MenuItem value="">Everyone</MenuItem>
            {facets.users.map((u) => <MenuItem key={u} value={u}>{u}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Record type" value={filters.entityType} onChange={set('entityType')} sx={{ width: 160 }}>
            <MenuItem value="">All records</MenuItem>
            {facets.entityTypes.map((t) => <MenuItem key={t} value={t}>{typeLabel(t)}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Action" value={filters.action} onChange={set('action')} sx={{ width: 140 }}>
            <MenuItem value="">Any action</MenuItem>
            {facets.actions.map((a) => <MenuItem key={a} value={a}>{ACTIONS[a]?.label || typeLabel(a)}</MenuItem>)}
          </TextField>
          <TextField type="date" size="small" label="From" value={filters.from} onChange={set('from')} InputLabelProps={{ shrink: true }} sx={{ width: 150 }} />
          <TextField type="date" size="small" label="To" value={filters.to} onChange={set('to')} InputLabelProps={{ shrink: true }} sx={{ width: 150 }} />
        </Box>

        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {!data ? <Box sx={{ py: 6, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box> : (
          <Box sx={{ overflowX: 'auto' }}>
            <Table size="small" sx={{ minWidth: 860 }}>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ width: 36 }} />
                  <TableCell>When</TableCell>
                  <TableCell>Who</TableCell>
                  <TableCell>Action</TableCell>
                  <TableCell>Record</TableCell>
                  <TableCell>What happened</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.items.length === 0 && (
                  <TableRow><TableCell colSpan={6} sx={{ py: 5, textAlign: 'center', color: colors.textSecondary }}>
                    Nothing recorded for these filters.
                  </TableCell></TableRow>
                )}
                {data.items.map((e) => {
                  const a = ACTIONS[e.action] || { label: typeLabel(e.action), color: 'default', icon: Activity };
                  const expandable = e.changes.length > 0;
                  const isOpen = !!open[e.id];
                  return (
                    <Fragment key={e.id}>
                      <TableRow hover sx={{ cursor: expandable ? 'pointer' : 'default', '& > td': { borderBottom: isOpen ? 'none' : undefined } }}
                        onClick={() => expandable && setOpen((o) => ({ ...o, [e.id]: !o[e.id] }))}>
                        <TableCell>
                          {expandable && (
                            <IconButton size="small" aria-label={isOpen ? 'Hide details' : 'Show details'}>
                              {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                            </IconButton>
                          )}
                        </TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap', fontSize: 13 }}>{when(e.at)}</TableCell>
                        <TableCell sx={{ fontSize: 13 }}>
                          {e.user}
                          {e.ip && <Typography sx={{ fontSize: 11.5, color: colors.textMuted }}>
                            {['0:0:0:0:0:0:0:1', '::1', '127.0.0.1'].includes(e.ip) ? 'This computer' : e.ip}
                          </Typography>}
                        </TableCell>
                        <TableCell><Chip size="small" color={a.color} variant="outlined" icon={<a.icon size={13} />} label={a.label} /></TableCell>
                        <TableCell>
                          <Typography sx={{ fontSize: 13.5, fontWeight: 600 }}>{e.entityLabel || (e.entityId ? `#${e.entityId}` : '—')}</Typography>
                          <Typography sx={{ fontSize: 12, color: colors.textMuted }}>{typeLabel(e.entityType)}</Typography>
                        </TableCell>
                        <TableCell sx={{ fontSize: 13, color: colors.textSecondary, maxWidth: 420 }}>
                          <Tooltip title={e.description || ''} placement="top-start">
                            <Box sx={{ overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                              {e.description}
                            </Box>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                      {isOpen && (
                        <TableRow>
                          <TableCell />
                          <TableCell colSpan={5} sx={{ pb: 2 }}>
                            <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(140px, max-content) 1fr', gap: 1, columnGap: 2, p: 1.5, borderRadius: '10px', bgcolor: colors.canvas }}>
                              {e.changes.map((c) => (
                                <Fragment key={c.field}>
                                  <Typography sx={{ fontSize: 13, fontWeight: 600 }}>{fieldLabel(c.field)}</Typography>
                                  <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                                    {e.action !== 'CREATE' && <Value v={c.from} strike />}
                                    {e.action === 'UPDATE' && <Typography component="span" sx={{ color: colors.textMuted }}>→</Typography>}
                                    {e.action !== 'DELETE' && <Value v={c.to} />}
                                  </Box>
                                </Fragment>
                              ))}
                            </Box>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
            <TablePagination
              component="div" count={data.total} page={page} rowsPerPage={size}
              onPageChange={(_, p) => setPage(p)} onRowsPerPageChange={(e) => { setSize(Number(e.target.value)); setPage(0); }}
              rowsPerPageOptions={[25, 50, 100]}
            />
          </Box>
        )}
      </Card>
    </Box>
  );
};

export default AuditLogPage;
