import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Button, Chip, Skeleton, Typography } from '@mui/material';
import { ArrowRight, CircuitBoard, Cpu, Replace, ShieldAlert, ShieldCheck } from 'lucide-react';
import { getFaultSummary, FAULT_STATUS } from '../../api/faultApi';
import { useAuth } from '../../auth/AuthContext';
import { P } from '../../auth/permissions';
import ReportFaultDialog from '../faults/ReportFaultDialog';
import { ChartCard, StatusBadge } from '../ui';
import { formatCurrency } from '../../utils/currency';
import { colors, fade } from '../../theme/tokens';

const ago = (iso) => {
  if (!iso) return '';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d} d ago` : new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
};

const Stat = ({ value, label, color }) => (
  <Box sx={{ px: 1.5, py: 1, borderRadius: 2, bgcolor: `${fade(color, 0.07)}`, minWidth: 0 }}>
    <Typography sx={{ fontSize: '1.25rem', fontWeight: 800, color, lineHeight: 1.2 }}>{value}</Typography>
    <Typography sx={{ fontSize: '0.7rem', color: colors.textSecondary }}>{label}</Typography>
  </Box>
);

/**
 * Dashboard panel: the latest faulty parts / equipment, who found them and what replaced
 * them, with the open count up front. Links to the Faults & Replacements page.
 */
const FaultsCard = ({ sx }) => {
  const navigate = useNavigate();
  const { can } = useAuth();
  const canReport = can([P.STOCK_ADJUST, P.PROJECTS_EDIT, P.COMPONENTS_EDIT, P.EQUIPMENT_EDIT]);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const load = useCallback(() => {
    getFaultSummary().then((d) => { setData(d); setFailed(false); }).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);

  if (failed) return null;

  return (
    <ChartCard
      sx={sx}
      title="Faulty parts & replacements"
      subtitle="What turned out faulty, who found it, and what was taken instead"
      action={(
        <Box sx={{ display: 'flex', gap: 1 }}>
          {canReport && (
            <Button size="small" color="error" variant="outlined" startIcon={<ShieldAlert size={14} />} onClick={() => setReportOpen(true)}>
              Report
            </Button>
          )}
          <Button size="small" endIcon={<ArrowRight size={14} />} onClick={() => navigate('/faults')}>View all</Button>
        </Box>
      )}
    >
      {!data ? (
        <Box sx={{ display: 'grid', gap: 1 }}>{[0, 1, 2].map((i) => <Skeleton key={i} variant="rounded" height={44} />)}</Box>
      ) : (
        <>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 1, mb: 2 }}>
            <Stat value={data.open} label="open" color={colors.danger} />
            <Stat value={data.awaitingClose} label="replaced · to close" color={colors.warning} />
            <Stat value={data.reports30d} label="reported · 30 days" color={colors.primary} />
            <Stat value={formatCurrency(data.replacementValue30d || 0)} label={`${data.replacementUnits30d} replacement unit(s) · 30 d`} color={colors.textPrimary} />
          </Box>
          {data.recent.length === 0 ? (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, color: colors.textMuted, py: 2 }}>
              <ShieldCheck size={18} />
              <Typography sx={{ fontSize: '0.85rem' }}>No faulty parts reported yet.</Typography>
            </Box>
          ) : (
            <Box sx={{ display: 'grid', gap: 0.5 }}>
              {data.recent.slice(0, 6).map((f) => (
                <Box key={f.id} onClick={() => navigate(`/faults?id=${f.id}`)}
                  sx={{
                    display: 'grid', gridTemplateColumns: '22px minmax(0, 1fr) auto', gap: 1.25, alignItems: 'center',
                    p: 1, borderRadius: 2, cursor: 'pointer', '&:hover': { bgcolor: colors.hover },
                  }}>
                  <Box sx={{ color: colors.textMuted }}>{f.itemType === 'EQUIPMENT' ? <Cpu size={16} /> : <CircuitBoard size={16} />}</Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography noWrap sx={{ fontSize: '0.82rem', fontWeight: 600 }}>
                      {f.quantity} × {f.itemName}
                      <Box component="span" sx={{ fontWeight: 400, color: colors.textSecondary }}> — {f.description}</Box>
                    </Typography>
                    <Typography noWrap sx={{ fontSize: '0.72rem', color: colors.textMuted }}>
                      {f.faultNumber} · {f.reportedByName || f.reportedBy} · {ago(f.reportedAt)}
                      {f.projectName ? ` · ${f.projectName}` : ''}
                    </Typography>
                    {f.replacementName && (
                      <Chip size="small" icon={<Replace size={12} />} label={`${f.replacementQuantity} × ${f.replacementName} taken by ${f.replacedByName || f.replacedBy}`}
                        sx={{ mt: 0.5, height: 20, fontSize: '0.68rem', bgcolor: colors.primarySoft, color: colors.primary, maxWidth: '100%' }} />
                    )}
                  </Box>
                  <StatusBadge status={FAULT_STATUS[f.status]?.badge} label={FAULT_STATUS[f.status]?.label || f.status} />
                </Box>
              ))}
            </Box>
          )}
        </>
      )}
      <ReportFaultDialog open={reportOpen} onClose={() => setReportOpen(false)}
        onDone={() => { setReportOpen(false); load(); }} />
    </ChartCard>
  );
};

export default FaultsCard;
