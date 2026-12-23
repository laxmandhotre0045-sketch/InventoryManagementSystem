import { useEffect, useState } from 'react';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Box, Button, TextField, Typography, Alert, CircularProgress, InputAdornment, IconButton, Link, Checkbox, FormControlLabel, Divider,
} from '@mui/material';
import { keyframes } from '@mui/system';
import {
  Mail, Lock, Eye, EyeOff, UserCheck, Smartphone, ArrowLeft, ArrowRight, AlertTriangle, LogIn, Building2,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import AuthLayout, { BrandPanel, AuthHeading } from '../components/auth/AuthLayout';
import { authFieldSx, authLabelSx, authButtonSx } from '../components/auth/authStyles';
import { colors } from '../theme/tokens';

const REMEMBER_KEY = 'sv-remember-email';

const shake = keyframes`10%, 90% { transform: translateX(-1px); } 20%, 80% { transform: translateX(3px); } 30%, 50%, 70% { transform: translateX(-6px); } 40%, 60% { transform: translateX(6px); }`;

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

const greetingNow = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

const adorn = (Icon) => <InputAdornment position="start"><Icon size={17} color={colors.textMuted} /></InputAdornment>;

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
    <AuthLayout
      topLink={{ prompt: 'New to SensoVibe?', label: 'Create a workspace', to: '/signup' }}
      panel={(
        <BrandPanel
          eyebrow="Track · Manage · Optimise"
          title="Every part, every rack,"
          accent="always in view."
          subtitle="Stock, purchasing, sales and projects in one calm workspace — for every location your company runs."
        />
      )}
    >
      <AuthHeading
        icon={challenge ? Smartphone : success ? UserCheck : LogIn}
        kicker={`${greeting} 👋`}
        title={challenge ? 'Two-step sign-in' : success ? 'Signing you in…' : 'Sign in to your workspace'}
        subtitle={challenge
          ? 'Open your authenticator app and enter the 6-digit code for this account. Lost your phone? Use one of your backup codes.'
          : 'Use the work email and password your company gave you.'}
      />

      <Box key={errorKey} sx={{ animation: error ? `${shake} .45s cubic-bezier(.36,.07,.19,.97) both` : 'none' }}>
        {!error && signedOutReason && <Alert severity="info" sx={{ mb: 2, borderRadius: '11px' }}>{signedOutReason}</Alert>}
        {error && <Alert severity="error" sx={{ mb: 2, borderRadius: '11px' }}>{error}</Alert>}
      </Box>

      {challenge && (
        <Box component="form" onSubmit={handleSubmit}>
          <Typography sx={authLabelSx}>Verification code</Typography>
          <TextField
            fullWidth required autoFocus placeholder="123 456 or backup code" value={code}
            onChange={(e) => setCode(e.target.value)}
            inputProps={{ autoComplete: 'one-time-code', inputMode: 'text', maxLength: 12, 'aria-label': 'Verification code' }}
            InputProps={{ startAdornment: adorn(Smartphone) }}
            sx={{ mb: 2.5, ...authFieldSx, '& input': { letterSpacing: '0.2em', fontWeight: 600 } }}
          />
          <Button type="submit" variant="contained" fullWidth disabled={loading || code.trim().length < 6} sx={authButtonSx}>
            {loading ? <CircularProgress size={20} color="inherit" /> : 'Verify and sign in'}
          </Button>
          <Button fullWidth startIcon={<ArrowLeft size={16} />}
            onClick={() => { setChallenge(null); setCode(''); setError(''); setPassword(''); }}
            sx={{ mt: 1, color: colors.textSecondary, textTransform: 'none' }}>
            Use a different account
          </Button>
        </Box>
      )}

      <Box component="form" onSubmit={handleSubmit} sx={{ display: challenge ? 'none' : 'block' }}>
        <Typography component="label" htmlFor="sv-login-email" sx={{ ...authLabelSx, display: 'block' }}>Work email</Typography>
        <TextField
          id="sv-login-email" type="email" fullWidth required placeholder="name@company.com" value={email} autoComplete="username"
          autoFocus={!email}
          onChange={(e) => setEmail(e.target.value)}
          InputProps={{ startAdornment: adorn(Mail) }}
          sx={{ mb: 2, ...authFieldSx }}
        />

        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Typography component="label" htmlFor="sv-login-password" sx={authLabelSx}>Password</Typography>
          <Link component={RouterLink} to="/forgot-password" underline="hover" sx={{ fontSize: 13, fontWeight: 600 }}>Forgot password?</Link>
        </Box>
        <TextField
          id="sv-login-password" type={showPassword ? 'text' : 'password'} fullWidth required placeholder="Enter your password" value={password}
          autoComplete="current-password" autoFocus={!!email}
          onChange={(e) => setPassword(e.target.value)}
          onKeyUp={capsCheck} onKeyDown={capsCheck}
          InputProps={{
            startAdornment: adorn(Lock),
            endAdornment: (
              <InputAdornment position="end">
                <IconButton onClick={() => setShowPassword((s) => !s)} edge="end" size="small" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </IconButton>
              </InputAdornment>
            ),
          }}
          sx={{ ...authFieldSx }}
        />
        {capsLock && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: colors.warning, mt: 0.75 }}>
            <AlertTriangle size={14} />
            <Typography sx={{ fontSize: 12.5, fontWeight: 600 }}>Caps Lock is on</Typography>
          </Box>
        )}

        <FormControlLabel
          control={<Checkbox size="small" checked={remember} onChange={(e) => setRemember(e.target.checked)} />}
          label={<Typography sx={{ fontSize: 13.5, color: colors.textSecondary }}>Remember my email on this device</Typography>}
          sx={{ mt: 1, mb: 2, ml: '-6px' }}
        />

        <Button
          type="submit" variant="contained" fullWidth disabled={loading || success}
          endIcon={!loading && !success && <ArrowRight size={18} />}
          sx={{ ...authButtonSx, ...(success ? { background: 'linear-gradient(90deg, #16A34A, #22C55E) !important', color: '#fff !important' } : {}) }}
        >
          {loading ? <CircularProgress size={20} color="inherit" /> : success ? 'Welcome back!' : 'Sign in'}
        </Button>

        <Divider sx={{ my: 3, color: colors.textMuted, fontSize: 12.5, '&::before, &::after': { borderColor: colors.border } }}>
          New company?
        </Divider>

        <Button
          component={RouterLink} to="/signup" fullWidth variant="outlined" startIcon={<Building2 size={17} />}
          sx={{
            height: 46, borderRadius: '11px', textTransform: 'none', fontWeight: 700, fontSize: 14.5,
            borderColor: colors.border, color: colors.textPrimary,
            '&:hover': { borderColor: colors.primary, bgcolor: colors.primarySoft },
          }}
        >
          Create a free company workspace
        </Button>
      </Box>
    </AuthLayout>
  );
};

export default LoginPage;
