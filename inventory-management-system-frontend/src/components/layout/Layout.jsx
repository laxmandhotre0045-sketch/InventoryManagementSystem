import { useCallback, useState } from 'react';
import { Box } from '@mui/material';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import Navbar from './Navbar';
import Sidebar, { DRAWER_WIDTH, COLLAPSED_WIDTH } from './Sidebar';
import ShortcutsDialog from '../common/ShortcutsDialog';
import useHotkeys from '../../hooks/useHotkeys';
import { colors, layout } from '../../theme/tokens';
import { useCompanyPrefs } from '../../context/CompanyPrefsContext';
import ModuleOff from '../common/ModuleOff';
import UpgradeDialog from '../billing/UpgradeDialog';
import { moduleForPath } from '../../config/modules';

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

// Soft pools of colour plus a faint dot grid behind every page, fixed to the viewport
// so it stays put while content scrolls. Dark mode keeps it as a dim aurora.
const backdropSx = {
  position: 'relative',
  isolation: 'isolate',
  '&::before': {
    content: '""', position: 'fixed', inset: 0, zIndex: -1, pointerEvents: 'none',
    background: [
      'radial-gradient(800px 460px at 12% -8%, rgba(96,165,250,0.22), transparent 60%)',
      'radial-gradient(700px 420px at 100% 0%, rgba(251,191,36,0.16), transparent 60%)',
      'radial-gradient(900px 520px at 60% 110%, rgba(45,212,191,0.16), transparent 65%)',
      'radial-gradient(600px 400px at 0% 100%, rgba(167,139,250,0.14), transparent 60%)',
    ].join(', '),
  },
  '&::after': {
    content: '""', position: 'fixed', inset: 0, zIndex: -1, pointerEvents: 'none', opacity: 0.55,
    backgroundImage: `radial-gradient(${colors.borderStrong} 1px, transparent 1.2px)`,
    backgroundSize: '22px 22px',
    maskImage: 'linear-gradient(180deg, #000 0%, transparent 70%)',
  },
  '[data-theme="dark"] &::before': { opacity: 0.55 },
  '[data-theme="dark"] &::after': { opacity: 0.35 },
};

const Layout = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const sidebarWidth = collapsed ? COLLAPSED_WIDTH : DRAWER_WIDTH;
  const location = useLocation();
  // Subscribing re-renders every page when currency / date settings change.
  const { moduleOn } = useCompanyPrefs();
  const pageModule = moduleForPath(location.pathname);
  const moduleOff = pageModule && !moduleOn(pageModule.key);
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
          ...backdropSx,
        }}
      >
        {/* Spacer for the fixed navbar */}
        <Box sx={{ height: layout.navbarHeight }} />
        {/* Keyed by pathname so the enter animation replays on every route change. */}
        <Box key={location.pathname} sx={{ p: { xs: 2, md: 3, xl: 4 }, width: '100%', ...routeEnterSx }}>
          {moduleOff ? <ModuleOff module={pageModule} /> : <Outlet />}
        </Box>
      </Box>

      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <UpgradeDialog />
    </Box>
  );
};

export default Layout;
