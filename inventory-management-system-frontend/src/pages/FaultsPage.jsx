import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Box, Button, Grid, IconButton, Snackbar, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import {
  CircleCheck, CircuitBoard, Cpu, Eye, IndianRupee, Replace, Search, ShieldAlert, ShieldCheck, Timer, Users,
} from 'lucide-react';
import { getFault, getFaults, getFaultSummary, FAULT_STATUS } from '../api/faultApi';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import DataTable from '../components/common/DataTable';
import ReportFaultDialog from '../components/faults/ReportFaultDialog';
import { CloseFaultDialog, ReplaceFaultDialog } from '../components/faults/FaultActionDialogs';
import FaultDetailsDrawer from '../components/faults/FaultDetailsDrawer';
import { ChartCard, MetricCard, PageHeader, StatusBadge } from '../components/ui';
import { formatCurrency } from '../utils/currency';
import { colors } from '../theme/tokens';

const when = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

/**
 * Faults & replacements: every faulty part and piece of equipment — who found it, what was
 * wrong, where it came from, what replaced it, and what finally happened to it.
 */
const FaultsPage = () => {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const canReport = can([P.STOCK_ADJUST, P.PROJECTS_EDIT, P.COMPONENTS_EDIT, P.EQUIPMENT_EDIT]);

  const [summary, setSummary] = useState(null);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(25);
  const [status, setStatus] = useState(params.get('status') || '');
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [details, setDetails] = useState(null);
  const [replacing, setReplacing] = useState(null);
  const [closing, setClosing] = useState(null);
  const [toast, setToast] = useState('');

  useEffect(() => { const t = setTimeout(() => setDebouncedQ(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setPage(0); }, [status, type, debouncedQ]);

  const componentId = params.get('componentId');
  const equipmentId = params.get('equipmentId');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, sum] = await Promise.all([
        getFaults({ status: status || undefined, itemType: type || undefined, q: debouncedQ || undefined,
          componentId: componentId || undefined, equipmentId: equipmentId || undefined, page, size }),
        getFaultSummary().catch(() => null),
      ]);
      setRows(list?.content || []);
      setTotal(list?.totalElements || 0);
      if (sum) setSummary(sum);
    } catch (err) {
      setToast(err.response?.data?.message || 'Could not load fault reports');
    } finally {
      setLoading(false);
    }
  }, [status, type, debouncedQ, componentId, equipmentId, page, size]);
  useEffect(() => { load(); }, [load]);

  // Deep link from a notification or another page: /faults?id=12 opens that report.
  useEffect(() => {
    const id = params.get('id');
    if (!id) return;
    getFault(id).then(setDetails).catch(() => setToast('That fault report was not found'));
  }, [params]);

  /** After any change: refresh the list and the open drawer. */
  const changed = (message, fault) => {
    setToast(message);
    setReportOpen(false); setReplacing(null); setClosing(null);
    if (fault && details && details.id === fault.id) setDetails(fault);
    load();
  };

  const closeDetails = () => {
    setDetails(null);
    if (params.get('id')) { const next = new URLSearchParams(params); next.delete('id'); setParams(next, { replace: true }); }
  };

  const columns = useMemo(() => [
    {
      field: 'faultNumber', headerName: 'Fault',
      render: (r) => (
        <Box>
          <Typography sx={{ fontFamily: 'ui-monospace, Consolas, monospace', fontWeight: 700, fontSize: '0.8rem' }}>{r.faultNumber}</Typography>
          <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted }}>{when(r.reportedAt)}</Typography>
        </Box>
      ),
      exportValue: (r) => r.faultNumber,
    },
    {
      field: 'itemName', headerName: 'Faulty item',
      render: (r) => (
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', minWidth: 180 }}>
          <Box sx={{ mt: 0.25, color: colors.textMuted }}>{r.itemType === 'EQUIPMENT' ? <Cpu size={15} /> : <CircuitBoard size={15} />}</Box>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontSize: '0.82rem', fontWeight: 600 }}>{r.quantity} × {r.itemName}</Typography>
            <Typography sx={{ fontSize: '0.72rem', color: colors.textSecondary }}>{[r.itemCode, r.location, r.projectName].filter(Boolean).join(' · ')}</Typography>
          </Box>
        </Box>
      ),
      exportValue: (r) => `${r.quantity} × ${r.itemName}${r.itemCode ? ` (${r.itemCode})` : ''}`,
    },
    {
      field: 'description', headerName: 'What was wrong',
      render: (r) => <Typography sx={{ fontSize: '0.8rem', maxWidth: 260 }}>{r.description}</Typography>,
      exportValue: (r) => r.description,
    },
    {
      field: 'reportedBy', headerName: 'Reported by',
      render: (r) => (
        <Box>
          <Typography sx={{ fontSize: '0.8rem' }}>{r.reportedByName || r.reportedBy}</Typography>
          {r.source && <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted }}>issued {when(r.source.at)}{r.source.byName || r.source.by ? ` by ${r.source.byName || r.source.by}` : ''}</Typography>}
        </Box>
      ),
      exportValue: (r) => r.reportedByName || r.reportedBy,
    },
    {
      field: 'replacementName', headerName: 'Replacement',
      render: (r) => (r.replacementName ? (
        <Box>
          <Typography sx={{ fontSize: '0.8rem', fontWeight: 600 }}>{r.replacementQuantity} × {r.replacementName}</Typography>
          <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted }}>
            {r.replacedByName || r.replacedBy} · {when(r.replacedAt)}{r.replacementValue != null ? ` · ${formatCurrency(r.replacementValue)}` : ''}
          </Typography>
        </Box>
      ) : <Typography sx={{ fontSize: '0.78rem', color: colors.textMuted }}>—</Typography>),
      exportValue: (r) => (r.replacementName ? `${r.replacementQuantity} × ${r.replacementName}` : ''),
    },
    {
      field: 'status', headerName: 'Status',
      render: (r) => (
        <Box>
          <StatusBadge status={FAULT_STATUS[r.status]?.badge} label={FAULT_STATUS[r.status]?.label || r.status} />
          {r.resolutionLabel && <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted, mt: 0.25 }}>{r.resolutionLabel}</Typography>}
        </Box>
      ),
      exportValue: (r) => `${FAULT_STATUS[r.status]?.label || r.status}${r.resolutionLabel ? ` · ${r.resolutionLabel}` : ''}`,
    },
  ], []);

  const canActOn = (r) => (r.itemType === 'EQUIPMENT' ? can(P.EQUIPMENT_EDIT) : can([P.STOCK_ADJUST, P.PROJECTS_EDIT, P.COMPONENTS_EDIT]));
  const canReplaceOn = (r) => (r.itemType === 'EQUIPMENT' ? can(P.EQUIPMENT_EDIT) : can([P.STOCK_ADJUST, P.PROJECTS_EDIT]));

  const metrics = [
    { icon: ShieldAlert, title: 'Open', value: summary?.open ?? '—', caption: 'reported, nothing done yet', tone: 'danger' },
    { icon: Timer, title: 'Replaced · to close', value: summary?.awaitingClose ?? '—', caption: 'faulty unit not dealt with yet', tone: 'warning' },
    { icon: ShieldCheck, title: 'Reported · 30 days', value: summary ? `${summary.reports30d}` : '—', caption: summary ? `${summary.faultyUnits30d} faulty unit(s)` : '', tone: 'info' },
    { icon: IndianRupee, title: 'Replacements · 30 days', value: summary ? formatCurrency(summary.replacementValue30d || 0) : '—', caption: summary ? `${summary.replacementUnits30d} unit(s) taken` : '', tone: 'neutral' },
  ];

  return (
    <Box>
      <PageHeader
        title="Faults & Replacements"
        subtitle="Every faulty part and piece of equipment — who found it, what replaced it, and what happened to it."
        icon={ShieldAlert}
        actions={canReport && (
          <Button variant="contained" color="error" startIcon={<ShieldAlert size={16} />} onClick={() => setReportOpen(true)}>
            Report a fault
          </Button>
        )}
      />

      <Grid container spacing={2} sx={{ mb: 2 }}>
        {metrics.map((m) => (
          <Grid item xs={6} lg={3} key={m.title}>
            <MetricCard loading={!summary && loading} icon={m.icon} title={m.title} value={m.value} caption={m.caption} tone={m.tone} glow />
          </Grid>
        ))}
      </Grid>

      {summary && (summary.topItems?.length > 0 || summary.people?.length > 0) && (
        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Grid item xs={12} md={7}>
            <ChartCard title="Reported most often" subtitle="Last 90 days">
              <Box sx={{ display: 'grid', gap: 0.75 }}>
                {summary.topItems.map((t) => {
                  const max = summary.topItems[0]?.reports || 1;
                  return (
                    <Box key={`${t.itemType}-${t.itemId}`} sx={{ display: 'grid', gridTemplateColumns: '1fr 140px 64px', gap: 1, alignItems: 'center' }}>
                      <Typography noWrap sx={{ fontSize: '0.8rem', fontWeight: 600 }}>
                        {t.itemType === 'EQUIPMENT' ? <Cpu size={13} style={{ marginRight: 6, verticalAlign: -2 }} /> : <CircuitBoard size={13} style={{ marginRight: 6, verticalAlign: -2 }} />}
                        {t.itemName}
                      </Typography>
                      <Box sx={{ height: 6, borderRadius: 3, bgcolor: '#EEECE8', overflow: 'hidden' }}>
                        <Box sx={{ width: `${(t.reports / max) * 100}%`, height: '100%', bgcolor: colors.danger }} />
                      </Box>
                      <Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary, textAlign: 'right' }}>{t.reports}× · {t.units} pcs</Typography>
                    </Box>
                  );
                })}
              </Box>
            </ChartCard>
          </Grid>
          <Grid item xs={12} md={5}>
            <ChartCard title="Who reported" subtitle="Last 90 days">
              <Box sx={{ display: 'grid', gap: 0.75 }}>
                {summary.people.map((p) => (
                  <Box key={p.user} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Users size={14} color={colors.textMuted} />
                    <Typography noWrap sx={{ flex: 1, fontSize: '0.8rem' }}>{p.name || p.user}</Typography>
                    <Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary }}>{p.reports} report(s) · {p.replacements} replaced</Typography>
                  </Box>
                ))}
              </Box>
            </ChartCard>
          </Grid>
        </Grid>
      )}

      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center', mb: 1.5 }}>
        <ToggleButtonGroup size="small" exclusive value={status} onChange={(_, v) => v !== null && setStatus(v)}>
          <ToggleButton value="" sx={{ textTransform: 'none' }}>All</ToggleButton>
          <ToggleButton value="OPEN" sx={{ textTransform: 'none' }}>Open</ToggleButton>
          <ToggleButton value="REPLACED" sx={{ textTransform: 'none' }}>Replaced</ToggleButton>
          <ToggleButton value="CLOSED" sx={{ textTransform: 'none' }}>Closed</ToggleButton>
        </ToggleButtonGroup>
        <ToggleButtonGroup size="small" exclusive value={type} onChange={(_, v) => v !== null && setType(v)}>
          <ToggleButton value="" sx={{ textTransform: 'none' }}>Everything</ToggleButton>
          <ToggleButton value="COMPONENT" sx={{ textTransform: 'none', gap: 0.5 }}><CircuitBoard size={14} /> Components</ToggleButton>
          <ToggleButton value="EQUIPMENT" sx={{ textTransform: 'none', gap: 0.5 }}><Cpu size={14} /> Equipment</ToggleButton>
        </ToggleButtonGroup>
        <TextField size="small" placeholder="Search part, person, project…" value={q} onChange={(e) => setQ(e.target.value)}
          sx={{ minWidth: 260, flex: 1, maxWidth: 420 }} InputProps={{ startAdornment: <Search size={15} style={{ marginRight: 8, color: colors.textMuted }} /> }} />
        {(componentId || equipmentId) && (
          <Button size="small" onClick={() => setParams({}, { replace: true })}>Show every item</Button>
        )}
      </Box>

      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        page={page}
        rowsPerPage={size}
        totalElements={total}
        onPageChange={setPage}
        onRowsPerPageChange={(n) => { setSize(n); setPage(0); }}
        exportFileName="fault-reports"
        emptyState={{
          dense: true, icon: ShieldCheck, title: 'No fault reports',
          description: status || type || debouncedQ ? 'Nothing matches these filters.' : 'When someone finds a faulty part or instrument, report it here — the replacement and outcome are tracked with it.',
        }}
        renderActions={(r) => (
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Tooltip title="Details & item history"><IconButton size="small" onClick={() => setDetails(r)}><Eye size={16} /></IconButton></Tooltip>
            {r.status === 'OPEN' && canReplaceOn(r) && (
              <Tooltip title="Take replacement"><IconButton size="small" onClick={() => setReplacing(r)}><Replace size={16} /></IconButton></Tooltip>
            )}
            {r.status !== 'CLOSED' && canActOn(r) && (
              <Tooltip title="Close report"><IconButton size="small" onClick={() => setClosing(r)}><CircleCheck size={16} /></IconButton></Tooltip>
            )}
          </Box>
        )}
      />

      <ReportFaultDialog open={reportOpen} onClose={() => setReportOpen(false)} onDone={changed} />
      <ReplaceFaultDialog open={!!replacing} fault={replacing} onClose={() => setReplacing(null)} onDone={changed} />
      <CloseFaultDialog open={!!closing} fault={closing} onClose={() => setClosing(null)} onDone={changed} />
      <FaultDetailsDrawer open={!!details} fault={details} onClose={closeDetails}
        onReplace={(f) => setReplacing(f)} onCloseReport={(f) => setClosing(f)} />

      <Snackbar open={!!toast} autoHideDuration={4000} onClose={() => setToast('')} message={toast}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
    </Box>
  );
};

export default FaultsPage;
