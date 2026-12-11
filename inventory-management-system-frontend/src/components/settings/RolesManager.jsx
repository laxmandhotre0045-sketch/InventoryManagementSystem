import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box, Button, Card, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Grid,
  IconButton, Skeleton, TextField, Tooltip, Typography,
} from '@mui/material';
import { Copy, Lock, Pencil, Plus, ShieldCheck, Trash2, Users } from 'lucide-react';
import { createRole, deleteRole, getPermissionCatalogue, getRoles, updateRole } from '../../api/roleApi';
import ConfirmDialog from '../common/ConfirmDialog';
import { colors, tints } from '../../theme/tokens';

/** Accent per built-in role, so the cards are easy to tell apart at a glance. */
const ROLE_ACCENT = {
  ADMINISTRATOR: '#22497F',
  STORE_KEEPER: '#2E7D5B',
  PURCHASER: '#B26A00',
  VIEWER: '#5B6472',
};

const emptyForm = { name: '', description: '', permissions: [] };

/**
 * Settings › Roles & permissions. Shows every role of the company as a card and edits a role
 * with a module × action checkbox grid. Ticking "Edit" also ticks "View" for that module, and
 * clearing "View" clears the rest of the module — the same rule the server applies.
 */
const RolesManager = ({ notify }) => {
  const [roles, setRoles] = useState([]);
  const [catalogue, setCatalogue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // null | { id?, readOnly? }
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [r, c] = await Promise.all([getRoles(), getPermissionCatalogue()]);
      setRoles(r);
      setCatalogue(c);
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to load roles', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  // [{ module, perms: [{ name, action, description }] }] in catalogue order.
  const modules = useMemo(() => {
    const out = [];
    catalogue.forEach((p) => {
      let m = out.find((x) => x.module === p.module);
      if (!m) { m = { module: p.module, perms: [] }; out.push(m); }
      m.perms.push(p);
    });
    return out;
  }, [catalogue]);

  const label = (name) => {
    const p = catalogue.find((x) => x.name === name);
    return p ? `${p.module} · ${p.action}` : name;
  };

  const openNew = () => { setForm(emptyForm); setEditing({}); };
  const openEdit = (r) => {
    setForm({ name: r.name, description: r.description || '', permissions: [...r.permissions] });
    setEditing({ id: r.id, readOnly: r.locked });
  };
  const openCopy = (r) => {
    setForm({ name: `${r.name} (copy)`, description: r.description || '', permissions: [...r.permissions] });
    setEditing({});
  };

  const toggle = (mod, perm) => {
    setForm((f) => {
      const set = new Set(f.permissions);
      const names = mod.perms.map((p) => p.name);
      const first = names[0]; // the module's "View" (or only) permission
      if (set.has(perm.name)) {
        set.delete(perm.name);
        if (perm.name === first) names.forEach((n) => set.delete(n)); // no view ⇒ nothing else
      } else {
        set.add(perm.name);
        if (perm.name !== first && /VIEW$/.test(first)) set.add(first); // edit ⇒ view
      }
      return { ...f, permissions: [...set] };
    });
  };

  const toggleModule = (mod) => {
    setForm((f) => {
      const set = new Set(f.permissions);
      const all = mod.perms.every((p) => set.has(p.name));
      mod.perms.forEach((p) => (all ? set.delete(p.name) : set.add(p.name)));
      return { ...f, permissions: [...set] };
    });
  };

  const save = async () => {
    if (form.name.trim().length < 2) { notify('Give the role a name', 'error'); return; }
    if (!form.permissions.length) { notify('Choose at least one permission', 'error'); return; }
    setSaving(true);
    try {
      const payload = { name: form.name.trim(), description: form.description.trim(), permissions: form.permissions };
      if (editing.id) await updateRole(editing.id, payload);
      else await createRole(payload);
      notify(editing.id ? 'Role updated' : 'Role created', 'success');
      setEditing(null);
      load();
    } catch (err) {
      notify(err.response?.data?.message || 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    try {
      await deleteRole(deleting.id);
      notify('Role deleted', 'success');
      setDeleting(null);
      load();
    } catch (err) {
      notify(err.response?.data?.message || 'Delete failed', 'error');
      setDeleting(null);
    }
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2, mb: 2, flexWrap: 'wrap' }}>
        <Box>
          <Typography sx={{ fontSize: '1rem', fontWeight: 650 }}>Roles &amp; permissions</Typography>
          <Typography sx={{ color: colors.textMuted, fontSize: '0.8125rem', maxWidth: 620 }}>
            A role decides which modules a person can open and what they can change. The owner always has full access.
            Built-in roles are a starting point — edit them, or create your own.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<Plus size={16} />} onClick={openNew}>New role</Button>
      </Box>

      <Grid container spacing={2}>
        {loading && [0, 1, 2, 3].map((i) => (
          <Grid item xs={12} md={6} key={i}><Skeleton variant="rounded" height={150} /></Grid>
        ))}
        {!loading && roles.map((r, i) => {
          const accent = ROLE_ACCENT[r.systemKey] || '#7A4FB5';
          return (
            <Grid item xs={12} md={6} key={r.id}>
              <Card
                variant="outlined"
                sx={{
                  p: 2, height: '100%', borderRadius: '12px', borderLeft: `4px solid ${accent}`,
                  display: 'flex', flexDirection: 'column', gap: 1.25,
                  animation: 'roleIn .35s ease both', animationDelay: `${i * 0.04}s`,
                  '@keyframes roleIn': { from: { opacity: 0, transform: 'translateY(6px)' }, to: { opacity: 1, transform: 'none' } },
                  transition: 'box-shadow .2s ease, transform .2s ease',
                  '&:hover': { boxShadow: '0 8px 22px rgba(16,24,40,0.08)', transform: 'translateY(-1px)' },
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <ShieldCheck size={18} color={accent} />
                  <Typography sx={{ fontWeight: 650, fontSize: '0.95rem' }} noWrap>{r.name}</Typography>
                  {r.locked && <Chip size="small" icon={<Lock size={11} />} label="Locked" sx={{ height: 20, fontSize: 11 }} />}
                  {!r.systemKey && <Chip size="small" label="Custom" sx={{ height: 20, fontSize: 11, bgcolor: tints.purple.chip, color: tints.purple.fg }} />}
                  <Box sx={{ flexGrow: 1 }} />
                  <Tooltip title={`${r.userCount} user(s) have this role`}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: colors.textMuted }}>
                      <Users size={14} /><Typography sx={{ fontSize: 12.5 }}>{r.userCount}</Typography>
                    </Box>
                  </Tooltip>
                </Box>
                {r.description && (
                  <Typography sx={{ fontSize: '0.8rem', color: colors.textSecondary, lineHeight: 1.45 }}>{r.description}</Typography>
                )}
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                  {r.permissions.map((p) => (
                    <Chip key={p} size="small" label={label(p)} sx={{ height: 22, fontSize: 11, bgcolor: colors.hover }} />
                  ))}
                </Box>
                <Box sx={{ display: 'flex', gap: 0.5, mt: 'auto', justifyContent: 'flex-end' }}>
                  <Tooltip title={r.locked ? 'View permissions' : 'Edit role'}>
                    <IconButton size="small" onClick={() => openEdit(r)}><Pencil size={16} /></IconButton>
                  </Tooltip>
                  <Tooltip title="Duplicate as a new role">
                    <IconButton size="small" onClick={() => openCopy(r)}><Copy size={16} /></IconButton>
                  </Tooltip>
                  <Tooltip title={r.locked ? 'Built-in role' : r.userCount ? 'Give its users another role first' : 'Delete role'}>
                    <span>
                      <IconButton size="small" sx={{ color: colors.danger }} disabled={r.locked || r.userCount > 0} onClick={() => setDeleting(r)}>
                        <Trash2 size={16} />
                      </IconButton>
                    </span>
                  </Tooltip>
                </Box>
              </Card>
            </Grid>
          );
        })}
      </Grid>

      {/* Role editor: module × action permission grid */}
      <Dialog open={!!editing} onClose={() => setEditing(null)} maxWidth="md" fullWidth>
        <DialogTitle>
          {editing?.readOnly ? `${form.name} — permissions` : editing?.id ? 'Edit role' : 'New role'}
        </DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 0.25, mb: 2 }}>
            <Grid item xs={12} sm={5}>
              <TextField label="Role name" fullWidth size="small" value={form.name} disabled={editing?.readOnly}
                inputProps={{ maxLength: 60 }} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Grid>
            <Grid item xs={12} sm={7}>
              <TextField label="Description" fullWidth size="small" value={form.description} disabled={editing?.readOnly}
                inputProps={{ maxLength: 255 }} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Grid>
          </Grid>

          <Box sx={{ border: `1px solid ${colors.border}`, borderRadius: '10px', overflow: 'hidden' }}>
            {modules.map((m, idx) => {
              const allOn = m.perms.every((p) => form.permissions.includes(p.name));
              return (
                <Box
                  key={m.module}
                  sx={{
                    display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '190px 1fr' }, alignItems: 'center',
                    px: 1.5, py: 0.75, bgcolor: idx % 2 ? '#FBFBFA' : '#fff',
                    borderTop: idx ? `1px solid ${colors.border}` : 'none',
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center' }}>
                    <Checkbox size="small" checked={allOn} disabled={editing?.readOnly}
                      indeterminate={!allOn && m.perms.some((p) => form.permissions.includes(p.name))}
                      onChange={() => toggleModule(m)} />
                    <Typography sx={{ fontWeight: 600, fontSize: '0.85rem' }}>{m.module}</Typography>
                  </Box>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
                    {m.perms.map((p) => (
                      <Tooltip key={p.name} title={p.description} placement="top">
                        <Box
                          component="label"
                          sx={{ display: 'inline-flex', alignItems: 'center', cursor: editing?.readOnly ? 'default' : 'pointer' }}
                        >
                          <Checkbox size="small" checked={form.permissions.includes(p.name)} disabled={editing?.readOnly}
                            onChange={() => toggle(m, p)} />
                          <Typography sx={{ fontSize: '0.82rem' }}>{p.action}</Typography>
                        </Box>
                      </Tooltip>
                    ))}
                  </Box>
                </Box>
              );
            })}
          </Box>
          <Typography sx={{ mt: 1.5, fontSize: 12, color: colors.textMuted }}>
            {form.permissions.length} permission(s) selected. Changes apply to everyone with this role on their next page load.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button variant="text" onClick={() => setEditing(null)} disabled={saving}>
            {editing?.readOnly ? 'Close' : 'Cancel'}
          </Button>
          {!editing?.readOnly && (
            <Button variant="contained" onClick={save} disabled={saving}>
              {saving ? 'Saving…' : editing?.id ? 'Save role' : 'Create role'}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={!!deleting} title="Delete role"
        message={`Delete the "${deleting?.name}" role? This cannot be undone.`}
        onConfirm={confirmDelete} onCancel={() => setDeleting(null)} confirmText="Delete"
      />
    </Box>
  );
};

export default RolesManager;
