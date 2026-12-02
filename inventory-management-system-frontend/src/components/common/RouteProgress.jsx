import { Box, CircularProgress, Portal } from '@mui/material';
import { colors } from '../../theme/tokens';

/**
 * Suspense fallback for lazy routes: a thin indeterminate bar pinned to the very top
 * of the window (portalled to <body> so no transformed ancestor can trap it), plus a
 * spinner that only fades in if the chunk is genuinely slow. Fast loads therefore show
 * nothing but a brief sliver of progress instead of a flashing spinner.
 */
const RouteProgress = () => (
  <>
    <Portal>
      <Box
        role="progressbar"
        aria-label="Loading page"
        sx={{
          position: 'fixed', top: 0, left: 0, right: 0, height: 2, zIndex: 2000, overflow: 'hidden', pointerEvents: 'none',
          // Wait a beat before appearing so cached chunks never flash the bar.
          animation: 'svProgFade .2s ease 120ms backwards',
          '@keyframes svProgFade': { from: { opacity: 0 }, to: { opacity: 1 } },
          '&::after': {
            content: '""', position: 'absolute', top: 0, bottom: 0, left: 0, width: '40%',
            background: `linear-gradient(90deg, transparent, ${colors.primary}, transparent)`,
            animation: 'svProgSlide 1.1s cubic-bezier(.4,0,.2,1) infinite',
          },
          '@keyframes svProgSlide': { from: { transform: 'translateX(-100%)' }, to: { transform: 'translateX(250%)' } },
          '@media (prefers-reduced-motion: reduce)': {
            animation: 'none',
            // A static, soft bar still says "loading" without movement.
            '&::after': { animation: 'none', width: '100%', opacity: 0.5, background: colors.primary },
          },
        }}
      />
    </Portal>
    <Box sx={{
      display: 'flex', justifyContent: 'center', alignItems: 'center', py: 12,
      animation: 'svSpinIn .3s ease 600ms backwards',
      '@keyframes svSpinIn': { from: { opacity: 0 }, to: { opacity: 1 } },
      '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
    }}>
      <CircularProgress size={28} sx={{ color: colors.textMuted }} />
    </Box>
  </>
);

export default RouteProgress;
