import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, InputAdornment, Link, TextField, Typography } from '@mui/material';
import { KeyRound, Mail, ArrowLeft, MailCheck } from 'lucide-react';
import AuthShell from '../components/auth/AuthShell';
import { forgotPassword } from '../api/authApi';
import { colors } from '../theme/tokens';

const ForgotPasswordPage = () => {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await forgotPassword(email.trim());
      setSent(res?.message || 'If that email has an account, a reset link is on its way.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send the request. Try again in a moment.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      icon={sent ? MailCheck : KeyRound}
      title={sent ? 'Check your email' : 'Forgot your password?'}
      subtitle={sent ? null : 'Enter your account email and we will send you a link to choose a new password.'}
    >
      {sent ? (
        <>
          <Alert severity="success" sx={{ mb: 2 }}>{sent}</Alert>
          <Typography sx={{ fontSize: 13, color: colors.textSecondary, mb: 2, lineHeight: 1.6 }}>
            The link works for 30 minutes and only once. If your company has not set up email, ask your
            owner or administrator: they can make a reset link for you in <b>Settings › Users</b>.
          </Typography>
        </>
      ) : (
        <Box component="form" onSubmit={submit}>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <Typography sx={{ fontSize: 13, fontWeight: 600, mb: 0.75 }}>Account email</Typography>
          <TextField
            type="email" fullWidth required autoFocus placeholder="name@company.com" value={email}
            onChange={(e) => setEmail(e.target.value)}
            InputProps={{ startAdornment: <InputAdornment position="start"><Mail size={16} color={colors.textMuted} /></InputAdornment> }}
            sx={{ mb: 2.5 }}
          />
          <Button type="submit" variant="contained" fullWidth disabled={loading} sx={{ height: 44, fontWeight: 600 }}>
            {loading ? <CircularProgress size={20} color="inherit" /> : 'Send reset link'}
          </Button>
        </Box>
      )}
      <Link
        component={RouterLink} to="/login"
        sx={{ mt: 2.5, display: 'inline-flex', alignItems: 'center', gap: 0.75, fontSize: 14, fontWeight: 600 }}
      >
        <ArrowLeft size={15} /> Back to sign in
      </Link>
    </AuthShell>
  );
};

export default ForgotPasswordPage;
