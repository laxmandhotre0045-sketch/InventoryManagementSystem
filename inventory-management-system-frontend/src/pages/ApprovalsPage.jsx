import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert, Avatar, Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, InputAdornment,
  MenuItem, Skeleton, Snackbar, Switch, Tab, Tabs, TextField, Tooltip, Typography,
} from '@mui/material';
import { keyframes } from '@mui/system';
import {
  Stamp, CheckCircle2, XCircle, Clock, ShoppingBag, ClipboardList, SlidersHorizontal, Plus, Pencil, Trash2, Lock, Timer, ShieldCheck,
} from 'lucide-react';
import {
  addApprovalRule, approvePurchaseOrder, decideApproval, deleteApprovalRule, getApprovals, saveApprovalRule,
} from '../api/approvalApi';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import { PageHeader, AnimatedNumber } from '../components/ui';
import { formatCurrency } from '../utils/currency';
import { formatShortDateTime } from '../utils/dates';
import { colors, fade } from '../theme/tokens';

const rise = keyframes`from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; }`;
const errText = (e) => e?.response?.data?.message || 'Something went wrong';
const money = (v) => formatCurrency(Number(v || 0));

const DOCS = {
  PURCHASE_ORDER: { label: 'Purchase order', plural: 'Purchase orders', icon: ClipboardList, color: '#3466B5', conditions: ['AMOUNT_ABOVE', 'AUTO_BELOW'] },
  SALES_ORDER: { label: 'Sales order', plural: 'Sales orders', icon: ShoppingBag, color: '#B45FA8', conditions: ['AMOUNT_ABOVE', 'DISCOUNT_ABOVE'] },
  STOCK_ADJUSTMENT: { label: 'Stock adjustment', plural: 'Stock adjustments', icon: SlidersHorizontal, color: '#C98A2E', conditions: ['VALUE_ABOVE'] },
};
const CONDITIONS = {
  AMOUNT_ABOVE: { label: 'Total is over', unit: '₹' },
  DISCOUNT_ABOVE: { label: 'Any line discount is over', unit: '%' },
  VALUE_ABOVE: { label: 'Value at cost is over', unit: '₹' },
  AUTO_BELOW: { label: 'Approve themselves when total is up to', unit: '₹' },
};
const STATUS_COLORS = { APPROVED: colors.success, REJECTED: colors.danger, WITHDRAWN: colors.textMuted };

const sentence = (r) => {
  const d = DOCS[r.docType];
  const lim = CONDITIONS[r.condition].unit === '%' ? `${Number(r.threshold)}%` : money(r.threshold);
  if (r.condition === 'AUTO_BELOW') return <>{d.plural} up to <b>{lim}</b> are <b>approved automatically</b></>;
  const what = r.condition === 'DISCOUNT_ABOVE' ? <>with a discount over <b>{lim}</b></> : r.condition === 'VALUE_ABOVE' ? <>worth over <b>{lim}</b></> : <>over <b>{lim}</b></>;
  return <>{d.plural} {what} need approval by <b>{r.approverRole || 'anyone with the permission'}</b>{r.noSelfApproval && <> — <i>not the person who raised it</i></>}</>;
};

const RequestCard = ({ r, onDecide, delay }) => {
  const d = DOCS[r.docType] || DOCS.SALES_ORDER;
  const Icon = d.icon;
  return (
    <Card sx={{ p: 2, display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap', animation: `${rise} .4s ease both`, animationDelay: `${delay}s`,
      borderLeft: `4px solid ${d.color}` }}>
      <Box sx={{ width: 44, height: 44, borderRadius: 2.5, display: 'grid', placeItems: 'center', bgcolor: fade(d.color, 0.12), color: d.color, flexShrink: 0 }}><Icon size={21} /></Box>
      <Box sx={{ flex: 1, minWidth: 240 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Typography sx={{ fontWeight: 750 }}>{r.title}</Typography>
          <Chip size="small" label={d.label} sx={{ height: 19, fontSize: '0.64rem', fontWeight: 700, bgcolor: fade(d.color, 0.1), color: d.color }} />
          {r.mine && <Chip size="small" label="Yours" sx={{ height: 19, fontSize: '0.64rem' }} />}
        </Box>
        <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary }}>{r.reason}</Typography>
        <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted }}>
          <Clock size={11} style={{ verticalAlign: -1 }} /> {r.requestedBy} · {formatShortDateTime(r.requestedAt)}
        </Typography>
      </Box>
      {r.amount != null && <Typography sx={{ fontWeight: 800, fontSize: '1.1rem' }}>{money(r.amount)}</Typography>}
      {r.canDecide ? (
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button variant="contained" color="success" startIcon={<CheckCircle2 size={16} />} onClick={() => onDecide(r, true)}>Approve</Button>
          {r.docType !== 'PURCHASE_ORDER' && <Button variant="outlined" color="error" startIcon={<XCircle size={16} />} onClick={() => onDecide(r, false)}>Reject</Button>}
        </Box>
      ) : (
        <Tooltip title={r.blockedBecause || ''}>
          <Chip icon={<Lock size={13} />} label={r.mine ? 'Waiting for someone else' : 'Not yours to approve'} sx={{ '& svg': { color: 'inherit' } }} />
        </Tooltip>
      )}
    </Card>
  );
};

const RuleDialog = ({ edit, roles, onClose, onSaved }) => {
  const [f, setF] = useState({});
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!edit) return;
    setErr('');
    setF(edit.id ? { ...edit, threshold: String(edit.threshold), approverRole: edit.approverRole || '' }
      : { docType: edit.docType || 'PURCHASE_ORDER', condition: DOCS[edit.docType || 'PURCHASE_ORDER'].conditions[0], threshold: '', approverRole: 'Owner', noSelfApproval: true, active: true, name: '' });
  }, [edit]);
  if (!edit) return null;
  const conds = DOCS[f.docType]?.conditions || [];
  const unit = CONDITIONS[f.condition]?.unit;
  const save = () => {
    const body = { ...f, threshold: Number(f.threshold) || 0, approverRole: f.approverRole || null };
    (edit.id ? saveApprovalRule(edit.id, body) : addApprovalRule(body)).then(onSaved).catch((e) => setErr(errText(e)));
  };
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><ShieldCheck size={20} color={colors.primary} /> {edit.id ? 'Edit rule' : 'New approval rule'}</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5, mt: 1 }}>
          <TextField select size="small" label="Applies to" value={f.docType || ''}
            onChange={(e) => setF((x) => ({ ...x, docType: e.target.value, condition: DOCS[e.target.value].conditions[0] }))}>
            {Object.entries(DOCS).map(([k, d]) => <MenuItem key={k} value={k}>{d.plural}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="When" value={f.condition || ''} onChange={(e) => setF((x) => ({ ...x, condition: e.target.value }))}>
            {conds.map((c) => <MenuItem key={c} value={c}>{CONDITIONS[c].label}</MenuItem>)}
          </TextField>
          <TextField size="small" type="number" label="Limit" value={f.threshold ?? ''} onChange={(e) => setF((x) => ({ ...x, threshold: e.target.value }))}
            InputProps={{ [unit === '%' ? 'endAdornment' : 'startAdornment']: <InputAdornment position={unit === '%' ? 'end' : 'start'}>{unit}</InputAdornment> }} />
          {f.condition !== 'AUTO_BELOW' ? (
            <TextField select size="small" label="Who may approve" value={f.approverRole ?? ''} onChange={(e) => setF((x) => ({ ...x, approverRole: e.target.value }))}>
              <MenuItem value="">Anyone with the usual permission</MenuItem>
              <MenuItem value="Owner">Owner</MenuItem>
              {roles.map((r) => <MenuItem key={r} value={r}>{r}</MenuItem>)}
            </TextField>
          ) : <Box />}
          <TextField size="small" label="Name (optional)" value={f.name || ''} onChange={(e) => setF((x) => ({ ...x, name: e.target.value }))} sx={{ gridColumn: '1 / -1' }}
            helperText="Left empty, the rule describes itself" />
        </Box>
        {f.condition !== 'AUTO_BELOW' && (
          <FormControlLabel sx={{ mt: 1 }} control={<Switch checked={!!f.noSelfApproval} onChange={(e) => setF((x) => ({ ...x, noSelfApproval: e.target.checked }))} />}
            label="Someone other than the person who raised it must approve" />
        )}
        <FormControlLabel control={<Switch checked={f.active !== false} onChange={(e) => setF((x) => ({ ...x, active: e.target.checked }))} />} label="Rule is on" />
        {err && <Alert severity="error" sx={{ mt: 2 }}>{err}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}><Button onClick={onClose}>Cancel</Button><Button variant="contained" onClick={save}>Save rule</Button></DialogActions>
    </Dialog>
  );
};

/** Approvals (F24): inbox, decisions, and the rules behind them. */
const ApprovalsPage = () => {
  const [params, setParams] = useSearchParams();
  const tab = { history: 1, rules: 2 }[params.get('tab')] || 0;
  const { can } = useAuth();
  const canRules = can(P.SETTINGS_MANAGE);
  const [d, setD] = useState(null);
  const [decide, setDecide] = useState(null);
  const [comment, setComment] = useState('');
  const [rule, setRule] = useState(null);
  const [toast, setToast] = useState('');

  const load = useCallback(() => getApprovals().then(setD).catch(() => setD(false)), []);
  useEffect(() => { load(); }, [load]);

  const doDecide = async () => {
    const { r, yes } = decide;
    setDecide(null);
    try {
      const res = r.docType === 'PURCHASE_ORDER' ? await approvePurchaseOrder(r.docId) : await decideApproval(r.id, { approve: yes, comment });
      setToast(yes ? `Approved${res?.result ? ` — ${res.result}` : ''}` : 'Rejected');
      load();
    } catch (e) { setToast(errText(e)); }
  };

  if (d === false) return <Alert severity="error">Could not load approvals.</Alert>;
  const mine = d ? d.pending.filter((p) => p.canDecide) : [];
  const waiting = d ? d.pending.filter((p) => !p.canDecide) : [];
  const avg = d?.stats?.avgMinutes != null ? Number(d.stats.avgMinutes) : null;

  return (
    <Box>
      <PageHeader title="Approvals" subtitle="What needs your OK, what you're waiting for, and the rules behind it."
        icon={Stamp} breadcrumbs={[{ label: 'Workspace' }, { label: 'Approvals' }]}
        actions={canRules && tab === 2 && <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setRule({ new: true })}>New rule</Button>} />

      {!d ? <Skeleton variant="rounded" height={420} /> : (
        <>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 2 }}>
            {[
              { icon: Stamp, label: 'Needs your OK', value: mine.length, color: mine.length ? '#B45FA8' : colors.success, hint: mine.length ? 'Waiting on you' : 'All clear' },
              { icon: Clock, label: 'Waiting on others', value: waiting.length, color: '#3466B5', hint: 'Requests you cannot decide' },
              { icon: CheckCircle2, label: 'Decided in 30 days', value: Number(d.stats?.approved || 0) + Number(d.stats?.rejected || 0), color: colors.success, hint: `${Number(d.stats?.approved || 0)} approved · ${Number(d.stats?.rejected || 0)} rejected` },
              { icon: Timer, label: 'Average time to decide', value: avg == null ? '—' : avg < 60 ? `${Math.round(avg)} min` : `${(avg / 60).toFixed(1)} h`, color: '#C98A2E', hint: 'From request to decision' },
            ].map((k, i) => (
              <Card key={k.label} sx={{ p: 2, flex: '1 1 190px', animation: `${rise} .45s ease both`, animationDelay: `${i * 0.05}s`, background: `linear-gradient(135deg, ${fade(k.color, 0.1)}, transparent 70%)` }}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: colors.textSecondary }}>{k.label}</Typography>
                  <Box sx={{ width: 34, height: 34, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: fade(k.color, 0.14), color: k.color }}><k.icon size={17} /></Box>
                </Box>
                <Typography sx={{ fontSize: '1.6rem', fontWeight: 800, mt: 0.5, color: k.color }}>{typeof k.value === 'number' ? <AnimatedNumber value={k.value} /> : k.value}</Typography>
                <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{k.hint}</Typography>
              </Card>
            ))}
          </Box>

          <Tabs value={tab} onChange={(_, v) => setParams(v ? { tab: ['', 'history', 'rules'][v] } : {})} sx={{ mb: 2 }}>
            <Tab label={`Inbox (${d.pending.length})`} sx={{ textTransform: 'none' }} />
            <Tab label="History" sx={{ textTransform: 'none' }} />
            <Tab label={`Rules (${d.rules.length})`} sx={{ textTransform: 'none' }} />
          </Tabs>

          {tab === 0 && (d.pending.length === 0 ? (
            <Card sx={{ textAlign: 'center', py: 6, color: colors.textMuted }}>
              <CheckCircle2 size={32} color={colors.success} />
              <Typography sx={{ mt: 1 }}>Nothing waiting for approval.</Typography>
            </Card>
          ) : (
            <Box sx={{ display: 'grid', gap: 1.5 }}>
              {mine.length > 0 && <Typography sx={{ fontWeight: 750, color: '#B45FA8' }}>Needs your OK</Typography>}
              {mine.map((r, i) => <RequestCard key={r.id} r={r} delay={i * 0.04} onDecide={(x, yes) => { setComment(''); setDecide({ r: x, yes }); }} />)}
              {waiting.length > 0 && <Typography sx={{ fontWeight: 750, color: colors.textSecondary, mt: 1 }}>Waiting on someone else</Typography>}
              {waiting.map((r, i) => <RequestCard key={r.id} r={r} delay={i * 0.04} onDecide={() => {}} />)}
            </Box>
          ))}

          {tab === 1 && (
            <Card sx={{ overflow: 'hidden' }}>
              {d.history.length === 0 && <Typography sx={{ p: 3, color: colors.textMuted, textAlign: 'center' }}>No decisions yet.</Typography>}
              {d.history.map((h, i) => {
                const c = STATUS_COLORS[h.status] || colors.textMuted;
                return (
                  <Box key={h.id} sx={{ display: 'flex', gap: 1.5, alignItems: 'center', px: 2, py: 1.25, borderTop: i ? `1px solid ${colors.border}` : 'none' }}>
                    <Avatar sx={{ width: 32, height: 32, bgcolor: fade(c, 0.12), color: c }}>{h.status === 'APPROVED' ? <CheckCircle2 size={16} /> : <XCircle size={16} />}</Avatar>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography noWrap sx={{ fontSize: '0.875rem', fontWeight: 650 }}>{h.title}</Typography>
                      <Typography noWrap sx={{ fontSize: '0.72rem', color: colors.textMuted }}>
                        {h.status.toLowerCase()} by {h.decidedBy} · {formatShortDateTime(h.decidedAt)} · asked by {h.requestedBy}{h.comment ? ` · “${h.comment}”` : ''}
                      </Typography>
                    </Box>
                    {h.amount != null && <Typography sx={{ fontWeight: 700 }}>{money(h.amount)}</Typography>}
                  </Box>
                );
              })}
            </Card>
          )}

          {tab === 2 && (
            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', lg: 'repeat(3, minmax(0,1fr))' } }}>
              {Object.entries(DOCS).map(([k, doc], i) => {
                const list = d.rules.filter((r) => r.docType === k);
                return (
                  <Card key={k} sx={{ p: 2, animation: `${rise} .45s ease both`, animationDelay: `${i * 0.06}s` }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                      <Box sx={{ width: 34, height: 34, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: fade(doc.color, 0.12), color: doc.color }}><doc.icon size={17} /></Box>
                      <Typography sx={{ fontWeight: 750, flex: 1 }}>{doc.plural}</Typography>
                      {canRules && <IconButton size="small" onClick={() => setRule({ new: true, docType: k })}><Plus size={16} /></IconButton>}
                    </Box>
                    {list.length === 0 && <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>{k === 'PURCHASE_ORDER' ? 'Every PO is approved by anyone with Purchases: Approve.' : 'No approval needed.'}</Typography>}
                    {list.map((r) => (
                      <Box key={r.id} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', py: 1, borderTop: `1px solid ${colors.border}`, opacity: r.active ? 1 : 0.5 }}>
                        <Typography sx={{ fontSize: '0.8125rem', flex: 1 }}>{sentence(r)}{!r.active && ' (off)'}</Typography>
                        {canRules && <IconButton size="small" onClick={() => setRule(r)}><Pencil size={14} /></IconButton>}
                        {canRules && <IconButton size="small" onClick={() => deleteApprovalRule(r.id).then(() => { setToast('Rule removed'); load(); })}><Trash2 size={14} /></IconButton>}
                      </Box>
                    ))}
                  </Card>
                );
              })}
            </Box>
          )}
        </>
      )}

      <Dialog open={!!decide} onClose={() => setDecide(null)} maxWidth="xs" fullWidth>
        <DialogTitle>{decide?.yes ? 'Approve' : 'Reject'} — {decide?.r.title}</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary, mb: 2 }}>
            {decide?.yes ? (decide?.r.docType === 'STOCK_ADJUSTMENT' ? 'The stock will be adjusted now.' : decide?.r.docType === 'SALES_ORDER' ? 'The order is confirmed and its stock reserved.' : 'The purchase order can then be sent.')
              : 'The requester is told it was rejected; nothing changes.'}
          </Typography>
          {decide?.r.docType !== 'PURCHASE_ORDER' && <TextField fullWidth size="small" label="Comment (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDecide(null)}>Cancel</Button>
          <Button variant="contained" color={decide?.yes ? 'success' : 'error'} onClick={doDecide}>{decide?.yes ? 'Approve' : 'Reject'}</Button>
        </DialogActions>
      </Dialog>
      <RuleDialog edit={rule?.new ? { docType: rule.docType } : rule} roles={d?.roles || []} onClose={() => setRule(null)}
        onSaved={() => { setRule(null); setToast('Rule saved'); load(); }} />
      <Snackbar open={!!toast} autoHideDuration={4000} onClose={() => setToast('')} message={toast} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
    </Box>
  );
};

export default ApprovalsPage;
