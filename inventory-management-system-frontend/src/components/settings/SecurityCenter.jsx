import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Chip, Skeleton, Slider, Switch, TextField, Tooltip, Typography,
} from '@mui/material';
import { keyframes } from '@mui/system';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck, ShieldAlert, Smartphone, KeyRound, Hourglass, Globe2, CheckCircle2, AlertCircle, Save, RotateCcw,
  Plus, X, Users, Activity, CircleCheck, CircleX, Wifi,
} from 'lucide-react';
import { getSecurityCenter, saveSecurityPolicy } from '../../api/securityCenterApi';
import { useAuth } from '../../auth/AuthContext';
import useCountUp from '../../hooks/useCountUp';
import { formatShortDateTime } from '../../utils/dates';
import { colors, fade } from '../../theme/tokens';

const rise = keyframes`from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; }`;
const glow = keyframes`0%, 100% { box-shadow: 0 0 0 0 var(--glow); } 50% { box-shadow: 0 0 0 10px transparent; }`;

const CHECK_ICONS = { OWNERS_2FA: Smartphone, REQUIRE_2FA: ShieldCheck, PASSWORDS: KeyRound, IDLE: Hourglass, COVERAGE: Users, NETWORK: Globe2 };
const CHECK_TARGET = { OWNERS_2FA: 'twofa', REQUIRE_2FA: 'twofa', PASSWORDS: 'passwords', IDLE: 'idle', COVERAGE: 'twofa', NETWORK: 'network' };
const EVENT_LABELS = {
  OK: 'Signed in', OK_2FA: 'Signed in with two-step', BAD_PASSWORD: 'Wrong password', BAD_CODE: 'Wrong two-step code',
  DISABLED: 'Account disabled', IP_BLOCKED: 'Blocked network', LOCKED: 'Locked out',
};

const grade = (score) => (score >= 85 ? { label: 'Excellent', color: colors.success }
  : score >= 60 ? { label: 'Good', color: '#2F6DB5' }
    : score >= 35 ? { label: 'Fair', color: colors.warning } : { label: 'Needs attention', color: colors.danger });

const showIp = (ip) => (ip === '0:0:0:0:0:0:0:1' || ip === '::1' || ip === '127.0.0.1' ? 'this computer' : ip || 'unknown address');

const samePolicy = (a, b) => a && b && a.requireTwoFactor === b.requireTwoFactor && a.minPasswordLength === b.minPasswordLength
  && a.requireMixed === b.requireMixed && a.idleTimeoutMinutes === b.idleTimeoutMinutes
  && (a.allowedIps || []).join('|') === (b.allowedIps || []).join('|');

const CardHead = ({ icon: Icon, color, title, sub, right }) => (
  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, mb: 1.75 }}>
    <Box sx={{ width: 38, height: 38, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: fade(color, 0.12), color, flexShrink: 0 }}>
      <Icon size={19} />
    </Box>
    <Box sx={{ flex: 1, minWidth: 0 }}>
      <Typography sx={{ fontWeight: 750, fontSize: '0.9375rem' }}>{title}</Typography>
      <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{sub}</Typography>
    </Box>
    {right}
  </Box>
);

/** Settings → Security (E4): the owner's view of the company's security, and its policy. */
const SecurityCenter = ({ notify }) => {
  const { email, policy: myPolicy } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [ipDraft, setIpDraft] = useState('');
  const [flash, setFlash] = useState(null);

  const load = useCallback(async () => {
    try {
      const d = await getSecurityCenter();
      setData(d);
      setDraft(d.policy);
    } catch (e) {
      notify(e.response?.data?.message || 'Could not load security settings', 'error');
    }
  }, [notify]);
  useEffect(() => { load(); }, [load]);

  const score = useCountUp(data?.score || 0, 1200);
  const g = grade(data?.score || 0);
  const dirty = data && draft && !samePolicy(data.policy, draft);
  const me = useMemo(() => data?.people?.find((p) => p.email === email), [data, email]);
  const meWithout2fa = me && !me.twoFactor;

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const jump = (key) => {
    const el = document.getElementById(`sec-${CHECK_TARGET[key]}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setFlash(CHECK_TARGET[key]);
    setTimeout(() => setFlash(null), 1600);
  };
  const addIp = (value) => {
    const v = (value ?? ipDraft).trim();
    if (!v || draft.allowedIps.includes(v)) return;
    set({ allowedIps: [...draft.allowedIps, v] });
    setIpDraft('');
  };

  const save = async () => {
    setSaving(true);
    try {
      const d = await saveSecurityPolicy(draft);
      setData(d);
      setDraft(d.policy);
      notify('Security policy saved');
    } catch (e) {
      notify(e.response?.data?.message || 'Could not save', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!data || !draft) {
    return (
      <Box>
        <Skeleton variant="rounded" height={190} sx={{ borderRadius: 3 }} />
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2, mt: 2 }}>
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} variant="rounded" height={180} sx={{ borderRadius: 3 }} />)}
        </Box>
      </Box>
    );
  }

  const total = data.people.length;
  const cardSx = (key, color) => ({
    p: 2.25, borderRadius: 3, bgcolor: colors.paper, border: `1.5px solid ${flash === key ? color : colors.border}`,
    transition: 'border-color .3s, box-shadow .3s', boxShadow: flash === key ? `0 0 0 4px ${fade(color, 0.18)}` : 'none',
    animation: `${rise} .45s ease both`,
  });

  return (
    <Box sx={{ pb: dirty ? 9 : 0 }}>
      {/* ---- score + checklist ---- */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '300px 1fr' }, gap: 2, mb: 2.5 }}>
        <Box sx={{ p: 3, borderRadius: 3, textAlign: 'center', color: '#fff', position: 'relative', overflow: 'hidden', animation: `${rise} .45s ease both`,
          background: `linear-gradient(150deg, ${g.color}, #16223d)` }}>
          <Box sx={{ position: 'absolute', width: 220, height: 220, borderRadius: '50%', top: -110, right: -80, bgcolor: 'rgba(255,255,255,.07)' }} />
          <Typography sx={{ fontSize: '0.75rem', fontWeight: 800, letterSpacing: '.08em', opacity: 0.85 }}>SECURITY SCORE</Typography>
          <Box sx={{ '--glow': 'rgba(255,255,255,.25)', position: 'relative', width: 150, height: 150, mx: 'auto', mt: 2, borderRadius: '50%',
            display: 'grid', placeItems: 'center', animation: `${glow} 2.8s ease-in-out infinite`,
            background: `conic-gradient(#fff ${score * 3.6}deg, rgba(255,255,255,.18) 0)` }}>
            <Box sx={{ width: 126, height: 126, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: fade('#16223d', 0.72) }}>
              <Box>
                <Typography sx={{ fontSize: '2.5rem', fontWeight: 800, lineHeight: 1 }}>{Math.round(score)}</Typography>
                <Typography sx={{ fontSize: '0.75rem', opacity: 0.8 }}>out of 100</Typography>
              </Box>
            </Box>
          </Box>
          <Typography sx={{ fontWeight: 800, fontSize: '1.125rem', mt: 2 }}>{g.label}</Typography>
          <Typography sx={{ fontSize: '0.8125rem', opacity: 0.85 }}>
            {data.failedLast7Days ? `${data.failedLast7Days} failed sign-in${data.failedLast7Days === 1 ? '' : 's'} in the last 7 days` : 'No failed sign-ins in the last 7 days'}
          </Typography>
        </Box>
        <Box sx={{ p: 2, minWidth: 0, borderRadius: 3, bgcolor: colors.paper, border: `1px solid ${colors.border}`, animation: `${rise} .45s ease both`, animationDelay: '.05s' }}>
          <Typography sx={{ fontWeight: 750, mb: 1.25, px: 0.5 }}>Checklist</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }, gap: 1 }}>
            {data.checks.map((c, i) => {
              const Icon = CHECK_ICONS[c.key] || ShieldCheck;
              const tone = c.ok ? colors.success : colors.warning;
              return (
                <Box key={c.key} sx={{ display: 'flex', gap: 1.25, alignItems: 'center', p: 1.25, borderRadius: 2, border: `1px solid ${fade(tone, 0.3)}`,
                  bgcolor: fade(tone, 0.05), animation: `${rise} .4s ease both`, animationDelay: `${0.1 + i * 0.05}s` }}>
                  <Box sx={{ position: 'relative', color: tone }}>
                    <Icon size={20} />
                    <Box sx={{ position: 'absolute', right: -6, bottom: -6, bgcolor: colors.paper, borderRadius: '50%', lineHeight: 0 }}>
                      {c.ok ? <CheckCircle2 size={13} color={colors.success} /> : <AlertCircle size={13} color={colors.warning} />}
                    </Box>
                  </Box>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700 }}>{c.label}</Typography>
                    <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted }} noWrap title={c.detail}>{c.detail}</Typography>
                  </Box>
                  {c.ok
                    ? <Typography sx={{ fontSize: '0.72rem', fontWeight: 800, color: colors.success }}>+{c.weight}</Typography>
                    : <Button size="small" onClick={() => jump(c.key)} sx={{ minWidth: 0, fontWeight: 700 }}>Fix · +{c.weight}</Button>}
                </Box>
              );
            })}
          </Box>
        </Box>
      </Box>

      {/* ---- policy cards ---- */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2 }}>
        <Box id="sec-twofa" sx={cardSx('twofa', '#2F6DB5')}>
          <CardHead icon={Smartphone} color="#2F6DB5" title="Two-step sign-in" sub="A code from an authenticator app, on top of the password"
            right={<Switch checked={draft.requireTwoFactor} onChange={(e) => set({ requireTwoFactor: e.target.checked })} />} />
          <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', mb: 0.75 }}>
            <span>{draft.requireTwoFactor ? 'Required for everyone' : 'Optional — each person decides'}</span>
            <b>{data.withTwoFactor} of {total} set up</b>
          </Box>
          <Box sx={{ height: 8, borderRadius: 999, bgcolor: fade('#2F6DB5', 0.12), overflow: 'hidden' }}>
            <Box sx={{ height: '100%', width: `${total ? (data.withTwoFactor / total) * 100 : 0}%`, bgcolor: '#2F6DB5', borderRadius: 999, transition: 'width .8s' }} />
          </Box>
          {draft.requireTwoFactor && !data.policy.requireTwoFactor && (
            <Alert severity={meWithout2fa ? 'warning' : 'info'} sx={{ mt: 1.5, fontSize: '0.8125rem' }}
              action={meWithout2fa && <Button size="small" color="inherit" onClick={() => navigate('/account/security')}>Set up mine</Button>}>
              {meWithout2fa
                ? 'You have not set it up yourself — after saving, you will be asked to do it before anything else.'
                : `${total - data.withTwoFactor} ${total - data.withTwoFactor === 1 ? 'person' : 'people'} will be asked to set it up at their next click.`}
            </Alert>
          )}
        </Box>

        <Box id="sec-passwords" sx={cardSx('passwords', '#7E6CC4')}>
          <CardHead icon={KeyRound} color="#7E6CC4" title="Password rules" sub="Applies to new and changed passwords" />
          <Typography sx={{ fontSize: '0.8125rem' }}>Minimum length: <b>{draft.minPasswordLength} characters</b></Typography>
          <Slider value={draft.minPasswordLength} min={8} max={24} step={1} marks={[{ value: 8, label: '8' }, { value: 12, label: '12' }, { value: 16, label: '16' }, { value: 24, label: '24' }]}
            onChange={(_, v) => set({ minPasswordLength: v })} sx={{ color: '#7E6CC4', mx: 1, width: 'calc(100% - 16px)' }} />
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 0.5 }}>
            <Typography sx={{ fontSize: '0.8125rem' }}>Require upper- and lower-case letters and a number</Typography>
            <Switch checked={draft.requireMixed} onChange={(e) => set({ requireMixed: e.target.checked })} />
          </Box>
          <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted, mt: 0.5 }}>
            Common passwords (like “password123”) and passwords containing the person&apos;s email name are always refused.
          </Typography>
        </Box>

        <Box id="sec-idle" sx={cardSx('idle', '#D9822B')}>
          <CardHead icon={Hourglass} color="#D9822B" title="Idle sign-out" sub="Ends sessions left open on shared or unattended computers" />
          <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
            {data.idleChoices.map((m) => {
              const on = draft.idleTimeoutMinutes === m;
              return (
                <Chip key={m} label={m === 0 ? 'Never' : m < 60 ? `${m} min` : `${m / 60} h`} onClick={() => set({ idleTimeoutMinutes: m })}
                  sx={{ fontWeight: 700, bgcolor: on ? '#D9822B' : fade('#D9822B', 0.08), color: on ? '#fff' : '#D9822B', '&:hover': { bgcolor: on ? '#D9822B' : fade('#D9822B', 0.16) } }} />
              );
            })}
          </Box>
          <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted, mt: 1.5 }}>
            A minute before, people see a “Still there?” countdown and can stay signed in with one click.
          </Typography>
        </Box>

        <Box id="sec-network" sx={cardSx('network', '#3C9C9C')}>
          <CardHead icon={Globe2} color="#3C9C9C" title="Allowed networks" sub="Optional: only these addresses can sign in and use the app" />
          <Box sx={{ display: 'flex', gap: 1 }}>
            <TextField size="small" fullWidth placeholder="203.0.113.7 or 203.0.113.0/24" value={ipDraft} onChange={(e) => setIpDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addIp(); } }} />
            <Button variant="outlined" onClick={() => addIp()} startIcon={<Plus size={15} />}>Add</Button>
          </Box>
          <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mt: 1.25, minHeight: 32 }}>
            {draft.allowedIps.length === 0 && <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>Any network (no restriction)</Typography>}
            {draft.allowedIps.map((ip) => (
              <Chip key={ip} label={ip} size="small" onDelete={() => set({ allowedIps: draft.allowedIps.filter((x) => x !== ip) })}
                deleteIcon={<X size={13} />} icon={ip === data.yourIp ? <Wifi size={13} /> : undefined}
                sx={{ fontWeight: 600, fontFamily: 'ui-monospace, Consolas, monospace', bgcolor: fade('#3C9C9C', 0.12), color: '#2b7a7a' }} />
            ))}
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1, flexWrap: 'wrap' }}>
            <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>Your address now: <b>{showIp(data.yourIp)}</b></Typography>
            {!draft.allowedIps.includes(data.yourIp) && (
              <Button size="small" onClick={() => addIp(data.yourIp)} sx={{ fontWeight: 700 }}>Add my address</Button>
            )}
          </Box>
        </Box>
      </Box>

      {/* ---- team + activity ---- */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' }, gap: 2, mt: 2 }}>
        <Box sx={{ p: 2.25, borderRadius: 3, bgcolor: colors.paper, border: `1px solid ${colors.border}`, animation: `${rise} .45s ease both`, animationDelay: '.1s' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
            <Users size={17} color={colors.primary} />
            <Typography sx={{ fontWeight: 750, flex: 1 }}>Team</Typography>
            <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{data.withTwoFactor}/{total} with two-step</Typography>
          </Box>
          {data.people.map((p) => (
            <Box key={p.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, py: 1, borderTop: `1px solid ${colors.border}` }}>
              <Box sx={{ width: 32, height: 32, borderRadius: '50%', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: '0.8125rem',
                bgcolor: fade(p.twoFactor ? colors.success : colors.warning, 0.14), color: p.twoFactor ? colors.success : colors.warning }}>
                {(p.name || p.email).charAt(0).toUpperCase()}
              </Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontSize: '0.8125rem', fontWeight: 650 }} noWrap>{p.name}{p.owner && <Box component="span" sx={{ color: colors.textMuted, fontWeight: 500 }}> · admin</Box>}</Typography>
                <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted }} noWrap>
                  {p.email} · {p.lastSignIn ? `last in ${formatShortDateTime(p.lastSignIn)}` : 'never signed in'}
                </Typography>
              </Box>
              <Chip size="small" icon={p.twoFactor ? <ShieldCheck size={12} /> : <ShieldAlert size={12} />} label={p.twoFactor ? 'Two-step on' : 'Password only'}
                sx={{ height: 22, fontSize: '0.6875rem', fontWeight: 700, bgcolor: fade(p.twoFactor ? colors.success : colors.warning, 0.12),
                  color: p.twoFactor ? colors.success : colors.warning, '& .MuiChip-icon': { color: 'inherit' } }} />
            </Box>
          ))}
        </Box>

        <Box sx={{ p: 2.25, borderRadius: 3, bgcolor: colors.paper, border: `1px solid ${colors.border}`, animation: `${rise} .45s ease both`, animationDelay: '.15s' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
            <Activity size={17} color={colors.primary} />
            <Typography sx={{ fontWeight: 750, flex: 1 }}>Recent sign-in activity</Typography>
          </Box>
          {data.events.length === 0 && <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>No sign-ins recorded yet.</Typography>}
          {data.events.map((e, i) => (
            <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, py: 0.9, borderTop: `1px solid ${colors.border}` }}>
              {e.success ? <CircleCheck size={17} color={colors.success} /> : <CircleX size={17} color={colors.danger} />}
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600 }} noWrap>
                  {EVENT_LABELS[e.event] || e.event} <Box component="span" sx={{ color: colors.textMuted, fontWeight: 500 }}>· {e.email}</Box>
                </Typography>
                <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted }} noWrap>{e.device} · {showIp(e.ip)}</Typography>
              </Box>
              <Tooltip title={formatShortDateTime(e.at)}>
                <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted, whiteSpace: 'nowrap' }}>{formatShortDateTime(e.at)}</Typography>
              </Tooltip>
            </Box>
          ))}
        </Box>
      </Box>

      {/* ---- sticky save bar ---- */}
      {dirty && (
        <Box sx={{ position: 'fixed', bottom: 24, right: { xs: 16, md: 40 }, left: { xs: 16, md: 'auto' }, width: { md: 620 }, zIndex: 1200, display: 'flex', alignItems: 'center', gap: 1.5, p: 1.5, pl: 2.25, borderRadius: 3,
          bgcolor: '#16223d', color: '#fff', boxShadow: '0 18px 40px -18px rgba(0,0,0,.6)', animation: `${rise} .3s ease both` }}>
          <ShieldCheck size={18} />
          <Typography sx={{ flex: 1, fontSize: '0.875rem', fontWeight: 600 }}>You have unsaved security changes</Typography>
          <Button startIcon={<RotateCcw size={15} />} onClick={() => setDraft(data.policy)} sx={{ color: '#fff' }}>Undo</Button>
          <Button variant="contained" startIcon={<Save size={16} />} disabled={saving} onClick={save} sx={{ bgcolor: '#fff', color: '#16223d', '&:hover': { bgcolor: '#e8edf5' } }}>
            {saving ? 'Saving…' : 'Save policy'}
          </Button>
        </Box>
      )}
      {myPolicy?.setupRequired && <Alert severity="warning" sx={{ mt: 2 }}>Set up your own two-step sign-in to keep using the app.</Alert>}
    </Box>
  );
};

export default SecurityCenter;
