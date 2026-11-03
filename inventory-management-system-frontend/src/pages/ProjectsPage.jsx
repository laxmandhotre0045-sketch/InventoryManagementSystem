import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box, Button, Dialog, DialogActions, DialogContent, DialogTitle,
  IconButton, MenuItem, TextField, Snackbar, Alert, Grid, Tooltip,
  Autocomplete, Card, Chip, Typography,
} from '@mui/material';
import { Plus, Pencil, Trash2, PackageMinus, FolderKanban, FolderOpen, Eye, ChevronRight } from 'lucide-react';
import {
  getProjects, searchProjects, createProject, updateProject, deleteProject,
} from '../api/projectApi';
import { getUsedComponents } from '../api/usedComponentApi';
import UseComponentDialog from '../components/projects/UseComponentDialog';
import { getActiveTeamMembers } from '../api/teamMemberApi';
import { useAuth } from '../auth/AuthContext';
import { canWrite } from '../utils/roleUtils';
import DataTable from '../components/common/DataTable';
import ConfirmDialog from '../components/common/ConfirmDialog';
import ProjectDetailsDrawer from '../components/projects/ProjectDetailsDrawer';
import { PageHeader, StatusBadge, SearchBar } from '../components/ui';
import useDebouncedValue from '../hooks/useDebouncedValue';
import { CURRENCY_SYMBOL, formatCurrency } from '../utils/currency';
import { colors } from '../theme/tokens';

const STATUSES = ['ACTIVE', 'COMPLETED', 'ON_HOLD'];
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const PRIORITY_COLOR = {
  CRITICAL: colors.danger,
  HIGH: colors.warning,
  MEDIUM: colors.primary,
  LOW: colors.textSecondary,
};
const emptyForm = {
  projectName: '', description: '', projectManagerId: '', teamMemberIds: [],
  startDate: '', endDate: '', status: 'ACTIVE', priority: 'MEDIUM', budget: '',
};

const projectStatus = (s) => {
  switch (s) {
    case 'ACTIVE': return 'active';
    case 'COMPLETED': return 'completed';
    case 'ON_HOLD': return 'pending';
    default: return 'default';
  }
};

const ProjectsPage = () => {
  const { role } = useAuth();
  const navigate = useNavigate();
  const writeAccess = canWrite(role);
  const [rows, setRows] = useState([]);
  const [teamMembers, setTeamMembers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [keyword, setKeyword] = useState('');
  const debouncedKeyword = useDebouncedValue(keyword, 300);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [usageProject, setUsageProject] = useState(null);
  const [used, setUsed] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailsId, setDetailsId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [deleteId, setDeleteId] = useState(null);
  const [snack, setSnack] = useState({ open: false, message: '', severity: 'success' });

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, size, sortBy: 'projectName', sortDir: 'asc' };
      const res = debouncedKeyword.trim()
        ? await searchProjects({ ...params, keyword: debouncedKeyword.trim() })
        : await getProjects(params);
      setRows(res.data?.content || []);
      setTotal(res.data?.totalElements || 0);
    } catch (err) {
      setSnack({ open: true, message: err.response?.data?.message || 'Failed to load projects', severity: 'error' });
    } finally {
      setLoading(false);
    }
  }, [page, size, debouncedKeyword]);

  useEffect(() => { fetchData(); }, [fetchData]);
  // A new search has to start from page 1, or an existing page offset can land
  // past the end of the filtered result set and show an empty table.
  useEffect(() => { setPage(0); }, [debouncedKeyword]);
  const loadUsed = useCallback(() => {
    getUsedComponents().then((r) => setUsed(r.data)).catch(() => setUsed(null));
  }, []);
  useEffect(() => { loadUsed(); }, [loadUsed]);
  useEffect(() => {
    // Only members still active are offered; the ones retired in Settings stay on the
    // projects they already worked on but drop out of these dropdowns.
    getActiveTeamMembers().then((r) => setTeamMembers(r.data || [])).catch(() => {});
  }, []);

  /**
   * Bridges the old free-text staffing to the new roster.
   *
   * A project saved before this feature has names but no ids. Matching them back by name
   * — case-insensitively, the same rule the server-side migration used — means editing
   * such a project shows its real team instead of empty dropdowns that would erase the
   * assignment the moment someone pressed Save.
   */
  const matchMemberIdByName = (name) => {
    if (!name) return '';
    const hit = teamMembers.find((m) => m.name.toLowerCase() === String(name).trim().toLowerCase());
    return hit ? hit.id : '';
  };

  const matchMemberIdsByNames = (csv) => {
    if (!csv) return [];
    return String(csv)
      .split(',')
      .map((part) => matchMemberIdByName(part))
      .filter(Boolean);
  };

  const openCreate = () => { setEditId(null); setForm(emptyForm); setDialogOpen(true); };
  const openEdit = (row) => {
    setEditId(row.id);
    setForm({
      projectName: row.projectName || '', description: row.description || '',
      // Fall back to matching the legacy names for projects saved before the roster
      // existed, so opening one of them preselects the right people instead of blank
      // dropdowns that would wipe the assignment on the next save.
      projectManagerId: row.projectManagerId ?? matchMemberIdByName(row.projectManager),
      teamMemberIds: row.teamMemberIds?.length
        ? row.teamMemberIds
        : matchMemberIdsByNames(row.teamMembers),
      startDate: row.startDate || '', endDate: row.endDate || '', status: row.status || 'ACTIVE',
      priority: row.priority || 'MEDIUM', budget: row.budget ?? '',
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    try {
      // Budget is optional: an empty box means "not set", not zero.
      // The manager and team go as ids; the server derives the display names from the
      // roster, which is what keeps the old string columns — and every screen still
      // reading them — correct without this page having to compose them.
      const payload = {
        ...form,
        budget: form.budget === '' ? null : Number(form.budget),
        projectManagerId: form.projectManagerId === '' ? null : Number(form.projectManagerId),
        teamMemberIds: form.teamMemberIds.map(Number),
      };
      if (editId) {
        await updateProject(editId, payload);
        setSnack({ open: true, message: 'Project updated', severity: 'success' });
      } else {
        await createProject(payload);
        setSnack({ open: true, message: 'Project created', severity: 'success' });
      }
      setDialogOpen(false);
      fetchData();
    } catch (err) {
      setSnack({ open: true, message: err.response?.data?.message || 'Save failed', severity: 'error' });
    }
  };

  const handleDelete = async () => {
    try {
      await deleteProject(deleteId);
      setSnack({ open: true, message: 'Project deleted', severity: 'success' });
      setDeleteId(null);
      fetchData();
    } catch (err) {
      setSnack({ open: true, message: err.response?.data?.message || 'Delete failed', severity: 'error' });
    }
  };

  const openUsage = (project) => setUsageProject({ id: project.id, projectName: project.projectName });

  const openDetails = (row) => { setDetailsId(row.id); setDetailsOpen(true); };

  const columns = [
    {
      field: 'projectName', headerName: 'Project',
      render: (row) => (
        <Box
          component="button"
          type="button"
          onClick={() => navigate(`/projects/${row.id}`)}
          title="Open this project's folder"
          sx={{
            all: 'unset', cursor: 'pointer', fontWeight: 600, color: colors.primary,
            '&:hover': { textDecoration: 'underline' },
            '&:focus-visible': { outline: `2px solid ${colors.primary}`, outlineOffset: 2, borderRadius: '2px' },
          }}
        >
          {row.projectName}
        </Box>
      ),
    },
    { field: 'status', headerName: 'Status', render: (row) => <StatusBadge status={projectStatus(row.status)} label={row.status} /> },
    {
      field: 'priority', headerName: 'Priority',
      render: (row) => (row.priority
        ? <Box component="span" sx={{ fontWeight: 600, color: PRIORITY_COLOR[row.priority] || colors.textSecondary }}>{row.priority}</Box>
        : <Box component="span" sx={{ color: colors.textMuted }}>—</Box>),
    },
    { field: 'projectManager', headerName: 'Manager' },
    {
      field: 'componentCost', headerName: 'Components cost', align: 'right',
      render: (row) => {
        const cost = Number(row.componentCost || 0);
        const over = row.budget != null && cost > Number(row.budget);
        return (
          <Box sx={{ textAlign: 'right' }}>
            <Box component="span" sx={{ fontWeight: 700, color: over ? colors.danger : colors.textPrimary }}>
              {formatCurrency(cost)}
            </Box>
            <Box sx={{ fontSize: '0.72rem', color: colors.textMuted }}>
              {row.componentCount} part{row.componentCount === 1 ? '' : 's'}
              {row.budget != null ? ` · of ${formatCurrency(row.budget)}` : ''}
            </Box>
          </Box>
        );
      },
    },
    { field: 'startDate', headerName: 'Start' },
    { field: 'endDate', headerName: 'End' },
  ];

  return (
    <Box>
      <PageHeader
        title="Projects"
        subtitle="Plan projects and track component consumption across each one."
        icon={FolderKanban}
        breadcrumbs={[{ label: 'Manage' }, { label: 'Projects' }]}
        actions={
          <>
            <SearchBar
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Search projects…"
              width={220}
              sx={{ display: { xs: 'none', sm: 'flex' } }}
            />
            {writeAccess && (
              <Button variant="contained" startIcon={<Plus size={16} />} onClick={openCreate}>Add Project</Button>
            )}
          </>
        }
      />

      {/* The used-components folder: everything used, broken or taken out for another
          reason, across all projects and general stock. */}
      <Card
        component="button" type="button" onClick={() => navigate('/projects/used')}
        sx={{
          all: 'unset', boxSizing: 'border-box', width: '100%', cursor: 'pointer', display: 'flex', alignItems: 'center',
          gap: 2, p: 2, mb: 2, borderRadius: 3, border: `1px solid ${colors.border}`, bgcolor: colors.paper,
          '&:hover': { borderColor: colors.primary, boxShadow: '0 2px 10px rgba(0,0,0,0.06)' },
          '&:focus-visible': { outline: `2px solid ${colors.primary}`, outlineOffset: 2 },
        }}
      >
        <Box sx={{ width: 44, height: 44, borderRadius: '12px', display: 'grid', placeItems: 'center', bgcolor: colors.dangerSoft, color: colors.danger, flexShrink: 0 }}>
          <PackageMinus size={22} />
        </Box>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700, fontSize: '0.95rem' }}>Used components</Typography>
          <Typography sx={{ fontSize: '0.8rem', color: colors.textSecondary }}>
            {used
              ? used.count
                ? `${Number(used.units).toLocaleString()} units of ${used.components} component${used.components === 1 ? '' : 's'} taken out · `
                  + `${Number(used.unitsByReason?.BROKEN || 0).toLocaleString()} broken / damaged · ${formatCurrency(used.value)}`
                : 'Nothing recorded yet — components used, broken or taken out for another reason are listed here'
              : 'Components used, broken or taken out for another reason, in every project'}
          </Typography>
        </Box>
        <ChevronRight size={20} color={colors.textMuted} />
      </Card>

      <DataTable
        columns={columns} rows={rows} loading={loading} page={page} rowsPerPage={size}
        totalElements={total} onPageChange={setPage} onRowsPerPageChange={(s) => { setSize(s); setPage(0); }}
        emptyState={{
          icon: FolderKanban,
          title: 'No projects yet',
          description: 'Create your first project to start tracking component usage.',
          actionLabel: writeAccess ? 'Add Project' : undefined,
          onAction: writeAccess ? openCreate : undefined,
        }}
        renderActions={(row) => (
          <Box sx={{ display: 'inline-flex', gap: 0.5 }}>
            <Tooltip title="Open project folder (components, invoices, cost)">
              <IconButton size="small" sx={{ color: colors.primary }} onClick={() => navigate(`/projects/${row.id}`)}><FolderOpen size={17} /></IconButton>
            </Tooltip>
            <Tooltip title="Quick view"><IconButton size="small" onClick={() => openDetails(row)}><Eye size={16} /></IconButton></Tooltip>
            {writeAccess && (
              <>
                <Tooltip title="Record used component (reduces stock)"><IconButton size="small" sx={{ color: colors.primary }} onClick={() => openUsage(row)}><PackageMinus size={17} /></IconButton></Tooltip>
                <Tooltip title="Edit"><IconButton size="small" onClick={() => openEdit(row)}><Pencil size={17} /></IconButton></Tooltip>
                <Tooltip title="Delete"><IconButton size="small" sx={{ color: colors.danger }} onClick={() => setDeleteId(row.id)}><Trash2 size={17} /></IconButton></Tooltip>
              </>
            )}
          </Box>
        )}
      />

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editId ? 'Edit Project' : 'Add Project'}</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 0.5 }}>
            <Grid item xs={12}><TextField label="Project Name" fullWidth required value={form.projectName}
              onChange={(e) => setForm({ ...form, projectName: e.target.value })} /></Grid>
            <Grid item xs={12}><TextField label="Description" fullWidth multiline rows={2} value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })} /></Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                select label="Project Manager" fullWidth
                value={form.projectManagerId}
                onChange={(e) => setForm({ ...form, projectManagerId: e.target.value })}
                helperText={teamMembers.length
                  ? 'Chosen from the roster in Settings'
                  : 'No team members yet — add them in Settings'}
              >
                <MenuItem value=""><em>Unassigned</em></MenuItem>
                {teamMembers.map((m) => (
                  <MenuItem key={m.id} value={m.id}>
                    {m.name}{m.designation ? ` · ${m.designation}` : ''}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} sm={6}>
              <Autocomplete
                multiple
                options={teamMembers}
                getOptionLabel={(m) => m.name}
                isOptionEqualToValue={(option, value) => option.id === value.id}
                // The form holds ids, so the selected objects are derived from them —
                // one source of truth, and the value survives the options loading late.
                value={teamMembers.filter((m) => form.teamMemberIds.includes(m.id))}
                onChange={(_, selected) =>
                  setForm({ ...form, teamMemberIds: selected.map((m) => m.id) })}
                renderTags={(value, getTagProps) =>
                  value.map((m, index) => (
                    <Chip size="small" label={m.name} {...getTagProps({ index })} key={m.id} />
                  ))}
                renderInput={(params) => (
                  <TextField
                    {...params} label="Team Members"
                    placeholder={form.teamMemberIds.length ? '' : 'Select members'}
                    helperText={teamMembers.length
                      ? 'Only members configured in Settings appear here'
                      : 'No team members yet — add them in Settings'}
                  />
                )}
              />
            </Grid>
            <Grid item xs={12} sm={6}><TextField label="Start Date" type="date" fullWidth InputLabelProps={{ shrink: true }}
              value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></Grid>
            <Grid item xs={12} sm={6}><TextField label="End Date" type="date" fullWidth InputLabelProps={{ shrink: true }}
              value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></Grid>
            <Grid item xs={12} sm={4}><TextField select label="Status" fullWidth value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {STATUSES.map((s) => <MenuItem key={s} value={s}>{s.replace('_', ' ')}</MenuItem>)}
            </TextField></Grid>
            <Grid item xs={12} sm={4}><TextField select label="Priority" fullWidth value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              {PRIORITIES.map((p) => <MenuItem key={p} value={p}>{p.charAt(0) + p.slice(1).toLowerCase()}</MenuItem>)}
            </TextField></Grid>
            <Grid item xs={12} sm={4}><TextField label={`Budget (${CURRENCY_SYMBOL})`} type="number" fullWidth
              inputProps={{ min: 0, step: '0.01' }} placeholder="Optional"
              value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} /></Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button variant="text" onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSave}>Save</Button>
        </DialogActions>
      </Dialog>

      <UseComponentDialog
        open={!!usageProject} project={usageProject} onClose={() => setUsageProject(null)}
        onDone={(message) => { setUsageProject(null); loadUsed(); setSnack({ open: true, message, severity: 'success' }); }}
      />

      {/* Full project card — supersedes the old usage-summary dialog, which showed
          only component quantities with none of the surrounding context. */}
      <ProjectDetailsDrawer
        projectId={detailsId}
        open={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        canWrite={writeAccess}
        onEdit={(p) => { setDetailsOpen(false); openEdit(p); }}
        onAssignComponent={(p) => { setDetailsOpen(false); openUsage(p); }}
        onOpenFolder={(p) => navigate(`/projects/${p.id}`)}
      />

      <ConfirmDialog open={!!deleteId} title="Delete Project"
        message="Are you sure you want to delete this project?"
        onConfirm={handleDelete} onCancel={() => setDeleteId(null)} />

      <Snackbar open={snack.open} autoHideDuration={4000} onClose={() => setSnack({ ...snack, open: false })} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
        <Alert severity={snack.severity} variant="filled" onClose={() => setSnack({ ...snack, open: false })}>{snack.message}</Alert>
      </Snackbar>
    </Box>
  );
};

export default ProjectsPage;
