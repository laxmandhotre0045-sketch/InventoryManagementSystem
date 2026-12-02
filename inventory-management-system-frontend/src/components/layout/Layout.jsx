import { useCallback, useState } from 'react';
import { Box } from '@mui/material';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import Navbar from './Navbar';
import Sidebar, { DRAWER_WIDTH, COLLAPSED_WIDTH } from './Sidebar';
import ShortcutsDialog from '../common/ShortcutsDialog';
import useHotkeys from '../../hooks/useHotkeys';
import { colors, layout } from '../../theme/tokens';

// Each page fades in and rises 8px when the route changes. `backwards` fill (not
// `both`) matters: once the animation ends no transform is left on the wrapper, so
// position: fixed children (full-screen 3D view, popovers) keep the viewport as
// their containing block.
const routeEnterSx = {
  animation: 'svRouteIn .28s cubic-bezier(.2,.7,.3,1) backwards',
  '@keyframes svRouteIn': {
    from: { opacity: 0, transform: 'translateY(8px)' },
    to: { opacity: 1, transform: 'none' },
  },
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
};

const Layout = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const sidebarWidth = collapsed ? COLLAPSED_WIDTH : DRAWER_WIDTH;
  const location = useLocation();
  const navigate = useNavigate();

  const openPalette = useCallback(() => { setShortcutsOpen(false); setPaletteOpen(true); }, []);
  const closePalette = useCallback(() => setPaletteOpen(false), []);
  const showShortcuts = useCallback(() => { setPaletteOpen(false); setShortcutsOpen(true); }, []);

  // App-wide shortcuts. Plain keys are ignored while typing; Ctrl/⌘+K works anywhere.
  useHotkeys({
    'mod+k': { handler: () => setPaletteOpen((o) => !o), allowInInputs: true },
    '/': openPalette,
    '?': () => setShortcutsOpen((o) => !o),
    'g d': () => navigate('/dashboard'),
    'g c': () => navigate('/components'),
    'g s': () => navigate('/storage-3d'),
    'g p': () => navigate('/projects'),
  });

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: colors.canvas }}>
      <Navbar
        onMenuClick={() => setMobileOpen(true)}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        collapsed={collapsed}
        sidebarWidth={sidebarWidth}
        paletteOpen={paletteOpen}
        onOpenPalette={openPalette}
        onClosePalette={closePalette}
        onShowShortcuts={showShortcuts}
      />
      <Sidebar
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        collapsed={collapsed}
      />
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          width: { md: `calc(100% - ${sidebarWidth}px)` },
          minWidth: 0,
          transition: 'width .2s ease',
        }}
      >
        {/* Spacer for the fixed navbar */}
        <Box sx={{ height: layout.navbarHeight }} />
        {/* Keyed by pathname so the enter animation replays on every route change. */}
        <Box key={location.pathname} sx={{ p: { xs: 2, md: 3 }, maxWidth: 1440, mx: 'auto', ...routeEnterSx }}>
          <Outlet />
        </Box>
      </Box>

      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </Box>
  );
};

export default Layout;
