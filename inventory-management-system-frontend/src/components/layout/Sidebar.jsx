import { useEffect, useMemo, useState } from 'react';
import {
  Drawer, List, ListItemButton, ListItemIcon, ListItemText, Box, Tooltip, Typography, Avatar, Collapse, useTheme, useMediaQuery,
} from '@mui/material';
import { ArrowLeftRight, ChevronDown } from 'lucide-react';
import { SECTIONS } from '../../config/navigation';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { roleLabel } from '../../utils/roleUtils';
import { layout } from '../../theme/tokens';
import { useCompanyPrefs } from '../../context/CompanyPrefsContext';

const DRAWER_WIDTH = layout.sidebarWidth;
const COLLAPSED_WIDTH = layout.sidebarCollapsedWidth;

// Sidebar palette — the rail is always deep navy, in light and dark mode alike.
const S = {
  bg: 'linear-gradient(180deg, #11203D 0%, #0C1730 55%, #0A1328 100%)',
  text: 'rgba(226,232,240,0.80)',
  textHover: '#FFFFFF',
  muted: 'rgba(148,163,184,0.72)',
  hover: 'rgba(255,255,255,0.06)',
  active: 'linear-gradient(90deg, rgba(99,140,255,0.26), rgba(99,140,255,0.08))',
  activeText: '#FFFFFF',
  accent: '#7EA6FF',
  line: 'rgba(255,255,255,0.07)',
};

const STORE_KEY = 'sv-nav-closed';
const readClosed = () => { try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { return {}; } };

const NavItem = ({ item, selected, collapsed, onClick }) => {
  const Icon = item.icon;
  const button = (
    <ListItemButton
      onClick={onClick}
      disableRipple
      sx={{
        position: 'relative', borderRadius: '10px', minHeight: 38, py: 0.25, px: collapsed ? 0 : 1.25,
        justifyContent: collapsed ? 'center' : 'flex-start',
        color: selected ? S.activeText : S.text,
        background: selected ? S.active : 'transparent',
        transition: 'background-color .18s ease, color .18s ease',
        '&:hover': { bgcolor: selected ? undefined : S.hover, color: S.textHover },
        '&:hover .nav-ico': { transform: 'translateX(1px) scale(1.06)' },
        ...(selected ? {
          '&::before': {
            content: '""', position: 'absolute', left: collapsed ? 4 : -10, top: 8, bottom: 8, width: 3, borderRadius: 3,
            bgcolor: S.accent, boxShadow: `0 0 12px ${S.accent}`,
          },
        } : {}),
      }}
    >
      <ListItemIcon className="nav-ico" sx={{ minWidth: collapsed ? 0 : 30, color: selected ? S.accent : 'inherit', justifyContent: 'center', transition: 'transform .18s ease' }}>
        <Icon size={17} strokeWidth={selected ? 2.3 : 1.9} />
      </ListItemIcon>
      {!collapsed && (
        <ListItemText primary={item.label} primaryTypographyProps={{ fontSize: '0.84rem', fontWeight: selected ? 650 : 500, noWrap: true }} />
      )}
    </ListItemButton>
  );
  return collapsed ? <Tooltip title={item.label} placement="right">{button}</Tooltip> : button;
};

const Sidebar = ({ mobileOpen, onClose, collapsed = false }) => {
  const { can, email, role, roleName, companyName } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const isCollapsed = collapsed && !isMobile;
  const { prefs: { logoUrl }, pathOn, moduleOn } = useCompanyPrefs();
  const width = isCollapsed ? COLLAPSED_WIDTH : DRAWER_WIDTH;
  const [closed, setClosed] = useState(readClosed);

  // Only what this role may open and the company has switched on.
  const sections = useMemo(() => SECTIONS
    .map((s) => ({ ...s, items: s.items.filter((i) => (!i.perm || can(i.perm)) && pathOn(i.path)) }))
    .filter((s) => s.items.length > 0), [can, pathOn]);

  const activePath = useMemo(() => {
    let best = null;
    sections.forEach((s) => s.items.forEach((i) => {
      if (location.pathname.startsWith(i.path) && (!best || i.path.length > best.length)) best = i.path;
    }));
    return best;
  }, [sections, location.pathname]);

  // The section holding the current page always opens.
  const activeSection = sections.find((s) => s.items.some((i) => i.path === activePath))?.key;
  useEffect(() => { localStorage.setItem(STORE_KEY, JSON.stringify(closed)); }, [closed]);

  const go = (path) => { navigate(path); if (isMobile) onClose(); };
  const initial = (email || 'U').charAt(0).toUpperCase();

  const drawer = (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', background: S.bg, color: S.text, position: 'relative', overflow: 'hidden' }}>
      {/* soft glow behind the logo */}
      <Box sx={{ position: 'absolute', top: -120, left: -60, width: 320, height: 260, borderRadius: '50%', pointerEvents: 'none',
        background: 'radial-gradient(closest-side, rgba(91,140,255,0.28), transparent)' }} />

      {/* Brand */}
      <Box sx={{ height: layout.navbarHeight, display: 'flex', alignItems: 'center', px: isCollapsed ? 0 : 2.25, justifyContent: isCollapsed ? 'center' : 'flex-start',
        flexShrink: 0, position: 'relative', cursor: 'pointer' }} onClick={() => go('/dashboard')}>
        {logoUrl ? (
          <Box sx={{ bgcolor: '#fff', borderRadius: 2, px: 1, py: 0.5, display: 'flex' }}>
            <Box component="img" src={logoUrl} alt="Company logo" sx={{ maxHeight: isCollapsed ? 26 : 32, maxWidth: isCollapsed ? 36 : 180, objectFit: 'contain' }} />
          </Box>
        ) : isCollapsed ? (
          <Box component="img" src="/sensovibe-mark.svg" alt="SensoVibe" sx={{ height: 30, filter: 'brightness(1.6)' }} />
        ) : (
          <Box component="img" src="/sensovibe-logo-dark.svg" alt="SensoVibe" sx={{ height: 30, width: 'auto' }} />
        )}
      </Box>

      {/* Company */}
      {!isCollapsed && companyName && (
        <Box sx={{ mx: 2, mb: 1.5, px: 1.25, py: 0.9, borderRadius: '10px', bgcolor: 'rgba(255,255,255,0.05)', border: `1px solid ${S.line}`,
          display: 'flex', alignItems: 'center', gap: 1, position: 'relative' }}>
          <Box sx={{ width: 26, height: 26, borderRadius: '7px', display: 'grid', placeItems: 'center', fontSize: '0.75rem', fontWeight: 800,
            color: '#fff', background: 'linear-gradient(135deg, #5B8CFF, #8B5CF6)', flexShrink: 0 }}>{companyName.charAt(0)}</Box>
          <Box sx={{ minWidth: 0 }}>
            <Typography noWrap sx={{ fontSize: '0.78rem', fontWeight: 650, color: '#fff', lineHeight: 1.2 }}>{companyName}</Typography>
            <Typography sx={{ fontSize: '0.66rem', color: S.muted, lineHeight: 1.2 }}>Workspace</Typography>
          </Box>
        </Box>
      )}

      {/* Navigation */}
      <Box sx={{ flexGrow: 1, overflowY: 'auto', px: isCollapsed ? 1 : 1.75, pb: 1, position: 'relative',
        '&::-webkit-scrollbar-thumb': { background: 'rgba(255,255,255,0.12)', backgroundClip: 'content-box' } }}>
        {sections.map((s, si) => {
          const open = !s.title || isCollapsed || s.key === activeSection || !closed[s.key];
          return (
            <Box key={s.key} sx={{ mt: si === 0 ? 0 : isCollapsed ? 1 : 1.25 }}>
              {s.title && !isCollapsed && (
                <Box onClick={() => setClosed((c) => ({ ...c, [s.key]: !c[s.key] }))}
                  sx={{ display: 'flex', alignItems: 'center', px: 1.25, py: 0.6, cursor: 'pointer', userSelect: 'none', color: S.muted,
                    '&:hover': { color: '#CBD5E1' } }}>
                  <Typography sx={{ fontSize: '0.66rem', fontWeight: 750, letterSpacing: '0.1em', textTransform: 'uppercase', flex: 1 }}>{s.title}</Typography>
                  <ChevronDown size={13} style={{ transition: 'transform .2s', transform: open ? 'none' : 'rotate(-90deg)' }} />
                </Box>
              )}
              {s.title && isCollapsed && si > 0 && <Box sx={{ height: '1px', bgcolor: S.line, mx: 1, mb: 1 }} />}
              <Collapse in={open} timeout={180}>
                <List disablePadding sx={{ display: 'flex', flexDirection: 'column', gap: 0.25 }}>
                  {s.items.map((item) => (
                    <NavItem key={item.path} item={item} collapsed={isCollapsed} selected={item.path === activePath} onClick={() => go(item.path)} />
                  ))}
                </List>
              </Collapse>
            </Box>
          );
        })}
      </Box>

      {/* Footer: module switch + who is signed in */}
      <Box sx={{ borderTop: `1px solid ${S.line}`, p: isCollapsed ? 1 : 1.5, position: 'relative' }}>
        {moduleOn('LIBRARY') && (
          <NavItem item={{ label: 'Switch Module', icon: ArrowLeftRight }} collapsed={isCollapsed} selected={false} onClick={() => go('/modules')} />
        )}
        {!isCollapsed ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 1, py: 1, mt: 0.5, borderRadius: '10px', bgcolor: 'rgba(255,255,255,0.04)' }}>
            <Avatar sx={{ width: 30, height: 30, fontSize: '0.78rem', fontWeight: 700, background: 'linear-gradient(135deg, #5B8CFF, #22C1A6)' }}>{initial}</Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography noWrap sx={{ fontSize: '0.78rem', fontWeight: 650, color: '#fff', lineHeight: 1.25 }}>{email?.split('@')[0] || 'User'}</Typography>
              <Typography noWrap sx={{ fontSize: '0.66rem', color: S.muted, lineHeight: 1.25 }}>{roleName || roleLabel(role)}</Typography>
            </Box>
          </Box>
        ) : (
          <Tooltip title={email || ''} placement="right">
            <Avatar sx={{ width: 30, height: 30, mx: 'auto', mt: 0.5, fontSize: '0.78rem', fontWeight: 700, background: 'linear-gradient(135deg, #5B8CFF, #22C1A6)' }}>{initial}</Avatar>
          </Tooltip>
        )}
      </Box>
    </Box>
  );

  return (
    <Box component="nav" sx={{ width: { md: width }, flexShrink: { md: 0 }, transition: 'width .2s ease' }}>
      <Drawer
        variant={isMobile ? 'temporary' : 'permanent'}
        open={isMobile ? mobileOpen : true}
        onClose={onClose}
        ModalProps={{ keepMounted: true }}
        sx={{
          '& .MuiDrawer-paper': {
            width, boxSizing: 'border-box', border: 0, transition: 'width .2s ease', overflowX: 'hidden', bgcolor: '#0C1730',
            boxShadow: '4px 0 24px -12px rgba(15,23,42,0.45)',
          },
        }}
      >
        {drawer}
      </Drawer>
    </Box>
  );
};

export { DRAWER_WIDTH, COLLAPSED_WIDTH };
export default Sidebar;
