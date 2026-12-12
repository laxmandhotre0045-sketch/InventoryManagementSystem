import { useEffect, useRef, useState } from 'react';
import { Box, Button, Dialog, Typography } from '@mui/material';
import { keyframes } from '@mui/system';
import { Hourglass } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { colors, fade } from '../../theme/tokens';

const WARN_SECONDS = 60;
const ACTIVITY = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'visibilitychange'];
const STORAGE_KEY = 'sv-last-activity';
const pulse = keyframes`0%, 100% { transform: scale(1); } 50% { transform: scale(1.06); }`;

/**
 * Idle sign-out (E4). When the company sets an idle time, a minute before it runs out a
 * countdown asks "Still there?"; with no answer the session ends. Activity in any tab of
 * the app counts (shared through localStorage).
 */
const IdleGuard = () => {
  const { isAuthenticated, policy, logout } = useAuth();
  const minutes = isAuthenticated ? policy?.idleMinutes || 0 : 0;
  const [left, setLeft] = useState(null); // seconds left while warning, else null
  const lastWrite = useRef(0);

  useEffect(() => {
    if (!minutes) return undefined;
    const touch = () => {
      const now = Date.now();
      if (now - lastWrite.current < 5000) return;
      lastWrite.current = now;
      localStorage.setItem(STORAGE_KEY, String(now));
    };
    touch();
    ACTIVITY.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = setInterval(() => {
      const last = Number(localStorage.getItem(STORAGE_KEY) || Date.now());
      const remaining = Math.round((last + minutes * 60_000 - Date.now()) / 1000);
      if (remaining <= 0) {
        setLeft(null);
        logout('idle');
      } else {
        setLeft(remaining <= WARN_SECONDS ? remaining : null);
      }
    }, 1000);
    return () => {
      clearInterval(timer);
      ACTIVITY.forEach((e) => window.removeEventListener(e, touch));
    };
  }, [minutes, logout]);

  const stay = () => {
    lastWrite.current = Date.now();
    localStorage.setItem(STORAGE_KEY, String(Date.now()));
    setLeft(null);
  };

  const pct = left == null ? 0 : left / WARN_SECONDS;
  return (
    <Dialog open={left != null} onClose={stay} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 4, textAlign: 'center', p: 3.5 } }}>
      <Box sx={{ position: 'relative', width: 104, height: 104, mx: 'auto', borderRadius: '50%', display: 'grid', placeItems: 'center',
        background: `conic-gradient(${colors.warning} ${pct * 360}deg, ${fade(colors.warning, 0.15)} 0)`, transition: 'background 1s linear' }}>
        <Box sx={{ width: 86, height: 86, borderRadius: '50%', bgcolor: colors.paper, display: 'grid', placeItems: 'center' }}>
          <Box>
            <Hourglass size={20} color={colors.warning} style={{ animation: `${pulse} 1s ease-in-out infinite` }} />
            <Typography sx={{ fontSize: '1.5rem', fontWeight: 800, lineHeight: 1.1 }}>{left}</Typography>
          </Box>
        </Box>
      </Box>
      <Typography sx={{ fontSize: '1.25rem', fontWeight: 800, mt: 2 }}>Still there?</Typography>
      <Typography sx={{ color: colors.textSecondary, mt: 0.75 }}>
        For security you&apos;ll be signed out in {left} second{left === 1 ? '' : 's'} because of inactivity.
      </Typography>
      <Box sx={{ display: 'flex', gap: 1.25, justifyContent: 'center', mt: 3 }}>
        <Button onClick={() => logout('idle')}>Sign out now</Button>
        <Button variant="contained" onClick={stay} autoFocus>Keep me signed in</Button>
      </Box>
    </Dialog>
  );
};

export default IdleGuard;
