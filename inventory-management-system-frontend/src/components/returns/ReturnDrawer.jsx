import { useEffect, useState } from 'react';
import {
  Drawer, Box, Typography, IconButton, Button, Skeleton, TextField, Alert, Collapse,
} from '@mui/material';
import { keyframes } from '@mui/system';
import { X, BadgeIndianRupee, PackageCheck, PackageX, Truck, Flame, Check, MapPin, FileText } from 'lucide-react';
import { settleStockReturn } from '../../api/stockReturnApi';
import { formatCurrency } from '../../utils/currency';
import { colors, fade } from '../../theme/tokens';
import { KIND_META, REASON_COLORS, RETURN_STATUS } from './returnStatus';

const pop = keyframes`0% { transform: scale(.6); opacity: 0; } 70% { transform: scale(1.12); } 100% { transform: scale(1); opacity: 1; }`;
const fmt = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

const OUTCOMES = [
  { value: 'CREDITED', label: 'Credit note received', hint: 'Supplier credited the value. No stock change.', icon: BadgeIndianRupee, color: RETURN_STATUS.CREDITED.color },
  { value: 'REPLACED', label: 'Replacement received', hint: 'The same parts came back as new stock.', icon: PackageCheck, color: RETURN_STATUS.REPLACED.color },
  { value: 'REJECTED', label: 'Return rejected', hint: 'Supplier sent the parts back. They go back into stock.', icon: PackageX, color: RETURN_STATUS.REJECTED.color },
];

/** Two-step story of a return: sent → settled. Scrap has one step. */
const Steps = ({ s }) => {
  const scrap = s.kind === 'SCRAP';
  const st = RETURN_STATUS[s.status] || RETURN_STATUS.SENT;
  const steps = scrap
    ? [{ label: 'Scrapped', at: s.createdAt, by: s.createdBy, color: st.color, done: true, icon: Flame }]
    : [
      { label: 'Sent to supplier', at: s.createdAt, by: s.createdBy, color: KIND_META.SUPPLIER.color, done: true, icon: Truck },
      { label: s.status === 'SENT' ? 'Waiting for supplier' : st.label, at: s.settledAt, by: s.settledBy, color: st.color, done: s.status !== 'SENT', icon: Check },
    ];
  return (
    <Box sx={{ display: 'flex', gap: 0, my: 2 }}>
      {steps.map((x, i) => (
        <Box key={x.label} sx={{ flex: 1, position: 'relative', textAlign: 'center' }}>
          {i > 0 && (
            <Box sx={{ position: 'absolute', top: 15, right: '50%', width: '100%', height: 3, borderRadius: 2, bgcolor: colors.border, overflow: 'hidden' }}>
              <Box sx={{ height: '100%', width: x.done ? '100%' : '35%', bgcolor: x.done ? x.color : colors.warning, transition: 'width .8s ease' }} />
            </Box>
          )}
          <Box sx={{
            width: 32, height: 32, mx: 'auto', borderRadius: '50%', display: 'grid', placeItems: 'center', position: 'relative', zIndex: 1,
            bgcolor: x.done ? x.color : colors.paper, color: x.done ? '#fff' : colors.warning, border: `2px solid ${x.done ? x.color : colors.warning}`,
            animation: `${pop} .5s ease both`, animationDelay: `${i * 0.15}s`,
          }}>
            <x.icon size={15} />
          </Box>
          <Typography sx={{ fontSize: '0.75rem', fontWeight: 650, mt: 0.75 }}>{x.label}</Typography>
          {x.at && <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>{fmt(x.at)} · {x.by}</Typography>}
        </Box>
      ))}
    </Box>
  );
};

const ReturnDrawer = ({ open, detail, loading, canSettle, onClose, onSettled }) => {
  const [outcome, setOutcome] = useState(null);
  const [credit, setCredit] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const s = detail?.summary;

  useEffect(() => {
    setOutcome(null);
    setNote('');
    setError('');
    setCredit(s ? String(s.value ?? '') : '');
  }, [s?.id, s?.status, s?.value]); // eslint-disable-line react-hooks/exhaustive-deps

  const settle = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await settleStockReturn(s.id, { outcome, note, creditAmount: outcome === 'CREDITED' && credit !== '' ? Number(credit) : null });
      onSettled(res);
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const kind = s ? KIND_META[s.kind] : KIND_META.SUPPLIER;
  const st = s ? RETURN_STATUS[s.status] || RETURN_STATUS.SENT : RETURN_STATUS.SENT;
  return (
    <Drawer anchor="right" open={open} onClose={onClose} PaperProps={{ sx: { width: { xs: '100%', sm: 560 } } }}>
      {loading || !detail ? (
        <Box sx={{ p: 3 }}><Skeleton height={40} /><Skeleton height={120} /><Skeleton height={240} /></Box>
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <Box sx={{ p: 2.5, pb: 2, color: '#fff', background: `linear-gradient(135deg, ${kind.color} 0%, ${st.color} 130%)` }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <Box>
                <Typography sx={{ fontSize: '0.75rem', opacity: 0.85, letterSpacing: '.08em', textTransform: 'uppercase' }}>{kind.label}</Typography>
                <Typography sx={{ fontSize: '1.5rem', fontWeight: 700 }}>{s.number}</Typography>
                <Typography sx={{ fontSize: '0.875rem', opacity: 0.92 }}>{s.kind === 'SCRAP' ? s.reasonLabel : s.supplierName}</Typography>
              </Box>
              <IconButton onClick={onClose} sx={{ color: '#fff' }}><X size={18} /></IconButton>
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', mt: 1.5 }}>
              <Box sx={{ px: 1.25, py: 0.25, borderRadius: 999, bgcolor: 'rgba(255,255,255,.22)', fontSize: '0.75rem', fontWeight: 650 }}>{st.label}</Box>
              <Box sx={{ textAlign: 'right' }}>
                <Typography sx={{ fontSize: '1.375rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(s.value)}</Typography>
                {s.creditAmount != null && <Typography sx={{ fontSize: '0.75rem', opacity: 0.9 }}>Credit {formatCurrency(s.creditAmount)}</Typography>}
              </Box>
            </Box>
          </Box>

          <Box sx={{ flex: 1, overflowY: 'auto', p: 2.5, pt: 0.5 }}>
            <Steps s={s} />
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 1.5, mb: 2 }}>
              {[
                ['Reason', <Box component="span" key="r" sx={{ color: REASON_COLORS[s.reason] }}>{s.reasonLabel}</Box>],
                ['From', <Box component="span" key="w" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}><MapPin size={12} />{s.warehouseName || 'Default'}</Box>],
                ['Reference', s.reference || '—'],
              ].map(([k, v]) => (
                <Box key={k} sx={{ p: 1.25, borderRadius: 2, bgcolor: colors.canvas, border: `1px solid ${colors.border}` }}>
                  <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>{k}</Typography>
                  <Typography component="div" sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{v}</Typography>
                </Box>
              ))}
            </Box>

            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: colors.textMuted, letterSpacing: '.06em', textTransform: 'uppercase', mb: 1 }}>
              {s.units} unit{s.units === 1 ? '' : 's'} · {s.lineCount} part{s.lineCount === 1 ? '' : 's'}
            </Typography>
            <Box sx={{ border: `1px solid ${colors.border}`, borderRadius: 2, overflow: 'hidden', mb: 2 }}>
              {detail.lines.map((l, i) => (
                <Box key={l.id} sx={{ display: 'flex', gap: 1.5, alignItems: 'center', px: 1.5, py: 1.1, borderTop: i ? `1px solid ${colors.border}` : 'none' }}>
                  <Box sx={{ minWidth: 38, height: 26, borderRadius: 1.5, display: 'grid', placeItems: 'center', bgcolor: fade(kind.color, 0.12), color: kind.color, fontWeight: 700, fontSize: '0.8125rem' }}>
                    {l.quantity}
                  </Box>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography noWrap sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{l.componentName}</Typography>
                    <Typography noWrap sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>
                      {l.itemCode}{l.category ? ` · ${l.category}` : ''}{l.note ? ` · “${l.note}”` : ''}
                    </Typography>
                  </Box>
                  <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{l.value != null ? formatCurrency(l.value) : '—'}</Typography>
                </Box>
              ))}
            </Box>

            {(detail.notes || detail.settleNote) && (
              <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: colors.canvas, border: `1px solid ${colors.border}`, mb: 2, display: 'flex', gap: 1 }}>
                <FileText size={15} color={colors.textMuted} style={{ marginTop: 2 }} />
                <Box>
                  {detail.notes && <Typography sx={{ fontSize: '0.8125rem' }}>{detail.notes}</Typography>}
                  {detail.settleNote && <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary }}>Outcome: {detail.settleNote}</Typography>}
                </Box>
              </Box>
            )}

            {s.status === 'SENT' && canSettle && (
              <Box>
                <Typography sx={{ fontWeight: 650, mb: 1 }}>What did the supplier do?</Typography>
                {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
                <Box sx={{ display: 'grid', gap: 1 }}>
                  {OUTCOMES.map((o) => {
                    const on = outcome === o.value;
                    return (
                      <Box key={o.value} onClick={() => setOutcome(o.value)} sx={{
                        display: 'flex', gap: 1.5, alignItems: 'center', p: 1.25, borderRadius: 2, cursor: 'pointer',
                        border: `1.5px solid ${on ? o.color : colors.border}`, bgcolor: on ? fade(o.color, 0.08) : 'transparent',
                        transition: 'all .15s', '&:hover': { borderColor: o.color },
                      }}>
                        <Box sx={{ width: 34, height: 34, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: fade(o.color, 0.14), color: o.color }}>
                          <o.icon size={17} />
                        </Box>
                        <Box>
                          <Typography sx={{ fontSize: '0.875rem', fontWeight: 650 }}>{o.label}</Typography>
                          <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{o.hint}</Typography>
                        </Box>
                      </Box>
                    );
                  })}
                </Box>
                <Collapse in={!!outcome}>
                  <Box sx={{ display: 'grid', gap: 1.5, mt: 1.5 }}>
                    {outcome === 'CREDITED' && (
                      <TextField size="small" type="number" label="Credit amount (₹)" value={credit} onChange={(e) => setCredit(e.target.value)}
                        helperText={`Return value was ${formatCurrency(s.value)}`} />
                    )}
                    <TextField size="small" label="Note (credit note no., courier…)" value={note} onChange={(e) => setNote(e.target.value)} />
                  </Box>
                </Collapse>
              </Box>
            )}
          </Box>

          {s.status === 'SENT' && canSettle && (
            <Box sx={{ p: 2, borderTop: `1px solid ${colors.border}`, display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
              <Button onClick={onClose}>Later</Button>
              <Button variant="contained" disabled={!outcome || saving} onClick={settle}>{saving ? 'Saving…' : 'Settle return'}</Button>
            </Box>
          )}
        </Box>
      )}
    </Drawer>
  );
};

export default ReturnDrawer;
