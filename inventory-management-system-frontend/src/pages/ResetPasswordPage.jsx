import { useState } from 'react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import {
  Alert, Box, Button, CircularProgress, IconButton, InputAdornment, Link, TextField, Typography,
} from '@mui/material';
import { Lock, Eye, EyeOff, ShieldCheck, CheckCircle2, ArrowLeft } from 'lucide-react';
import AuthShell from '../components/auth/AuthShell';
import PasswordStrength from '../components/auth/PasswordStrength';
import { resetPassword } from '../api/authApi';

const ResetPasswordPage = () => {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const mismatch = confirm.length > 0 && confirm !== password;
  const weak = password.length > 0 && password.length < 8;

  const submit = async (e) => {
    e.preventDefault();
    if (mismatch || weak) return;
    setError('');
    setLoading(true);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not reset the password. Ask for a new link.');
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <AuthShell icon={ShieldCheck} title="Reset link missing" subtitle="Open the full link from your email or from your administrator.">
        <Button component={RouterLink} to="/forgot-password" variant="contained" fullWidth>Ask for a new link</Button>
      </AuthShell>
    );
  }

  if (done) {
    return (
      <AuthShell icon={CheckCircle2} title="Password changed" subtitle="You have been signed out on every device. Sign in with your new password.">
        <Button component={RouterLink} to="/login" variant="contained" fullWidth sx={{ height: 44, fontWeight: 600 }}>
          Go to sign in
        </Button>
      </AuthShell>
    );
  }

  const eye = (
    <InputAdornment position="end">
      <IconButton size="small" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </IconButton>
    </InputAdornment>
  );

  return (
    <AuthShell icon={ShieldCheck} title="Choose a new password" subtitle="At least 8 characters. Mixing words, numbers and symbols makes it stronger.">
      <Box component="form" onSubmit={submit}>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Typography sx={{ fontSize: 13, fontWeight: 600, mb: 0.75 }}>New password</Typography>
        <TextField
          type={show ? 'text' : 'password'} fullWidth required autoFocus value={password}
          onChange={(e) => setPassword(e.target.value)} error={weak}
          helperText={weak ? 'At least 8 characters' : ' '}
          inputProps={{ autoComplete: 'new-password' }}
          InputProps={{ startAdornment: <InputAdornment position="start"><Lock size={16} /></InputAdornment>, endAdornment: eye }}
        />
        <PasswordStrength password={password} />
        <Typography sx={{ fontSize: 13, fontWeight: 600, mb: 0.75, mt: 1.5 }}>Confirm new password</Typography>
        <TextField
          type={show ? 'text' : 'password'} fullWidth required value={confirm}
          onChange={(e) => setConfirm(e.target.value)} error={mismatch}
          helperText={mismatch ? 'Passwords do not match' : ' '}
          inputProps={{ autoComplete: 'new-password' }}
          InputProps={{ startAdornment: <InputAdornment position="start"><Lock size={16} /></InputAdornment> }}
          sx={{ mb: 1 }}
        />
        <Button type="submit" variant="contained" fullWidth disabled={loading || mismatch || weak} sx={{ height: 44, fontWeight: 600 }}>
          {loading ? <CircularProgress size={20} color="inherit" /> : 'Save new password'}
        </Button>
      </Box>
      <Link component={RouterLink} to="/login" sx={{ mt: 2.5, display: 'inline-flex', alignItems: 'center', gap: 0.75, fontSize: 14, fontWeight: 600 }}>
        <ArrowLeft size={15} /> Back to sign in
      </Link>
    </AuthShell>
  );
};

export default ResetPasswordPage;
