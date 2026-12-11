import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box, Button, Chip, CircularProgress, Divider, Drawer, IconButton, Tooltip, Typography,
} from '@mui/material';
import {
  ArrowDownLeft, ArrowUpRight, BookOpenCheck, CircleCheck, CircuitBoard, Cpu, PackageMinus, Replace, ScrollText,
  ShieldAlert, Warehouse, X,
} from 'lucide-react';
import { getFaults, FAULT_STATUS } from '../../api/faultApi';
import { getMovements } from '../../api/ledgerApi';
import { getAuditLogs } from '../../api/auditApi';
import { useAuth } from '../../auth/AuthContext';
import { P } from '../../auth/permissions';
import { StatusBadge } from '../ui';
import { formatCurrency } from '../../utils/currency';
import { colors, fade } from '../../theme/tokens';

const when = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const who = (name, login) => name || login || '—';

/** One step of the story, with a dot on a vertical line. */
const Step = ({ icon: Icon, color, title, at, children, last }) => (
  <Box sx={{ display: 'grid', gridTemplateColumns: '28px 1fr', gap: 1.25 }}>
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <Box sx={{ width: 26, height: 26, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: `${fade(color, 0.10)}`, color }}>
        <Icon size={14} />
      </Box>
      {!last && <Box sx={{ flex: 1, width: 2, bgcolor: colors.border, my: 0.5 }} />}
    </Box>
    <Box sx={{ pb: last ? 0 : 2, minWidth: 0 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
        <Typography sx={{ fontSize: '0.85rem', fontWeight: 700 }}>{title}</Typography>
        <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted }}>{when(at)}</Typography>
      </Box>
      <Box sx={{ fontSize: '0.8rem', color: colors.textSecondary, mt: 0.25 }}>{children}</Box>
    </Box>
  </Box>
);

const Section = ({ title, action, children }) => (
  <Box sx={{ mt: 2.5 }}>
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
      <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: colors.textMuted }}>{title}</Typography>
      {action}
    </Box>
    {children}
  </Box>
);

/**
 * Everything about one fault report — and about the item: how the faulty units were issued,
 * the report, the replacement, the outcome, plus the item's stock movements, its other
 * fault reports and (for those who may see it) its audit trail.
 */
const FaultDetailsDrawer = ({ fault, open, onClose, onReplace, onCloseReport }) => {
  const navigate = useNavigate();
  const { can } = useAuth();
  const [moves, setMoves] = useState(null);
  const [others, setOthers] = useState(null);
  const [audit, setAudit] = useState(null);
  const isComponent = fault?.itemType === 'COMPONENT';
  const itemId = isComponent ? fault?.componentId : fault?.equipmentId;
  const canAct = isComponent ? can([P.STOCK_ADJUST, P.PROJECTS_EDIT, P.COMPONENTS_EDIT]) : can(P.EQUIPMENT_EDIT);
  const canReplace = isComponent ? can([P.STOCK_ADJUST, P.PROJECTS_EDIT]) : can(P.EQUIPMENT_EDIT);

  useEffect(() => {
    if (!open || !fault || !itemId) return undefined;
    let live = true;
    setMoves(null); setOthers(null); setAudit(null);
    if (isComponent && can(P.COMPONENTS_VIEW)) {
      getMovements({ componentId: itemId, size: 25 }).then((r) => live && setMoves(r?.items || [])).catch(() => live && setMoves([]));
    }
    getFaults(isComponent ? { componentId: itemId, size: 20 } : { equipmentId: itemId, size: 20 })
      .then((r) => live && setOthers((r?.content || []).filter((f) => f.id !== fault.id)))
      .catch(() => live && setOthers([]));
    if (can(P.AUDIT_VIEW)) {
      getAuditLogs({ entityType: isComponent ? 'COMPONENT' : 'EQUIPMENT', entityId: itemId, size: 15 })
        .then((r) => live && setAudit(r?.items || [])).catch(() => live && setAudit([]));
    }
    return () => { live = false; };
  }, [open, fault, itemId, isComponent]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!fault) return null;
  const st = FAULT_STATUS[fault.status] || {};

  return (
    <Drawer anchor="right" open={open} onClose={onClose} PaperProps={{ sx: { width: { xs: '100%', sm: 520 } } }}>
      <Box sx={{ p: 2.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}>
          <Box sx={{ minWidth: 0 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
              <Typography sx={{ fontFamily: 'ui-monospace, Consolas, monospace', fontWeight: 700 }}>{fault.faultNumber}</Typography>
              <StatusBadge status={st.badge} label={st.label} />
            </Box>
            <Typography sx={{ fontSize: '1.05rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 0.75 }}>
              {isComponent ? <CircuitBoard size={17} /> : <Cpu size={17} />} {fault.itemName}
            </Typography>
            <Typography sx={{ fontSize: '0.78rem', color: colors.textSecondary }}>
              {[fault.itemCode, fault.location, isComponent && fault.inStockNow != null && `${fault.inStockNow} in stock now`].filter(Boolean).join(' · ')}
            </Typography>
          </Box>
          <IconButton onClick={onClose}><X size={18} /></IconButton>
        </Box>

        {(fault.status !== 'CLOSED') && canAct && (
          <Box sx={{ display: 'flex', gap: 1, mt: 1.5 }}>
            {fault.status === 'OPEN' && canReplace && (
              <Button size="small" variant="contained" startIcon={<Replace size={15} />} onClick={() => onReplace?.(fault)}>Take replacement</Button>
            )}
            <Button size="small" variant="outlined" startIcon={<CircleCheck size={15} />} onClick={() => onCloseReport?.(fault)}>Close report</Button>
          </Box>
        )}

        <Section title="What happened">
          {fault.source && (
            <Step icon={ArrowUpRight} color={colors.info} title={`Issued — ${fault.source.quantity} pcs`} at={fault.source.at}>
              {fault.source.reason} by {who(fault.source.byName, fault.source.by)}
              {fault.source.remarks && <Box sx={{ fontSize: '0.74rem', color: colors.textMuted }}>{fault.source.remarks}</Box>}
            </Step>
          )}
          <Step icon={ShieldAlert} color={colors.danger} title={`Reported faulty — ${fault.quantity} × ${fault.itemName}`} at={fault.reportedAt}
            last={!fault.removedFromStock && !fault.replacedAt && !fault.resolvedAt}>
            <Box sx={{ color: colors.textPrimary, my: 0.25 }}>“{fault.description}”</Box>
            by {who(fault.reportedByName, fault.reportedBy)}{fault.projectName ? ` · for ${fault.projectName}` : ''}
          </Step>
          {fault.removedFromStock && (
            <Step icon={PackageMinus} color={colors.warning} title={`Faulty units taken out of stock (${fault.quantity})`} at={fault.reportedAt}
              last={!fault.replacedAt && !fault.resolvedAt}>
              They were still counted in the drawer; recorded as damaged.
            </Step>
          )}
          {fault.replacedAt && (
            <Step icon={Replace} color={colors.primary} title={`Replacement taken — ${fault.replacementQuantity} × ${fault.replacementName}`}
              at={fault.replacedAt} last={!fault.resolvedAt}>
              by {who(fault.replacedByName, fault.replacedBy)}
              {fault.replacementValue != null && ` · ${formatCurrency(fault.replacementValue)}`}
              {fault.replacementCode && <Box sx={{ fontSize: '0.74rem', color: colors.textMuted }}>{fault.replacementCode}</Box>}
            </Step>
          )}
          {fault.resolvedAt && (
            <Step icon={CircleCheck} color={colors.success} title={`Closed — ${fault.resolutionLabel}`} at={fault.resolvedAt} last>
              by {who(fault.resolvedByName, fault.resolvedBy)}
              {fault.restockTransactionId && ` · ${fault.quantity} unit(s) put back in stock`}
              {fault.resolutionNote && <Box sx={{ color: colors.textPrimary, mt: 0.25 }}>{fault.resolutionNote}</Box>}
            </Step>
          )}
        </Section>

        <Divider sx={{ mt: 2.5 }} />

        {isComponent && moves && (
          <Section title="Stock movements of this part"
            action={<Button size="small" startIcon={<BookOpenCheck size={14} />} onClick={() => navigate(`/stock-ledger?componentId=${itemId}`)}>Full ledger</Button>}>
            {moves.length === 0 && <Typography sx={{ fontSize: '0.8rem', color: colors.textMuted }}>No movements recorded.</Typography>}
            <Box sx={{ display: 'grid', gap: 0.5 }}>
              {moves.map((m) => (
                <Box key={m.id} sx={{ display: 'grid', gridTemplateColumns: '18px 1fr auto', gap: 1, alignItems: 'center', fontSize: '0.78rem', py: 0.5, borderBottom: `1px dashed ${colors.border}` }}>
                  {m.direction === 'IN' ? <ArrowDownLeft size={14} color={colors.success} /> : <ArrowUpRight size={14} color={colors.warning} />}
                  <Box sx={{ minWidth: 0 }}>
                    <Typography noWrap sx={{ fontSize: '0.78rem', fontWeight: 600 }}>
                      {m.direction === 'IN' ? '+' : '−'}{m.quantity} · {m.reasonLabel}
                      {m.referenceType === 'FAULT' && <Chip size="small" label="fault" sx={{ ml: 0.75, height: 16, fontSize: '0.62rem', bgcolor: colors.dangerSoft, color: colors.danger }} />}
                    </Typography>
                    <Typography noWrap sx={{ fontSize: '0.7rem', color: colors.textMuted }}>{when(m.at)} · {m.by || '—'}{m.remarks ? ` · ${m.remarks}` : ''}</Typography>
                  </Box>
                  <Tooltip title="Stock after this movement"><Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary }}>{m.balanceAfter}</Typography></Tooltip>
                </Box>
              ))}
            </Box>
          </Section>
        )}

        <Section title={`Other fault reports for this ${isComponent ? 'part' : 'unit'}`}>
          {others === null && <CircularProgress size={18} />}
          {others && others.length === 0 && <Typography sx={{ fontSize: '0.8rem', color: colors.textMuted }}>None — this is the first.</Typography>}
          <Box sx={{ display: 'grid', gap: 0.5 }}>
            {(others || []).map((f) => (
              <Box key={f.id} sx={{ fontSize: '0.78rem', py: 0.5, borderBottom: `1px dashed ${colors.border}` }}>
                <b>{f.faultNumber}</b> · {f.quantity} × {f.itemName} · {when(f.reportedAt)} · {who(f.reportedByName, f.reportedBy)}
                <Box sx={{ color: colors.textMuted }}>“{f.description}”{f.replacementName ? ` → ${f.replacementQuantity} × ${f.replacementName}` : ''}</Box>
              </Box>
            ))}
          </Box>
        </Section>

        {audit && (
          <Section title="Changes to this record (audit log)"
            action={<Button size="small" startIcon={<ScrollText size={14} />} onClick={() => navigate('/audit-log')}>Audit log</Button>}>
            {audit.length === 0 && <Typography sx={{ fontSize: '0.8rem', color: colors.textMuted }}>No changes recorded.</Typography>}
            <Box sx={{ display: 'grid', gap: 0.5 }}>
              {audit.map((a) => (
                <Box key={a.id} sx={{ fontSize: '0.78rem', py: 0.5, borderBottom: `1px dashed ${colors.border}` }}>
                  <b>{a.action}</b> · {when(a.at)} · {a.user}
                  {a.description && <Box sx={{ color: colors.textMuted }}>{a.description}</Box>}
                  {(a.changes || []).slice(0, 4).map((c) => (
                    <Box key={c.field} sx={{ color: colors.textSecondary, fontSize: '0.72rem' }}>{c.field}: {String(c.from ?? '—')} → {String(c.to ?? '—')}</Box>
                  ))}
                </Box>
              ))}
            </Box>
          </Section>
        )}

        {isComponent && (
          <Button sx={{ mt: 2 }} size="small" startIcon={<Warehouse size={14} />} onClick={() => navigate(`/storage-3d?component=${itemId}`)}>
            Show its drawer in Storage 3D
          </Button>
        )}
      </Box>
    </Drawer>
  );
};

export default FaultDetailsDrawer;
