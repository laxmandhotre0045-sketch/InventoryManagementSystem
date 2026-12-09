import {
  Drawer, Box, Typography, IconButton, Divider, Button, LinearProgress, Skeleton, Tooltip,
} from '@mui/material';
import { keyframes } from '@mui/system';
import {
  X, Printer, Pencil, BadgeCheck, Send, PackageCheck, Ban, Trash2, Mail, Phone, MapPin, Truck,
} from 'lucide-react';
import { formatCurrency } from '../../utils/currency';
import { colors } from '../../theme/tokens';
import PoStatusChip from './PoStatusChip';
import { PIPELINE, fmtDate, fmtDateTime, statusMeta } from './poStatus';

const pulse = keyframes`
  0% { box-shadow: 0 0 0 0 rgba(34,73,127,.45); }
  70% { box-shadow: 0 0 0 10px rgba(34,73,127,0); }
  100% { box-shadow: 0 0 0 0 rgba(34,73,127,0); }
`;

/** The order's journey as a horizontal stepper; the current step pulses. */
const Timeline = ({ po }) => {
  const s = po.summary.status;
  const stopped = s === 'CANCELLED' || s === 'CLOSED';
  const reached = (step) => {
    if (s === 'CLOSED') return step !== 'RECEIVED';
    if (s === 'CANCELLED') return step === 'DRAFT' || (step === 'APPROVED' && po.approvedAt) || (step === 'SENT' && po.sentAt);
    return PIPELINE.indexOf(step) <= PIPELINE.indexOf(s) || (s === 'RECEIVED');
  };
  const when = { DRAFT: po.summary.createdAt, APPROVED: po.approvedAt, SENT: po.sentAt, RECEIVED: po.receivedAt };
  return (
    <Box sx={{ display: 'flex', alignItems: 'flex-start', my: 2 }}>
      {PIPELINE.map((step, i) => {
        const m = statusMeta(step);
        const Icon = m.icon;
        const on = !!reached(step);
        const current = step === s;
        return (
          <Box key={step} sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative' }}>
            {i > 0 && (
              <Box sx={{ position: 'absolute', top: 15, right: '50%', width: '100%', height: 3, borderRadius: 2, bgcolor: colors.border, overflow: 'hidden' }}>
                <Box sx={{ height: '100%', width: on ? '100%' : 0, bgcolor: m.color, transition: 'width .7s ease', transitionDelay: `${i * 0.12}s` }} />
              </Box>
            )}
            <Box sx={{
              width: 32, height: 32, borderRadius: '50%', display: 'grid', placeItems: 'center', zIndex: 1,
              bgcolor: on ? m.color : '#fff', color: on ? '#fff' : colors.textMuted,
              border: `2px solid ${on ? m.color : colors.border}`, transition: 'all .3s ease',
              animation: current && !stopped && s !== 'RECEIVED' ? `${pulse} 1.8s infinite` : 'none',
            }}>
              <Icon size={15} />
            </Box>
            <Typography sx={{ fontSize: '0.6875rem', fontWeight: 600, mt: 0.5, color: on ? colors.textPrimary : colors.textMuted, textAlign: 'center' }}>
              {m.label}
            </Typography>
            {when[step] && on && (
              <Typography sx={{ fontSize: '0.625rem', color: colors.textMuted }}>{fmtDateTime(when[step])}</Typography>
            )}
          </Box>
        );
      })}
    </Box>
  );
};

const PurchaseOrderDrawer = ({
  open, po, loading, onClose, onEdit, onApprove, onSend, onReceive, onCancel, onDelete, onPrint, canEdit, canApprove,
}) => {
  const s = po?.summary;
  const pct = s && s.units ? Math.round((s.receivedUnits / s.units) * 100) : 0;
  return (
    <Drawer anchor="right" open={open} onClose={onClose} PaperProps={{ sx: { width: { xs: '100%', sm: 560 } } }}>
      {loading || !po ? (
        <Box sx={{ p: 3 }}>
          <Skeleton height={40} /><Skeleton height={120} /><Skeleton height={240} />
        </Box>
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <Box sx={{
            p: 2.5, pb: 1.5, color: '#fff',
            background: `linear-gradient(135deg, ${colors.primary} 0%, #3A6DB0 60%, ${statusMeta(s.status).color} 140%)`,
          }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <Box>
                <Typography sx={{ fontSize: '0.75rem', opacity: 0.8, letterSpacing: '.08em' }}>PURCHASE ORDER</Typography>
                <Typography sx={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.01em' }}>{s.poNumber}</Typography>
                <Typography sx={{ fontSize: '0.875rem', opacity: 0.9 }}>{s.supplierName || 'No supplier yet'}</Typography>
              </Box>
              <Box sx={{ display: 'flex', gap: 0.5 }}>
                <Tooltip title="Print / PDF"><IconButton onClick={onPrint} sx={{ color: '#fff' }}><Printer size={18} /></IconButton></Tooltip>
                <IconButton onClick={onClose} sx={{ color: '#fff' }}><X size={18} /></IconButton>
              </Box>
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', mt: 1.5 }}>
              <Box sx={{ bgcolor: '#fff', borderRadius: 999 }}><PoStatusChip status={s.status} /></Box>
              <Typography sx={{ fontSize: '1.375rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(s.total)}</Typography>
            </Box>
          </Box>

          <Box sx={{ flex: 1, overflowY: 'auto', p: 2.5, pt: 1 }}>
            <Timeline po={po} />

            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 1.5, mb: 2 }}>
              {[['Ordered', fmtDate(s.orderDate)], ['Expected', fmtDate(s.expectedDate)], ['Deliver to', po.warehouseName || 'Default']].map(([k, v]) => (
                <Box key={k} sx={{ p: 1.25, borderRadius: 2, bgcolor: colors.canvas, border: `1px solid ${colors.border}` }}>
                  <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>{k}</Typography>
                  <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: k === 'Expected' && s.overdue ? colors.danger : colors.textPrimary }}>
                    {v}{k === 'Expected' && s.overdue ? ' · overdue' : ''}
                  </Typography>
                </Box>
              ))}
            </Box>

            <Box sx={{ mb: 2 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                <Typography sx={{ fontSize: '0.75rem', fontWeight: 600 }}>Received</Typography>
                <Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary }}>{s.receivedUnits} / {s.units} units · {pct}%</Typography>
              </Box>
              <LinearProgress variant="determinate" value={pct}
                sx={{ height: 9, borderRadius: 5, bgcolor: colors.successSoft, '& .MuiLinearProgress-bar': { borderRadius: 5, background: `linear-gradient(90deg, ${colors.success}, #5FB48C)` } }} />
            </Box>

            {(po.supplierEmail || po.supplierPhone || po.supplierAddress) && (
              <Box sx={{ mb: 2, p: 1.5, borderRadius: 2, border: `1px solid ${colors.border}` }}>
                <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted, mb: 0.5, textTransform: 'uppercase', letterSpacing: '.06em' }}>Supplier</Typography>
                {po.supplierContact && <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{po.supplierContact}</Typography>}
                {[[Mail, po.supplierEmail], [Phone, po.supplierPhone], [MapPin, po.supplierAddress]].filter(([, v]) => v).map(([I, v]) => (
                  <Box key={v} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontSize: '0.8125rem', color: colors.textSecondary }}>
                    <I size={13} /> {v}
                  </Box>
                ))}
              </Box>
            )}

            <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700, mb: 1 }}>Lines</Typography>
            {po.lines.map((l) => {
              const lp = l.quantity ? (l.receivedQty / l.quantity) * 100 : 0;
              return (
                <Box key={l.id} sx={{ py: 1, borderBottom: `1px dashed ${colors.border}` }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography noWrap sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{l.componentName}</Typography>
                      <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>
                        {l.itemCode} · {l.quantity} × {formatCurrency(l.unitPrice)} {l.taxPercent ? `+ ${l.taxPercent}% tax` : ''} · on hand {l.onHand}
                      </Typography>
                    </Box>
                    <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, whiteSpace: 'nowrap' }}>{formatCurrency(l.lineTotal)}</Typography>
                  </Box>
                  <LinearProgress variant="determinate" value={lp}
                    sx={{ mt: 0.75, height: 4, borderRadius: 2, bgcolor: colors.border, '& .MuiLinearProgress-bar': { bgcolor: lp >= 100 ? colors.success : colors.warning } }} />
                </Box>
              );
            })}
            <Box sx={{ mt: 1.5, ml: 'auto', width: 240 }}>
              {[['Subtotal', po.subtotal], ['Tax', po.taxAmount]].map(([k, v]) => (
                <Box key={k} sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', color: colors.textSecondary }}><span>{k}</span><span>{formatCurrency(v)}</span></Box>
              ))}
              <Box sx={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, mt: 0.5 }}><span>Total</span><span>{formatCurrency(s.total)}</span></Box>
            </Box>

            {po.receipts.length > 0 && (
              <>
                <Divider sx={{ my: 2 }} />
                <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700, mb: 1 }}>Deliveries</Typography>
                {po.receipts.map((r, i) => (
                  <Box key={i} sx={{ display: 'flex', gap: 1.25, alignItems: 'flex-start', mb: 1 }}>
                    <Box sx={{ width: 26, height: 26, borderRadius: '50%', bgcolor: colors.successSoft, color: colors.success, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                      <Truck size={13} />
                    </Box>
                    <Box>
                      <Typography sx={{ fontSize: '0.8125rem' }}><b>{r.quantity}</b> × {r.componentName}{r.warehouseName ? ` → ${r.warehouseName}` : ''}</Typography>
                      <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>{fmtDateTime(r.at)} · {r.by}</Typography>
                    </Box>
                  </Box>
                ))}
              </>
            )}
            {po.notes && (
              <Box sx={{ mt: 2, p: 1.5, borderRadius: 2, bgcolor: colors.accentSoft, fontSize: '0.8125rem' }}>{po.notes}</Box>
            )}
            <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted, mt: 2 }}>
              Created by {po.createdBy || '—'}{po.approvedBy ? ` · approved by ${po.approvedBy}` : ''}
            </Typography>
          </Box>

          <Box sx={{ p: 2, borderTop: `1px solid ${colors.border}`, display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            {s.status === 'DRAFT' && canEdit && <Button startIcon={<Pencil size={15} />} onClick={onEdit}>Edit</Button>}
            {s.status === 'DRAFT' && canEdit && <Button color="error" startIcon={<Trash2 size={15} />} onClick={onDelete}>Delete</Button>}
            {['DRAFT', 'APPROVED', 'SENT', 'PARTIAL'].includes(s.status) && canEdit && (
              <Button color="error" startIcon={<Ban size={15} />} onClick={onCancel}>{s.status === 'PARTIAL' ? 'Close short' : 'Cancel'}</Button>
            )}
            <Box sx={{ flex: 1 }} />
            {s.status === 'DRAFT' && canApprove && <Button variant="contained" startIcon={<BadgeCheck size={15} />} onClick={onApprove}>Approve</Button>}
            {s.status === 'APPROVED' && canEdit && <Button variant="contained" startIcon={<Send size={15} />} onClick={onSend}>Mark sent</Button>}
            {['APPROVED', 'SENT', 'PARTIAL'].includes(s.status) && canEdit && (
              <Button variant="contained" color="success" startIcon={<PackageCheck size={15} />} onClick={onReceive}>Receive</Button>
            )}
          </Box>
        </Box>
      )}
    </Drawer>
  );
};

export default PurchaseOrderDrawer;
