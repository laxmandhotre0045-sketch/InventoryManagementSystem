import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box, Card, Tabs, Tab, Grid, TextField, MenuItem, Switch, FormControlLabel,
  Button, Typography, Divider, Snackbar, Alert, CircularProgress, IconButton,
  Dialog, DialogTitle, DialogContent, DialogActions, Tooltip, Chip,
} from '@mui/material';
import {
  Settings as SettingsIcon, Building2, SlidersHorizontal, Boxes, Bell,
  DatabaseBackup, Users, Save, Plus, Trash2, Download, Upload, ShieldCheck,
  Pencil, KeyRound, Blocks, UserX, UserCheck, Crown, UsersRound, Smartphone, ShieldOff, Link2, Copy, FormInput,
} from 'lucide-react';
import { getSettings, updateSettings } from '../api/settingsApi';
import {
  getUsers, createUser, updateUser, setUserActive, resetUserPassword, deleteUser, createResetLink, resetUserTwoFactor,
} from '../api/userApi';
import {
  getTeamMembers, createTeamMember, updateTeamMember, deleteTeamMember,
} from '../api/teamMemberApi';
import { useAuth } from '../auth/AuthContext';
import { roleLabel } from '../utils/roleUtils';
import { getRoles } from '../api/roleApi';
import { P } from '../auth/permissions';
import RolesManager from '../components/settings/RolesManager';
import CompanyBrandCard from '../components/settings/CompanyBrandCard';
import ModulesManager from '../components/settings/ModulesManager';
import CustomFieldsManager from '../components/settings/CustomFieldsManager';
import SecurityCenter from '../components/settings/SecurityCenter';
import { useSearchParams } from 'react-router-dom';
import { useCompanyPrefs } from '../context/CompanyPrefsContext';
import { CURRENCIES, symbolFor } from '../utils/currency';
import { DATE_FORMATS } from '../utils/dates';
import DataTable from '../components/common/DataTable';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { PageHeader, StatusBadge } from '../components/ui';
import { colors } from '../theme/tokens';

const CATEGORY_META = {
  COMPANY: { label: 'Company', icon: Building2, desc: 'Organisation details shown across the system.' },
  PREFERENCES: { label: 'Preferences', icon: SlidersHorizontal, desc: 'Regional and display preferences.' },
  INVENTORY: { label: 'Inventory', icon: Boxes, desc: 'Stock, currency and item-code behaviour.' },
  NOTIFICATIONS: { label: 'Notifications', icon: Bell, desc: 'Choose which alerts are generated.' },
  BACKUP: { label: 'Backup', icon: DatabaseBackup, desc: 'Data backup configuration.' },
};
// Tab order; "USERS" and "TEAM" are synthetic tabs handled separately.
const TAB_ORDER = ['COMPANY', 'MODULES', 'FIELDS', 'USERS', 'ROLES', 'SECURITY', 'TEAM', 'PREFERENCES', 'INVENTORY', 'NOTIFICATIONS', 'BACKUP'];

const SELECT_OPTIONS = {
  'backup.frequency': ['daily', 'weekly', 'monthly'],
  'inventory.currency': CURRENCIES,
  'preferences.dateFormat': DATE_FORMATS,
  'preferences.timezone': ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'UTC'],
  'preferences.language': ['English', 'Hindi'],
};

// Categories whose values are stored but not yet read by the interface. Saying so
// beats letting someone pick "dark" and wonder why nothing changed.
const NOT_APPLIED_NOTE = {
  PREFERENCES: 'Date format and time zone apply across the app as soon as you save. Language is stored for an upcoming release.',
};

// ---- Users & Roles manager (master admin only) -----------------------------
const emptyUserForm = { username: '', email: '', password: '', accessRoleId: '' };

const UsersManager = ({ notify }) => {
  const { email: myEmail } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editRow, setEditRow] = useState(null);
  const [form, setForm] = useState(emptyUserForm);
  const [saving, setSaving] = useState(false);
  const [deleteRow, setDeleteRow] = useState(null);
  const [pwdRow, setPwdRow] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [roles, setRoles] = useState([]);
  // One-time reset link made for pwdRow: { url, expiresAt }.
  const [resetLink, setResetLink] = useState(null);
  const [twoFaRow, setTwoFaRow] = useState(null);

  const isSelf = (r) => r.email?.toLowerCase() === myEmail?.toLowerCase();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, roleList] = await Promise.all([getUsers(), getRoles()]);
      setUsers(res.data || []);
      setRoles(roleList);
    }
    catch (err) { notify(err.response?.data?.message || 'Failed to load users', 'error'); }
    finally { setLoading(false); }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  const defaultRoleId = roles.find((r) => r.systemKey === 'VIEWER')?.id ?? roles[0]?.id ?? '';
  const openCreate = () => { setEditRow(null); setForm({ ...emptyUserForm, accessRoleId: defaultRoleId }); setDialogOpen(true); };
  const openEdit = (r) => {
    setEditRow(r);
    setForm({ username: r.username || '', email: r.email || '', password: '', accessRoleId: r.accessRoleId ?? defaultRoleId });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.username.trim() || !form.email.trim()) {
      notify('Name and email are required', 'error'); return;
    }
    if (!editRow && !form.password) { notify('Password is required', 'error'); return; }
    setSaving(true);
    try {
      if (editRow) {
        await updateUser(editRow.id, editRow.masterAdmin
          ? { username: form.username, email: form.email, role: 'MASTER_ADMIN' }
          : { username: form.username, email: form.email, accessRoleId: form.accessRoleId });
        notify('Account updated', 'success');
      } else {
        await createUser({ username: form.username, email: form.email, password: form.password, accessRoleId: form.accessRoleId });
        notify('Account created', 'success');
      }
      setDialogOpen(false);
      load();
    } catch (err) { notify(err.response?.data?.message || 'Save failed', 'error'); }
    finally { setSaving(false); }
  };

  const handleToggleActive = async (r) => {
    try {
      await setUserActive(r.id, !r.active);
      notify(r.active ? 'Account deactivated' : 'Account activated', 'success');
      load();
    } catch (err) { notify(err.response?.data?.message || 'Failed to update account', 'error'); }
  };

  const handleResetPassword = async () => {
    if (newPassword.length < 6) { notify('Password must be at least 6 characters', 'error'); return; }
    setSaving(true);
    try {
      await resetUserPassword(pwdRow.id, newPassword);
      notify(`Password reset for ${pwdRow.email}`, 'success');
      setPwdRow(null); setNewPassword('');
    } catch (err) { notify(err.response?.data?.message || 'Failed to reset password', 'error'); }
    finally { setSaving(false); }
  };

  const handleMakeLink = async () => {
    setSaving(true);
    try {
      const res = await createResetLink(pwdRow.id);
      setResetLink({ url: `${window.location.origin}/reset-password?token=${res.token}`, expiresAt: res.expiresAt });
    } catch (err) { notify(err.response?.data?.message || 'Could not create the link', 'error'); }
    finally { setSaving(false); }
  };

  const handleResetTwoFactor = async () => {
    try {
      await resetUserTwoFactor(twoFaRow.id);
      notify(`Two-step sign-in turned off for ${twoFaRow.email}`, 'success');
      setTwoFaRow(null);
      load();
    } catch (err) { notify(err.response?.data?.message || 'Failed to turn off two-step sign-in', 'error'); }
  };

  const handleDelete = async () => {
    try {
      await deleteUser(deleteRow.id);
      notify('Account deleted', 'success');
      setDeleteRow(null);
      load();
    } catch (err) { notify(err.response?.data?.message || 'Delete failed', 'error'); }
  };

  const columns = [
    {
      field: 'username', headerName: 'Name',
      render: (r) => (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{r.username}</Typography>
          {isSelf(r) && <Chip size="small" label="You" sx={{ bgcolor: colors.primarySoft, color: colors.primary }} />}
        </Box>
      ),
    },
    { field: 'email', headerName: 'Email' },
    {
      field: 'role', headerName: 'Role',
      render: (r) => (
        <Chip
          size="small"
          icon={r.masterAdmin ? <Crown size={12} /> : undefined}
          label={r.roleName || roleLabel(r.role)}
          sx={{
            fontWeight: 600,
            bgcolor: r.masterAdmin ? colors.warningSoft : r.role === 'ADMIN' ? colors.primarySoft : '#F2F1EE',
            color: r.masterAdmin ? colors.warning : r.role === 'ADMIN' ? colors.primary : colors.textSecondary,
            '& .MuiChip-icon': { color: colors.warning },
          }}
        />
      ),
    },
    {
      field: 'twoFactorEnabled', headerName: 'Two-step',
      render: (r) => (r.twoFactorEnabled
        ? <Chip size="small" icon={<Smartphone size={12} />} label="On"
            sx={{ fontWeight: 600, bgcolor: colors.successSoft, color: colors.success, '& .MuiChip-icon': { color: colors.success } }} />
        : <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>Off</Typography>),
    },
    {
      field: 'active', headerName: 'Status',
      render: (r) => <StatusBadge status={r.active ? 'active' : 'cancelled'} label={r.active ? 'Active' : 'Inactive'} />,
    },
  ];

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2, mb: 2, flexWrap: 'wrap' }}>
        <Box>
          <Typography sx={{ fontSize: '1rem', fontWeight: 650 }}>Users &amp; Roles</Typography>
          <Typography sx={{ color: colors.textMuted, fontSize: '0.8125rem' }}>
            Create accounts and choose each person&apos;s role. Define what each role may do in the Roles tab.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<Plus size={16} />} onClick={openCreate}>Add Account</Button>
      </Box>

      <DataTable
        columns={columns} rows={users} loading={loading} minWidth={680}
        emptyState={{ icon: Users, title: 'No users', description: 'Add your first user account.', dense: true }}
        renderActions={(r) => {
          // The owner account is immutable to everyone else; only it can edit itself.
          const lockedByOwner = r.masterAdmin && !isSelf(r);
          return (
            <Box sx={{ display: 'inline-flex', gap: 0.5 }}>
              <Tooltip title={lockedByOwner ? 'The master admin account cannot be modified' : 'Edit'}>
                <span>
                  <IconButton size="small" disabled={lockedByOwner} onClick={() => openEdit(r)}>
                    <Pencil size={16} />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title={r.masterAdmin ? 'The master admin password can only be changed by its owner' : 'Reset password'}>
                <span>
                  <IconButton size="small" disabled={r.masterAdmin && !isSelf(r)} onClick={() => { setPwdRow(r); setNewPassword(''); setResetLink(null); }}>
                    <KeyRound size={16} />
                  </IconButton>
                </span>
              </Tooltip>
              {r.twoFactorEnabled && !r.masterAdmin && (
                <Tooltip title="Turn off two-step sign-in (lost phone)">
                  <IconButton size="small" onClick={() => setTwoFaRow(r)}>
                    <ShieldOff size={16} />
                  </IconButton>
                </Tooltip>
              )}
              <Tooltip title={
                r.masterAdmin ? 'The master admin cannot be deactivated'
                  : isSelf(r) ? 'You cannot deactivate your own account'
                    : r.active ? 'Deactivate' : 'Activate'
              }>
                <span>
                  <IconButton
                    size="small"
                    disabled={r.masterAdmin || isSelf(r)}
                    sx={{ color: r.active ? colors.warning : colors.success }}
                    onClick={() => handleToggleActive(r)}
                  >
                    {r.active ? <UserX size={16} /> : <UserCheck size={16} />}
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title={
                r.masterAdmin ? 'The master admin cannot be deleted'
                  : isSelf(r) ? 'You cannot delete your own account' : 'Delete'
              }>
                <span>
                  <IconButton
                    size="small" sx={{ color: colors.danger }}
                    disabled={r.masterAdmin || isSelf(r)}
                    onClick={() => setDeleteRow(r)}
                  >
                    <Trash2 size={16} />
                  </IconButton>
                </span>
              </Tooltip>
            </Box>
          );
        }}
      />

      {/* Create / edit */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editRow ? 'Edit Account' : 'Add Account'}</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 0.5 }}>
            <Grid item xs={12} sm={6}>
              <TextField label="Name" fullWidth size="small" value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })} />
            </Grid>
            <Grid item xs={12} sm={6}>
              {editRow?.masterAdmin ? (
                <TextField label="Role" fullWidth size="small" value="Owner — full access" disabled
                  helperText="The owner's role is fixed" />
              ) : (
                <TextField
                  select label="Role" fullWidth size="small" value={form.accessRoleId}
                  onChange={(e) => setForm({ ...form, accessRoleId: e.target.value })}
                  helperText={roles.find((x) => x.id === form.accessRoleId)?.description || 'What this person may do'}
                  SelectProps={{ renderValue: (id) => roles.find((x) => x.id === id)?.name || '' }}
                >
                  {roles.map((x) => (
                    <MenuItem key={x.id} value={x.id} sx={{ display: 'block', py: 1 }}>
                      <Typography sx={{ fontSize: '0.875rem', fontWeight: 600 }}>{x.name}</Typography>
                      <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, whiteSpace: 'normal' }}>
                        {x.description || `${x.permissions.length} permissions`}
                      </Typography>
                    </MenuItem>
                  ))}
                </TextField>
              )}
            </Grid>
            <Grid item xs={12}>
              <TextField label="Email" type="email" fullWidth size="small" value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Grid>
            {!editRow && (
              <Grid item xs={12}>
                <TextField label="Password" type="password" fullWidth size="small" value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  helperText="Minimum 6 characters" />
              </Grid>
            )}
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button variant="text" onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
          <Button variant="contained" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : editRow ? 'Save changes' : 'Create account'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Reset password */}
      <Dialog open={!!pwdRow} onClose={() => setPwdRow(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Reset Password</DialogTitle>
        <DialogContent>
          <Box sx={{ p: 1.5, mb: 2, borderRadius: '10px', bgcolor: colors.primarySoft }}>
            <Typography sx={{ fontSize: '0.8125rem', fontWeight: 650, mb: 0.5 }}>Recommended: send a reset link</Typography>
            <Typography sx={{ fontSize: '0.78rem', color: colors.textSecondary, mb: 1 }}>
              {pwdRow?.email} opens the link and chooses their own password. It works once, for 30 minutes.
            </Typography>
            {resetLink ? (
              <Box sx={{ display: 'flex', gap: 0.5, alignItems: 'center' }}>
                <TextField size="small" fullWidth value={resetLink.url} InputProps={{ readOnly: true }}
                  onFocus={(e) => e.target.select()} inputProps={{ 'aria-label': 'Reset link' }} />
                <Tooltip title="Copy link">
                  <IconButton size="small" onClick={() => navigator.clipboard?.writeText(resetLink.url).then(() => notify('Link copied', 'success'))}>
                    <Copy size={16} />
                  </IconButton>
                </Tooltip>
              </Box>
            ) : (
              <Button size="small" variant="outlined" startIcon={<Link2 size={15} />} onClick={handleMakeLink} disabled={saving}>
                Create reset link
              </Button>
            )}
          </Box>
          <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary, mb: 2 }}>
            Or set a new password for <strong>{pwdRow?.email}</strong> yourself. They are signed out on all devices
            and need it on their next sign-in.
          </Typography>
          <TextField
            label="New password" type="password" fullWidth size="small" autoFocus
            value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
            helperText="Minimum 6 characters"
          />
        </DialogContent>
        <DialogActions>
          <Button variant="text" onClick={() => setPwdRow(null)} disabled={saving}>Cancel</Button>
          <Button variant="contained" onClick={handleResetPassword} disabled={saving}>
            {saving ? 'Saving…' : 'Reset password'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={!!deleteRow} title="Delete Account"
        message={`This permanently removes ${deleteRow?.email || 'this account'}. Their historical records are kept.`}
        onConfirm={handleDelete} onCancel={() => setDeleteRow(null)} confirmText="Delete"
      />

      <ConfirmDialog
        open={!!twoFaRow} title="Turn off two-step sign-in"
        message={`Use this when ${twoFaRow?.email || 'this person'} has lost their phone and has no backup codes. They are signed out everywhere, sign in with their password only, and can turn two-step sign-in on again from their Security page.`}
        onConfirm={handleResetTwoFactor} onCancel={() => setTwoFaRow(null)} confirmText="Turn off"
      />
    </Box>
  );
};

// ---- Team members ----------------------------------------------------------
/**
 * The roster that the project manager and team dropdowns are drawn from.
 *
 * <p>Lives in Settings, next to Users &amp; Roles, because it is the same kind of thing:
 * an admin-curated list that other screens consume. It is deliberately separate from
 * Users, though — a team member is someone work is assigned to, not someone who signs in,
 * and most people on a project roster will never have an account.</p>
 *
 * <p>Deactivate is offered before delete, and delete is refused by the server while the
 * person is still staffed. That ordering is what keeps historical projects readable: a
 * member who has left stops appearing in dropdowns but stays on the work they did.</p>
 */
const emptyMemberForm = { name: '', designation: '', email: '', phone: '', active: true };

const TeamMembersManager = ({ notify }) => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editRow, setEditRow] = useState(null);
  const [form, setForm] = useState(emptyMemberForm);
  const [saving, setSaving] = useState(false);
  const [deleteRow, setDeleteRow] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getTeamMembers();
      setRows(res.data || []);
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to load team members', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => { setEditRow(null); setForm(emptyMemberForm); setDialogOpen(true); };
  const openEdit = (row) => {
    setEditRow(row);
    setForm({
      name: row.name || '', designation: row.designation || '',
      email: row.email || '', phone: row.phone || '', active: row.active !== false,
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      if (editRow) {
        await updateTeamMember(editRow.id, form);
        notify('Team member updated');
      } else {
        await createTeamMember(form);
        notify('Team member added');
      }
      setDialogOpen(false);
      load();
    } catch (err) {
      notify(err.response?.data?.message || 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (row) => {
    try {
      await updateTeamMember(row.id, { ...row, active: !(row.active !== false) });
      notify(row.active !== false ? 'Team member deactivated' : 'Team member reactivated');
      load();
    } catch (err) {
      notify(err.response?.data?.message || 'Update failed', 'error');
    }
  };

  const handleDelete = async () => {
    try {
      await deleteTeamMember(deleteRow.id);
      notify('Team member deleted');
      setDeleteRow(null);
      load();
    } catch (err) {
      // The server explains how many projects still reference them; pass it through
      // verbatim rather than replacing it with a generic failure.
      notify(err.response?.data?.message || 'Delete failed', 'error');
      setDeleteRow(null);
    }
  };

  const columns = [
    { field: 'name', headerName: 'Name' },
    { field: 'designation', headerName: 'Designation', render: (r) => r.designation || '—' },
    { field: 'email', headerName: 'Email', render: (r) => r.email || '—' },
    { field: 'phone', headerName: 'Phone', render: (r) => r.phone || '—' },
    {
      field: 'projectCount', headerName: 'Projects', align: 'right',
      render: (r) => (
        <Box component="span" sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
          {Number(r.projectCount || 0).toLocaleString()}
        </Box>
      ),
    },
    {
      field: 'twoFactorEnabled', headerName: 'Two-step',
      render: (r) => (r.twoFactorEnabled
        ? <Chip size="small" icon={<Smartphone size={12} />} label="On"
            sx={{ fontWeight: 600, bgcolor: colors.successSoft, color: colors.success, '& .MuiChip-icon': { color: colors.success } }} />
        : <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>Off</Typography>),
    },
    {
      field: 'active', headerName: 'Status',
      render: (r) => <StatusBadge status={r.active !== false ? 'active' : 'default'} label={r.active !== false ? 'Active' : 'Inactive'} />,
    },
  ];

  return (
    <Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'flex-start', justifyContent: 'space-between', mb: 2.5 }}>
        <Box>
          <Typography sx={{ fontSize: '0.9375rem', fontWeight: 650, mb: 0.25 }}>Team Members</Typography>
          <Typography sx={{ color: colors.textMuted, fontSize: '0.75rem' }}>
            People who can be assigned to projects. Only active members appear in the project dropdowns.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<Plus size={16} />} onClick={openCreate}>Add Member</Button>
      </Box>

      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        emptyState={{
          icon: Users,
          title: 'No team members yet',
          description: 'Add the people who work on projects so they can be assigned as manager or team.',
          actionLabel: 'Add Member',
          onAction: openCreate,
        }}
        renderActions={(row) => (
          <Box sx={{ display: 'inline-flex', gap: 0.5 }}>
            <Tooltip title="Edit"><IconButton size="small" onClick={() => openEdit(row)}><Pencil size={16} /></IconButton></Tooltip>
            <Tooltip title={row.active !== false ? 'Deactivate' : 'Reactivate'}>
              <IconButton size="small" onClick={() => toggleActive(row)}>
                {row.active !== false ? <UserX size={16} /> : <UserCheck size={16} />}
              </IconButton>
            </Tooltip>
            <Tooltip title="Delete">
              <IconButton size="small" sx={{ color: colors.danger }} onClick={() => setDeleteRow(row)}>
                <Trash2 size={16} />
              </IconButton>
            </Tooltip>
          </Box>
        )}
      />

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{editRow ? 'Edit Team Member' : 'Add Team Member'}</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 0.5 }}>
            <Grid item xs={12}>
              <TextField label="Name" fullWidth required autoFocus placeholder="e.g. A. Patil"
                value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Grid>
            <Grid item xs={12}>
              <TextField label="Designation" fullWidth placeholder="e.g. Design Engineer"
                value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Email" type="email" fullWidth
                value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Phone" fullWidth
                value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Grid>
            <Grid item xs={12}>
              <FormControlLabel
                control={(
                  <Switch checked={form.active}
                    onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                )}
                label="Available for project assignment"
              />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button variant="text" onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSave} disabled={saving || !form.name.trim()}>
            {saving ? 'Saving…' : editRow ? 'Save changes' : 'Add member'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={!!deleteRow}
        title="Delete Team Member"
        message={deleteRow
          ? `Delete "${deleteRow.name}"? Members already assigned to a project cannot be deleted — deactivate them instead.`
          : ''}
        onConfirm={handleDelete} onCancel={() => setDeleteRow(null)} confirmText="Delete"
      />
    </Box>
  );
};

// ---- Settings page ---------------------------------------------------------
const SettingsPage = () => {
  const { can, setCompanyName, companyName } = useAuth();
  const { reload: reloadPrefs } = useCompanyPrefs();
  const manageUsers = can(P.USERS_MANAGE);
  const manageSettings = can(P.SETTINGS_MANAGE);
  const [grouped, setGrouped] = useState({});
  const [values, setValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState(0);
  const [snack, setSnack] = useState({ open: false, message: '', severity: 'success' });

  const notify = useCallback((message, severity = 'success') => setSnack({ open: true, message, severity }), []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getSettings();
      const data = res.data || {};
      setGrouped(data);
      const flat = {};
      Object.values(data).forEach((list) => list.forEach((s) => { flat[s.key] = s.value ?? ''; }));
      setValues(flat);
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to load settings', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  // Tabs follow the user's permissions, matching what the server allows:
  // Users and Roles need USERS_MANAGE; every settings category and Team need SETTINGS_MANAGE.
  const tabs = useMemo(
    () => TAB_ORDER.filter((c) => {
      if (c === 'USERS' || c === 'ROLES') return manageUsers;
      if (!manageSettings) return false;
      if (c === 'TEAM' || c === 'FIELDS' || c === 'SECURITY') return true;
      return grouped[c] && grouped[c].length;
    }),
    [grouped, manageUsers, manageSettings]
  );

  // Guard against the selected index falling outside the list (e.g. tabs load in).
  // ?tab=modules (from the "switched off" page) opens that tab once the tabs are known.
  const wantedTab = searchParams.get('tab');
  useEffect(() => {
    if (!wantedTab) return;
    const i = tabs.indexOf(wantedTab.toUpperCase());
    if (i >= 0) setTab(i);
  }, [wantedTab, tabs]);

  const activeKey = tabs[Math.min(tab, Math.max(tabs.length - 1, 0))];

  // Picking a currency also fills in its usual symbol (still editable).
  const setValue = (key, value) => setValues((v) => (key === 'inventory.currency'
    ? { ...v, [key]: value, 'inventory.currencySymbol': symbolFor(value) }
    : { ...v, [key]: value }));

  const saveCategory = async (category) => {
    const keys = (grouped[category] || []).map((s) => s.key);
    const payload = {};
    keys.forEach((k) => { payload[k] = values[k]; });
    setSaving(true);
    try {
      const res = await updateSettings(payload);
      if (res.data) setGrouped(res.data);
      // The company name also shows in the top bar; the backend renames the company too.
      if (payload['company.name']?.trim()) setCompanyName(payload['company.name'].trim());
      reloadPrefs();
      notify('Settings saved', 'success');
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to save settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const renderField = (s) => {
    const val = values[s.key] ?? '';
    if (s.valueType === 'boolean') {
      return (
        <FormControlLabel
          sx={{ m: 0 }}
          control={<Switch checked={val === 'true' || val === true} onChange={(e) => setValue(s.key, e.target.checked ? 'true' : 'false')} />}
          label={<Typography sx={{ fontSize: '0.8125rem' }}>{s.label}</Typography>}
        />
      );
    }
    if (SELECT_OPTIONS[s.key]) {
      return (
        <TextField select label={s.label} fullWidth size="small" value={val} onChange={(e) => setValue(s.key, e.target.value)}>
          {[...new Set([val, ...SELECT_OPTIONS[s.key]].filter(Boolean))].map((o) => (
            <MenuItem key={o} value={o}>{s.key === 'inventory.currency' ? `${o} (${symbolFor(o)})` : o.includes('/') && s.key === 'preferences.timezone' ? o.replace('_', ' ') : o.charAt(0).toUpperCase() + o.slice(1)}</MenuItem>
          ))}
        </TextField>
      );
    }
    return (
      <TextField
        label={s.label} fullWidth size="small"
        type={s.valueType === 'number' ? 'number' : 'text'}
        value={val} onChange={(e) => setValue(s.key, e.target.value)}
      />
    );
  };

  return (
    <Box>
      <PageHeader
        title="Settings"
        subtitle="Configure your organisation, preferences, inventory rules and more."
        icon={SettingsIcon}
        breadcrumbs={[{ label: 'System' }, { label: 'Settings' }]}
      />

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}><CircularProgress /></Box>
      ) : (
        <Card sx={{ overflow: 'hidden' }}>
          <Tabs
            value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto"
            sx={{ px: 1, borderBottom: `1px solid ${colors.border}`, '& .MuiTab-root': { textTransform: 'none', fontWeight: 600, fontSize: '0.9375rem', minHeight: 56 } }}
          >
            {tabs.map((c) => {
              let meta;
              if (c === 'USERS') meta = { label: 'Users', icon: Users };
              else if (c === 'ROLES') meta = { label: 'Roles & Permissions', icon: ShieldCheck };
              else if (c === 'TEAM') meta = { label: 'Team Members', icon: UsersRound };
              else if (c === 'MODULES') meta = { label: 'Modules', icon: Blocks };
              else if (c === 'FIELDS') meta = { label: 'Custom Fields', icon: FormInput };
              else if (c === 'SECURITY') meta = { label: 'Security', icon: ShieldCheck };
              else meta = CATEGORY_META[c];
              const Icon = meta.icon;
              return <Tab key={c} icon={<Icon size={17} />} iconPosition="start" label={meta.label} />;
            })}
          </Tabs>

          <Box sx={{ p: { xs: 2.5, md: 3.5 } }}>
            {activeKey === 'USERS' ? (
              <UsersManager notify={notify} />
            ) : activeKey === 'ROLES' ? (
              <RolesManager notify={notify} />
            ) : activeKey === 'MODULES' ? (
              <ModulesManager notify={notify} />
            ) : activeKey === 'FIELDS' ? (
              <CustomFieldsManager notify={notify} />
            ) : activeKey === 'SECURITY' ? (
              <SecurityCenter notify={notify} />
            ) : activeKey === 'TEAM' ? (
              <TeamMembersManager notify={notify} />
            ) : activeKey === 'BACKUP' ? (
              <Box>
                <Typography sx={{ fontSize: '0.9375rem', fontWeight: 650, mb: 0.25 }}>Backup &amp; Restore</Typography>
                <Typography sx={{ color: colors.textMuted, fontSize: '0.75rem', mb: 2.5 }}>{CATEGORY_META.BACKUP.desc}</Typography>
                <Grid container spacing={2}>
                  {(grouped.BACKUP || []).map((s) => (
                    <Grid item xs={12} sm={6} md={4} key={s.key} sx={{ display: 'flex', alignItems: 'center' }}>{renderField(s)}</Grid>
                  ))}
                </Grid>
                <Divider sx={{ my: 3 }} />
                <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
                  <Button variant="outlined" startIcon={<Download size={17} />} disabled>Export Backup</Button>
                  <Button variant="outlined" startIcon={<Upload size={17} />} disabled>Restore Backup</Button>
                  <Chip icon={<ShieldCheck size={15} />} label="Coming soon" sx={{ bgcolor: colors.infoSoft, color: colors.info, fontWeight: 600, '& .MuiChip-icon': { color: colors.info } }} />
                </Box>
                <Box sx={{ mt: 3 }}>
                  <Button variant="contained" startIcon={<Save size={17} />} onClick={() => saveCategory('BACKUP')} disabled={saving}>
                    {saving ? 'Saving…' : 'Save changes'}
                  </Button>
                </Box>
              </Box>
            ) : (
              <Box>
                <Typography sx={{ fontSize: '0.9375rem', fontWeight: 650, mb: 0.25 }}>{CATEGORY_META[activeKey]?.label}</Typography>
                <Typography sx={{ color: colors.textMuted, fontSize: '0.75rem', mb: 2.5 }}>{CATEGORY_META[activeKey]?.desc}</Typography>
                {activeKey === 'COMPANY' && <CompanyBrandCard notify={notify} companyName={companyName} />}
                {NOT_APPLIED_NOTE[activeKey] && (
                  <Alert severity="info" sx={{ mb: 2.5 }}>{NOT_APPLIED_NOTE[activeKey]}</Alert>
                )}
                <Grid container spacing={2}>
                  {(grouped[activeKey] || []).map((s) => (
                    <Grid item xs={12} sm={6} md={s.valueType === 'boolean' ? 6 : 4} key={s.key} sx={{ display: 'flex', alignItems: 'center' }}>
                      {renderField(s)}
                    </Grid>
                  ))}
                </Grid>
                <Box sx={{ mt: 3.5 }}>
                  <Button variant="contained" startIcon={<Save size={17} />} onClick={() => saveCategory(activeKey)} disabled={saving}>
                    {saving ? 'Saving…' : 'Save changes'}
                  </Button>
                </Box>
              </Box>
            )}
          </Box>
        </Card>
      )}

      <Snackbar open={snack.open} autoHideDuration={4000} onClose={() => setSnack({ ...snack, open: false })} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
        <Alert severity={snack.severity} variant="filled" onClose={() => setSnack({ ...snack, open: false })}>{snack.message}</Alert>
      </Snackbar>
    </Box>
  );
};

export default SettingsPage;
