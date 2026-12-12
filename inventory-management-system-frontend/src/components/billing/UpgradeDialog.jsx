import { useEffect, useState } from 'react';
import { Box, Button, Dialog, Typography } from '@mui/material';
import { keyframes } from '@mui/system';
import { useNavigate } from 'react-router-dom';
import { Gem, Users, Boxes, MapPinned, Sparkles, Lock, X } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { P } from '../../auth/permissions';
import { PLAN_COLORS, PLAN_LABELS } from '../../api/billingApi';
import { colors, fade } from '../../theme/tokens';

const float = keyframes`0%, 100% { transform: translateY(0) rotate(-4deg); } 50% { transform: translateY(-6px) rotate(4deg); }`;
const shine = keyframes`from { background-position: -200% 0; } to { background-position: 200% 0; }`;

const METRIC_ICONS = { USERS: Users, ITEMS: Boxes, LOCATIONS: MapPinned, AI_READS: Sparkles };

/**
 * App-wide "you've reached your plan's limit" dialog (F7). Opens whenever the server answers
 * 402 PLAN_LIMIT / PLAN_MODULE (see axiosClient), so every form gets the same friendly upsell.
 */
const UpgradeDialog = () => {
  const [info, setInfo] = useState(null);
  const navigate = useNavigate();
  const { can } = useAuth();

  useEffect(() => {
    const onLimit = (e) => setInfo(e.detail || {});
    window.addEventListener('sv-plan-limit', onLimit);
    return () => window.removeEventListener('sv-plan-limit', onLimit);
  }, []);

  const isModule = info?.code === 'PLAN_MODULE';
  const Icon = isModule ? Lock : METRIC_ICONS[info?.metric] || Gem;
  const target = isModule ? info?.plan : null;
  const accent = PLAN_COLORS[target] || PLAN_COLORS.GROWTH;
  const message = (info?.message || '').replace(/ ?Upgrade (your plan )?in Settings.*$/, '');

  return (
    <Dialog open={!!info} onClose={() => setInfo(null)} maxWidth="xs" fullWidth
      PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
      <Box sx={{ position: 'relative', p: 3.5, pb: 3, textAlign: 'center', color: '#fff',
        background: `linear-gradient(135deg, ${accent}, ${fade(accent, 0.7)} 60%, #1d2b4a)` }}>
        <Box component="button" onClick={() => setInfo(null)} aria-label="Close"
          sx={{ position: 'absolute', top: 10, right: 10, border: 0, bgcolor: 'rgba(255,255,255,.15)', color: '#fff', width: 30, height: 30,
            borderRadius: '50%', display: 'grid', placeItems: 'center', cursor: 'pointer', '&:hover': { bgcolor: 'rgba(255,255,255,.28)' } }}>
          <X size={16} />
        </Box>
        <Box sx={{ width: 68, height: 68, mx: 'auto', borderRadius: 3, display: 'grid', placeItems: 'center',
          bgcolor: 'rgba(255,255,255,.18)', border: '1px solid rgba(255,255,255,.35)', animation: `${float} 3s ease-in-out infinite` }}>
          <Icon size={32} />
        </Box>
        <Typography sx={{ fontSize: '1.25rem', fontWeight: 800, mt: 2 }}>
          {isModule ? `Unlock with ${PLAN_LABELS[target] || 'a bigger plan'}` : 'You’ve reached your plan’s limit'}
        </Typography>
      </Box>
      <Box sx={{ p: 3, textAlign: 'center' }}>
        <Typography sx={{ color: colors.textSecondary, lineHeight: 1.55 }}>{message}</Typography>
        <Typography sx={{ color: colors.textMuted, fontSize: '0.8125rem', mt: 1.25 }}>
          {can(P.SETTINGS_MANAGE) ? 'Nothing is lost — upgrade and carry on where you left off.' : 'Ask your company admin to upgrade the plan.'}
        </Typography>
        <Box sx={{ display: 'flex', gap: 1.25, justifyContent: 'center', mt: 3 }}>
          <Button onClick={() => setInfo(null)}>Not now</Button>
          {can(P.SETTINGS_MANAGE) && (
            <Button variant="contained" startIcon={<Gem size={16} />}
              onClick={() => { setInfo(null); navigate('/billing'); }}
              sx={{ backgroundImage: `linear-gradient(110deg, ${accent} 40%, ${fade('#ffffff', 0.35)} 50%, ${accent} 60%)`,
                backgroundSize: '200% 100%', animation: `${shine} 2.6s linear infinite` }}>
              See plans
            </Button>
          )}
        </Box>
      </Box>
    </Dialog>
  );
};

export default UpgradeDialog;
