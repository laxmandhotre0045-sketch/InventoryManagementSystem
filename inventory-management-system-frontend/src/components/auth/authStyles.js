import { keyframes } from '@mui/system';
import { colors } from '../../theme/tokens';

export const APP_VERSION = 'v1.6.0';

/** Brand navy and orange used by the sign-in page. */
export const NAVY = '#0E2A5C';
export const ORANGE = '#F47B20';

const rise = keyframes`from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; }`;

export const reduced = { '@media (prefers-reduced-motion: reduce)': { animation: 'none' } };
export const enter = (i) => ({ animation: `${rise} .7s cubic-bezier(.2,.7,.2,1) both`, animationDelay: `${0.07 * i}s`, ...reduced });

/** Shared input look for the account pages. */
export const authFieldSx = {
  '& .MuiOutlinedInput-root': {
    borderRadius: '11px', bgcolor: colors.paper,
    transition: 'box-shadow .2s ease',
    '&.Mui-focused': { boxShadow: `0 0 0 4px color-mix(in srgb, ${colors.primary} 14%, transparent)` },
  },
  '& .MuiOutlinedInput-input': { py: 1.6 },
  '& input::placeholder': { color: colors.textSecondary, opacity: 0.65 },
};

export const authLabelSx = { fontSize: 13.5, fontWeight: 600, mb: 0.75, color: colors.textPrimary };

export const authButtonSx = {
  height: 48, fontSize: 15, fontWeight: 700, borderRadius: '11px', textTransform: 'none',
  background: 'linear-gradient(90deg, #1D3F8F, #2454C5)', boxShadow: '0 10px 24px -12px rgba(36,84,197,.9)',
  transition: 'transform .2s ease, box-shadow .2s ease',
  '&:hover': { transform: 'translateY(-1px)', boxShadow: '0 14px 28px -12px rgba(36,84,197,1)', background: 'linear-gradient(90deg, #1D3F8F, #2B5FD9)' },
  '& .MuiButton-endIcon': { transition: 'transform .2s' },
  '&:hover .MuiButton-endIcon': { transform: 'translateX(3px)' },
};

