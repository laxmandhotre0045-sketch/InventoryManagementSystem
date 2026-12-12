import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Dialog, Skeleton, Snackbar, Tooltip, Typography } from '@mui/material';
import { keyframes } from '@mui/system';
import {
  Gem, Users, Boxes, MapPinned, Sparkles, Check, X, Crown, Rocket, Sprout, Printer, ShieldCheck,
  CalendarClock, FlaskConical, CreditCard, PartyPopper, Undo2, Receipt, FormInput,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import { useCompanyPrefs } from '../context/CompanyPrefsContext';
import { getBilling, checkoutPlan, cancelPlan, resumePlan, PLAN_COLORS } from '../api/billingApi';
import { formatDate } from '../utils/dates';
import { colors, fade } from '../theme/tokens';

const rise = keyframes`from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; }`;
const grow = keyframes`from { transform: scaleX(0); } to { transform: scaleX(1); }`;
const drift = keyframes`0%, 100% { transform: translate(0, 0); } 50% { transform: translate(18px, -14px); }`;
const fall = keyframes`0% { transform: translateY(-20px) rotate(0); opacity: 1; } 100% { transform: translateY(380px) rotate(540deg); opacity: 0; }`;
const spin = keyframes`to { transform: rotate(360deg); }`;

const rupees = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const PLAN_ICONS = { FREE: Sprout, STARTER: Rocket, GROWTH: Gem, BUSINESS: Crown };
const PLAN_TAGLINES = {
  FREE: 'For trying things out',
  STARTER: 'For a small shop or store',
  GROWTH: 'For growing teams and warehouses',
  BUSINESS: 'Unlimited, for larger companies',
};
const METRICS = [
  { key: 'USERS', label: 'Team members', short: 'team members', icon: Users },
  { key: 'ITEMS', label: 'Items', short: 'items', icon: Boxes },
  { key: 'LOCATIONS', label: 'Locations', short: 'locations', icon: MapPinned },
  { key: 'AI_READS', label: 'AI invoice reads / month', short: 'AI invoice reads a month', icon: Sparkles },
  { key: 'CUSTOM_FIELDS', label: 'Custom fields', short: 'custom fields', icon: FormInput },
];
const MODULE_ROWS = [
  { key: 'PURCHASE_ORDERS', label: 'Purchase orders & reorder planner' },
  { key: 'FAULTS', label: 'Faults & replacements' },
  { key: 'STORAGE_3D', label: 'Storage 3D racks' },
  { key: 'LIBRARY', label: 'Book library' },
];
const limitText = (n) => (n < 0 ? 'Unlimited' : Number(n).toLocaleString('en-IN'));
const STATUS = {
  TRIAL: { label: 'Free trial', color: '#2F6DB5' },
  ACTIVE: { label: 'Active', color: '#3C8C6A' },
  CANCELED: { label: 'Cancels at period end', color: '#D9822B' },
  PAST_DUE: { label: 'Payment due', color: '#C1524A' },
};

// Deterministic confetti so renders stay pure.
const CONFETTI = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37) % 100, delay: ((i * 13) % 10) / 10, color: ['#2F6DB5', '#E08A22', '#3C8C6A', '#B45FA8', '#C1524A', '#7E6CC4'][i % 6],
  size: 6 + (i % 4) * 2, round: i % 3 === 0,
}));

/** Plan & billing (F7): current plan, usage against limits, plans, checkout (test mode) and invoices. */
const BillingPage = () => {
  const { can, companyName } = useAuth();
  const { reload: reloadPrefs, prefs } = useCompanyPrefs();
  const canManage = can(P.SETTINGS_MANAGE);
  const [toast, setToast] = useState(null);
  const showSnackbar = (message, severity = 'success') => setToast({ message, severity });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [yearly, setYearly] = useState(false);
  const [checkout, setCheckout] = useState(null); // plan row being bought
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await getBilling());
      setError('');
    } catch (e) {
      setError(e.response?.data?.message || 'Could not load billing');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const current = data?.plan;
  const order = useMemo(() => (data?.plans || []).map((p) => p.key), [data]);
  const rank = (k) => order.indexOf(k);

  const doCancel = async () => {
    setBusy(true);
    try {
      setData(await cancelPlan());
      await reloadPrefs();
      showSnackbar(data?.status === 'TRIAL' ? 'Trial ended — you are on the Free plan' : 'Your plan will end at the close of this period');
    } catch (e) {
      showSnackbar(e.response?.data?.message || 'Could not cancel', 'error');
    } finally {
      setBusy(false);
    }
  };
  const doResume = async () => {
    setBusy(true);
    try {
      setData(await resumePlan());
      showSnackbar('Welcome back — your plan carries on');
    } catch (e) {
      showSnackbar(e.response?.data?.message || 'Could not resume', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <Alert severity="error">{error}</Alert>;
  if (!data) {
    return (
      <Box>
        <Skeleton variant="rounded" height={190} sx={{ borderRadius: 4 }} />
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(4, 1fr)' }, gap: 2, mt: 2.5 }}>
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} variant="rounded" height={110} sx={{ borderRadius: 3 }} />)}
        </Box>
      </Box>
    );
  }

  const accent = PLAN_COLORS[current] || colors.primary;
  const HeroIcon = PLAN_ICONS[current] || Gem;
  const status = STATUS[data.status] || STATUS.ACTIVE;
  const trialPct = data.status === 'TRIAL' && data.daysLeft != null ? Math.min(1, data.daysLeft / 14) : null;

  return (
    <Box sx={{ maxWidth: 1500, mx: 'auto' }}>
      {data.testMode && (
        <Alert icon={<FlaskConical size={18} />} severity="info" sx={{ mb: 2, borderRadius: 3 }}>
          <b>Test mode.</b> Checkout records a paid invoice and changes your plan, but no card is charged. A live payment gateway plugs in here later.
        </Alert>
      )}

      {/* ---- Hero: current plan ---- */}
      <Box sx={{
        position: 'relative', overflow: 'hidden', borderRadius: 4, p: { xs: 2.5, md: 3.5 }, color: '#fff',
        background: `linear-gradient(125deg, ${accent} 0%, ${fade(accent, 0.75)} 45%, #16223d 100%)`,
        boxShadow: `0 24px 50px -28px ${fade(accent, 0.9)}`, animation: `${rise} .5s ease both`,
      }}>
        <Box sx={{ position: 'absolute', width: 320, height: 320, borderRadius: '50%', right: -80, top: -140, bgcolor: 'rgba(255,255,255,.08)', animation: `${drift} 9s ease-in-out infinite` }} />
        <Box sx={{ position: 'absolute', width: 180, height: 180, borderRadius: '50%', right: 220, bottom: -110, bgcolor: 'rgba(255,255,255,.06)', animation: `${drift} 12s ease-in-out infinite reverse` }} />
        <Box sx={{ position: 'relative', display: 'flex', gap: 3, alignItems: 'center', flexWrap: 'wrap' }}>
          <Box sx={{ width: 76, height: 76, borderRadius: 3.5, display: 'grid', placeItems: 'center', bgcolor: 'rgba(255,255,255,.16)', border: '1px solid rgba(255,255,255,.3)', backdropFilter: 'blur(6px)' }}>
            <HeroIcon size={36} />
          </Box>
          <Box sx={{ flex: 1, minWidth: 240 }}>
            <Typography sx={{ opacity: 0.8, fontSize: '0.8125rem', fontWeight: 600, letterSpacing: '.04em', textTransform: 'uppercase' }}>
              {companyName || 'Your company'} · current plan
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, flexWrap: 'wrap', mt: 0.5 }}>
              <Typography sx={{ fontSize: { xs: '1.75rem', md: '2.25rem' }, fontWeight: 800, lineHeight: 1.1 }}>{data.planLabel}</Typography>
              <Box sx={{ px: 1.25, py: 0.35, borderRadius: 999, fontSize: '0.75rem', fontWeight: 700, bgcolor: '#fff', color: status.color }}>{status.label}</Box>
              {data.cycle && <Box sx={{ px: 1.25, py: 0.35, borderRadius: 999, fontSize: '0.75rem', fontWeight: 700, bgcolor: 'rgba(255,255,255,.18)' }}>{data.cycle === 'YEARLY' ? 'Yearly' : 'Monthly'}</Box>}
            </Box>
            <Typography sx={{ opacity: 0.9, mt: 0.75 }}>
              {data.status === 'TRIAL' && `Everything in ${data.planLabel}, free for ${data.daysLeft} more day${data.daysLeft === 1 ? '' : 's'} — ends ${formatDate(data.trialEndsAt)}. After that you move to Free unless you pick a plan.`}
              {data.status === 'ACTIVE' && data.periodEnd && `Renews on ${formatDate(data.periodEnd)}.`}
              {data.status === 'ACTIVE' && !data.periodEnd && (current === 'FREE' ? 'Free forever — upgrade any time for more room and modules.' : 'Your plan is active.')}
              {data.status === 'CANCELED' && `Your plan stays active until ${formatDate(data.periodEnd)}, then moves to Free.`}
              {data.status === 'PAST_DUE' && `Renewal was due on ${formatDate(data.periodEnd)}. Pay within 7 days to keep your plan.`}
            </Typography>
            {canManage && (
              <Box sx={{ display: 'flex', gap: 1, mt: 2, flexWrap: 'wrap' }}>
                {data.status === 'CANCELED' ? (
                  <Button size="small" disabled={busy} startIcon={<Undo2 size={15} />} onClick={doResume}
                    sx={{ bgcolor: '#fff', color: accent, '&:hover': { bgcolor: 'rgba(255,255,255,.88)' } }}>Keep my plan</Button>
                ) : current !== 'FREE' && (
                  <Button size="small" disabled={busy} onClick={doCancel}
                    sx={{ color: '#fff', border: '1px solid rgba(255,255,255,.4)', '&:hover': { bgcolor: 'rgba(255,255,255,.12)' } }}>
                    {data.status === 'TRIAL' ? 'End trial now' : 'Cancel plan'}
                  </Button>
                )}
              </Box>
            )}
          </Box>
          {trialPct != null && (
            <Tooltip title="Trial days left">
              <Box sx={{ width: 112, height: 112, borderRadius: '50%', display: 'grid', placeItems: 'center',
                background: `conic-gradient(#fff ${trialPct * 360}deg, rgba(255,255,255,.18) 0)`, transition: 'background 1s' }}>
                <Box sx={{ width: 94, height: 94, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: fade('#16223d', 0.75), textAlign: 'center' }}>
                  <Box>
                    <Typography sx={{ fontSize: '1.75rem', fontWeight: 800, lineHeight: 1 }}>{data.daysLeft}</Typography>
                    <Typography sx={{ fontSize: '0.6875rem', opacity: 0.8 }}>days left</Typography>
                  </Box>
                </Box>
              </Box>
            </Tooltip>
          )}
          {trialPct == null && data.periodEnd && (
            <Box sx={{ textAlign: 'center', px: 2.5, py: 1.75, borderRadius: 3, bgcolor: 'rgba(255,255,255,.12)', border: '1px solid rgba(255,255,255,.25)' }}>
              <CalendarClock size={22} />
              <Typography sx={{ fontSize: '1.5rem', fontWeight: 800, lineHeight: 1.1, mt: 0.5 }}>{data.daysLeft}</Typography>
              <Typography sx={{ fontSize: '0.6875rem', opacity: 0.85 }}>days in this period</Typography>
            </Box>
          )}
        </Box>
      </Box>

      {/* ---- Usage meters ---- */}
      <Typography sx={{ fontWeight: 750, fontSize: '1.0625rem', mt: 3.5, mb: 1.5 }}>Usage</Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(5, 1fr)' }, gap: 2 }}>
        {METRICS.map((m, i) => {
          const u = data.usage?.[m.key] || { used: 0, limit: -1 };
          const unlimited = u.limit < 0;
          const pct = unlimited ? 0.08 : Math.min(1, u.limit ? u.used / u.limit : 1);
          const tone = unlimited ? colors.success : pct >= 1 ? colors.danger : pct >= 0.8 ? colors.warning : accent;
          return (
            <Box key={m.key} sx={{ p: 2.25, borderRadius: 3, bgcolor: colors.paper, border: `1px solid ${colors.border}`,
              animation: `${rise} .45s ease both`, animationDelay: `${0.08 + i * 0.06}s`, transition: 'transform .2s, box-shadow .2s',
              '&:hover': { transform: 'translateY(-2px)', boxShadow: `0 14px 28px -20px ${fade(tone, 0.9)}` } }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                <Box sx={{ width: 36, height: 36, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: fade(tone, 0.12), color: tone }}>
                  <m.icon size={18} />
                </Box>
                <Typography sx={{ fontWeight: 650, fontSize: '0.875rem', flex: 1 }}>{m.label}</Typography>
                {!unlimited && pct >= 0.8 && (
                  <Box sx={{ fontSize: '0.6875rem', fontWeight: 700, color: tone, bgcolor: fade(tone, 0.12), px: 0.9, py: 0.2, borderRadius: 999 }}>
                    {pct >= 1 ? 'Full' : 'Almost full'}
                  </Box>
                )}
              </Box>
              <Typography sx={{ mt: 1.5, fontSize: '1.5rem', fontWeight: 800 }}>
                {Number(u.used).toLocaleString('en-IN')}
                <Typography component="span" sx={{ fontSize: '0.875rem', fontWeight: 600, color: colors.textMuted }}> / {limitText(u.limit)}</Typography>
              </Typography>
              <Box sx={{ mt: 1.25, height: 8, borderRadius: 999, bgcolor: fade(tone, 0.12), overflow: 'hidden' }}>
                <Box sx={{ height: '100%', width: `${Math.max(pct * 100, u.used ? 3 : 0)}%`, borderRadius: 999,
                  background: unlimited ? `repeating-linear-gradient(45deg, ${fade(tone, 0.5)} 0 6px, ${fade(tone, 0.25)} 6px 12px)` : `linear-gradient(90deg, ${fade(tone, 0.7)}, ${tone})`,
                  transformOrigin: 'left', animation: `${grow} .9s cubic-bezier(.2,.8,.2,1) both`, animationDelay: `${0.2 + i * 0.08}s` }} />
              </Box>
            </Box>
          );
        })}
      </Box>

      {/* ---- Plans ---- */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 4, mb: 2, flexWrap: 'wrap', gap: 1.5 }}>
        <Box>
          <Typography sx={{ fontWeight: 750, fontSize: '1.0625rem' }}>Plans</Typography>
          <Typography sx={{ color: colors.textMuted, fontSize: '0.8125rem' }}>Prices in rupees, plus {data.gstPercent}% GST. Change or cancel any time.</Typography>
        </Box>
        <Box sx={{ display: 'flex', p: 0.5, borderRadius: 999, bgcolor: colors.paper, border: `1px solid ${colors.border}`, position: 'relative' }}>
          <Box sx={{ position: 'absolute', top: 4, bottom: 4, left: 4, width: 'calc(50% - 4px)', borderRadius: 999, bgcolor: colors.primary,
            transform: yearly ? 'translateX(100%)' : 'none', transition: 'transform .3s cubic-bezier(.2,.8,.2,1)' }} />
          {[false, true].map((y) => (
            <Box key={String(y)} component="button" onClick={() => setYearly(y)}
              sx={{ position: 'relative', zIndex: 1, border: 0, bgcolor: 'transparent', cursor: 'pointer', px: 1, py: 0.85, width: 172,
                fontWeight: 700, fontSize: '0.8125rem', color: yearly === y ? '#fff' : colors.textSecondary, transition: 'color .3s', fontFamily: 'inherit' }}>
              {y ? 'Yearly · 2 months free' : 'Monthly'}
            </Box>
          ))}
        </Box>
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(4, 1fr)' }, gap: 2, pt: 1 }}>
        {(data.plans || []).map((p, i) => {
          const c = PLAN_COLORS[p.key];
          const Icon = PLAN_ICONS[p.key];
          const isCurrent = p.key === current && data.status !== 'TRIAL';
          const isTrialPlan = p.key === current && data.status === 'TRIAL';
          const popular = p.key === 'GROWTH';
          const price = yearly ? p.yearly : p.monthly;
          const up = rank(p.key) > rank(current);
          return (
            <Box key={p.key} sx={{
              position: 'relative', p: 2.5, pt: 3, borderRadius: 4, bgcolor: colors.paper, display: 'flex', flexDirection: 'column',
              border: `${popular || isCurrent ? 2 : 1}px solid ${popular || isCurrent ? c : colors.border}`,
              boxShadow: popular ? `0 22px 44px -28px ${fade(c, 0.9)}` : 'none',
              animation: `${rise} .5s ease both`, animationDelay: `${0.15 + i * 0.07}s`, transition: 'transform .25s, box-shadow .25s',
              '&:hover': { transform: 'translateY(-4px)', boxShadow: `0 26px 50px -28px ${fade(c, 0.95)}` },
            }}>
              {(popular || isCurrent || isTrialPlan) && (
                <Box sx={{ position: 'absolute', top: -12, left: 20, px: 1.25, py: 0.3, borderRadius: 999, fontSize: '0.6875rem', fontWeight: 800,
                  letterSpacing: '.03em', color: '#fff', bgcolor: isCurrent || isTrialPlan ? colors.success : c }}>
                  {isCurrent ? 'YOUR PLAN' : isTrialPlan ? 'ON TRIAL' : 'MOST POPULAR'}
                </Box>
              )}
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                <Box sx={{ width: 42, height: 42, borderRadius: 2.5, display: 'grid', placeItems: 'center', color: '#fff', background: `linear-gradient(135deg, ${c}, ${fade(c, 0.6)})` }}>
                  <Icon size={20} />
                </Box>
                <Box>
                  <Typography sx={{ fontWeight: 800, fontSize: '1.125rem' }}>{p.label}</Typography>
                  <Typography sx={{ color: colors.textMuted, fontSize: '0.75rem' }}>{PLAN_TAGLINES[p.key]}</Typography>
                </Box>
              </Box>
              <Box sx={{ mt: 2.25, display: 'flex', alignItems: 'baseline', gap: 0.75 }}>
                <Typography key={`${p.key}-${yearly}`} sx={{ fontSize: '2rem', fontWeight: 800, animation: `${rise} .35s ease both` }}>
                  {price ? rupees(price) : '₹0'}
                </Typography>
                <Typography sx={{ color: colors.textMuted, fontSize: '0.8125rem' }}>{price ? (yearly ? '/ year' : '/ month') : 'forever'}</Typography>
              </Box>
              <Typography sx={{ color: colors.success, fontSize: '0.75rem', fontWeight: 650, minHeight: 18 }}>
                {yearly && price ? `Save ${rupees(p.monthly * 2)} vs monthly` : ''}
              </Typography>
              <Box sx={{ mt: 1.5, display: 'grid', gap: 0.9, flex: 1 }}>
                {METRICS.map((m) => (
                  <Box key={m.key} sx={{ display: 'flex', alignItems: 'center', gap: 1, fontSize: '0.8125rem' }}>
                    <m.icon size={14} color={c} />
                    <span><b>{limitText(p.limits[m.key])}</b> {m.short}</span>
                  </Box>
                ))}
                {MODULE_ROWS.map((r) => {
                  const has = !p.excludedModules.includes(r.key);
                  return (
                    <Box key={r.key} sx={{ display: 'flex', alignItems: 'center', gap: 1, fontSize: '0.8125rem', color: has ? 'inherit' : colors.textMuted }}>
                      {has ? <Check size={14} color={colors.success} /> : <X size={14} />}
                      <span style={{ textDecoration: has ? 'none' : 'line-through' }}>{r.label}</span>
                    </Box>
                  );
                })}
              </Box>
              <Box sx={{ mt: 2.5 }}>
                {isCurrent ? (
                  <Button fullWidth disabled variant="outlined">Current plan</Button>
                ) : p.key === 'FREE' ? (
                  <Button fullWidth variant="outlined" disabled={!canManage || busy || current === 'FREE'} onClick={doCancel}>
                    {current === 'FREE' ? 'Current plan' : 'Move to Free'}
                  </Button>
                ) : (
                  <Button fullWidth variant={popular || up ? 'contained' : 'outlined'} disabled={!canManage}
                    onClick={() => setCheckout(p)}
                    sx={popular || up ? { bgcolor: c, '&:hover': { bgcolor: c, filter: 'brightness(1.08)' } } : { color: c, borderColor: fade(c, 0.5) }}>
                    {isTrialPlan ? `Keep ${p.label}` : up ? `Upgrade to ${p.label}` : `Switch to ${p.label}`}
                  </Button>
                )}
              </Box>
            </Box>
          );
        })}
      </Box>
      {!canManage && (
        <Typography sx={{ color: colors.textMuted, fontSize: '0.8125rem', mt: 1.5 }}>Only your company admin can change the plan.</Typography>
      )}

      {/* ---- Invoices ---- */}
      <Box sx={{ mt: 4, borderRadius: 4, bgcolor: colors.paper, border: `1px solid ${colors.border}`, overflow: 'hidden', animation: `${rise} .5s ease both`, animationDelay: '.3s' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 2.5, py: 2, borderBottom: `1px solid ${colors.border}` }}>
          <Receipt size={18} color={colors.primary} />
          <Typography sx={{ fontWeight: 750 }}>Invoices</Typography>
          <Typography sx={{ color: colors.textMuted, fontSize: '0.8125rem' }}>· {data.invoices.length}</Typography>
        </Box>
        {data.invoices.length === 0 ? (
          <Box sx={{ p: 4, textAlign: 'center', color: colors.textMuted }}>
            <Receipt size={30} style={{ opacity: 0.5 }} />
            <Typography sx={{ mt: 1, fontSize: '0.875rem' }}>No invoices yet — they appear here after your first payment.</Typography>
          </Box>
        ) : (
          <Box sx={{ overflowX: 'auto' }}>
            <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem',
              '& th': { textAlign: 'left', fontWeight: 650, color: colors.textMuted, px: 2.5, py: 1.25, bgcolor: fade(colors.primary, 0.03), whiteSpace: 'nowrap' },
              '& td': { px: 2.5, py: 1.4, borderTop: `1px solid ${colors.border}`, whiteSpace: 'nowrap' },
              '& tbody tr:hover': { bgcolor: fade(colors.primary, 0.03) } }}>
              <thead><tr><th>Invoice</th><th>Date</th><th>Plan</th><th>Period</th><th>Amount</th><th>GST</th><th>Total</th><th>Status</th><th /></tr></thead>
              <tbody>
                {data.invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td style={{ fontWeight: 700 }}>{inv.number}</td>
                    <td>{formatDate(inv.createdAt)}</td>
                    <td><Box component="span" sx={{ color: PLAN_COLORS[inv.plan], fontWeight: 700 }}>{inv.planLabel}</Box> · {inv.cycle === 'YEARLY' ? 'Yearly' : 'Monthly'}</td>
                    <td>{formatDate(inv.periodStart)} – {formatDate(inv.periodEnd)}</td>
                    <td>{rupees(inv.amount)}</td>
                    <td>{rupees(inv.taxAmount)}</td>
                    <td style={{ fontWeight: 700 }}>{rupees(inv.total)}</td>
                    <td><Box component="span" sx={{ px: 1, py: 0.25, borderRadius: 999, fontWeight: 700, fontSize: '0.6875rem', bgcolor: fade(colors.success, 0.14), color: colors.success }}>{inv.status}</Box></td>
                    <td><Button size="small" startIcon={<Printer size={14} />} onClick={() => printInvoice(inv, companyName, prefs)}>Print</Button></td>
                  </tr>
                ))}
              </tbody>
            </Box>
          </Box>
        )}
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 2, color: colors.textMuted, fontSize: '0.75rem' }}>
        <ShieldCheck size={14} /> Downgrading never deletes data — if you are over a limit you just can&apos;t add more until you make room.
      </Box>

      <CheckoutDialog plan={checkout} yearly={yearly} gst={data.gstPercent} testMode={data.testMode} onClose={() => setCheckout(null)}
        onDone={async (result) => { await load(); await reloadPrefs(); showSnackbar(`You're on ${result.planLabel} — invoice ${result.invoiceNumber}`); }} />
      <Snackbar open={!!toast} autoHideDuration={4000} onClose={() => setToast(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        {toast ? <Alert severity={toast.severity} variant="filled" onClose={() => setToast(null)}>{toast.message}</Alert> : undefined}
      </Snackbar>
    </Box>
  );
};

/** Order summary → "processing" → success with confetti. */
const CheckoutDialog = ({ plan, yearly, gst, testMode, onClose, onDone }) => {
  const [stage, setStage] = useState('review'); // review | paying | done
  const [err, setErr] = useState('');
  const [result, setResult] = useState(null);
  const open = !!plan;
  useEffect(() => { if (open) { setStage('review'); setErr(''); setResult(null); } }, [open]);
  if (!plan) return null;
  const c = PLAN_COLORS[plan.key];
  const amount = yearly ? plan.yearly : plan.monthly;
  const tax = Math.round(amount * gst) / 100;
  const total = amount + tax;

  const pay = async () => {
    setStage('paying');
    setErr('');
    try {
      const [res] = await Promise.all([checkoutPlan(plan.key, yearly ? 'YEARLY' : 'MONTHLY'), new Promise((r) => setTimeout(r, 1200))]);
      const r = { ...res, planLabel: plan.label };
      setResult(r);
      setStage('done');
      onDone(r);
    } catch (e) {
      setErr(e.response?.data?.message || 'Payment could not be completed');
      setStage('review');
    }
  };

  return (
    <Dialog open={open} onClose={stage === 'paying' ? undefined : onClose} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
      {stage === 'done' ? (
        <Box sx={{ position: 'relative', p: 4, textAlign: 'center', overflow: 'hidden', minHeight: 320 }}>
          {CONFETTI.map((p, i) => (
            <Box key={i} sx={{ position: 'absolute', top: 0, left: `${p.left}%`, width: p.size, height: p.round ? p.size : p.size * 1.6,
              borderRadius: p.round ? '50%' : 1, bgcolor: p.color, animation: `${fall} 2.2s ease-in ${p.delay}s both`, pointerEvents: 'none' }} />
          ))}
          <Box sx={{ width: 76, height: 76, mx: 'auto', mt: 2, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: fade(c, 0.14), color: c, animation: `${rise} .4s ease both` }}>
            <PartyPopper size={36} />
          </Box>
          <Typography sx={{ fontSize: '1.375rem', fontWeight: 800, mt: 2 }}>Welcome to {plan.label}!</Typography>
          <Typography sx={{ color: colors.textSecondary, mt: 1 }}>
            Paid {rupees(result?.total)} · invoice <b>{result?.invoiceNumber}</b>. Your new limits and modules are live now.
          </Typography>
          <Button variant="contained" sx={{ mt: 3, bgcolor: c, '&:hover': { bgcolor: c } }} onClick={onClose}>Done</Button>
        </Box>
      ) : (
        <>
          <Box sx={{ p: 3, color: '#fff', background: `linear-gradient(135deg, ${c}, #16223d)` }}>
            <Typography sx={{ opacity: 0.8, fontSize: '0.75rem', fontWeight: 700, letterSpacing: '.05em' }}>CHECKOUT</Typography>
            <Typography sx={{ fontSize: '1.375rem', fontWeight: 800 }}>{plan.label} · {yearly ? 'Yearly' : 'Monthly'}</Typography>
          </Box>
          <Box sx={{ p: 3 }}>
            {[[`${plan.label} plan (${yearly ? '12 months' : '1 month'})`, rupees(amount)], [`GST ${gst}%`, rupees(tax)]].map(([k, v]) => (
              <Box key={k} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.75, fontSize: '0.875rem', color: colors.textSecondary }}><span>{k}</span><span>{v}</span></Box>
            ))}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', pt: 1.25, mt: 0.75, borderTop: `1px dashed ${colors.border}`, fontWeight: 800, fontSize: '1.0625rem' }}>
              <span>Total today</span><span>{rupees(total)}</span>
            </Box>
            {testMode && (
              <Box sx={{ mt: 2, p: 1.5, borderRadius: 2.5, display: 'flex', gap: 1, alignItems: 'center', bgcolor: fade(colors.warning, 0.1), color: colors.warning, fontSize: '0.8125rem', fontWeight: 600 }}>
                <FlaskConical size={16} /> Test mode — no card is charged.
              </Box>
            )}
            {err && <Alert severity="error" sx={{ mt: 2 }}>{err}</Alert>}
            <Box sx={{ display: 'flex', gap: 1.25, mt: 3 }}>
              <Button onClick={onClose} disabled={stage === 'paying'}>Back</Button>
              <Button fullWidth variant="contained" disabled={stage === 'paying'} onClick={pay}
                startIcon={stage === 'paying' ? <CircularProgress size={16} sx={{ color: '#fff', animation: `${spin} 1s linear infinite` }} /> : <CreditCard size={16} />}
                sx={{ bgcolor: c, '&:hover': { bgcolor: c, filter: 'brightness(1.08)' } }}>
                {stage === 'paying' ? 'Processing…' : `Pay ${rupees(total)}`}
              </Button>
            </Box>
          </Box>
        </>
      )}
    </Dialog>
  );
};

/** Prints a GST invoice for a plan payment in a new window. */
const printInvoice = (inv, companyName, prefs) => {
  const w = window.open('', '_blank', 'width=820,height=900');
  if (!w) return;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  w.document.write(`<!doctype html><html><head><title>${esc(inv.number)}</title><style>
    body{font-family:Segoe UI,Arial,sans-serif;color:#1f2937;margin:40px}h1{margin:0;color:#22497F}
    .row{display:flex;justify-content:space-between;gap:24px;margin-top:24px}.muted{color:#6b7280;font-size:13px}
    table{width:100%;border-collapse:collapse;margin-top:28px}th,td{padding:10px;border-bottom:1px solid #e5e7eb;text-align:left}
    th{background:#f3f6fb;font-size:13px}.r{text-align:right}.tot td{font-weight:700;font-size:16px;border-bottom:0}
    .badge{display:inline-block;padding:3px 10px;border-radius:99px;background:#dcfce7;color:#166534;font-weight:700;font-size:12px}
  </style></head><body>
    <div class="row" style="margin-top:0"><div><h1>SensoVibe Inventory</h1><div class="muted">Tax invoice · subscription</div></div>
    <div style="text-align:right"><div style="font-size:20px;font-weight:700">${esc(inv.number)}</div><div class="muted">${esc(formatDate(inv.createdAt))}</div><span class="badge">${esc(inv.status)}</span></div></div>
    <div class="row"><div><div class="muted">Billed to</div><b>${esc(companyName)}</b><div class="muted">${esc(prefs?.address)}</div>${prefs?.taxNumber ? `<div class="muted">GSTIN ${esc(prefs.taxNumber)}</div>` : ''}</div>
    <div style="text-align:right"><div class="muted">Payment reference</div><b>${esc(inv.paymentRef)}</b></div></div>
    <table><thead><tr><th>Description</th><th>Period</th><th class="r">Amount</th></tr></thead><tbody>
      <tr><td>${esc(inv.planLabel)} plan · ${inv.cycle === 'YEARLY' ? 'Yearly' : 'Monthly'}</td><td>${esc(formatDate(inv.periodStart))} – ${esc(formatDate(inv.periodEnd))}</td><td class="r">${rupees(inv.amount)}</td></tr>
      <tr><td>GST @ ${Number(inv.taxPercent)}%</td><td></td><td class="r">${rupees(inv.taxAmount)}</td></tr>
      <tr class="tot"><td>Total</td><td></td><td class="r">${rupees(inv.total)}</td></tr>
    </tbody></table>
    <p class="muted" style="margin-top:40px">Thank you for your business.</p>
    </body></html>`);
  w.document.close();
  // Printed from here rather than an inline script, which the Content-Security-Policy blocks.
  w.focus();
  setTimeout(() => w.print(), 300);
};

export default BillingPage;
