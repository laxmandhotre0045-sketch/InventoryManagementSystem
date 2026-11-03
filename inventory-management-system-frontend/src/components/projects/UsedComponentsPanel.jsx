import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert, Box, Button, Chip, CircularProgress, Grid, MenuItem, TextField, ToggleButton, ToggleButtonGroup,
  Tooltip, Typography,
} from '@mui/material';
import { AlertTriangle, Boxes, IndianRupee, PackageCheck, PackageMinus, Shapes } from 'lucide-react';
import { getUsedComponents, USAGE_REASONS } from '../../api/usedComponentApi';
import DataTable from '../common/DataTable';
import { MetricCard, SearchBar } from '../ui';
import { formatCurrency } from '../../utils/currency';
import { colors } from '../../theme/tokens';

const REASON_STYLE = {
  USED: { fg: colors.primary, bg: colors.primarySoft },
  BROKEN: { fg: colors.danger, bg: colors.dangerSoft },
  OTHER: { fg: colors.warning, bg: colors.warningSoft },
};
const GENERAL = 'general';
const dateLabel = (v) => (v ? new Date(`${v}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const timeLabel = (v) => (v ? new Date(v).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

export const ReasonChip = ({ reason, label }) => {
  const s = REASON_STYLE[reason] || REASON_STYLE.USED;
  return <Chip size="small" label={label || reason} sx={{ height: 22, fontSize: '0.7rem', fontWeight: 700, bgcolor: s.bg, color: s.fg }} />;
};

/**
 * The used-components folder: every unit taken out of stock as used, broken or for another
 * reason. With `projectId` it shows that project only; without, all projects plus parts used
 * from general stock, with a project filter.
 */
const UsedComponentsPanel = ({ projectId = null, writeAccess = false, onRecord, refreshKey = 0 }) => {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('ALL');
  const [project, setProject] = useState('ALL');
  const [keyword, setKeyword] = useState('');
  const [view, setView] = useState('entries');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(25);

  const load = useCallback(() => {
    setError('');
    getUsedComponents(projectId ? { projectId } : {})
      .then((r) => setData(r.data))
      .catch((err) => setError(err.response?.data?.message || 'Could not load the used components.'));
  }, [projectId]);

  useEffect(() => { load(); }, [load, refreshKey]);
  useEffect(() => { setPage(0); }, [reason, project, keyword, view]);

  const projects = useMemo(() => {
    const m = new Map();
    (data?.entries || []).forEach((e) => { if (e.projectId) m.set(e.projectId, e.projectName); });
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [data]);

  const filtered = useMemo(() => {
    const words = keyword.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (data?.entries || []).filter((e) => {
      if (reason !== 'ALL' && e.reason !== reason) return false;
      if (project === GENERAL && e.projectId) return false;
      if (project !== 'ALL' && project !== GENERAL && e.projectId !== project) return false;
      if (!words.length) return true;
      const text = [e.componentName, e.itemCode, e.path, e.projectName, e.note, e.reasonLabel, e.createdByName, e.createdBy]
        .filter(Boolean).join(' ').toLowerCase();
      const compact = text.replace(/[\s\-_]/g, '');
      return words.every((w) => text.includes(w) || compact.includes(w.replace(/[-_]/g, '')));
    });
  }, [data, reason, project, keyword]);

  // One row per component: how much went, and why.
  const byComponent = useMemo(() => {
    const m = new Map();
    filtered.forEach((e) => {
      const r = m.get(e.componentId) || {
        componentId: e.componentId, componentName: e.componentName, itemCode: e.itemCode, path: e.path,
        USED: 0, BROKEN: 0, OTHER: 0, total: 0, value: 0, last: e.usageDate, inStockNow: e.inStockNow, projects: new Set(),
      };
      r[e.reason] += e.quantity;
      r.total += e.quantity;
      r.value += Number(e.value || 0);
      if (e.usageDate && (!r.last || e.usageDate > r.last)) r.last = e.usageDate;
      r.projects.add(e.projectName || 'General stock');
      m.set(e.componentId, r);
    });
    return [...m.values()].sort((a, b) => b.total - a.total);
  }, [filtered]);

  if (error) return <Alert severity="error" action={<Button size="small" onClick={load}>Retry</Button>}>{error}</Alert>;
  if (!data) return <Box sx={{ py: 6, display: 'grid', placeItems: 'center' }}><CircularProgress size={26} /></Box>;

  const units = (r) => Number(data.unitsByReason?.[r] || 0).toLocaleString();
  const rows = view === 'entries' ? filtered : byComponent;
  const pageRows = rows.slice(page * size, page * size + size);

  const entryColumns = [
    {
      field: 'usageDate', headerName: 'Date',
      render: (e) => (
        <Tooltip title={e.recordedAt ? `Recorded ${timeLabel(e.recordedAt)}` : ''}>
          <Box component="span" sx={{ whiteSpace: 'nowrap' }}>{dateLabel(e.usageDate)}</Box>
        </Tooltip>
      ),
    },
    {
      field: 'componentName', headerName: 'Component',
      render: (e) => (
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 600, fontSize: '0.875rem', wordBreak: 'break-word' }}>{e.componentName}</Typography>
          <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{[e.itemCode, e.path].filter(Boolean).join(' · ') || '—'}</Typography>
        </Box>
      ),
    },
    ...(projectId ? [] : [{
      field: 'projectName', headerName: 'Used in',
      render: (e) => (e.projectId
        ? <Box component="button" type="button" onClick={() => navigate(`/projects/${e.projectId}`)}
            sx={{ all: 'unset', cursor: 'pointer', color: colors.primary, fontWeight: 600, '&:hover': { textDecoration: 'underline' } }}>
            {e.projectName}
          </Box>
        : <Box component="span" sx={{ color: colors.textSecondary }}>General stock</Box>),
    }]),
    { field: 'quantity', headerName: 'Qty', align: 'right', render: (e) => <b>{e.quantity.toLocaleString()}</b> },
    { field: 'reason', headerName: 'Reason', render: (e) => <ReasonChip reason={e.reason} label={e.reasonLabel} /> },
    { field: 'note', headerName: 'Note', render: (e) => e.note || <Box component="span" sx={{ color: colors.textMuted }}>—</Box> },
    {
      field: 'createdBy', headerName: 'By',
      render: (e) => <Box component="span" sx={{ fontSize: '0.8125rem' }}>{e.createdByName || e.createdBy || '—'}</Box>,
    },
    { field: 'value', headerName: 'Value', align: 'right', render: (e) => formatCurrency(e.value) },
    {
      field: 'inStockNow', headerName: 'Stock now', align: 'right',
      render: (e) => <Box component="span" sx={{ color: colors.textSecondary }}>{e.inStockNow.toLocaleString()}</Box>,
    },
  ];

  const componentColumns = [
    {
      field: 'componentName', headerName: 'Component',
      render: (r) => (
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 600, fontSize: '0.875rem', wordBreak: 'break-word' }}>{r.componentName}</Typography>
          <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{[r.itemCode, r.path].filter(Boolean).join(' · ') || '—'}</Typography>
          {!projectId && <Typography sx={{ fontSize: '0.72rem', color: colors.textSecondary }}>{[...r.projects].join(', ')}</Typography>}
        </Box>
      ),
    },
    { field: 'total', headerName: 'Total', align: 'right', render: (r) => <b>{r.total.toLocaleString()}</b> },
    { field: 'USED', headerName: 'Used', align: 'right', render: (r) => r.USED.toLocaleString() },
    { field: 'BROKEN', headerName: 'Broken', align: 'right', render: (r) => <Box component="span" sx={{ color: r.BROKEN ? colors.danger : undefined }}>{r.BROKEN.toLocaleString()}</Box> },
    { field: 'OTHER', headerName: 'Other', align: 'right', render: (r) => r.OTHER.toLocaleString() },
    { field: 'value', headerName: 'Value', align: 'right', render: (r) => formatCurrency(r.value) },
    { field: 'last', headerName: 'Last used', render: (r) => dateLabel(r.last) },
    { field: 'inStockNow', headerName: 'Stock now', align: 'right', render: (r) => r.inStockNow.toLocaleString() },
  ];

  return (
    <Box>
      <Grid container spacing={2} sx={{ mb: 2 }}>
        {[
          { title: 'Units taken out', value: Number(data.units).toLocaleString(), icon: PackageMinus, tone: 'primary', caption: `${data.count} entr${data.count === 1 ? 'y' : 'ies'} · ${data.components} component${data.components === 1 ? '' : 's'}` },
          { title: 'Value', value: formatCurrency(data.value), icon: IndianRupee, tone: 'purple' },
          { title: 'Used', value: units('USED'), icon: PackageCheck, tone: 'success', caption: 'units used in work' },
          { title: 'Broken / damaged', value: units('BROKEN'), icon: AlertTriangle, tone: 'danger', caption: 'units' },
          { title: 'Other', value: units('OTHER'), icon: Shapes, tone: 'warning', caption: 'units' },
        ].map((m) => (
          <Grid item xs={6} md={4} lg key={m.title}>
            <MetricCard {...m} valueSize="1.3rem" />
          </Grid>
        ))}
      </Grid>

      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', mb: 2 }}>
        {[{ value: 'ALL', label: 'All' }, ...USAGE_REASONS].map((r) => (
          <Chip key={r.value} label={r.label} clickable onClick={() => setReason(r.value)}
            color={reason === r.value ? 'primary' : 'default'} variant={reason === r.value ? 'filled' : 'outlined'}
            sx={{ fontWeight: 600 }} />
        ))}
        {!projectId && (
          <TextField select size="small" value={project} onChange={(e) => setProject(e.target.value)} sx={{ minWidth: 200 }}>
            <MenuItem value="ALL">All projects and general stock</MenuItem>
            <MenuItem value={GENERAL}>General stock (no project)</MenuItem>
            {projects.map(([id, name]) => <MenuItem key={id} value={id}>{name}</MenuItem>)}
          </TextField>
        )}
        <SearchBar value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Component, part number, note, person…" width={280} />
        <Box sx={{ flexGrow: 1 }} />
        <ToggleButtonGroup exclusive size="small" value={view} onChange={(_, v) => v && setView(v)}>
          <ToggleButton value="entries" sx={{ textTransform: 'none', fontWeight: 600 }}>Each entry</ToggleButton>
          <ToggleButton value="components" sx={{ textTransform: 'none', fontWeight: 600 }}>By component</ToggleButton>
        </ToggleButtonGroup>
      </Box>

      <DataTable
        columns={view === 'entries' ? entryColumns : componentColumns}
        rows={pageRows} rowKey={view === 'entries' ? 'id' : 'componentId'} minWidth={view === 'entries' ? 1000 : 820}
        page={page} rowsPerPage={size} totalElements={rows.length}
        onPageChange={setPage} onRowsPerPageChange={(s) => { setSize(s); setPage(0); }}
        emptyState={{
          icon: Boxes,
          title: data.count ? 'Nothing matches these filters' : 'No used components yet',
          description: data.count
            ? 'Change the reason, project or search above.'
            : 'When a component is used, breaks or goes for another reason, record it here — its stock goes down and it is listed in this folder.',
          actionLabel: !data.count && writeAccess && onRecord ? 'Record used component' : undefined,
          onAction: !data.count && writeAccess && onRecord ? onRecord : undefined,
        }}
      />
    </Box>
  );
};

export default UsedComponentsPanel;
