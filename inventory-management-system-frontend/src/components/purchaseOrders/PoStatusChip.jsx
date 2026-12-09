import { Box } from '@mui/material';
import { statusMeta } from './poStatus';

const PoStatusChip = ({ status, size = 'md' }) => {
  const m = statusMeta(status);
  const Icon = m.icon;
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex', alignItems: 'center', gap: 0.5, px: size === 'sm' ? 0.75 : 1, py: 0.25,
        borderRadius: 999, bgcolor: m.soft, color: m.color, fontWeight: 600,
        fontSize: size === 'sm' ? '0.6875rem' : '0.75rem', whiteSpace: 'nowrap',
      }}
    >
      <Icon size={size === 'sm' ? 11 : 13} strokeWidth={2.2} />
      {m.label}
    </Box>
  );
};

export default PoStatusChip;
