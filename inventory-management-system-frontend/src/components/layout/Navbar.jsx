import { useState } from 'react';
import {
  AppBar, Toolbar, Box, IconButton, Typography, Avatar, Menu,
  MenuItem, Divider, ListItemIcon, Tooltip, useTheme, useMediaQuery,
} from '@mui/material';
import {
  Menu as MenuIcon, PanelLeftClose, PanelLeft, LogOut, LayoutGrid, Settings, CalendarDays, FileSpreadsheet, Search, Keyboard, Building2, ShieldCheck, ScanLine, Moon, Sun, Gem,
} from 'lucide-react';
import { useColorMode } from '../../theme/ColorModeContext';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { roleLabel } from '../../utils/roleUtils';
import { SETTINGS_ACCESS } from '../../auth/permissions';
import SearchBar from '../ui/SearchBar';
import NotificationBell from '../common/NotificationBell';
import VoiceCommandButton from '../voice/VoiceCommandButton';
import BomCheckDialog from '../bom/BomCheckDialog';
import ScanDialog from '../scan/ScanDialog';
import useScanner from '../storage3d/useScanner';
import { P } from '../../auth/permissions';
import CommandPalette, { Kbd } from '../common/CommandPalette';
import { modKeyLabel } from '../../hooks/useHotkeys';
import { colors, layout } from '../../theme/tokens';
import { formatDate, companyNow } from '../../utils/dates';
import { useCompanyPrefs } from '../../context/CompanyPrefsContext';

const ROUTE_TITLES = {
  '/dashboard': 'Dashboard',
  '/equipment': 'Equipment',
  '/components': 'Components',
  '/component-categories': 'Categories',
  '/storage-3d': 'Storage 3D',
  '/inventory': 'Inventory',
  '/projects': 'Projects',
  '/purchases': 'Purchases',
  '/suppliers': 'Suppliers',
  '/reports': 'Reports',
  '/notifications': 'Notifications',
  '/settings': 'Settings',
  '/billing': 'Plan & Billing',
};

const Navbar = ({
  onMenuClick, onToggleCollapse, collapsed, sidebarWidth,
  paletteOpen = false, onOpenPalette, onClosePalette, onShowShortcuts,
}) => {
  const { email, role, roleName, logout, companyName, can } = useAuth();
  const { moduleOn, prefs: { billing } } = useCompanyPrefs();
  const { mode, toggle: toggleMode } = useColorMode();
  const location = useLocation();
  const navigate = useNavigate();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [anchorEl, setAnchorEl] = useState(null);
  const [query, setQuery] = useState('');
  const [bomOpen, setBomOpen] = useState(false);
  const [scan, setScan] = useState(null); // null = closed, else { code }

  // A USB / Bluetooth scanner used anywhere in the app opens the Scan window with the part.
  // Storage 3D has its own scanner handling (it opens the drawer), so it is left alone there.
  const scanAnywhere = can(P.COMPONENTS_VIEW) && !scan && !location.pathname.startsWith('/storage-3d');
  useScanner((code) => {
    // Scanning into a barcode box (e.g. the part form) fills that box instead.
    if (document.activeElement?.closest?.('[data-barcode-input]')) return;
    setScan({ code, at: Date.now() });
  }, { enabled: scanAnywhere });

  // Upload a BOM / Excel to check stock — lives inside the search bar on desktop and
  // as its own icon on mobile (where the search bar is hidden).
  const bomButton = (
    <Tooltip title="Upload a BOM / Excel to check which parts are in stock">
      <IconButton
        size="small"
        onClick={() => setBomOpen(true)}
        aria-label="Check a BOM file against inventory"
        sx={{ color: colors.primary, mr: isMobile ? 0 : -0.75, '&:hover': { bgcolor: colors.primarySoft } }}
      >
        <FileSpreadsheet size={isMobile ? 19 : 17} />
      </IconButton>
    </Tooltip>
  );

  // "Ctrl K" key-cap hint inside the search bar — click it (or press it) to open the
  // command palette, which searches pages and actions as well as components.
  const paletteHint = (
    <Tooltip title="Command palette — jump to any page, action or component">
      <Box
        component="button"
        type="button"
        onClick={onOpenPalette}
        aria-label={`Open command palette (${modKeyLabel}+K)`}
        sx={{
          all: 'unset', display: 'inline-flex', alignItems: 'center', gap: 0.25, cursor: 'pointer', borderRadius: '6px', p: 0.25,
          transition: 'background-color .18s ease', '&:hover': { bgcolor: colors.hover },
          '&:focus-visible': { outline: `2px solid ${colors.primary}` },
        }}
      >
        <Kbd>{modKeyLabel}</Kbd><Kbd>K</Kbd>
      </Box>
    </Tooltip>
  );

  const pageKey = Object.keys(ROUTE_TITLES).find((k) => location.pathname.startsWith(k));
  const pageTitle = ROUTE_TITLES[pageKey] || 'Overview';
  const initial = (email || 'U').charAt(0).toUpperCase();
  const todayLabel = formatDate(companyNow());

  // Global search hands the term to the Components page, which owns the real
  // catalogue filter (code, name, category, location).
  const submitSearch = (e) => {
    if (e.key !== 'Enter') return;
    const term = query.trim();
    if (!term) return;
    navigate(`/components?q=${encodeURIComponent(term)}`);
    setQuery('');
  };

  return (
    <AppBar
      position="fixed"
      elevation={0}
      sx={{
        width: { md: `calc(100% - ${sidebarWidth}px)` },
        ml: { md: `${sidebarWidth}px` },
        bgcolor: colors.overlay,
        backdropFilter: 'blur(8px)',
        color: colors.textPrimary,
        borderBottom: `1px solid ${colors.border}`,
        boxShadow: '0 1px 2px rgba(15,23,42,0.04)',
        transition: 'width .2s ease, margin .2s ease',
      }}
    >
      <Toolbar sx={{ height: layout.navbarHeight, minHeight: layout.navbarHeight, px: { xs: 1.5, md: 2.5 }, gap: 1.5 }}>
        {/* Mobile menu / desktop collapse */}
        <IconButton size="small" onClick={isMobile ? onMenuClick : onToggleCollapse} sx={{ color: colors.textSecondary }}>
          {isMobile ? <MenuIcon size={19} /> : collapsed ? <PanelLeft size={17} /> : <PanelLeftClose size={17} />}
        </IconButton>

        {/* Page title */}
        <Typography sx={{ fontSize: '0.9375rem', fontWeight: 600, letterSpacing: '-0.008em', minWidth: 0 }} noWrap>
          {pageTitle}
        </Typography>

        {/* Company (tenant) badge — every screen shows only this company's data */}
        {companyName && (
          <Tooltip title={`You are working in ${companyName}`}>
            <Box
              sx={{
                display: { xs: 'none', sm: 'inline-flex' }, alignItems: 'center', gap: 0.75, ml: 0.5,
                px: 1.1, py: 0.4, borderRadius: '999px', maxWidth: 260,
                bgcolor: colors.primarySoft, color: colors.primary, border: '1px solid rgba(34,73,127,0.14)',
              }}
            >
              <Building2 size={14} style={{ flexShrink: 0 }} />
              <Typography sx={{ fontSize: '0.75rem', fontWeight: 600 }} noWrap>{companyName}</Typography>
            </Box>
          </Tooltip>
        )}

        {/* Trial countdown / plan nudge (F7) — owners only */}
        {can(P.SETTINGS_MANAGE) && billing && (billing.status === 'TRIAL' || billing.status === 'PAST_DUE' || billing.plan === 'FREE') && (
          <Tooltip title={billing.status === 'TRIAL' ? `Your ${billing.planLabel} trial ends in ${billing.daysLeft} day${billing.daysLeft === 1 ? '' : 's'}` : 'See plans'}>
            <Box component="button" onClick={() => navigate('/billing')}
              sx={{
                display: { xs: 'none', md: 'inline-flex' }, alignItems: 'center', gap: 0.6, ml: 0.75, px: 1.1, py: 0.4, borderRadius: '999px',
                border: 0, cursor: 'pointer', fontFamily: 'inherit', fontSize: '0.75rem', fontWeight: 700, color: '#fff',
                background: billing.status === 'PAST_DUE' ? colors.danger : 'linear-gradient(90deg, #2F6DB5, #7E6CC4)',
                boxShadow: '0 6px 16px -8px rgba(47,109,181,.8)', transition: 'transform .2s', '&:hover': { transform: 'translateY(-1px)' },
              }}>
              <Gem size={13} />
              {billing.status === 'TRIAL' ? `Trial · ${billing.daysLeft}d left` : billing.status === 'PAST_DUE' ? 'Payment due' : 'Upgrade'}
            </Box>
          </Tooltip>
        )}

        <Box sx={{ flexGrow: 1 }} />

        {/* Current date */}
        <Box sx={{ display: { xs: 'none', lg: 'flex' }, alignItems: 'center', gap: 0.75, mr: 0.5, color: colors.textMuted }}>
          <CalendarDays size={15} />
          <Typography sx={{ fontSize: '0.75rem', fontWeight: 500 }}>{todayLabel}</Typography>
        </Box>

        {/* Search (desktop only — every page carries its own filter bar on mobile) */}
        {!isMobile ? (
          <SearchBar
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={submitSearch}
            placeholder="Search components…"
            width={300}
            sx={{ bgcolor: colors.canvas }}
            inputProps={{ 'aria-label': 'Search components' }}
            endAdornment={<>{paletteHint}{bomButton}</>}
          />
        ) : (
          <>
            {/* Mobile: the palette is the search */}
            <IconButton size="small" onClick={onOpenPalette} aria-label="Search" sx={{ color: colors.textSecondary }}>
              <Search size={19} />
            </IconButton>
            {bomButton}
          </>
        )}
        <BomCheckDialog open={bomOpen} onClose={() => setBomOpen(false)} />
        <CommandPalette
          open={paletteOpen}
          onClose={onClosePalette}
          onCheckBom={() => setBomOpen(true)}
          onShowShortcuts={onShowShortcuts}
        />

        {/* Light / dark mode — the new mode grows out of this button */}
        <Tooltip title={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
          <IconButton onClick={toggleMode} aria-label="Toggle dark mode"
            sx={{
              color: mode === 'dark' ? colors.accent : colors.textSecondary, '&:hover': { bgcolor: colors.hover },
              '& svg': { transition: 'transform .5s cubic-bezier(.4,0,.2,1)' }, '&:hover svg': { transform: 'rotate(40deg) scale(1.1)' },
            }}>
            {mode === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
          </IconButton>
        </Tooltip>
        {/* Scan — camera or scanner: look up, receive or issue parts */}
        {can(P.COMPONENTS_VIEW) && (
          <Tooltip title="Scan a barcode or QR — look up, receive or issue parts">
            <IconButton onClick={() => setScan({ code: '' })} aria-label="Scan a barcode"
              sx={{ color: colors.primary, '&:hover': { bgcolor: colors.primarySoft } }}>
              <ScanLine size={20} />
            </IconButton>
          </Tooltip>
        )}
        <ScanDialog open={!!scan} initialCode={scan?.code} onClose={() => setScan(null)} />

        {/* Voice command — add/remove stock hands-free */}
        <VoiceCommandButton />

        {/* Notifications — dynamic bell */}
        <NotificationBell />

        {/* Profile */}
        <Box
          onClick={(e) => setAnchorEl(e.currentTarget)}
          sx={{
            display: 'flex', alignItems: 'center', gap: 1, pl: 1, cursor: 'pointer', borderRadius: '10px',
            transition: 'background-color .18s ease', '&:hover': { bgcolor: colors.hover }, py: 0.5, pr: { xs: 0.5, sm: 1 },
          }}
        >
          <Avatar
            sx={{
              width: 30, height: 30, fontSize: '0.75rem', fontWeight: 600,
              bgcolor: colors.primary,
            }}
          >
            {initial}
          </Avatar>
          <Box sx={{ display: { xs: 'none', sm: 'block' }, textAlign: 'left', minWidth: 0 }}>
            <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, lineHeight: 1.25 }} noWrap>
              {email?.split('@')[0] || 'User'}
            </Typography>
            <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted, lineHeight: 1.25 }}>
              {roleName || roleLabel(role)}
            </Typography>
          </Box>
        </Box>

        <Menu
          anchorEl={anchorEl}
          open={Boolean(anchorEl)}
          onClose={() => setAnchorEl(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{ paper: { sx: { minWidth: 230 } } }}
        >
          <Box sx={{ px: 2, py: 1.5 }}>
            <Typography sx={{ fontSize: '0.875rem', fontWeight: 600 }} noWrap>{email}</Typography>
            <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>
              {roleName || roleLabel(role)}{companyName ? ` · ${companyName}` : ''}
            </Typography>
          </Box>
          <Divider />
          {moduleOn('LIBRARY') && (
            <MenuItem onClick={() => { setAnchorEl(null); navigate('/modules'); }}>
              <ListItemIcon><LayoutGrid size={18} /></ListItemIcon>
              Switch Module
            </MenuItem>
          )}
          {can(SETTINGS_ACCESS) && (
            <MenuItem onClick={() => { setAnchorEl(null); navigate('/settings'); }}>
              <ListItemIcon><Settings size={18} /></ListItemIcon>
              Settings
            </MenuItem>
          )}
          <MenuItem onClick={() => { setAnchorEl(null); navigate('/account/security'); }}>
            <ListItemIcon><ShieldCheck size={18} /></ListItemIcon>
            Security &amp; sign-in
          </MenuItem>
          <MenuItem onClick={() => { setAnchorEl(null); onShowShortcuts?.(); }}>
            <ListItemIcon><Keyboard size={18} /></ListItemIcon>
            Keyboard shortcuts
            <Kbd sx={{ ml: 'auto' }}>?</Kbd>
          </MenuItem>
          <Divider />
          <MenuItem
            onClick={() => { setAnchorEl(null); logout(); }}
            sx={{ color: colors.danger, '& .MuiListItemIcon-root': { color: colors.danger } }}
          >
            <ListItemIcon><LogOut size={18} /></ListItemIcon>
            Log out
          </MenuItem>
        </Menu>
      </Toolbar>
    </AppBar>
  );
};

export default Navbar;
