import { useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import {
  Alert, Box, Button, Card, CircularProgress, IconButton, InputAdornment, Link, TextField, Typography,
} from '@mui/material';
import {
  Building2, Mail, Lock, User, Eye, EyeOff, CheckCircle2, Boxes, Users, ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import BrandLogo from '../components/ui/BrandLogo';
import { colors } from '../theme/tokens';

const benefits = [
  { icon: Boxes, title: 'Your own private workspace', desc: 'Stock, racks, purchases and projects are visible only to your company.' },
  { icon: Users, title: 'Invite your team', desc: 'You are the owner — add admins and staff from Settings › Users.' },
  { icon: ShieldCheck, title: 'Ready in a minute', desc: 'Starter categories and settings are created for you automatically.' },
];

const fieldSx = {
  '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: colors.paper },
  '& input::placeholder': { color: colors.textSecondary, opacity: 0.7 },
};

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
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(describeError(err));
    } finally {
      setLoading(false);
    }
  };

  const icon = (I) => <InputAdornment position="start"><I size={17} color={colors.textMuted} /></InputAdornment>;

  return (
    <Box sx={{ minHeight: '100dvh', display: 'flex', bgcolor: colors.canvas }}>
      {/* Left — why sign up */}
      <Box
        sx={{
          display: { xs: 'none', md: 'flex' }, flexDirection: 'column', justifyContent: 'center', gap: 4,
          width: '46%', px: 'clamp(2rem, 5vw, 6rem)', bgcolor: colors.canvas,
          borderRight: `1px solid ${colors.border}`,
          backgroundImage:
            'linear-gradient(rgba(34,73,127,0.013) 1px, transparent 1px), linear-gradient(90deg, rgba(34,73,127,0.013) 1px, transparent 1px)',
          backgroundSize: '44px 44px',
        }}
      >
        <BrandLogo width={230} />
        <Box>
          <Typography sx={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: colors.textMuted, mb: 1 }}>
            Create your company account
          </Typography>
          <Typography sx={{ fontSize: 36, fontWeight: 700, lineHeight: 1.1, letterSpacing: '-0.03em', mb: 1.5, maxWidth: 480 }}>
            Run your inventory in minutes
          </Typography>
          <Typography sx={{ color: colors.textSecondary, maxWidth: 460, lineHeight: 1.6 }}>
            Components, equipment, 3D storage racks, purchases with AI invoice reading, projects and reports —
            in one workspace for your company.
          </Typography>
        </Box>
        <Box sx={{ display: 'grid', gap: 2, maxWidth: 480 }}>
          {benefits.map((b, i) => (
            <Box
              key={b.title}
              sx={{
                display: 'flex', gap: 1.5, alignItems: 'flex-start',
                animation: 'svIn .5s cubic-bezier(.2,.8,.2,1) both', animationDelay: `${0.1 + i * 0.08}s`,
                '@keyframes svIn': { from: { opacity: 0, transform: 'translateY(8px)' }, to: { opacity: 1, transform: 'none' } },
              }}
            >
              <Box sx={{ width: 38, height: 38, borderRadius: '10px', display: 'grid', placeItems: 'center', bgcolor: 'rgba(34,73,127,0.07)', color: colors.primary, flexShrink: 0 }}>
                <b.icon size={19} />
              </Box>
              <Box>
                <Typography sx={{ fontWeight: 600, fontSize: 15 }}>{b.title}</Typography>
                <Typography sx={{ fontSize: 13.5, color: colors.textSecondary, lineHeight: 1.45 }}>{b.desc}</Typography>
              </Box>
            </Box>
          ))}
        </Box>
      </Box>

      {/* Right — form */}
      <Box sx={{ flexGrow: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', p: 3 }}>
        <Box sx={{ width: '100%', maxWidth: 460 }}>
          <Box sx={{ display: { xs: 'flex', md: 'none' }, justifyContent: 'center', mb: 3 }}>
            <BrandLogo width={200} />
          </Box>
          <Card
            sx={{
              p: { xs: 3, sm: 4 }, borderRadius: '18px', border: '1px solid rgba(34,73,127,0.09)',
              boxShadow: '0 1px 2px rgba(16,24,40,0.04), 0 8px 20px rgba(16,24,40,0.04), 0 28px 56px rgba(16,24,40,0.05)',
            }}
          >
            <Typography sx={{ fontSize: 26, fontWeight: 700, letterSpacing: '-0.025em' }}>Create company account</Typography>
            <Typography sx={{ fontSize: 14, color: colors.textSecondary, mb: 2.5 }}>
              You will be the owner of this workspace.
            </Typography>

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
                  height: 46, fontWeight: 600, borderRadius: '10px',
                  transition: 'transform .2s ease, box-shadow .2s ease',
                  '&:hover': { transform: 'translateY(-1.5px)', boxShadow: '0 10px 22px rgba(34,73,127,0.22)' },
                }}
              >
                {loading ? <CircularProgress size={20} color="inherit" /> : 'Create account'}
              </Button>
            </Box>

            <Typography sx={{ mt: 2.5, textAlign: 'center', fontSize: 14, color: colors.textSecondary }}>
              Already have an account?{' '}
              <Link component={RouterLink} to="/login" sx={{ fontWeight: 600 }}>Sign in</Link>
            </Typography>
          </Card>
        </Box>
      </Box>
    </Box>
  );
};

export default SignupPage;
