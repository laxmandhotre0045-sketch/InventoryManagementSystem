import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert, Autocomplete, Box, Button, Card, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControlLabel, IconButton, InputAdornment, Menu, MenuItem, Snackbar, Switch, Table, TableBody, TableCell,
  TableHead, TableRow, TextField, Tooltip, Typography,
} from '@mui/material';
import {
  Warehouse, Plus, ArrowRightLeft, MoreVertical, Star, Pencil, Trash2, BookOpenCheck, Search, X, MapPin,
} from 'lucide-react';
import { PageHeader } from '../components/ui';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import { getComponents } from '../api/componentApi';
import {
  createLocation, deleteLocation, getLocationStock, getLocations, makeDefaultLocation, transferStock, updateLocation,
} from '../api/warehouseApi';
import { formatCurrency } from '../utils/currency';
import { colors } from '../theme/tokens';

const errorText = (err, fallback) => {
  const data = err.response?.data;
  if (data?.data && typeof data.data === 'object' && !Array.isArray(data.data)) return Object.values(data.data).join(' · ');
  return data?.message || fallback;
};

// ---------------------------------------------------------------------------------------
// Add / edit a location
// ---------------------------------------------------------------------------------------
const LocationDialog = ({ open, location, onClose, onSaved }) => {
  const [form, setForm] = useState({ name: '', code: '', address: '', active: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setForm(location
      ? { name: location.name, code: location.code, address: location.address || '', active: location.active }
      : { name: '', code: '', address: '', active: true });
    setError('');
  }, [open, location]);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const res = location ? await updateLocation(location.id, form) : await createLocation(form);
      onSaved(res.message);
    } catch (err) {
      setError(errorText(err, 'Could not save the location'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{location ? 'Edit location' : 'Add location'}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2, pt: '8px !important' }}>
        {error && <Alert severity="error">{error}</Alert>}
        <TextField label="Name" required autoFocus value={form.name} inputProps={{ maxLength: 100 }}
          placeholder="e.g. Pune warehouse, R&D lab, Service van 1"
          onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <TextField label="Short code" required value={form.code} inputProps={{ maxLength: 20 }}
          placeholder="e.g. PUNE, LAB, VAN-1" helperText="Shown in lists and on labels"
          onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
        <TextField label="Address (optional)" value={form.address} multiline minRows={2} inputProps={{ maxLength: 255 }}
          onChange={(e) => setForm({ ...form, address: e.target.value })} />
        {location && !location.isDefault && (
          <FormControlLabel
            control={<Switch checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />}
            label={form.active ? 'In use' : 'Switched off (hidden from stock forms)'}
          />
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={busy || !form.name.trim() || !form.code.trim()}>
          {busy ? <CircularProgress size={18} color="inherit" /> : 'Save'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

// ---------------------------------------------------------------------------------------
// Transfer stock between locations
// ---------------------------------------------------------------------------------------
const newLine = () => ({ key: Math.random(), component: null, quantity: '' });

const TransferDialog = ({ open, onClose, locations, components, preset, onDone }) => {
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [lines, setLines] = useState([newLine()]);
  const [note, setNote] = useState('');
  const [available, setAvailable] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const from = preset?.fromId || locations.find((l) => l.isDefault)?.id || '';
    setFromId(from);
    setToId(locations.find((l) => l.id !== from)?.id || '');
    const presetComponent = preset?.componentId ? components.find((c) => c.id === preset.componentId) : null;
    setLines([{ ...newLine(), component: presetComponent || null }]);
    setNote('');
    setError('');
  }, [open, preset, locations, components]);

  // What the "from" location holds, so each line can show and check availability.
  useEffect(() => {
    if (!open || !fromId) return undefined;
    let live = true;
    getLocationStock(fromId).then((rows) => {
      if (live) setAvailable(Object.fromEntries(rows.map((r) => [r.componentId, r.quantity])));
    }).catch(() => {});
    return () => { live = false; };
  }, [open, fromId]);

  const options = useMemo(() => components.filter((c) => (available[c.id] || 0) > 0), [components, available]);
  const setLine = (key, patch) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const filled = lines.filter((l) => l.component && Number(l.quantity) > 0);
  const over = filled.some((l) => Number(l.quantity) > (available[l.component.id] || 0));
  const invalid = !fromId || !toId || fromId === toId || filled.length === 0 || over;
  const name = (id) => locations.find((l) => l.id === id)?.name || '';

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await transferStock({
        fromWarehouseId: Number(fromId),
        toWarehouseId: Number(toId),
        lines: filled.map((l) => ({ componentId: l.component.id, quantity: Number(l.quantity) })),
        note,
      });
      onDone(`Moved ${res.units} units (${res.lines} part${res.lines === 1 ? '' : 's'}) from ${res.from} to ${res.to}`);
    } catch (err) {
      setError(errorText(err, 'Could not transfer the stock'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Transfer stock</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2, pt: '8px !important' }}>
        {error && <Alert severity="error">{error}</Alert>}
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 1.5, alignItems: 'center' }}>
          <TextField select label="From" value={fromId} helperText=" " onChange={(e) => { setFromId(e.target.value); setLines([newLine()]); }}>
            {locations.map((l) => <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>)}
          </TextField>
          <ArrowRightLeft size={18} color={colors.textMuted} />
          <TextField select label="To" value={toId} onChange={(e) => setToId(e.target.value)}
            error={!!fromId && fromId === toId} helperText={fromId && fromId === toId ? 'Pick a different location' : ' '}>
            {locations.map((l) => <MenuItem key={l.id} value={l.id} disabled={l.id === fromId}>{l.name}</MenuItem>)}
          </TextField>
        </Box>

        {lines.map((l) => {
          const have = l.component ? (available[l.component.id] || 0) : null;
          const tooMany = l.component && Number(l.quantity) > have;
          return (
            <Box key={l.key} sx={{ display: 'flex', gap: 1.5, alignItems: 'flex-start' }}>
              <Autocomplete
                sx={{ flex: 1 }} options={options} value={l.component}
                onChange={(_, v) => setLine(l.key, { component: v })}
                getOptionLabel={(o) => `${o.componentName}${o.itemCode ? ` (${o.itemCode})` : ''}`}
                isOptionEqualToValue={(a, b) => a.id === b.id}
                renderOption={(props, o) => (
                  <li {...props} key={o.id}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 2 }}>
                      <span>{o.componentName} <Typography component="span" sx={{ color: colors.textMuted, fontSize: 12 }}>{o.itemCode}</Typography></span>
                      <Typography component="span" sx={{ color: colors.textSecondary, fontSize: 13 }}>{available[o.id]} at {name(fromId)}</Typography>
                    </Box>
                  </li>
                )}
                renderInput={(params) => (
                  <TextField {...params} label="Part" helperText={have != null ? `${have} available at ${name(fromId)}` : ' '} />
                )}
                noOptionsText={`Nothing in stock at ${name(fromId) || 'this location'}`}
              />
              <TextField
                type="number" label="Qty" value={l.quantity} sx={{ width: 110 }} inputProps={{ min: 1 }}
                error={!!tooMany} helperText={tooMany ? 'Too many' : ' '}
                onChange={(e) => setLine(l.key, { quantity: e.target.value })}
              />
              <IconButton sx={{ mt: 1 }} aria-label="Remove line" disabled={lines.length === 1}
                onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                <X size={16} />
              </IconButton>
            </Box>
          );
        })}
        <Box>
          <Button size="small" startIcon={<Plus size={15} />} onClick={() => setLines((ls) => [...ls, newLine()])}>Add another part</Button>
        </Box>
        <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} inputProps={{ maxLength: 500 }}
          placeholder="e.g. Stock for the Pune service team" />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={submit} disabled={busy || invalid}>
          {busy ? <CircularProgress size={18} color="inherit" /> : 'Transfer'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

// ---------------------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------------------
const LocationsPage = () => {
  const { can } = useAuth();
  const navigate = useNavigate();
  const canEdit = can(P.STORAGE_EDIT);
  const canMove = can(P.STOCK_ADJUST);
  const [locations, setLocations] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [stock, setStock] = useState(null);
  const [q, setQ] = useState('');
  const [components, setComponents] = useState([]);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [editing, setEditing] = useState(undefined); // undefined = closed, null = new, object = edit
  const [transfer, setTransfer] = useState(null);
  const [menu, setMenu] = useState(null);

  const load = useCallback(() => {
    getLocations()
      .then((ls) => {
        setLocations(ls);
        setSelectedId((cur) => (cur && ls.some((l) => l.id === cur) ? cur : ls[0]?.id ?? null));
      })
      .catch((err) => setError(errorText(err, 'Could not load locations')));
  }, []);

  useEffect(() => {
    load();
    getComponents({ page: 0, size: 2000, sortBy: 'componentName', sortDir: 'asc' })
      .then((res) => setComponents(res?.data?.content || res?.content || []))
      .catch(() => {});
  }, [load]);

  const loadStock = useCallback(() => {
    if (!selectedId) return;
    getLocationStock(selectedId, q ? { q } : undefined).then(setStock).catch(() => setStock([]));
  }, [selectedId, q]);

  useEffect(() => {
    const t = setTimeout(loadStock, 200);
    return () => clearTimeout(t);
  }, [loadStock]);

  const active = (locations || []).filter((l) => l.active);
  const selected = (locations || []).find((l) => l.id === selectedId);

  const done = (message) => {
    setToast(message);
    setEditing(undefined);
    setTransfer(null);
    load();
    loadStock();
  };

  const runMenu = async (action) => {
    const l = menu.location;
    setMenu(null);
    try {
      if (action === 'edit') setEditing(l);
      if (action === 'default') { await makeDefaultLocation(l.id); done(`${l.name} is now the default location`); }
      if (action === 'delete') { const res = await deleteLocation(l.id); done(res.message); }
      if (action === 'ledger') navigate(`/stock-ledger?warehouseId=${l.id}`);
    } catch (err) {
      setError(errorText(err, 'That did not work'));
    }
  };

  return (
    <Box>
      <PageHeader
        icon={Warehouse}
        title="Locations"
        subtitle="Warehouses, store rooms, labs and vans — what each one holds, and moving stock between them."
        breadcrumbs={[{ label: 'Inventory' }, { label: 'Locations' }]}
        actions={(
          <Box sx={{ display: 'flex', gap: 1 }}>
            {canMove && active.length > 1 && (
              <Button variant="outlined" startIcon={<ArrowRightLeft size={16} />} onClick={() => setTransfer({})}>Transfer stock</Button>
            )}
            {canEdit && <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setEditing(null)}>Add location</Button>}
          </Box>
        )}
      />

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {!locations ? <Box sx={{ py: 8, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box> : (
        <>
          {locations.length === 1 && canEdit && (
            <Alert severity="info" sx={{ mb: 2 }}>
              All your stock is in <b>{locations[0].name}</b>. Add another location (a second warehouse, a lab, a van) to keep
              track of where each part is and move stock between them.
            </Alert>
          )}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(3, 1fr)' }, gap: 2, mb: 3 }}>
            {locations.map((l) => {
              const isSel = l.id === selectedId;
              return (
                <Card key={l.id} onClick={() => setSelectedId(l.id)}
                  sx={{
                    p: 2, borderRadius: '14px', cursor: 'pointer', boxShadow: 'none', opacity: l.active ? 1 : 0.6,
                    border: `1.5px solid ${isSel ? colors.primary : colors.border}`,
                    bgcolor: isSel ? colors.primarySoft : '#fff', transition: 'border-color .15s',
                  }}>
                  <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                    <Box sx={{ width: 38, height: 38, borderRadius: '10px', display: 'grid', placeItems: 'center', bgcolor: colors.paper, border: `1px solid ${colors.border}` }}>
                      <Warehouse size={18} color={colors.primary} />
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                        <Typography sx={{ fontWeight: 700, fontSize: 15.5 }}>{l.name}</Typography>
                        <Chip size="small" label={l.code} sx={{ height: 20, fontSize: 11 }} />
                        {l.isDefault && <Chip size="small" color="primary" icon={<Star size={11} />} label="Default" sx={{ height: 20, fontSize: 11 }} />}
                        {!l.active && <Chip size="small" label="Switched off" sx={{ height: 20, fontSize: 11 }} />}
                      </Box>
                      <Typography sx={{ fontSize: 12.5, color: colors.textMuted, display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.25 }} noWrap>
                        <MapPin size={12} /> {l.address || 'No address'}
                      </Typography>
                    </Box>
                    <IconButton size="small" aria-label={`More for ${l.name}`} onClick={(e) => { e.stopPropagation(); setMenu({ anchor: e.currentTarget, location: l }); }}>
                      <MoreVertical size={16} />
                    </IconButton>
                  </Box>
                  <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', mt: 2, gap: 1 }}>
                    {[['Parts', l.items], ['Units', l.units.toLocaleString()], ['Value', formatCurrency(l.value)]].map(([k, v]) => (
                      <Box key={k}>
                        <Typography sx={{ fontSize: 11.5, color: colors.textMuted }}>{k}</Typography>
                        <Typography sx={{ fontWeight: 700, fontSize: 15 }}>{v}</Typography>
                      </Box>
                    ))}
                  </Box>
                </Card>
              );
            })}
          </Box>

          {selected && (
            <Card sx={{ borderRadius: '14px', border: `1px solid ${colors.border}`, boxShadow: 'none', p: { xs: 1.5, sm: 2.5 } }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', mb: 2 }}>
                <Typography sx={{ fontWeight: 700, fontSize: 16 }}>Stock at {selected.name}</Typography>
                <Box sx={{ flex: 1 }} />
                <TextField size="small" placeholder="Search parts…" value={q} onChange={(e) => setQ(e.target.value)} sx={{ width: 240 }}
                  InputProps={{ startAdornment: <InputAdornment position="start"><Search size={15} /></InputAdornment> }} />
                <Button size="small" startIcon={<BookOpenCheck size={15} />} onClick={() => navigate(`/stock-ledger?warehouseId=${selected.id}`)}>
                  Movements here
                </Button>
              </Box>
              {!stock ? <Box sx={{ py: 5, display: 'grid', placeItems: 'center' }}><CircularProgress size={26} /></Box> : (
                <Box sx={{ overflowX: 'auto' }}>
                  <Table size="small" sx={{ minWidth: 720 }}>
                    <TableHead>
                      <TableRow>
                        <TableCell>Part</TableCell>
                        {selected.isDefault && <TableCell>Rack / bin</TableCell>}
                        <TableCell align="right">Here</TableCell>
                        <TableCell align="right">All locations</TableCell>
                        <TableCell align="right">Value here</TableCell>
                        {canMove && active.length > 1 && <TableCell align="right" />}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {stock.length === 0 && (
                        <TableRow><TableCell colSpan={6} sx={{ py: 5, textAlign: 'center', color: colors.textSecondary }}>
                          {q ? 'No parts here match your search.' : `Nothing is stored at ${selected.name} yet.`}
                        </TableCell></TableRow>
                      )}
                      {stock.map((s) => (
                        <TableRow key={s.componentId} hover>
                          <TableCell>
                            <Typography sx={{ fontWeight: 600, fontSize: 13.5 }}>{s.componentName}</Typography>
                            <Typography sx={{ fontSize: 12, color: colors.textMuted }}>{s.itemCode}</Typography>
                          </TableCell>
                          {selected.isDefault && (
                            <TableCell sx={{ fontSize: 13, color: colors.textSecondary }}>
                              {[s.rackNo, s.binLocation].filter(Boolean).join(' · ') || '—'}
                            </TableCell>
                          )}
                          <TableCell align="right" sx={{ fontWeight: 700, color: s.quantity < 0 ? colors.danger : undefined }}>
                            {s.quantity} <Typography component="span" sx={{ fontSize: 12, color: colors.textMuted }}>{s.unit || ''}</Typography>
                          </TableCell>
                          <TableCell align="right" sx={{ color: colors.textSecondary }}>{s.total}</TableCell>
                          <TableCell align="right" sx={{ color: colors.textSecondary }}>{s.value != null ? formatCurrency(s.value) : '—'}</TableCell>
                          {canMove && active.length > 1 && (
                            <TableCell align="right">
                              <Tooltip title="Move to another location">
                                <span>
                                  <Button size="small" startIcon={<ArrowRightLeft size={14} />} disabled={!selected.active || s.quantity <= 0}
                                    onClick={() => setTransfer({ fromId: selected.id, componentId: s.componentId })}>
                                    Move
                                  </Button>
                                </span>
                              </Tooltip>
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>
              )}
            </Card>
          )}
        </>
      )}

      <Menu anchorEl={menu?.anchor} open={!!menu} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => runMenu('ledger')}><BookOpenCheck size={15} style={{ marginRight: 10 }} /> Movements here</MenuItem>
        {canEdit && <MenuItem onClick={() => runMenu('edit')}><Pencil size={15} style={{ marginRight: 10 }} /> Edit</MenuItem>}
        {canEdit && menu?.location && !menu.location.isDefault && menu.location.active && (
          <MenuItem onClick={() => runMenu('default')}><Star size={15} style={{ marginRight: 10 }} /> Make default</MenuItem>
        )}
        {canEdit && menu?.location && !menu.location.isDefault && (
          <MenuItem onClick={() => runMenu('delete')} sx={{ color: colors.danger }}>
            <Trash2 size={15} style={{ marginRight: 10 }} /> {menu.location.hasHistory ? 'Switch off' : 'Delete'}
          </MenuItem>
        )}
      </Menu>

      <LocationDialog open={editing !== undefined} location={editing} onClose={() => setEditing(undefined)} onSaved={done} />
      <TransferDialog open={!!transfer} preset={transfer} onClose={() => setTransfer(null)} locations={active}
        components={components} onDone={done} />
      <Snackbar open={!!toast} autoHideDuration={4000} onClose={() => setToast('')} message={toast}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
    </Box>
  );
};

export default LocationsPage;
