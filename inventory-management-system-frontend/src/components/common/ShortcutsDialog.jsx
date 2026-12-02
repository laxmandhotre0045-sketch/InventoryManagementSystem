import { Box, Dialog, DialogContent, DialogTitle, IconButton, Typography } from '@mui/material';
import { Keyboard, X } from 'lucide-react';
import { Kbd } from './CommandPalette';
import { modKeyLabel } from '../../hooks/useHotkeys';
import { colors } from '../../theme/tokens';

// Every shortcut the inventory layout responds to. Keep in step with Layout.jsx / Navbar.jsx.
const GROUPS = [
  {
    title: 'General',
    items: [
      { keys: [modKeyLabel, 'K'], label: 'Open command palette' },
      { keys: ['/'], label: 'Search (opens the command palette)' },
      { keys: ['?'], label: 'Show keyboard shortcuts' },
      { keys: ['Esc'], label: 'Close dialog or palette' },
    ],
  },
  {
    title: 'Go to',
    sequence: true,
    items: [
      { keys: ['G', 'D'], label: 'Dashboard' },
      { keys: ['G', 'C'], label: 'Components' },
      { keys: ['G', 'S'], label: 'Storage 3D' },
      { keys: ['G', 'P'], label: 'Projects' },
    ],
  },
  {
    title: 'In the command palette',
    items: [
      { keys: ['↑', '↓'], label: 'Move through results' },
      { keys: ['Enter'], label: 'Open the highlighted result' },
      { keys: ['Tab'], label: 'Switch a component to “Locate in 3D”' },
    ],
  },
];

const ShortcutsDialog = ({ open, onClose }) => (
  <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth aria-labelledby="shortcuts-title">
    <DialogTitle id="shortcuts-title" sx={{ display: 'flex', alignItems: 'center', gap: 1.25, pr: 1.5 }}>
      <Box sx={{ width: 30, height: 30, borderRadius: '8px', display: 'grid', placeItems: 'center', bgcolor: colors.primarySoft, color: colors.primary }}>
        <Keyboard size={16} />
      </Box>
      <Box component="span" sx={{ flexGrow: 1, fontSize: '1rem', fontWeight: 600 }}>Keyboard shortcuts</Box>
      <IconButton size="small" onClick={onClose} aria-label="Close"><X size={17} /></IconButton>
    </DialogTitle>
    <DialogContent sx={{ pt: 0.5, pb: 2.5 }}>
      {GROUPS.map((group) => (
        <Box key={group.title} sx={{ mt: 1.5 }}>
          <Typography sx={{ fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: colors.textMuted, mb: 0.5 }}>
            {group.title}
          </Typography>
          {group.items.map((item) => (
            <Box key={item.label} sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 0.75, borderBottom: `1px solid ${colors.border}`, '&:last-of-type': { borderBottom: 0 } }}>
              <Typography sx={{ flexGrow: 1, fontSize: '0.8125rem', color: colors.textPrimary }}>{item.label}</Typography>
              <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
                {item.keys.map((k, i) => (
                  <Box key={k} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
                    {/* "then" between sequence keys (G then D); plain gap for chords. */}
                    {i > 0 && group.sequence && <Typography component="span" sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>then</Typography>}
                    <Kbd>{k}</Kbd>
                  </Box>
                ))}
              </Box>
            </Box>
          ))}
        </Box>
      ))}
    </DialogContent>
  </Dialog>
);

export default ShortcutsDialog;
