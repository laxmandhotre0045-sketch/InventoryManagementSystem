import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Alert, Box, Button, Card, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  IconButton, InputAdornment, Snackbar, Table, TableBody, TableCell, TableHead, TableRow, TextField,
  Tooltip, Typography,
} from '@mui/material';
import {
  ShieldCheck, KeyRound, Smartphone, LogOut, History, Copy, Download, Eye, EyeOff, CheckCircle2,
  ShieldOff, RefreshCw, MonitorSmartphone,
} from 'lucide-react';
import { PageHeader } from '../components/ui';
import PasswordStrength from '../components/auth/PasswordStrength';
import { useAuth } from '../auth/AuthContext';
import {
  changePassword, disableTwoFactor, enableTwoFactor, getSecurity, logoutEverywhere, newBackupCodes,
  startTwoFactorSetup,
} from '../api/authApi';
import { colors, tints } from '../theme/tokens';
import { formatDateTime } from '../utils/dates';

const EVENT_LABELS = {
  OK: ['Signed in', 'success'],
  OK_2FA: ['Signed in with code', 'success'],
  BAD_PASSWORD: ['Wrong password', 'error'],
  BAD_CODE: ['Wrong code', 'error'],
  DISABLED: ['Blocked: account off', 'error'],
  SIGNUP: ['Company created', 'info'],
  PASSWORD_CHANGED: ['Password changed', 'info'],
  PASSWORD_RESET: ['Password reset by link', 'warning'],
  RESET_REQUESTED: ['Reset requested', 'warning'],
  RESET_EMAILED: ['Reset email sent', 'warning'],
  SIGNED_OUT_ALL: ['Signed out everywhere', 'info'],
  '2FA_ON': ['Two-step turned on', 'success'],
  '2FA_OFF': ['Two-step turned off', 'warning'],
};

const errorText = (err, fallback) => {
  const data = err.response?.data;
  if (data?.data && typeof data.data === 'object' && !Array.isArray(data.data)) {
    return Object.values(data.data).join(' · ');
  }
  return data?.message || fallback;
};

const when = (iso) => formatDateTime(iso);

/** Section card with an icon, title, description and actions on the right. */
const Section = ({ icon: Icon, tone = 'blue', title, description, status, actions, children }) => (
  <Card sx={{ p: { xs: 2, sm: 2.75 }, borderRadius: '14px', border: `1px solid ${colors.border}`, boxShadow: 'none' }}>
    <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-start', flexWrap: { xs: 'wrap', sm: 'nowrap' } }}>
      <Box
        sx={{
          width: 44, height: 44, borderRadius: '12px', display: 'grid', placeItems: 'center', flexShrink: 0,
          bgcolor: tints[tone].chip, color: tints[tone].fg,
        }}
      >
        <Icon size={22} />
      </Box>
      <Box sx={{ flex: 1, minWidth: 220 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 0.25 }}>
          <Typography sx={{ fontSize: 16, fontWeight: 700 }}>{title}</Typography>
          {status}
        </Box>
        <Typography sx={{ fontSize: 13.5, color: colors.textSecondary, lineHeight: 1.55 }}>{description}</Typography>
      </Box>
      {actions && <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignSelf: 'center' }}>{actions}</Box>}
    </Box>
    {children}
  </Card>
);

const PasswordField = ({ label, value, onChange, autoComplete = 'current-password', autoFocus, error, helperText }) => {
  const [show, setShow] = useState(false);
  return (
    <TextField
      label={label} type={show ? 'text' : 'password'} fullWidth value={value} autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value)} error={error} helperText={helperText}
      inputProps={{ autoComplete }}
      InputProps={{
        endAdornment: (
          <InputAdornment position="end">
            <IconButton size="small" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </IconButton>
          </InputAdornment>
        ),
      }}
    />
  );
};

/** The one-time backup codes, with copy and download. */
const BackupCodes = ({ codes, email }) => {
  const [copied, setCopied] = useState(false);
  const text = codes.join('\n');
  const download = () => {
    const blob = new Blob([`Backup codes for ${email}\nEach code works once.\n\n${text}\n`], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'inventory-backup-codes.txt';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <Box>
      <Alert severity="warning" sx={{ mb: 2 }}>
        Save these now — they are shown only once. Each code signs you in one time if you lose your phone.
      </Alert>
      <Box
        sx={{
          display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1, p: 2, borderRadius: '10px',
          bgcolor: colors.canvas, border: `1px dashed ${colors.borderStrong}`, fontFamily: 'ui-monospace, Consolas, monospace',
        }}
      >
        {codes.map((c) => (
          <Typography key={c} sx={{ fontFamily: 'inherit', fontSize: 15, fontWeight: 600, letterSpacing: '0.06em', textAlign: 'center' }}>{c}</Typography>
        ))}
      </Box>
      <Box sx={{ display: 'flex', gap: 1, mt: 1.5 }}>
        <Button size="small" startIcon={copied ? <CheckCircle2 size={15} /> : <Copy size={15} />}
          onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true))}>
          {copied ? 'Copied' : 'Copy'}
        </Button>
        <Button size="small" startIcon={<Download size={15} />} onClick={download}>Download .txt</Button>
      </Box>
    </Box>
  );
};

const SecurityPage = () => {
  const { email, applyProfile, policy, refreshProfile } = useAuth();
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [toast, setToast] = useState('');

  // dialogs
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [setup, setSetup] = useState(null); // { secret, otpauthUri, qr, code, codes }
  const [confirmPw, setConfirmPw] = useState(null); // { action: 'disable'|'codes', password, codes }
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');

  const load = useCallback(() => {
    getSecurity().then(setData).catch((err) => setLoadError(errorText(err, 'Could not load your security settings.')));
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (fn) => {
    setBusy(true);
    setDialogError('');
    try {
      await fn();
    } catch (err) {
      setDialogError(errorText(err, 'Something went wrong. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  // ---- password ----
  const pwMismatch = pw.confirm.length > 0 && pw.confirm !== pw.next;
  // The company's password rules (E4).
  const minLen = policy?.minPasswordLength || 8;
  const mixedMissing = policy?.requireMixed && !(/[a-z]/.test(pw.next) && /[A-Z]/.test(pw.next) && /\d/.test(pw.next));
  const pwWeak = pw.next.length > 0 && (pw.next.length < minLen || mixedMissing);
  const submitPassword = () => run(async () => {
    applyProfile(await changePassword(pw.current, pw.next));
    setPwOpen(false);
    setPw({ current: '', next: '', confirm: '' });
    setToast('Password changed. Other devices have been signed out.');
    load();
  });

  // ---- two-step ----
  const beginSetup = () => run(async () => {
    const res = await startTwoFactorSetup();
    const qr = await QRCode.toDataURL(res.otpauthUri, { width: 220, margin: 1, color: { dark: '#1E2329' } });
    setSetup({ ...res, qr, code: '', codes: null });
  });
  const confirmSetup = () => run(async () => {
    const res = await enableTwoFactor(setup.code.trim());
    setSetup((s) => ({ ...s, codes: res.backupCodes }));
    load();
    // Lifts the "set up two-step sign-in first" lock straight away (E4).
    if (policy?.setupRequired) refreshProfile().catch(() => {});
  });
  const submitConfirmPw = () => run(async () => {
    if (confirmPw.action === 'disable') {
      await disableTwoFactor(confirmPw.password);
      setConfirmPw(null);
      setToast('Two-step sign-in is off.');
    } else {
      const res = await newBackupCodes(confirmPw.password);
      setConfirmPw((c) => ({ ...c, codes: res.backupCodes }));
    }
    load();
  });

  // ---- devices ----
  const submitLogoutAll = () => run(async () => {
    applyProfile(await logoutEverywhere());
    setLogoutOpen(false);
    setToast('Signed out on all other devices.');
    load();
  });

  const closeDialogs = () => {
    setDialogError('');
    setPwOpen(false);
    setSetup(null);
    setConfirmPw(null);
    setLogoutOpen(false);
  };

  const twoOn = data?.twoFactorEnabled;

  return (
    <Box>
      <PageHeader
        icon={ShieldCheck}
        title="Security & sign-in"
        subtitle="Protect your account: password, two-step sign-in, devices and recent activity."
        breadcrumbs={[{ label: 'Account' }, { label: 'Security' }]}
      />

      {policy?.setupRequired && (
        <Alert severity="warning" icon={<ShieldCheck size={20} />} sx={{ mb: 2, maxWidth: 980, borderRadius: 3, '& .MuiAlert-message': { width: '100%' } }}>
          <Typography sx={{ fontWeight: 700 }}>Your company requires two-step sign-in</Typography>
          <Typography sx={{ fontSize: '0.875rem' }}>
            Set it up below with an authenticator app (Google Authenticator, Microsoft Authenticator, Authy…). It takes about a minute,
            and the rest of the app unlocks as soon as it&apos;s on.
          </Typography>
        </Alert>
      )}
      {loadError && <Alert severity="error" sx={{ mb: 2 }}>{loadError}</Alert>}
      {!data && !loadError && <Box sx={{ py: 8, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box>}

      {data && (
        <Box sx={{ display: 'grid', gap: 2, maxWidth: 980 }}>
          <Section
            icon={KeyRound}
            title="Password"
            description={data.passwordChangedAt
              ? `Last changed ${when(data.passwordChangedAt)}. Changing it signs you out on every other device.`
              : 'Never changed since this feature arrived. Changing it signs you out on every other device.'}
            actions={<Button variant="outlined" onClick={() => setPwOpen(true)}>Change password</Button>}
          />

          <Section
            icon={Smartphone}
            tone={twoOn ? 'green' : 'orange'}
            title="Two-step sign-in"
            status={twoOn
              ? <Chip size="small" color="success" label="On" icon={<CheckCircle2 size={14} />} />
              : <Chip size="small" color="warning" variant="outlined" label="Off — recommended" />}
            description={twoOn
              ? `After your password, you also enter a 6-digit code from your authenticator app. ${data.backupCodesLeft} of 8 backup codes left.`
              : 'Add a code from an authenticator app (Google Authenticator, Microsoft Authenticator, Authy…) so a stolen password alone cannot open your account.'}
            actions={twoOn ? (
              <>
                <Button variant="outlined" startIcon={<RefreshCw size={15} />}
                  onClick={() => setConfirmPw({ action: 'codes', password: '', codes: null })}>
                  New backup codes
                </Button>
                <Button variant="outlined" color="error" startIcon={<ShieldOff size={15} />}
                  onClick={() => setConfirmPw({ action: 'disable', password: '' })}>
                  Turn off
                </Button>
              </>
            ) : (
              <Button variant="contained" onClick={beginSetup} disabled={busy}>Turn on</Button>
            )}
          />

          <Section
            icon={MonitorSmartphone}
            tone="purple"
            title="Signed-in devices"
            description="Left yourself signed in on a shared computer, or lost a phone? Sign out everywhere else — this browser stays signed in."
            actions={<Button variant="outlined" color="error" startIcon={<LogOut size={15} />} onClick={() => setLogoutOpen(true)}>Sign out other devices</Button>}
          />

          <Section
            icon={History}
            title="Recent sign-in activity"
            description="The last 15 sign-ins and security changes on your account. Anything you don't recognise? Change your password and sign out other devices."
          >
            <Box sx={{ mt: 2, overflowX: 'auto' }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>When</TableCell>
                    <TableCell>What happened</TableCell>
                    <TableCell>Device</TableCell>
                    <TableCell>IP address</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.recentSignIns.length === 0 && (
                    <TableRow><TableCell colSpan={4} sx={{ color: colors.textSecondary }}>No activity recorded yet.</TableCell></TableRow>
                  )}
                  {data.recentSignIns.map((e) => {
                    const [label, color] = EVENT_LABELS[e.event] || [e.event, 'default'];
                    return (
                      <TableRow key={`${e.at}-${e.event}`} hover>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{when(e.at)}</TableCell>
                        <TableCell><Chip size="small" variant="outlined" color={color} label={label} /></TableCell>
                        <TableCell>{e.device}</TableCell>
                        <TableCell sx={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 12.5 }}>{['0:0:0:0:0:0:0:1', '::1', '127.0.0.1'].includes(e.ip) ? 'This computer' : (e.ip || '—')}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Box>
          </Section>
        </Box>
      )}

      {/* Change password */}
      <Dialog open={pwOpen} onClose={closeDialogs} maxWidth="xs" fullWidth>
        <DialogTitle>Change password</DialogTitle>
        <DialogContent sx={{ display: 'grid', gap: 2, pt: '8px !important' }}>
          {dialogError && <Alert severity="error">{dialogError}</Alert>}
          <PasswordField label="Current password" value={pw.current} autoFocus onChange={(v) => setPw((p) => ({ ...p, current: v }))} />
          <Box>
            <PasswordField label="New password" autoComplete="new-password" value={pw.next} error={pwWeak}
              helperText={pwWeak ? `At least ${minLen} characters${policy?.requireMixed ? ', with upper- and lower-case letters and a number' : ''}` : `Your company asks for at least ${minLen} characters${policy?.requireMixed ? ', mixed case and a number' : ''}`} onChange={(v) => setPw((p) => ({ ...p, next: v }))} />
            <PasswordStrength password={pw.next} />
          </Box>
          <PasswordField label="Confirm new password" autoComplete="new-password" value={pw.confirm} error={pwMismatch}
            helperText={pwMismatch ? 'Passwords do not match' : ' '} onChange={(v) => setPw((p) => ({ ...p, confirm: v }))} />
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialogs}>Cancel</Button>
          <Button variant="contained" onClick={submitPassword}
            disabled={busy || !pw.current || pw.next.length < 8 || pw.next !== pw.confirm}>
            {busy ? <CircularProgress size={18} color="inherit" /> : 'Change password'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Two-step setup */}
      <Dialog open={!!setup} onClose={setup?.codes ? closeDialogs : undefined} maxWidth="sm" fullWidth>
        <DialogTitle>{setup?.codes ? 'Two-step sign-in is on' : 'Turn on two-step sign-in'}</DialogTitle>
        <DialogContent>
          {dialogError && <Alert severity="error" sx={{ mb: 2 }}>{dialogError}</Alert>}
          {setup && !setup.codes && (
            <Box sx={{ display: 'flex', gap: 3, flexWrap: { xs: 'wrap', sm: 'nowrap' }, alignItems: 'flex-start' }}>
              <Box sx={{ p: 1, border: `1px solid ${colors.border}`, borderRadius: '12px', bgcolor: '#fff', flexShrink: 0, mx: { xs: 'auto', sm: 0 } }}>
                <img src={setup.qr} alt="QR code for your authenticator app" width={200} height={200} style={{ display: 'block' }} />
              </Box>
              <Box sx={{ flex: 1, minWidth: 220 }}>
                <Typography sx={{ fontSize: 14, fontWeight: 600, mb: 0.5 }}>1. Scan the QR code</Typography>
                <Typography sx={{ fontSize: 13, color: colors.textSecondary, mb: 1 }}>
                  Open your authenticator app, tap <b>+</b> and scan. Can&apos;t scan? Enter this key:
                </Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 2 }}>
                  <Typography sx={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 12.5, wordBreak: 'break-all', bgcolor: colors.canvas, px: 1, py: 0.5, borderRadius: '6px' }}>
                    {setup.secret.replace(/(.{4})/g, '$1 ').trim()}
                  </Typography>
                  <Tooltip title="Copy key">
                    <IconButton size="small" onClick={() => navigator.clipboard?.writeText(setup.secret)}><Copy size={15} /></IconButton>
                  </Tooltip>
                </Box>
                <Typography sx={{ fontSize: 14, fontWeight: 600, mb: 1 }}>2. Enter the 6-digit code it shows</Typography>
                <TextField
                  fullWidth autoFocus placeholder="123456" value={setup.code}
                  onChange={(e) => setSetup((s) => ({ ...s, code: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                  inputProps={{ inputMode: 'numeric', autoComplete: 'one-time-code', 'aria-label': 'Code from the app', style: { letterSpacing: '0.35em', fontWeight: 700, fontSize: 18 } }}
                  onKeyDown={(e) => { if (e.key === 'Enter' && setup.code.length === 6) confirmSetup(); }}
                />
              </Box>
            </Box>
          )}
          {setup?.codes && <BackupCodes codes={setup.codes} email={email} />}
        </DialogContent>
        <DialogActions>
          {setup?.codes ? (
            <Button variant="contained" onClick={() => { closeDialogs(); setToast('Two-step sign-in is on.'); }}>I saved my codes</Button>
          ) : (
            <>
              <Button onClick={closeDialogs}>Cancel</Button>
              <Button variant="contained" onClick={confirmSetup} disabled={busy || setup?.code.length !== 6}>
                {busy ? <CircularProgress size={18} color="inherit" /> : 'Verify and turn on'}
              </Button>
            </>
          )}
        </DialogActions>
      </Dialog>

      {/* Password confirmation: turn off / new backup codes */}
      <Dialog open={!!confirmPw} onClose={closeDialogs} maxWidth="xs" fullWidth>
        <DialogTitle>
          {confirmPw?.action === 'disable' ? 'Turn off two-step sign-in?' : confirmPw?.codes ? 'Your new backup codes' : 'New backup codes'}
        </DialogTitle>
        <DialogContent sx={{ pt: '8px !important' }}>
          {dialogError && <Alert severity="error" sx={{ mb: 2 }}>{dialogError}</Alert>}
          {confirmPw?.codes ? (
            <BackupCodes codes={confirmPw.codes} email={email} />
          ) : (
            <>
              <Typography sx={{ fontSize: 13.5, color: colors.textSecondary, mb: 2 }}>
                {confirmPw?.action === 'disable'
                  ? 'Your account will be protected by your password only. Enter your password to confirm.'
                  : 'Your old backup codes will stop working. Enter your password to confirm.'}
              </Typography>
              <PasswordField label="Password" autoFocus value={confirmPw?.password || ''}
                onChange={(v) => setConfirmPw((c) => ({ ...c, password: v }))} />
            </>
          )}
        </DialogContent>
        <DialogActions>
          {confirmPw?.codes ? (
            <Button variant="contained" onClick={closeDialogs}>Done</Button>
          ) : (
            <>
              <Button onClick={closeDialogs}>Cancel</Button>
              <Button variant="contained" color={confirmPw?.action === 'disable' ? 'error' : 'primary'}
                onClick={submitConfirmPw} disabled={busy || !confirmPw?.password}>
                {busy ? <CircularProgress size={18} color="inherit" /> : confirmPw?.action === 'disable' ? 'Turn off' : 'Make new codes'}
              </Button>
            </>
          )}
        </DialogActions>
      </Dialog>

      {/* Sign out everywhere */}
      <Dialog open={logoutOpen} onClose={closeDialogs} maxWidth="xs" fullWidth>
        <DialogTitle>Sign out other devices?</DialogTitle>
        <DialogContent>
          {dialogError && <Alert severity="error" sx={{ mb: 2 }}>{dialogError}</Alert>}
          <Typography sx={{ fontSize: 14, color: colors.textSecondary }}>
            Every other browser, phone and computer signed in to your account will be signed out straight away.
            You stay signed in here.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialogs}>Cancel</Button>
          <Button variant="contained" color="error" onClick={submitLogoutAll} disabled={busy}>
            {busy ? <CircularProgress size={18} color="inherit" /> : 'Sign out others'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={!!toast} autoHideDuration={4000} onClose={() => setToast('')}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity="success" variant="filled" onClose={() => setToast('')}>{toast}</Alert>
      </Snackbar>
    </Box>
  );
};

export default SecurityPage;
