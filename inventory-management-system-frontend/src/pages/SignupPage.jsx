import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert, Box, Button, CircularProgress, IconButton, InputAdornment, TextField, Typography,
} from '@mui/material';
import {
  Building2, Mail, Lock, User, Eye, EyeOff, CheckCircle2, Boxes, Users, ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import AuthLayout, { BrandPanel, AuthHeading } from '../components/auth/AuthLayout';
import { authFieldSx, authButtonSx } from '../components/auth/authStyles';
import { colors } from '../theme/tokens';

const benefits = [
  { icon: Boxes, title: 'Your own private workspace', desc: 'Stock, racks, purchases and projects are visible only to your company.' },
  { icon: Users, title: 'Invite your team', desc: 'You are the owner — add admins and staff from Settings › Users.' },
  { icon: ShieldCheck, title: 'Ready in a minute', desc: 'Starter categories and settings are created for you automatically.' },
];

const fieldSx = authFieldSx;

const describeError = (err) => {
  const status = err.response?.status;
  const data = err.response?.data;
  if (!err.response) return 'Cannot reach the server. Check that the backend is running, then try again.';
  if (status === 400 && data?.data && typeof data.data === 'object') {
    return Object.values(data.data).join(' · ');
  }
  return data?.message || `Sign-up failed (error ${status}).`;
};

const SignupPage = () => {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ companyName: '', name: '', email: '', password: '', confirm: '' });
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const mismatch = form.confirm.length > 0 && form.confirm !== form.password;
  const weak = form.password.length > 0 && form.password.length < 8;

  const submit = async (e) => {
    e.preventDefault();
    if (mismatch || weak) return;
    setError('');
    setLoading(true);
    try {
      await signup({
        companyName: form.companyName.trim(), name: form.name.trim(),
        email: form.email.trim(), password: form.password,
      });
      navigate('/welcome', { replace: true });
    } catch (err) {
      setError(describeError(err));
    } finally {
      setLoading(false);
    }
  };

  const icon = (I) => <InputAdornment position="start"><I size={17} color={colors.textMuted} /></InputAdornment>;

  return (
    <AuthLayout
      formMaxWidth={460}
      topLink={{ prompt: 'Already have an account?', label: 'Sign in', to: '/login' }}
      panel={(
        <BrandPanel
          eyebrow="Create your company account"
          title="Run your inventory"
          accent="in minutes."
          subtitle="Components, equipment, racks, purchases, sales and projects — one private workspace for your whole company."
        >
          <Box sx={{ display: 'grid', gap: '0.9em' }}>
            {benefits.map((b) => (
              <Box key={b.title} sx={{
                display: 'flex', gap: '0.9em', alignItems: 'flex-start', p: '1em', borderRadius: '0.9em',
                bgcolor: 'rgba(255,255,255,.05)', border: '1px solid rgba(255,255,255,.1)',
              }}>
                <Box sx={{ width: '2.4em', height: '2.4em', borderRadius: '0.7em', display: 'grid', placeItems: 'center', bgcolor: 'rgba(45,212,191,.14)', color: '#5EEAD4', flexShrink: 0 }}>
                  <b.icon size="1.2em" />
                </Box>
                <Box>
                  <Typography sx={{ fontWeight: 700, fontSize: '0.95em', color: '#fff' }}>{b.title}</Typography>
                  <Typography sx={{ fontSize: '0.84em', color: 'rgba(203,216,240,.7)', lineHeight: 1.5 }}>{b.desc}</Typography>
                </Box>
              </Box>
            ))}
          </Box>
        </BrandPanel>
      )}
    >
      <AuthHeading icon={Building2} title="Create your workspace" subtitle="You will be the owner. Invite your team once you are in." />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Box component="form" onSubmit={submit} sx={{ display: 'grid', gap: 1.8 }}>
        <TextField
          label="Company name" required fullWidth value={form.companyName} onChange={set('companyName')}
          placeholder="e.g. Acme Electronics Pvt. Ltd." inputProps={{ maxLength: 160 }}
          InputProps={{ startAdornment: icon(Building2) }} sx={fieldSx} autoFocus
        />
        <TextField
          label="Your name" required fullWidth value={form.name} onChange={set('name')}
          inputProps={{ maxLength: 70 }} InputProps={{ startAdornment: icon(User) }} sx={fieldSx}
        />
        <TextField
          label="Work email" type="email" required fullWidth value={form.email} onChange={set('email')}
          helperText="You will sign in with this email" InputProps={{ startAdornment: icon(Mail) }} sx={fieldSx}
        />
        <TextField
          label="Password" type={show ? 'text' : 'password'} required fullWidth value={form.password}
          onChange={set('password')} error={weak} helperText={weak ? 'At least 8 characters' : ' '}
          InputProps={{
            startAdornment: icon(Lock),
            endAdornment: (
              <InputAdornment position="end">
                <IconButton size="small" edge="end" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
                  {show ? <EyeOff size={17} /> : <Eye size={17} />}
                </IconButton>
              </InputAdornment>
            ),
          }}
          sx={fieldSx}
        />
        <TextField
          label="Confirm password" type={show ? 'text' : 'password'} required fullWidth value={form.confirm}
          onChange={set('confirm')} error={mismatch} helperText={mismatch ? 'Passwords do not match' : ' '}
          InputProps={{
            startAdornment: icon(Lock),
            endAdornment: form.confirm && !mismatch
              ? <InputAdornment position="end"><CheckCircle2 size={17} color={colors.success || '#2e7d32'} /></InputAdornment>
              : null,
          }}
          sx={{ ...fieldSx, mt: -1 }}
        />
        <Button
          type="submit" variant="contained" fullWidth disabled={loading || mismatch || weak}
          sx={{
            ...authButtonSx,
          }}
        >
          {loading ? <CircularProgress size={20} color="inherit" /> : 'Create account'}
        </Button>
      </Box>

    </AuthLayout>
  );
};

export default SignupPage;
