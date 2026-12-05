import { Box, Card, Typography } from '@mui/material';
import BrandLogo from '../ui/BrandLogo';
import { colors } from '../../theme/tokens';

/** Centered card used by the public account pages (forgot / reset password). */
const AuthShell = ({ icon: Icon, title, subtitle, children }) => (
  <Box
    sx={{
      minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      bgcolor: colors.canvas, p: 2,
      backgroundImage:
        'linear-gradient(rgba(34,73,127,0.02) 1px, transparent 1px), linear-gradient(90deg, rgba(34,73,127,0.02) 1px, transparent 1px)',
      backgroundSize: '44px 44px',
    }}
  >
    <Box sx={{ width: '100%', maxWidth: 440 }}>
      <Box sx={{ display: 'flex', justifyContent: 'center', mb: 3 }}>
        <BrandLogo width={200} />
      </Box>
      <Card
        sx={{
          p: { xs: 3, sm: 4 }, borderRadius: '16px', border: '1px solid rgba(34,73,127,0.09)',
          boxShadow: '0 1px 2px rgba(16,24,40,0.04), 0 8px 20px rgba(16,24,40,0.04), 0 28px 56px rgba(16,24,40,0.05)',
        }}
      >
        {Icon && (
          <Box
            sx={{
              width: 48, height: 48, borderRadius: '12px', display: 'grid', placeItems: 'center',
              bgcolor: colors.primarySoft, color: colors.primary, mb: 2,
            }}
          >
            <Icon size={24} />
          </Box>
        )}
        <Typography sx={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', mb: 0.5 }}>{title}</Typography>
        {subtitle && (
          <Typography sx={{ fontSize: 14, color: colors.textSecondary, mb: 2.5, lineHeight: 1.55 }}>{subtitle}</Typography>
        )}
        {children}
      </Card>
    </Box>
  </Box>
);

export default AuthShell;
