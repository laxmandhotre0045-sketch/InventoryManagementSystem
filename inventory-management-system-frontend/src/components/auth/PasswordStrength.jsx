import { Box, LinearProgress, Typography } from '@mui/material';

/** Rough strength score 0–4 from length and character variety. */
const passwordScore = (pw) => {
  if (!pw) return 0;
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  if (kinds >= 2) score += 1;
  if (kinds >= 3) score += 1;
  return Math.min(4, score);
};

const LABELS = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'];
const COLORS = ['error', 'error', 'warning', 'info', 'success'];

const PasswordStrength = ({ password }) => {
  if (!password) return null;
  const score = passwordScore(password);
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, mt: -0.5 }}>
      <LinearProgress
        variant="determinate" value={(score / 4) * 100} color={COLORS[score]}
        sx={{ flex: 1, height: 6, borderRadius: 3 }}
        aria-label="Password strength"
      />
      <Typography sx={{ fontSize: 12, fontWeight: 600, minWidth: 64, textAlign: 'right' }}>{LABELS[score]}</Typography>
    </Box>
  );
};

export default PasswordStrength;
