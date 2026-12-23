import { useEffect, useMemo, useRef, useState } from 'react';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Box, Button, TextField, Typography, Alert, CircularProgress, InputAdornment, IconButton, Link, Checkbox, FormControlLabel,
  MenuItem, Select, ListSubheader, Tabs, Tab, Menu, Divider, Tooltip, Collapse,
} from '@mui/material';
import { ThemeProvider } from '@mui/material/styles';
import { keyframes } from '@mui/system';
import {
  Mail, Lock, Eye, EyeOff, Smartphone, ArrowLeft, ArrowRight, AlertTriangle, Building2, Zap, Globe, ChevronDown, Box as BoxIcon,
  ShieldCheck, Handshake, Headset, Check, X, UserRound, Plus, KeyRound, Info,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import LoginScene, { SceneHeader } from '../components/auth/LoginScene';
import { APP_VERSION, NAVY, ORANGE, enter, reduced } from '../components/auth/authStyles';
import { buildTheme } from '../theme/theme';
import { cssVariables } from '../theme/tokens';

const REMEMBER_KEY = 'sv-remember-email';
const RECENT_KEY = 'sv-recent-accounts';
const OTHER = '__other';
const lightTheme = buildTheme('light');
/** Short desktop windows (laptops at 768-860 px high): tighten the card so the page fits without scrolling. */
const SHORT = '@media (min-width: 900px) and (max-height: 980px)';
/** Very short desktop windows (768 px laptops): drop the decorative extras from the card. */
const SHORTER = '@media (min-width: 900px) and (max-height: 820px)';

const shake = keyframes`10%, 90% { transform: translateX(-1px); } 20%, 80% { transform: translateX(3px); } 30%, 50%, 70% { transform: translateX(-6px); } 40%, 60% { transform: translateX(6px); }`;
const drift = keyframes`0%, 100% { transform: translate(0, 0); } 50% { transform: translate(-1.5%, 1%); }`;
const swoosh = keyframes`from { stroke-dashoffset: 2400; } to { stroke-dashoffset: 0; }`;

/** Accounts that signed in on this device with "Remember me" ticked — for the company list and Quick Access. */
const readRecent = () => {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(list) ? list.filter((a) => a && a.email) : [];
  } catch { return []; }
};
const writeRecent = (list) => {
  if (list.length) localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 6)));
  else localStorage.removeItem(RECENT_KEY);
};

/**
 * Turns a failed sign-in into an accurate message. Only a 401 means the credentials were wrong;
 * an unreachable or failing API must not send people hunting for a password problem.
 */
const describeLoginError = (err) => {
  const status = err.response?.status;
  if (status === 401) return err.response?.data?.message || 'Invalid email or password.';
  if (status === 400) return err.response?.data?.message || 'Please enter a valid email address and password.';
  if (status === 429) return err.response?.data?.message || 'Too many sign-in attempts. Please wait a moment and try again.';
  if (!err.response) return 'Cannot reach the server. Check that the backend is running, then try again.';
  if (status >= 500) return `The server could not process the sign-in (error ${status}). This is not a password problem — check the backend logs.`;
  return err.response?.data?.message || `Sign-in failed (error ${status}).`;
};

const initials = (s = '') => s.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

// ---- styles -------------------------------------------------------------------------

const labelSx = { fontSize: 14.5, fontWeight: 700, color: '#0B1E45', mb: 0.75, display: 'block', [SHORT]: { fontSize: 13.5, mb: 0.5 } };
const fieldSx = {
  '& .MuiOutlinedInput-root': {
    borderRadius: '10px', bgcolor: '#fff', transition: 'box-shadow .2s ease',
    '& fieldset': { borderColor: '#D5DDEA' },
    '&:hover fieldset': { borderColor: '#9FB3D6' },
    '&.Mui-focused fieldset': { borderColor: '#2F6BD8', borderWidth: '1.5px' },
    '&.Mui-focused': { boxShadow: '0 0 0 4px rgba(47,107,216,.12)' },
  },
  '& .MuiOutlinedInput-input': { py: 1.45, fontSize: 15, [SHORT]: { py: 1.1, fontSize: 14.5 } },
  '& input::placeholder': { color: '#6B7A93', opacity: 0.85 },
};
const adorn = (Icon) => <InputAdornment position="start"><Icon size={19} color="#5B6B86" strokeWidth={1.8} /></InputAdornment>;

const signInSx = {
  height: 52, [SHORT]: { height: 46 }, fontSize: 16.5, fontWeight: 700, borderRadius: '12px', textTransform: 'none', color: '#fff',
  background: `linear-gradient(90deg, ${NAVY} 0%, #15346F 48%, #2A4B8C 70%, ${ORANGE} 100%)`,
  boxShadow: '0 12px 26px -14px rgba(14,42,92,.9)',
  transition: 'filter .25s ease, transform .2s ease, box-shadow .2s ease',
  '&:hover': { filter: 'brightness(1.12) saturate(1.1)', transform: 'translateY(-1px)', boxShadow: '0 16px 30px -14px rgba(244,123,32,.8)', background: `linear-gradient(90deg, ${NAVY} 0%, #15346F 48%, #2A4B8C 70%, ${ORANGE} 100%)` },
  '&.Mui-disabled': { color: 'rgba(255,255,255,.85)', opacity: 0.85 },
  '& .MuiButton-endIcon': { transition: 'transform .2s' },
  '&:hover .MuiButton-endIcon': { transform: 'translateX(4px)' },
};

// ---- small pieces -------------------------------------------------------------------

const MicrosoftLogo = () => (
  <Box component="svg" viewBox="0 0 21 21" sx={{ width: 20, height: 20 }}>
    <rect x="0" y="0" width="10" height="10" fill="#F25022" /><rect x="11" y="0" width="10" height="10" fill="#7FBA00" />
    <rect x="0" y="11" width="10" height="10" fill="#00A4EF" /><rect x="11" y="11" width="10" height="10" fill="#FFB900" />
  </Box>
);
const GoogleLogo = () => (
  <Box component="svg" viewBox="0 0 48 48" sx={{ width: 20, height: 20 }}>
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </Box>
);

const ssoBtnSx = {
  flex: 1, minWidth: 0, height: 48, borderRadius: '11px', textTransform: 'none', fontWeight: 600, fontSize: { xs: 13.5, sm: 15 }, color: '#0B1E45',
  borderColor: '#D5DDEA', bgcolor: '#fff', gap: { xs: 0.75, sm: 1 }, px: { xs: 0.5, sm: 1.5 }, whiteSpace: 'nowrap',
  '& svg': { flexShrink: 0 }, [SHORT]: { height: 42 },
  '&:hover': { borderColor: '#9FB3D6', bgcolor: '#F6F9FE', transform: 'translateY(-1px)' },
  transition: 'transform .2s, background-color .2s, border-color .2s',
};

const TRUST = [
  { icon: ShieldCheck, text: ['Enterprise Grade', 'Security'] },
  { icon: Handshake, text: ['Trusted by', 'Multiple Companies'] },
  { icon: Headset, text: ['24/7 Support'] },
];

const LANGS = [
  { code: 'en', label: 'English', ready: true },
  { code: 'hi', label: 'हिन्दी (Hindi)' },
  { code: 'mr', label: 'मराठी (Marathi)' },
];

const LanguageMenu = () => {
  const [anchor, setAnchor] = useState(null);
  return (
    <>
      <Button onClick={(e) => setAnchor(e.currentTarget)} startIcon={<Globe size={20} strokeWidth={1.8} />} endIcon={<ChevronDown size={16} />}
        aria-haspopup="menu" sx={{ color: NAVY, textTransform: 'none', fontWeight: 600, fontSize: 16, borderRadius: 999, px: 1.5, '&:hover': { bgcolor: 'rgba(255,255,255,.55)' } }}>
        English
      </Button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }} slotProps={{ paper: { sx: { borderRadius: '12px', minWidth: 200, mt: 0.5 } } }}>
        {LANGS.map((l) => (
          <MenuItem key={l.code} disabled={!l.ready} onClick={() => setAnchor(null)} sx={{ fontSize: 14, gap: 1.5, justifyContent: 'space-between' }}>
            {l.label}
            {l.ready ? <Check size={16} color="#2F6BD8" /> : <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: ORANGE }}>Soon</Typography>}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
};

/** Light page backdrop: sky gradient, soft warehouse photo, blue diagonal bands and the orange swoosh. */
const Backdrop = () => (
  <Box aria-hidden sx={{ position: 'absolute', inset: 0, zIndex: 0, overflow: 'hidden', pointerEvents: 'none' }}>
    <Box sx={{ position: 'absolute', inset: 0, background: 'linear-gradient(135deg, #F4F8FE 0%, #E3ECF9 45%, #D4E2F6 100%)' }} />
    <Box sx={{
      position: 'absolute', left: 0, bottom: 0, width: '62%', height: '72%',
      backgroundImage: 'url(/login-bg.jpg)', backgroundSize: '170% auto', backgroundPosition: '0% 100%', backgroundRepeat: 'no-repeat',
      filter: 'blur(1.2px) saturate(1.2)', opacity: 0.7,
      maskImage: 'linear-gradient(to top, #000 35%, transparent 95%), linear-gradient(to right, #000 55%, transparent)',
      maskComposite: 'intersect', WebkitMaskComposite: 'source-in',
      animation: `${drift} 24s ease-in-out infinite`, ...reduced,
    }} />
    {/* blue diagonal bands behind the card */}
    <Box sx={{ position: 'absolute', top: 0, right: { xs: '-40%', md: '6%' }, width: { xs: '70%', md: '30%' }, height: '100%', transform: 'skewX(-28deg)', transformOrigin: 'top',
      background: 'linear-gradient(180deg, rgba(36,86,190,.92) 0%, rgba(47,107,216,.55) 38%, rgba(120,165,235,.12) 70%, transparent 90%)' }} />
    <Box sx={{ position: 'absolute', top: 0, right: { xs: '-10%', md: '36%' }, width: '7%', height: '100%', transform: 'skewX(-28deg)', transformOrigin: 'top',
      background: 'linear-gradient(180deg, rgba(90,140,225,.45), rgba(120,165,235,.08) 60%, transparent)' }} />
    <Box sx={{ position: 'absolute', top: 0, right: '-6%', width: '22%', height: '100%', transform: 'skewX(-28deg)', transformOrigin: 'top',
      background: 'linear-gradient(180deg, rgba(200,220,250,.65), rgba(220,232,250,.2) 60%, transparent)' }} />
    <Box sx={{ position: 'absolute', top: 0, right: { xs: '-40%', md: '6%' }, width: { xs: '70%', md: '30%' }, height: '100%', transform: 'skewX(-28deg)', transformOrigin: 'top', opacity: 0.35,
      backgroundImage: 'radial-gradient(rgba(255,255,255,.55) 1px, transparent 1.2px)', backgroundSize: '16px 16px',
      maskImage: 'linear-gradient(200deg, #000, transparent 60%)' }} />
    {/* orange swoosh */}
    <Box component="svg" viewBox="0 0 1600 200" preserveAspectRatio="none" sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, width: '100%', height: '22%' }}>
      <defs>
        <linearGradient id="svSwoosh" x1="0" x2="1">
          <stop offset="0%" stopColor={ORANGE} stopOpacity="0" />
          <stop offset="35%" stopColor={ORANGE} stopOpacity="0.95" />
          <stop offset="70%" stopColor="#FF9A3D" stopOpacity="1" />
          <stop offset="100%" stopColor="#FF9A3D" stopOpacity="0.2" />
        </linearGradient>
        <linearGradient id="svFloor" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#0E2A5C" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#0B2250" stopOpacity="0.97" />
        </linearGradient>
      </defs>
      <path d="M0,200 L0,118 C380,168 820,150 1180,70 C1360,30 1500,10 1600,0 L1600,200 Z" fill="url(#svFloor)" />
      <Box component="path" d="M0,186 C420,196 860,150 1200,72 C1380,32 1510,14 1600,6" fill="none" stroke="url(#svSwoosh)" strokeWidth="7" strokeLinecap="round"
        sx={{ strokeDasharray: 2400, animation: `${swoosh} 2.4s .3s cubic-bezier(.4,0,.2,1) both`, ...reduced }} />
    </Box>
  </Box>
);

// ---- page -----------------------------------------------------------------------------

const LoginPage = () => {
  const { login, verifyTwoFactor } = useAuth();
  const navigate = useNavigate();
  const passwordRef = useRef(null);
  const emailRef = useRef(null);

  const [tab, setTab] = useState(0);
  const [recent, setRecent] = useState(readRecent);
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState('');
  const [storedReason] = useState(() => {
    const r = sessionStorage.getItem('sv-signout-reason');
    sessionStorage.removeItem('sv-signout-reason');
    return r;
  });
  const signedOutReason = {
    idle: 'You were signed out after a period of inactivity, as your company requires. Sign in again to continue.',
    network: 'Your company only allows access from approved networks, and this network is not one of them.',
  }[useLocation().state?.reason || storedReason];

  const [email, setEmail] = useState(() => localStorage.getItem(REMEMBER_KEY) || '');
  const [company, setCompany] = useState(() => {
    const e = localStorage.getItem(REMEMBER_KEY);
    return readRecent().find((a) => a.email === e)?.companyName || '';
  });
  const [remember, setRemember] = useState(() => !!localStorage.getItem(REMEMBER_KEY));
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState('');
  const [errorKey, setErrorKey] = useState(0);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  // One entry per company for the picker (most recent account first).
  const companies = useMemo(() => {
    const seen = new Map();
    recent.forEach((a) => { if (a.companyName && !seen.has(a.companyName)) seen.set(a.companyName, a); });
    return [...seen.values()];
  }, [recent]);

  useEffect(() => { if (!notice) return undefined; const t = setTimeout(() => setNotice(''), 7000); return () => clearTimeout(t); }, [notice]);

  const pickCompany = (value) => {
    if (value === '__signup') { navigate('/signup'); return; }
    setCompany(value);
    const acct = recent.find((a) => a.companyName === value);
    if (acct) {
      setEmail(acct.email);
      setTimeout(() => passwordRef.current?.focus(), 50);
    } else if (value === OTHER) {
      setTimeout(() => emailRef.current?.focus(), 50);
    }
  };

  const chooseAccount = (acct) => {
    setTab(0);
    setEmail(acct.email);
    setCompany(acct.companyName || '');
    setRemember(true);
    setError('');
    setTimeout(() => passwordRef.current?.focus(), 80);
  };

  const forgetAccount = (acct) => {
    const next = recent.filter((a) => a.email !== acct.email);
    writeRecent(next);
    setRecent(next);
    if (localStorage.getItem(REMEMBER_KEY) === acct.email) localStorage.removeItem(REMEMBER_KEY);
  };

  const finish = (profile) => {
    const addr = (profile?.email || email).trim();
    if (remember) {
      const entry = { email: addr, username: profile?.username || '', companyName: profile?.companyName || '', at: Date.now() };
      writeRecent([entry, ...readRecent().filter((a) => a.email !== addr)]);
    } else {
      writeRecent(readRecent().filter((a) => a.email !== addr));
    }
    setSuccess(true);
    setTimeout(() => navigate('/modules', { replace: true }), 450);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (challenge) {
        finish(await verifyTwoFactor(challenge, code.trim()));
        return;
      }
      if (remember) localStorage.setItem(REMEMBER_KEY, email.trim());
      else localStorage.removeItem(REMEMBER_KEY);
      const result = await login(email, password);
      if (result?.twoFactorRequired) {
        setChallenge(result.challengeToken);
        setCode('');
        return;
      }
      finish(result);
    } catch (err) {
      setError(describeLoginError(err));
      setErrorKey((k) => k + 1);
    } finally {
      setLoading(false);
    }
  };

  const capsCheck = (e) => setCapsLock(!!e.getModifierState?.('CapsLock'));
  const sso = (name) => setNotice(`${name} sign-in is not switched on for your company yet. Sign in with your work email and password — your administrator can ask SensoVibe support to enable single sign-on.`);

  // ---- card body ----------------------------------------------------------------------

  const twoFactorForm = (
    <Box component="form" onSubmit={handleSubmit} sx={{ ...enter(0) }}>
      <Box sx={{ display: 'flex', gap: 1.5, p: 1.75, mb: 2.5, borderRadius: '12px', bgcolor: '#F1F6FF', border: '1px solid #D9E6FB' }}>
        <Smartphone size={22} color="#2F6BD8" style={{ flexShrink: 0 }} />
        <Typography sx={{ fontSize: 13.5, color: '#30415F', lineHeight: 1.5 }}>
          Open your authenticator app and enter the 6-digit code for <b>{email}</b>. Lost your phone? Use one of your backup codes.
        </Typography>
      </Box>
      <Typography component="label" htmlFor="sv-2fa" sx={labelSx}>Verification code</Typography>
      <TextField id="sv-2fa" fullWidth required autoFocus placeholder="123 456 or backup code" value={code}
        onChange={(e) => setCode(e.target.value)}
        inputProps={{ autoComplete: 'one-time-code', maxLength: 12 }}
        InputProps={{ startAdornment: adorn(KeyRound) }}
        sx={{ mb: 2.5, ...fieldSx, '& input': { letterSpacing: '0.2em', fontWeight: 600 } }} />
      <Button type="submit" variant="contained" fullWidth disabled={loading || success || code.trim().length < 6} sx={signInSx}
        endIcon={!loading && !success && <ArrowRight size={19} />}>
        {loading ? <CircularProgress size={22} color="inherit" /> : success ? 'Welcome back!' : 'Verify and sign in'}
      </Button>
      <Button fullWidth startIcon={<ArrowLeft size={16} />} onClick={() => { setChallenge(null); setCode(''); setError(''); setPassword(''); }}
        sx={{ mt: 1, color: '#5B6B86', textTransform: 'none' }}>
        Use a different account
      </Button>
    </Box>
  );

  const companyForm = (
    <Box component="form" onSubmit={handleSubmit}>
      <Typography component="label" id="sv-company-label" sx={labelSx}>Select Your Company</Typography>
      <Select
        fullWidth displayEmpty value={company} onChange={(e) => pickCompany(e.target.value)}
        labelId="sv-company-label"
        IconComponent={(p) => <ChevronDown {...p} size={20} style={{ right: 14, color: '#0B1E45' }} />}
        startAdornment={adorn(Building2)}
        renderValue={(v) => (v
          ? <Typography sx={{ fontSize: 15, color: '#0B1E45' }}>{v === OTHER ? 'Another company' : v}</Typography>
          : <Typography sx={{ fontSize: 15, color: '#6B7A93' }}>Choose your company...</Typography>)}
        MenuProps={{ slotProps: { paper: { sx: { borderRadius: '12px', mt: 0.5 } } } }}
        sx={{ mb: 2, [SHORT]: { mb: 1.5, '& .MuiSelect-select': { py: 1.1 } }, borderRadius: '10px', bgcolor: '#fff', '& .MuiSelect-select': { py: 1.45 }, '& fieldset': { borderColor: '#D5DDEA' },
          '&:hover fieldset': { borderColor: '#9FB3D6 !important' }, '&.Mui-focused': { boxShadow: '0 0 0 4px rgba(47,107,216,.12)' } }}
      >
        {companies.length > 0 && <ListSubheader sx={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '.06em', lineHeight: '32px' }}>ON THIS DEVICE</ListSubheader>}
        {companies.map((a) => (
          <MenuItem key={a.companyName} value={a.companyName} sx={{ gap: 1.5, py: 1 }}>
            <Box sx={{ width: 30, height: 30, borderRadius: '8px', display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 800, color: '#fff', background: `linear-gradient(135deg, #2F6BD8, ${NAVY})` }}>
              {initials(a.companyName)}
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{a.companyName}</Typography>
              <Typography sx={{ fontSize: 12, color: '#6B7A93' }}>{a.email}</Typography>
            </Box>
          </MenuItem>
        ))}
        <MenuItem value={OTHER} sx={{ gap: 1.5, fontSize: 14 }}><Mail size={17} color="#5B6B86" />{companies.length ? 'Another company' : 'My company (sign in with my work email)'}</MenuItem>
        <Divider />
        <MenuItem value="__signup" sx={{ gap: 1.5, fontSize: 14, color: ORANGE, fontWeight: 600 }}><Plus size={17} />Create a new company workspace</MenuItem>
      </Select>

      <Typography component="label" htmlFor="sv-login-email" sx={labelSx}>Work Email</Typography>
      <TextField
        id="sv-login-email" inputRef={emailRef} type="email" fullWidth required placeholder="name@company.com" value={email} autoComplete="username"
        autoFocus={!email} onChange={(e) => setEmail(e.target.value)}
        InputProps={{ startAdornment: adorn(Mail) }} sx={{ mb: 2, [SHORT]: { mb: 1.5 }, ...fieldSx }}
      />

      <Typography component="label" htmlFor="sv-login-password" sx={labelSx}>Password</Typography>
      <TextField
        id="sv-login-password" inputRef={passwordRef} type={showPassword ? 'text' : 'password'} fullWidth required placeholder="Enter your password"
        value={password} autoComplete="current-password" autoFocus={!!email}
        onChange={(e) => setPassword(e.target.value)} onKeyUp={capsCheck} onKeyDown={capsCheck}
        InputProps={{
          startAdornment: adorn(Lock),
          endAdornment: (
            <InputAdornment position="end">
              <IconButton onClick={() => setShowPassword((s) => !s)} edge="end" aria-label={showPassword ? 'Hide password' : 'Show password'} sx={{ color: '#3E4D68' }}>
                {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
              </IconButton>
            </InputAdornment>
          ),
        }}
        sx={fieldSx}
      />
      <Collapse in={capsLock}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: '#B45309', mt: 0.75 }}>
          <AlertTriangle size={14} /><Typography sx={{ fontSize: 12.5, fontWeight: 600 }}>Caps Lock is on</Typography>
        </Box>
      </Collapse>

      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 1, mb: 2, [SHORT]: { mt: 0.5, mb: 1.25 } }}>
        <FormControlLabel
          control={<Checkbox checked={remember} onChange={(e) => setRemember(e.target.checked)} sx={{ color: '#9AA8BF', '&.Mui-checked': { color: NAVY } }} />}
          label={<Typography sx={{ fontSize: 14.5, color: '#1F2F4E' }}>Remember me</Typography>}
          sx={{ ml: '-9px' }}
        />
        <Link component={RouterLink} to="/forgot-password" underline="hover" sx={{ fontSize: 14.5, fontWeight: 600, color: ORANGE }}>Forgot password?</Link>
      </Box>

      <Button type="submit" variant="contained" fullWidth disabled={loading || success}
        endIcon={!loading && !success && <ArrowRight size={20} />}
        sx={{ ...signInSx, ...(success ? { background: 'linear-gradient(90deg, #15803D, #22C55E) !important' } : {}) }}>
        {loading ? <CircularProgress size={22} color="inherit" /> : success ? 'Welcome back!' : 'Sign In'}
      </Button>
    </Box>
  );

  const quickAccess = (
    <Box sx={{ ...enter(0) }}>
      {recent.length ? (
        <>
          <Typography sx={{ fontSize: 13.5, color: '#5B6B86', mb: 1.5 }}>Pick an account saved on this device — you only need its password.</Typography>
          <Box sx={{ display: 'grid', gap: 1.25 }}>
            {recent.map((a) => (
              <Box key={a.email} role="button" tabIndex={0} onClick={() => chooseAccount(a)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); chooseAccount(a); } }}
                sx={{
                  display: 'flex', alignItems: 'center', gap: 1.5, p: 1.5, minWidth: 0, borderRadius: '12px', border: '1px solid #DCE4F0', cursor: 'pointer', bgcolor: '#fff',
                  transition: 'all .2s', '&:hover, &:focus-visible': { borderColor: '#2F6BD8', bgcolor: '#F5F9FF', transform: 'translateX(3px)', outline: 'none' },
                  '&:hover .sv-go': { color: ORANGE, transform: 'translateX(3px)' },
                }}>
                <Box sx={{ width: 42, height: 42, borderRadius: '50%', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 15, color: '#fff', flexShrink: 0,
                  background: `linear-gradient(135deg, ${ORANGE}, #2F6BD8)` }}>
                  {initials(a.username || a.email)}
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontSize: 15, fontWeight: 700, color: '#0B1E45', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.username || a.email}</Typography>
                  <Typography sx={{ fontSize: 12.5, color: '#6B7A93', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {a.companyName ? `${a.companyName} · ` : ''}{a.email}
                  </Typography>
                </Box>
                <Tooltip title="Forget this account on this device">
                  <IconButton size="small" aria-label={`Forget ${a.email}`} onClick={(e) => { e.stopPropagation(); forgetAccount(a); }} sx={{ color: '#9AA8BF', '&:hover': { color: '#DC2626' } }}>
                    <X size={16} />
                  </IconButton>
                </Tooltip>
                <Box className="sv-go" sx={{ color: '#2F6BD8', display: 'grid', transition: 'all .2s' }}><ArrowRight size={19} /></Box>
              </Box>
            ))}
          </Box>
        </>
      ) : (
        <Box sx={{ textAlign: 'center', py: 3, px: 2, borderRadius: '14px', border: '1.5px dashed #CBD7EA', bgcolor: 'rgba(241,246,255,.6)' }}>
          <Box sx={{ width: 54, height: 54, mx: 'auto', mb: 1.5, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: '#E4EDFC', color: '#2F6BD8' }}>
            <UserRound size={26} />
          </Box>
          <Typography sx={{ fontWeight: 700, color: '#0B1E45', mb: 0.5 }}>No saved accounts yet</Typography>
          <Typography sx={{ fontSize: 13.5, color: '#5B6B86', mb: 2, lineHeight: 1.55 }}>
            Sign in once with <b>Remember me</b> ticked and your account appears here for one-tap access next time.
          </Typography>
          <Button variant="outlined" onClick={() => setTab(0)} startIcon={<Building2 size={17} />}
            sx={{ textTransform: 'none', borderRadius: '10px', fontWeight: 700, borderColor: '#C9D6EC', color: NAVY }}>
            Sign in with company account
          </Button>
        </Box>
      )}
      <Typography sx={{ fontSize: 13.5, color: '#5B6B86', textAlign: 'center', mt: 2.5 }}>
        New to SensoVibe?{' '}
        <Link component={RouterLink} to="/signup" underline="hover" sx={{ fontWeight: 700, color: ORANGE }}>Create a company workspace</Link>
      </Typography>
    </Box>
  );

  return (
    <ThemeProvider theme={lightTheme}>
      <Box sx={{
        ...cssVariables('light'), colorScheme: 'light',
        position: 'relative', minHeight: '100dvh', overflowX: 'hidden', isolation: 'isolate', color: '#0B1E45',
        display: 'flex', flexDirection: 'column',
        px: { xs: 2, sm: 3, md: 'clamp(24px, 4vw, 72px)' }, pt: { xs: 2, md: 'clamp(16px, 3.2vh, 40px)' }, pb: { xs: 2, md: 'clamp(10px, 2vh, 22px)' },
      }}>
        <Backdrop />

        {/* top bar */}
        <Box sx={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
          <SceneHeader />
          <LanguageMenu />
        </Box>

        {/* main */}
        <Box sx={{
          position: 'relative', zIndex: 1, flex: 1, minHeight: 0, display: 'grid', alignItems: 'stretch',
          gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) clamp(430px, 35vw, 580px)' }, gap: { md: 'clamp(24px, 4vw, 80px)' },
          py: { xs: 2.5, md: 'clamp(10px, 2vh, 28px)' },
        }}>
          <Box sx={{ display: { xs: 'none', md: 'block' }, minHeight: 0, pt: 'clamp(8px, 3vh, 40px)' }}>
            <LoginScene />
          </Box>

          {/* sign-in card */}
          <Box sx={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
            <Box sx={{
              ...enter(2), width: '100%', borderRadius: '26px', bgcolor: 'rgba(255,255,255,.97)', position: 'relative', overflow: 'hidden',
              p: { xs: 2.5, sm: 4, md: 'clamp(18px, 3vh, 40px) clamp(24px, 2.6vw, 44px)' },
              boxShadow: '0 40px 80px -30px rgba(8,24,60,.55), 0 0 0 1px rgba(255,255,255,.7)',
            }}>
              <Box aria-hidden sx={{ position: 'absolute', top: 0, left: 0, right: 0, height: 4, background: `linear-gradient(90deg, ${NAVY}, #2F6BD8 50%, ${ORANGE})` }} />

              {/* heading */}
              <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1.75, sm: 2.5 }, mb: 'clamp(10px, 2.2vh, 26px)' }}>
                <Box sx={{
                  width: { xs: 56, sm: 76 }, height: { xs: 56, sm: 76 }, borderRadius: { xs: '16px', sm: '20px' }, [SHORT]: { width: 62, height: 62, borderRadius: '17px' }, [SHORTER]: { width: 50, height: 50, borderRadius: '14px', '& svg': { width: 26, height: 26 } }, flexShrink: 0, display: 'grid', placeItems: 'center', color: '#fff',
                  background: `linear-gradient(145deg, #1D4592, ${NAVY})`, boxShadow: '0 14px 28px -12px rgba(14,42,92,.8), inset 0 1px 0 rgba(255,255,255,.15)',
                }}>
                  {challenge ? <Smartphone size={34} strokeWidth={1.7} /> : <BoxIcon size={38} strokeWidth={1.7} />}
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography component="h1" sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1, fontSize: { xs: 23, sm: 'clamp(24px, 1.9vw, 32px)' }, whiteSpace: { sm: 'nowrap' }, fontWeight: 800, letterSpacing: '-0.02em', color: '#0B1E45', lineHeight: 1.15 }}>
                    {challenge ? 'Two-step sign-in' : (
                      <>Welcome to <Box component="img" src="/sensovibe-logo.svg" alt="SensoVibe" sx={{ height: '1.22em', mb: '-0.12em', ml: '-0.15em' }} /></>
                    )}
                  </Typography>
                  <Typography sx={{ fontSize: { xs: 13.5, sm: 'clamp(13.5px, 1vw, 15px)' }, color: '#30415F', mt: 0.5, [SHORTER]: { fontSize: 13, mt: 0.25 } }}>
                    {challenge ? 'One more step to keep your company safe' : 'Sign in to access your inventory management portal'}
                  </Typography>
                </Box>
              </Box>

              {!challenge && (
                <Tabs value={tab} onChange={(_, v) => { setTab(v); setError(''); }} variant="fullWidth"
                  sx={{
                    mb: 'clamp(12px, 2.4vh, 24px)', minHeight: 50, [SHORT]: { minHeight: 44 }, borderBottom: '2px solid #E3E9F3',
                    '& .MuiTab-root': { minHeight: 50, textTransform: 'none', fontSize: { xs: 14, sm: 15.5 }, fontWeight: 600, color: '#3E4D68', gap: 1, whiteSpace: 'nowrap', px: 1, [SHORT]: { minHeight: 44, fontSize: 14.5 } },
                    '& .Mui-selected': { color: `${NAVY} !important`, fontWeight: 700 },
                    '& .MuiTabs-indicator': { height: 3, borderRadius: 3, bgcolor: NAVY, bottom: -2 },
                    '& .MuiTab-iconWrapper': { display: { xs: 'none', sm: 'inline-flex' } },
                  }}>
                  <Tab icon={<Building2 size={19} />} iconPosition="start" label="Company Account" />
                  <Tab icon={<Zap size={19} />} iconPosition="start" label={recent.length ? `Quick Access (${recent.length})` : 'Quick Access'} />
                </Tabs>
              )}

              <Box key={errorKey} sx={{ animation: error ? `${shake} .45s cubic-bezier(.36,.07,.19,.97) both` : 'none' }}>
                {!error && signedOutReason && <Alert severity="info" sx={{ mb: 2, borderRadius: '11px' }}>{signedOutReason}</Alert>}
                {error && <Alert severity="error" sx={{ mb: 2, borderRadius: '11px' }}>{error}</Alert>}
              </Box>

              {challenge ? twoFactorForm : (tab === 0 ? companyForm : quickAccess)}

              {!challenge && tab === 0 && (
                <>
                  <Divider sx={{ my: 'clamp(8px, 1.8vh, 20px)', color: '#3E4D68', fontSize: 14.5, '&::before, &::after': { borderColor: '#E3E9F3' } }}>
                    or continue with
                  </Divider>
                  <Box sx={{ display: 'flex', gap: 1.5 }}>
                    <Button variant="outlined" onClick={() => sso('Microsoft')} sx={ssoBtnSx}><MicrosoftLogo />Microsoft</Button>
                    <Button variant="outlined" onClick={() => sso('Google')} sx={ssoBtnSx}><GoogleLogo />Google</Button>
                    <Button variant="outlined" onClick={() => sso('Company SSO')} sx={ssoBtnSx}><ShieldCheck size={20} color={NAVY} />SSO</Button>
                  </Box>
                  <Collapse in={!!notice}>
                    <Box sx={{ display: 'flex', gap: 1, mt: 1.5, p: 1.25, borderRadius: '10px', bgcolor: '#FFF6EE', border: '1px solid #FBD9BC' }}>
                      <Info size={17} color={ORANGE} style={{ flexShrink: 0, marginTop: 1 }} />
                      <Typography sx={{ fontSize: 12.5, color: '#6B3A12', lineHeight: 1.5 }}>{notice}</Typography>
                    </Box>
                  </Collapse>
                </>
              )}

              {/* trust row */}
              <Box sx={{ display: 'flex', [SHORTER]: { display: 'none' }, justifyContent: 'space-between', mt: 'clamp(14px, 2.6vh, 26px)', pt: 'clamp(10px, 1.8vh, 18px)', borderTop: '1px solid #EEF2F8' }}>
                {TRUST.map((t, i) => (
                  <Box key={t.text[0]} sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, alignItems: 'center', gap: { xs: 0.5, sm: 1 }, flex: 1, justifyContent: 'center', minWidth: 0,
                    borderLeft: i ? '1.5px solid #D5DDEA' : 'none', px: 0.75, textAlign: { xs: 'center', sm: 'left' } }}>
                    <t.icon size={24} color={NAVY} strokeWidth={1.7} style={{ flexShrink: 0 }} />
                    <Typography sx={{ fontSize: { xs: 11, sm: 12 }, color: '#30415F', lineHeight: 1.3 }}>
                      {t.text.map((l) => <Box component="span" key={l} sx={{ display: 'block', whiteSpace: { sm: 'nowrap' } }}>{l}</Box>)}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Box>
          </Box>
        </Box>

        {/* footer */}
        <Box sx={{ position: 'relative', zIndex: 2, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 1,
          color: { xs: '#30415F', md: '#fff' } }}>
          <Typography sx={{ fontSize: 13.5, fontWeight: 500 }}>
            © 2026 SensoVibe Reliability Pvt. Ltd. <Box component="span" sx={{ mx: 1, opacity: 0.6 }}>|</Box> {APP_VERSION}
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Typography sx={{ fontSize: 13.5, fontWeight: 600 }}>One Platform. Multiple Companies. Endless Possibilities.</Typography>
            <Box sx={{ width: 56, height: 2, borderRadius: 2, bgcolor: ORANGE, display: { xs: 'none', sm: 'block' } }} />
          </Box>
        </Box>
      </Box>
    </ThemeProvider>
  );
};

export default LoginPage;
