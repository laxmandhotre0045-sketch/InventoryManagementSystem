import { useMemo, useState } from 'react';
import { Box, Button, Switch, Typography, Chip } from '@mui/material';
import { keyframes } from '@mui/system';
import { Save, RotateCcw, Blocks, Check, Lock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { updateSettings } from '../../api/settingsApi';
import { useCompanyPrefs } from '../../context/CompanyPrefsContext';
import { MODULES } from '../../config/modules';
import { colors, fade } from '../../theme/tokens';

const rise = keyframes`from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; }`;

const CORE = ['Dashboard', 'Components & categories', 'Stock in / out', 'Stock ledger', 'Suppliers', 'Reports', 'Import / export', 'Audit log'];

/**
 * Settings → Modules (F6): switch optional modules on or off for the whole company.
 * Off modules disappear from the menu, search and dashboard, and the server refuses
 * changes in them; their data is kept and comes back when the module is turned on.
 */
const ModulesManager = ({ notify }) => {
  const { reload, switchOn, inPlan } = useCompanyPrefs();
  const navigate = useNavigate();
  const initial = useMemo(() => Object.fromEntries(MODULES.map((m) => [m.key, switchOn(m.key)])), [switchOn]);
  const [draft, setDraft] = useState(null);
  const state = draft || initial;
  const [saving, setSaving] = useState(false);
  const dirty = MODULES.some((m) => state[m.key] !== initial[m.key]);
  const onCount = MODULES.filter((m) => state[m.key] && inPlan(m.key)).length;

  // Modules outside the plan open Plan & billing instead of toggling.
  const toggle = (key) => (inPlan(key) ? setDraft({ ...state, [key]: !state[key] }) : navigate('/billing'));

  const save = async () => {
    setSaving(true);
    try {
      await updateSettings(Object.fromEntries(MODULES.map((m) => [m.setting, state[m.key] ? 'true' : 'false'])));
      await reload();
      setDraft(null);
      notify('Modules updated — the menu has changed to match');
    } catch (err) {
      notify(err.response?.data?.message || 'Could not save modules', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap', mb: 2.5 }}>
        <Box>
          <Typography sx={{ fontSize: '0.9375rem', fontWeight: 650 }}>Modules</Typography>
          <Typography sx={{ color: colors.textMuted, fontSize: '0.75rem', maxWidth: 640 }}>
            Turn off what your company doesn&apos;t use to keep the app simple. Switched-off modules leave the menu, search and dashboard;
            their data is kept and comes back when you turn them on again.
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
          <Box sx={{ position: 'relative', width: 46, height: 46, borderRadius: '50%', display: 'grid', placeItems: 'center',
            background: `conic-gradient(${colors.primary} ${(onCount / MODULES.length) * 360}deg, ${colors.border} 0)`, transition: 'background .3s' }}>
            <Box sx={{ width: 36, height: 36, borderRadius: '50%', bgcolor: colors.paper, display: 'grid', placeItems: 'center' }}>
              <Typography sx={{ fontSize: '0.75rem', fontWeight: 800 }}>{onCount}/{MODULES.length}</Typography>
            </Box>
          </Box>
          <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary }}>modules on</Typography>
        </Box>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(3, 1fr)', xl: 'repeat(4, 1fr)' }, gap: 1.5 }}>
        {MODULES.map((m, i) => {
          const locked = !inPlan(m.key);
          const on = state[m.key] && !locked;
          const changed = !locked && state[m.key] !== initial[m.key];
          return (
            <Box key={m.key} onClick={() => toggle(m.key)} role="switch" aria-checked={on} tabIndex={0}
              onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggle(m.key); } }}
              sx={{
                p: 2, borderRadius: 3, cursor: 'pointer', position: 'relative', outline: 'none',
                border: `1.5px solid ${on ? fade(m.color, 0.45) : colors.border}`,
                bgcolor: on ? fade(m.color, 0.06) : colors.paper,
                opacity: on ? 1 : 0.72, filter: on ? 'none' : 'grayscale(.6)',
                transition: 'all .25s ease', animation: `${rise} .4s ease both`, animationDelay: `${i * 0.035}s`,
                '&:hover, &:focus-visible': { opacity: 1, filter: 'none', transform: 'translateY(-2px)', boxShadow: `0 12px 26px -16px ${fade(m.color, 0.8)}` },
              }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                <Box sx={{ width: 40, height: 40, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: on ? m.color : fade(m.color, 0.12), color: on ? '#fff' : m.color, transition: 'all .25s' }}>
                  <m.icon size={19} />
                </Box>
                <Typography sx={{ fontWeight: 700, fontSize: '0.9375rem', flex: 1, minWidth: 0 }}>{m.label}</Typography>
                {locked ? (
                  <Chip size="small" icon={<Lock size={12} />} label={m.key === 'STORAGE_3D' || m.key === 'LIBRARY' ? 'Growth' : 'Starter'}
                    sx={{ height: 22, fontSize: '0.6875rem', fontWeight: 700, bgcolor: fade(colors.warning, 0.14), color: colors.warning, '& .MuiChip-icon': { color: colors.warning } }} />
                ) : (
                  <Switch checked={on} size="small" onClick={(e) => e.stopPropagation()} onChange={() => toggle(m.key)}
                    sx={{ '& .Mui-checked': { color: `${m.color} !important` }, '& .Mui-checked + .MuiSwitch-track': { bgcolor: `${m.color} !important` } }} />
                )}
              </Box>
              <Typography sx={{ fontSize: '0.78rem', color: colors.textSecondary, mt: 1.25, lineHeight: 1.45 }}>
                {locked ? 'Not in your plan — click to see plans that include it.' : m.desc}
              </Typography>
              {changed && (
                <Chip size="small" label={on ? 'Will turn on' : 'Will turn off'}
                  sx={{ position: 'absolute', top: -10, right: 12, height: 20, fontSize: '0.6875rem', fontWeight: 700,
                    bgcolor: on ? colors.success : colors.warning, color: '#fff' }} />
              )}
            </Box>
          );
        })}
      </Box>

      <Box sx={{ mt: 2.5, p: 1.75, borderRadius: 2.5, bgcolor: fade(colors.primary, 0.05), border: `1px dashed ${fade(colors.primary, 0.25)}`, display: 'flex', gap: 1.25, alignItems: 'center', flexWrap: 'wrap' }}>
        <Blocks size={17} color={colors.primary} />
        <Typography sx={{ fontSize: '0.8125rem', fontWeight: 650, mr: 0.5 }}>Always on:</Typography>
        {CORE.map((c) => (
          <Box key={c} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontSize: '0.75rem', color: colors.textSecondary }}>
            <Check size={12} color={colors.success} />{c}
          </Box>
        ))}
      </Box>

      <Box sx={{ display: 'flex', gap: 1.25, mt: 3 }}>
        <Button variant="contained" startIcon={<Save size={17} />} disabled={!dirty || saving} onClick={save}>
          {saving ? 'Saving…' : 'Save changes'}
        </Button>
        {dirty && <Button startIcon={<RotateCcw size={16} />} onClick={() => setDraft(null)} disabled={saving}>Undo</Button>}
      </Box>
    </Box>
  );
};

export default ModulesManager;
