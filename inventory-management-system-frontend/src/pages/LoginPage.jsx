import { useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Box, Button, TextField, Typography, Alert, CircularProgress, InputAdornment, IconButton, Link, Checkbox, FormControlLabel,
} from '@mui/material';
import { keyframes } from '@mui/system';
import {
  Mail, Lock, Eye, EyeOff, ShieldCheck, KeyRound, UserCheck, Smartphone, ArrowLeft, ArrowRight,
  Cpu, CircuitBoard, Warehouse, Truck, FolderKanban, ShoppingCart, ScanLine, Sparkles, Box as BoxIcon, TrendingUp,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import BrandLogo from '../components/ui/BrandLogo';
import { colors, fade } from '../theme/tokens';

const APP_VERSION = 'v1.5.0';
const HERO_SRC = '/login-hero.jpg';
// Same photo with its caption painted out, for the blurred full-page backdrop.
const BG_SRC = '/login-bg.jpg';
const REMEMBER_KEY = 'sv-remember-email';

// ---- motion -----------------------------------------------------------------------
const kenBurns = keyframes`0% { transform: scale(1.12) translate(0, 0); } 50% { transform: scale(1.22) translate(-2%, -1.5%); } 100% { transform: scale(1.12) translate(0, 0); }`;
const rise = keyframes`from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; }`;
const float = keyframes`0%, 100% { transform: translateY(0); } 50% { transform: translateY(-9px); }`;
const sweep = keyframes`0% { transform: translateX(-130%) skewX(-18deg); } 60%, 100% { transform: translateX(330%) skewX(-18deg); }`;
const scan = keyframes`0% { top: 6%; opacity: 0; } 10% { opacity: 1; } 90% { opacity: 1; } 100% { top: 92%; opacity: 0; }`;
const drift = keyframes`0% { transform: translateY(0); opacity: 0; } 15% { opacity: .9; } 100% { transform: translateY(-110vh); opacity: 0; }`;
const shake = keyframes`10%, 90% { transform: translateX(-1px); } 20%, 80% { transform: translateX(3px); } 30%, 50%, 70% { transform: translateX(-6px); } 40%, 60% { transform: translateX(6px); }`;
const shine = keyframes`0% { background-position: 0% 50%; } 100% { background-position: 200% 50%; }`;

const reduced = { '@media (prefers-reduced-motion: reduce)': { animation: 'none' } };
const enter = (i) => ({ animation: `${rise} .7s cubic-bezier(.2,.7,.2,1) both`, animationDelay: `${0.08 * i}s`, ...reduced });

// What the portal covers — an informative index, not navigation.
const modules = [
  { icon: Cpu, label: 'Equipment', color: '#7E6CC4' },
  { icon: CircuitBoard, label: 'Components', color: '#2F6DB5' },
  { icon: Warehouse, label: 'Warehouse', color: '#3C8C6A' },
  { icon: Truck, label: 'Suppliers', color: '#D9822B' },
  { icon: FolderKanban, label: 'Projects', color: '#C1524A' },
  { icon: ShoppingCart, label: 'Purchases', color: '#3C9C9C' },
];

const trustPoints = [
  { icon: ShieldCheck, label: 'Two-step sign-in' },
  { icon: KeyRound, label: 'Role-based access' },
  { icon: UserCheck, label: 'Audit trail' },
];

// Floating glass callouts around the showcase image.
const callouts = [
  { icon: TrendingUp, title: 'Live stock', sub: 'Every movement, in real time', color: '#3C8C6A', sx: { top: '-1.4em', right: '-1.2em' }, delay: 0 },
  { icon: Sparkles, title: 'AI invoices', sub: 'Read bills in seconds', color: '#7E6CC4', sx: { bottom: '-1.6em', left: '-1.4em' }, delay: 1.2 },
  { icon: ScanLine, title: 'Scan & go', sub: 'Barcodes and QR', color: '#D9822B', sx: { bottom: '2.2em', right: '-2.2em' }, delay: 2.1 },
];

// Specks of light drifting up the page; fixed positions keep renders pure.
const PARTICLES = Array.from({ length: 18 }, (_, i) => ({
  left: (i * 53) % 100, size: 3 + (i % 4), dur: 14 + (i % 5) * 3, delay: -((i * 7) % 20),
}));

/**
 * Turns a failed sign-in into an accurate message.
 *
 * Only a 401 actually means the credentials were wrong. Reporting "Invalid email or
 * password" for every failure hides the common cases — the API being unreachable or
 * erroring — and sends people hunting for a password problem that doesn't exist.
 */
const describeLoginError = (err) => {
  const status = err.response?.status;
  if (status === 401) return err.response?.data?.message || 'Invalid email or password.';
  if (status === 400) return err.response?.data?.message || 'Please enter a valid email address and password.';
  if (status === 429) return err.response?.data?.message || 'Too many sign-in attempts. Please wait a moment and try again.';
  if (!err.response) return 'Cannot reach the server. Check that the backend is running, then try again.';
  if (status >= 500) {
    return `The server could not process the sign-in (error ${status}). `
      + 'This is not a password problem — check the backend logs.';
  }
  return err.response?.data?.message || `Sign-in failed (error ${status}).`;
};

/**
 * Height-driven scaling roots: each panel declares ONE root font size derived from
 * viewport height and every child is sized in `em`, so the page always fits 100dvh
 * without scrolling and keeps its proportions on short screens.
 */
const BRAND_SCALE = 'clamp(9px, min(1.95vh, 1.25vw), 15.5px)';
const FORM_SCALE = 'clamp(12px, 2.3vh, 16px)';

const fieldSx = {
  '& .MuiOutlinedInput-root': {
    borderRadius: '0.75em',
    fontSize: '0.95em',
    bgcolor: fade(colors.paper, 0.7),
    transition: 'box-shadow .2s ease, background-color .2s ease',
    '&:hover': { bgcolor: colors.paper },
    '&.Mui-focused': { bgcolor: colors.paper, boxShadow: `0 0 0 4px ${fade(colors.primary, 0.12)}` },
  },
  '& .MuiOutlinedInput-input': { paddingTop: '0.85em', paddingBottom: '0.85em', fontSize: '1em' },
  '& input::placeholder': { color: colors.textSecondary, opacity: 0.7 },
};

const greetingNow = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

/** The showcase photo with a 3D tilt that follows the pointer, a light sweep and a scanner line. */
const HeroShowcase = () => {
  const ref = useRef(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const onMove = (e) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setTilt({ x: ((e.clientY - r.top) / r.height - 0.5) * -8, y: ((e.clientX - r.left) / r.width - 0.5) * 10 });
  };
  return (
    <Box sx={{ position: 'relative', width: '100%', maxWidth: '36em', perspective: '1200px', ...enter(3) }}>
      <Box
        ref={ref}
        onMouseMove={onMove}
        onMouseLeave={() => setTilt({ x: 0, y: 0 })}
        sx={{
          position: 'relative', borderRadius: '1.2em', overflow: 'hidden', aspectRatio: '746 / 276',
          transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`, transition: 'transform .25s ease-out',
          boxShadow: `0 2em 4em -1.5em ${fade('#16305C', 0.45)}, 0 0 0 1px ${fade('#FFFFFF', 0.6)} inset`,
          border: `1px solid ${fade('#FFFFFF', 0.7)}`,
        }}
      >
        <Box component="img" src={HERO_SRC} alt="Warehouse racking and circuit boards" sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        {/* light sweep */}
        <Box sx={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: '30%', pointerEvents: 'none',
          background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.55), transparent)', animation: `${sweep} 6s ease-in-out infinite`, ...reduced }} />
        {/* scanner line over the electronics */}
        <Box sx={{ position: 'absolute', left: '58%', right: '4%', height: '2px', pointerEvents: 'none',
          background: 'linear-gradient(90deg, transparent, #22D3EE, transparent)', boxShadow: '0 0 12px #22D3EE',
          animation: `${scan} 3.2s ease-in-out infinite`, ...reduced }} />
      </Box>
      {callouts.map((c) => (
        <Box key={c.title} sx={{
          position: 'absolute', ...c.sx, display: 'flex', alignItems: 'center', gap: '0.6em', px: '0.8em', py: '0.55em', borderRadius: '0.9em',
          bgcolor: fade(colors.paper, 0.82), backdropFilter: 'blur(10px)', border: `1px solid ${fade(colors.paper, 0.9)}`,
          boxShadow: `0 0.8em 2em -0.8em ${fade('#16305C', 0.4)}`,
          animation: `${float} 5s ease-in-out infinite`, animationDelay: `${c.delay}s`, ...reduced,
        }}>
          <Box sx={{ width: '2.1em', height: '2.1em', borderRadius: '0.6em', display: 'grid', placeItems: 'center', bgcolor: fade(c.color, 0.14), color: c.color }}>
            <c.icon size="1.1em" />
          </Box>
          <Box>
            <Typography sx={{ fontSize: '0.82em', fontWeight: 700, lineHeight: 1.2 }}>{c.title}</Typography>
            <Typography sx={{ fontSize: '0.7em', color: colors.textSecondary, whiteSpace: 'nowrap' }}>{c.sub}</Typography>
          </Box>
        </Box>
      ))}
    </Box>
  );
};

const LoginPage = () => {
  const { login, verifyTwoFactor } = useAuth();
  // Set when the password was right but the account uses two-step sign-in.
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState('');
  const navigate = useNavigate();
  // Why the last session ended (E4), shown once above the form.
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
  const [remember, setRemember] = useState(() => !!localStorage.getItem(REMEMBER_KEY));
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState('');
  const [errorKey, setErrorKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [greeting, setGreeting] = useState(greetingNow);

  useEffect(() => {
    const t = setInterval(() => setGreeting(greetingNow()), 60000);
    return () => clearInterval(t);
  }, []);

  const finish = () => {
    setSuccess(true);
    // A short beat so the success state registers before the page changes.
    setTimeout(() => navigate('/modules', { replace: true }), 450);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (challenge) {
        await verifyTwoFactor(challenge, code.trim());
        finish();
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
      finish();
    } catch (err) {
      setError(describeLoginError(err));
      setErrorKey((k) => k + 1);
    } finally {
      setLoading(false);
    }
  };

  const capsCheck = (e) => setCapsLock(!!e.getModifierState?.('CapsLock'));

  return (
    <Box sx={{ height: '100dvh', display: 'flex', overflow: 'hidden', position: 'relative', isolation: 'isolate', bgcolor: colors.canvas }}>
      {/* ---- backdrop: the photo, blurred and slowly drifting, under a soft wash ---- */}
      <Box aria-hidden sx={{ position: 'absolute', inset: 0, zIndex: -2, overflow: 'hidden' }}>
        <Box sx={{
          position: 'absolute', inset: '-4%', backgroundImage: `url(${BG_SRC})`, backgroundSize: 'cover', backgroundPosition: 'center',
          filter: 'blur(9px) saturate(1.35) contrast(1.05)', animation: `${kenBurns} 38s ease-in-out infinite`, ...reduced,
        }} />
        <Box sx={{
          position: 'absolute', inset: 0,
          background: [
            `linear-gradient(100deg, ${fade(colors.canvas, 0.42)} 0%, ${fade(colors.canvas, 0.12)} 45%, ${fade(colors.canvas, 0.55)} 68%, ${fade(colors.canvas, 0.8)} 100%)`,
            'radial-gradient(700px 420px at 10% 10%, rgba(96,165,250,.22), transparent 60%)',
            'radial-gradient(600px 380px at 85% 90%, rgba(45,212,191,.16), transparent 60%)',
          ].join(', '),
        }} />
        {/* Dark mode: deepen the photo so light text stays readable. */}
        <Box sx={{ position: 'absolute', inset: 0, display: 'none', '[data-theme="dark"] &': { display: 'block' },
          background: 'linear-gradient(100deg, rgba(10,15,26,.72) 0%, rgba(10,15,26,.55) 50%, rgba(10,15,26,.8) 100%)' }} />
        <Box sx={{ position: 'absolute', inset: 0, opacity: 0.4,
          backgroundImage: `radial-gradient(${fade('#22497F', 0.35)} 1px, transparent 1.2px)`, backgroundSize: '24px 24px',
          maskImage: 'linear-gradient(90deg, #000, transparent 60%)' }} />
        {PARTICLES.map((pt, i) => (
          <Box key={i} sx={{
            position: 'absolute', bottom: '-10px', left: `${pt.left}%`, width: pt.size, height: pt.size, borderRadius: '50%',
            bgcolor: i % 3 === 0 ? '#22D3EE' : '#FFFFFF', boxShadow: `0 0 ${pt.size * 2}px ${i % 3 === 0 ? '#22D3EE' : '#FFFFFF'}`,
            animation: `${drift} ${pt.dur}s linear infinite`, animationDelay: `${pt.delay}s`, ...reduced,
          }} />
        ))}
      </Box>

      {/* ---- left: story + showcase ---- */}
      <Box sx={{
        fontSize: BRAND_SCALE, display: { xs: 'none', md: 'flex' }, flexDirection: 'column', justifyContent: 'center', gap: '2.2em',
        width: { md: '56%' }, px: 'clamp(1.5rem, 5vw, 6rem)', py: '1.6em', color: colors.textPrimary, minHeight: 0, overflow: 'hidden',
      }}>
        <Box sx={{ ...enter(0), alignSelf: 'flex-start', px: '0.9em', py: '0.55em', borderRadius: '0.9em', bgcolor: fade(colors.paper, 0.8), backdropFilter: 'blur(8px)', boxShadow: `0 0.5em 1.5em -0.8em ${fade('#16305C', 0.35)}` }}>
          <BrandLogo width="13em" />
        </Box>

        <Box>
          <Box sx={{ ...enter(1), display: 'inline-flex', alignItems: 'center', gap: '0.5em', px: '0.8em', py: '0.35em', borderRadius: 999, mb: '0.9em',
            bgcolor: fade(colors.paper, 0.7), border: `1px solid ${fade(colors.primary, 0.15)}`, backdropFilter: 'blur(6px)' }}>
            <Box sx={{ width: '0.5em', height: '0.5em', borderRadius: '50%', bgcolor: '#22C55E', boxShadow: '0 0 0 0.25em rgba(34,197,94,.2)' }} />
            <Typography sx={{ fontSize: '0.72em', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: colors.textSecondary }}>
              Track · Manage · Optimize
            </Typography>
          </Box>
          <Typography sx={{ ...enter(2), fontSize: '3em', fontWeight: 800, lineHeight: 1.05, letterSpacing: '-0.035em', maxWidth: '13em' }}>
            Every part, every rack,{' '}
            <Box component="span" sx={{
              background: 'linear-gradient(90deg, #22497F, #2F6DB5, #2AA5A0, #2F6DB5, #22497F)', backgroundSize: '200% auto',
              WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', animation: `${shine} 6s linear infinite`, ...reduced,
              '[data-theme="dark"] &': { backgroundImage: 'linear-gradient(90deg, #60A5FA, #5EEAD4, #93C5FD, #5EEAD4, #60A5FA)' },
            }}>
              always in view.
            </Box>
          </Typography>
          <Typography sx={{ ...enter(2), fontSize: '1.05em', color: colors.textSecondary, mt: '0.7em', maxWidth: '32em', lineHeight: 1.55 }}>
            Stock control, equipment, purchasing and projects in one place, for every location you run.
          </Typography>
        </Box>

        <HeroShowcase />

        <Box sx={{ ...enter(4), display: 'flex', flexWrap: 'wrap', gap: '0.6em', mt: '0.6em', maxWidth: '38em' }}>
          {modules.map((m) => (
            <Box key={m.label} sx={{
              display: 'inline-flex', alignItems: 'center', gap: '0.45em', px: '0.8em', py: '0.45em', borderRadius: 999,
              bgcolor: fade(colors.paper, 0.72), backdropFilter: 'blur(6px)', border: `1px solid ${fade(m.color, 0.22)}`,
              transition: 'transform .2s ease, box-shadow .2s ease, background-color .2s ease', cursor: 'default',
              '&:hover': { transform: 'translateY(-2px)', bgcolor: colors.paper, boxShadow: `0 0.6em 1.4em -0.6em ${fade(m.color, 0.6)}` },
            }}>
              <m.icon size="1em" color={m.color} />
              <Typography sx={{ fontSize: '0.8em', fontWeight: 600 }}>{m.label}</Typography>
            </Box>
          ))}
        </Box>
      </Box>

      {/* ---- right: glass sign-in card ---- */}
      <Box sx={{
        fontSize: FORM_SCALE, width: { xs: '100%', md: '44%' }, flexGrow: 1, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', minHeight: 0, overflowY: 'auto', p: '1.5em',
      }}>
        <Box sx={{ width: '100%', maxWidth: '29em' }}>
          <Box sx={{ display: { xs: 'flex', md: 'none' }, justifyContent: 'center', mb: '1.5em' }}>
            <BrandLogo width="min(14em, 55vw)" />
          </Box>

          <Box key={errorKey} sx={{
            p: '2em', borderRadius: '1.4em', position: 'relative', overflow: 'hidden',
            bgcolor: fade(colors.paper, 0.78), backdropFilter: 'blur(18px) saturate(1.3)',
            border: `1px solid ${fade(colors.paper, 0.9)}`,
            boxShadow: `0 1px 0 ${fade('#FFFFFF', 0.6)} inset, 0 2em 4em -1.5em ${fade('#16305C', 0.35)}`,
            animation: error ? `${shake} .45s cubic-bezier(.36,.07,.19,.97) both` : `${rise} .7s .15s cubic-bezier(.2,.7,.2,1) both`,
            ...reduced,
          }}>
            {/* accent bar */}
            <Box sx={{ position: 'absolute', top: 0, left: 0, right: 0, height: '4px', background: 'linear-gradient(90deg, #22497F, #2F6DB5, #2AA5A0)' }} />

            <Box sx={{ display: 'flex', alignItems: 'center', gap: '0.8em', mb: '1.3em' }}>
              <Box sx={{
                width: '2.8em', height: '2.8em', borderRadius: '0.9em', display: 'grid', placeItems: 'center', color: '#fff', flexShrink: 0,
                background: success ? 'linear-gradient(135deg, #22C55E, #16A34A)' : 'linear-gradient(135deg, #22497F, #2F6DB5)',
                boxShadow: `0 0.6em 1.2em -0.5em ${fade('#22497F', 0.7)}`, transition: 'background .3s',
              }}>
                {challenge ? <Smartphone size="1.3em" /> : success ? <UserCheck size="1.3em" /> : <BoxIcon size="1.3em" />}
              </Box>
              <Box>
                <Typography sx={{ fontSize: '0.8em', color: colors.textMuted, fontWeight: 600 }}>{greeting} 👋</Typography>
                <Typography sx={{ fontSize: '1.55em', fontWeight: 800, letterSpacing: '-0.025em', lineHeight: 1.15 }}>
                  {challenge ? 'Two-step sign-in' : success ? 'Signing you in…' : 'Welcome back'}
                </Typography>
              </Box>
            </Box>
            <Typography sx={{ fontSize: '0.88em', color: colors.textSecondary, mb: '1.2em', lineHeight: 1.5 }}>
              {challenge
                ? 'Open your authenticator app and enter the 6-digit code for this account. Lost your phone? Use one of your backup codes.'
                : 'Sign in with your company account to continue.'}
            </Typography>

            {!error && signedOutReason && <Alert severity="info" sx={{ mb: '1em', fontSize: '0.82em', borderRadius: '0.75em' }}>{signedOutReason}</Alert>}
            {error && <Alert severity="error" sx={{ mb: '1em', fontSize: '0.82em', borderRadius: '0.75em' }}>{error}</Alert>}

            {challenge && (
              <Box component="form" onSubmit={handleSubmit}>
                <Typography sx={{ fontSize: '0.85em', fontWeight: 600, mb: '0.45em' }}>Verification code</Typography>
                <TextField
                  fullWidth required autoFocus placeholder="123 456 or backup code" value={code}
                  onChange={(e) => setCode(e.target.value)}
                  inputProps={{ autoComplete: 'one-time-code', inputMode: 'text', maxLength: 12, 'aria-label': 'Verification code' }}
                  InputProps={{ startAdornment: <InputAdornment position="start"><Smartphone size="1.05em" color={colors.textMuted} /></InputAdornment> }}
                  sx={{ mb: '1.3em', ...fieldSx, '& input': { letterSpacing: '0.2em', fontWeight: 600 } }}
                />
                <Button type="submit" variant="contained" fullWidth disabled={loading || code.trim().length < 6}
                  sx={{ height: 'max(44px, 2.9em)', fontSize: '0.95em', fontWeight: 700, borderRadius: '0.75em' }}>
                  {loading ? <CircularProgress size="1.3em" color="inherit" /> : 'Verify and sign in'}
                </Button>
                <Button fullWidth startIcon={<ArrowLeft size={16} />}
                  onClick={() => { setChallenge(null); setCode(''); setError(''); setPassword(''); }}
                  sx={{ mt: '0.6em', color: colors.textSecondary }}>
                  Use a different account
                </Button>
              </Box>
            )}

            <Box component="form" onSubmit={handleSubmit} sx={{ display: challenge ? 'none' : 'block' }}>
              <Typography sx={{ fontSize: '0.85em', fontWeight: 600, mb: '0.45em' }}>Work email</Typography>
              <TextField
                type="email" fullWidth required placeholder="name@company.com" value={email} autoComplete="username"
                autoFocus={!email}
                onChange={(e) => setEmail(e.target.value)}
                InputProps={{ startAdornment: <InputAdornment position="start"><Mail size="1.05em" color={colors.textMuted} /></InputAdornment> }}
                sx={{ mb: '1em', ...fieldSx }}
              />

              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', mb: '0.45em' }}>
                <Typography sx={{ fontSize: '0.85em', fontWeight: 600 }}>Password</Typography>
                <Link component={RouterLink} to="/forgot-password" sx={{ fontSize: '0.8em', fontWeight: 600 }}>Forgot password?</Link>
              </Box>
              <TextField
                type={showPassword ? 'text' : 'password'} fullWidth required placeholder="Enter your password" value={password}
                autoComplete="current-password" autoFocus={!!email}
                onChange={(e) => setPassword(e.target.value)}
                onKeyUp={capsCheck} onKeyDown={capsCheck}
                InputProps={{
                  startAdornment: <InputAdornment position="start"><Lock size="1.05em" color={colors.textMuted} /></InputAdornment>,
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton onClick={() => setShowPassword((s) => !s)} edge="end" size="small" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                        {showPassword ? <EyeOff size="1.05em" /> : <Eye size="1.05em" />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
                sx={{ mb: capsLock ? '0.4em' : '0.6em', ...fieldSx }}
              />
              {capsLock && (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '0.4em', color: colors.warning, mb: '0.4em' }}>
                  <AlertTriangle size="0.9em" />
                  <Typography sx={{ fontSize: '0.75em', fontWeight: 600 }}>Caps Lock is on</Typography>
                </Box>
              )}

              <FormControlLabel
                control={<Checkbox size="small" checked={remember} onChange={(e) => setRemember(e.target.checked)} />}
                label={<Typography sx={{ fontSize: '0.82em', color: colors.textSecondary }}>Remember my email on this device</Typography>}
                sx={{ mb: '0.9em', ml: '-0.4em' }}
              />

              <Button
                type="submit" variant="contained" fullWidth disabled={loading || success}
                endIcon={!loading && !success && <ArrowRight size="1em" />}
                sx={{
                  height: 'max(46px, 3em)', fontSize: '0.98em', fontWeight: 700, borderRadius: '0.75em', position: 'relative', overflow: 'hidden',
                  background: success ? 'linear-gradient(90deg, #16A34A, #22C55E)' : 'linear-gradient(90deg, #22497F, #2F6DB5)',
                  boxShadow: `0 0.8em 1.6em -0.8em ${fade('#22497F', 0.8)}`,
                  transition: 'transform .2s ease, box-shadow .2s ease',
                  '&:hover': { transform: 'translateY(-1.5px)', boxShadow: `0 1em 2em -0.8em ${fade('#22497F', 0.9)}` },
                  '&::after': { content: '""', position: 'absolute', top: 0, bottom: 0, left: 0, width: '35%',
                    background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.3), transparent)', animation: `${sweep} 3.5s ease-in-out infinite` },
                  '& .MuiButton-endIcon': { transition: 'transform .2s' },
                  '&:hover .MuiButton-endIcon': { transform: 'translateX(3px)' },
                }}
              >
                {loading ? <CircularProgress size="1.3em" color="inherit" /> : success ? 'Welcome!' : 'Sign in'}
              </Button>

              <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: '1.1em', rowGap: '0.4em', mt: '1.1em', color: colors.textMuted }}>
                {trustPoints.map((t) => (
                  <Box key={t.label} sx={{ display: 'flex', alignItems: 'center', gap: '0.35em' }}>
                    <t.icon size="0.85em" strokeWidth={2} color={colors.success} />
                    <Typography sx={{ fontSize: '0.75em', whiteSpace: 'nowrap' }}>{t.label}</Typography>
                  </Box>
                ))}
              </Box>
            </Box>

            <Box sx={{ mt: '1.2em', pt: '1em', borderTop: `1px dashed ${colors.border}`, textAlign: 'center' }}>
              <Typography sx={{ fontSize: '0.85em', color: colors.textSecondary }}>
                New company?{' '}
                <Link component={RouterLink} to="/signup" sx={{ fontWeight: 700 }}>Create your free workspace →</Link>
              </Typography>
            </Box>
          </Box>

          <Typography sx={{ mt: '1em', textAlign: 'center', fontSize: '0.72em', color: colors.textMuted }}>
            © 2026 SensoVibe Reliability Pvt. Ltd. • {APP_VERSION}
          </Typography>
        </Box>
      </Box>
    </Box>
  );
};

export default LoginPage;
