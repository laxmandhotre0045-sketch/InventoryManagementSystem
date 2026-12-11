import { Box, Typography } from '@mui/material';
import { colors } from '../../theme/tokens';

/** Circular progress with the value in the middle; the arc animates when the value changes. */
const ProgressRing = ({ value, size = 64, stroke = 7, color = colors.primary, label }) => {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <Box sx={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={colors.border} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, Number(value) || 0) / 100)}
          style={{ transition: 'stroke-dashoffset 1s cubic-bezier(.4,0,.2,1)' }} />
      </svg>
      <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
        <Typography sx={{ fontSize: size > 80 ? '1.25rem' : size < 56 ? '0.6875rem' : '0.8125rem', fontWeight: 700 }}>{label ?? `${Math.round(Number(value) || 0)}%`}</Typography>
      </Box>
    </Box>
  );
};

export default ProgressRing;
