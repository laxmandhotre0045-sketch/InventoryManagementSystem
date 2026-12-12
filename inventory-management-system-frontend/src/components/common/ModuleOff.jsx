import { Box, Button, Typography } from '@mui/material';
import { keyframes } from '@mui/system';
import { useNavigate } from 'react-router-dom';
import { Power, ArrowLeft, Settings, Lock, Gem } from 'lucide-react';
import { useCompanyPrefs } from '../../context/CompanyPrefsContext';
import { useAuth } from '../../auth/AuthContext';
import { P } from '../../auth/permissions';
import { colors, fade } from '../../theme/tokens';

const pop = keyframes`from { opacity: 0; transform: scale(.94) translateY(10px); } to { opacity: 1; transform: none; }`;
const pulse = keyframes`0%, 100% { box-shadow: 0 0 0 0 var(--ring); } 50% { box-shadow: 0 0 0 14px transparent; }`;

/** Shown in place of a page whose module the company has switched off (F6). */
const ModuleOff = ({ module }) => {
  const navigate = useNavigate();
  const { can } = useAuth();
  const { inPlan } = useCompanyPrefs();
  const locked = !inPlan(module.key);
  const needed = module.key === 'STORAGE_3D' || module.key === 'LIBRARY' ? 'Growth' : 'Starter';
  const Icon = module.icon;
  return (
    <Box sx={{ display: 'grid', placeItems: 'center', minHeight: '60vh' }}>
      <Box sx={{
        textAlign: 'center', maxWidth: 480, p: 4, borderRadius: 4, bgcolor: colors.paper, border: `1px solid ${colors.border}`,
        boxShadow: `0 24px 50px -30px ${fade(module.color, 0.6)}`, animation: `${pop} .45s ease both`,
      }}>
        <Box sx={{
          '--ring': fade(module.color, 0.35), width: 76, height: 76, mx: 'auto', borderRadius: '50%', display: 'grid', placeItems: 'center',
          bgcolor: fade(module.color, 0.12), color: module.color, position: 'relative', animation: `${pulse} 2.4s ease-in-out infinite`,
        }}>
          <Icon size={34} />
          <Box sx={{ position: 'absolute', right: -2, bottom: -2, width: 28, height: 28, borderRadius: '50%', display: 'grid', placeItems: 'center',
            bgcolor: colors.paper, border: `2px solid ${colors.border}`, color: colors.textMuted }}>
            {locked ? <Lock size={14} /> : <Power size={14} />}
          </Box>
        </Box>
        <Typography sx={{ fontSize: '1.375rem', fontWeight: 750, mt: 2.5 }}>
          {locked ? `${module.label} is part of the ${needed} plan` : `${module.label} is switched off`}
        </Typography>
        <Typography sx={{ color: colors.textSecondary, mt: 1 }}>{module.desc}</Typography>
        <Typography sx={{ color: colors.textMuted, fontSize: '0.8125rem', mt: 1.5 }}>
          {locked
            ? (can(P.SETTINGS_MANAGE) ? 'Upgrade your plan to unlock it — your data is kept either way.' : 'Ask your admin to upgrade the plan to use it.')
            : (can(P.SETTINGS_MANAGE) ? 'You can turn it on for your company in Settings → Modules.' : 'Ask your admin to turn it on in Settings → Modules.')}
        </Typography>
        <Box sx={{ display: 'flex', gap: 1.25, justifyContent: 'center', mt: 3, flexWrap: 'wrap' }}>
          <Button variant="outlined" startIcon={<ArrowLeft size={16} />} onClick={() => navigate('/dashboard')}>Back to dashboard</Button>
          {can(P.SETTINGS_MANAGE) && (locked ? (
            <Button variant="contained" startIcon={<Gem size={16} />} onClick={() => navigate('/billing')}>See plans</Button>
          ) : (
            <Button variant="contained" startIcon={<Settings size={16} />} onClick={() => navigate('/settings?tab=modules')}>Manage modules</Button>
          ))}
        </Box>
      </Box>
    </Box>
  );
};

export default ModuleOff;
