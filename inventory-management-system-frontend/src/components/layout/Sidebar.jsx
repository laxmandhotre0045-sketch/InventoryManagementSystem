import {
  Drawer, List, ListItemButton, ListItemIcon, ListItemText,
  Box, Tooltip, useTheme, useMediaQuery,
} from '@mui/material';
import {
  LayoutDashboard, Cpu, CircuitBoard, LayoutGrid, Boxes, FolderKanban,
  ShoppingCart, Store, BarChart3, Settings, Gem, ArrowLeftRight, Warehouse, BookOpenCheck, ScrollText, MapPinned, ClipboardList, Sparkles, ClipboardCheck, ShieldAlert,
  Undo2, FileSpreadsheet, CalendarClock, BookmarkCheck, Puzzle, Scale, ShoppingBag, Stamp,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { P, SETTINGS_ACCESS } from '../../auth/permissions';
import BrandLogo from '../ui/BrandLogo';
import { colors, layout } from '../../theme/tokens';
import { useCompanyPrefs } from '../../context/CompanyPrefsContext';

const DRAWER_WIDTH = layout.sidebarWidth;
const COLLAPSED_WIDTH = layout.sidebarCollapsedWidth;

// Flat, minimal navigation — no group headings (kept intentionally clean).
const menuItems = [
  { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, perm: null },
  { label: 'Equipment', path: '/equipment', icon: Cpu, perm: P.EQUIPMENT_VIEW },
  { label: 'Components', path: '/components', icon: CircuitBoard, perm: P.COMPONENTS_VIEW },
  { label: 'Categories', path: '/component-categories', icon: LayoutGrid, perm: P.COMPONENTS_VIEW },
  { label: 'Storage 3D', path: '/storage-3d', icon: Warehouse, perm: P.STORAGE_VIEW },
  { label: 'Inventory', path: '/inventory', icon: Boxes, perm: P.STOCK_ADJUST },
  { label: 'Locations', path: '/locations', icon: MapPinned, perm: P.COMPONENTS_VIEW },
  { label: 'Stock Ledger', path: '/stock-ledger', icon: BookOpenCheck, perm: P.COMPONENTS_VIEW },
  { label: 'Stock Counts', path: '/stock-counts', icon: ClipboardCheck, perm: P.COMPONENTS_VIEW },
  { label: 'Batches & Expiry', path: '/batches', icon: CalendarClock, perm: P.COMPONENTS_VIEW },
  { label: 'Reservations', path: '/reservations', icon: BookmarkCheck, perm: P.COMPONENTS_VIEW },
  { label: 'Variants & Kits', path: '/kits', icon: Puzzle, perm: P.COMPONENTS_VIEW },
  { label: 'Sales Orders', path: '/sales-orders', icon: ShoppingBag, perm: P.SALES_VIEW },
  { label: 'Approvals', path: '/approvals', icon: Stamp, perm: null },
  { label: 'Returns & Scrap', path: '/returns', icon: Undo2, perm: P.COMPONENTS_VIEW },
  { label: 'Faults & Replacements', path: '/faults', icon: ShieldAlert, perm: [P.COMPONENTS_VIEW, P.EQUIPMENT_VIEW, P.REPORTS_VIEW] },
  { label: 'Projects', path: '/projects', icon: FolderKanban, perm: P.PROJECTS_VIEW },
  { label: 'Reorder Planner', path: '/reorder', icon: Sparkles, perm: P.COMPONENTS_VIEW },
  { label: 'Purchase Orders', path: '/purchase-orders', icon: ClipboardList, perm: P.PURCHASES_VIEW },
  { label: 'Purchases', path: '/purchases', icon: ShoppingCart, perm: P.PURCHASES_VIEW },
  { label: 'Suppliers', path: '/suppliers', icon: Store, perm: P.SUPPLIERS_VIEW },
  { label: 'Reports', path: '/reports', icon: BarChart3, perm: P.REPORTS_VIEW },
  { label: 'Stock Valuation', path: '/valuation', icon: Scale, perm: P.REPORTS_VIEW },
  { label: 'Import / Export', path: '/import-export', icon: FileSpreadsheet, perm: P.COMPONENTS_VIEW },
  { label: 'Audit Log', path: '/audit-log', icon: ScrollText, perm: P.AUDIT_VIEW },
  { label: 'Settings', path: '/settings', icon: Settings, perm: SETTINGS_ACCESS },
  { label: 'Plan & Billing', path: '/billing', icon: Gem, perm: SETTINGS_ACCESS },
];

const Sidebar = ({ mobileOpen, onClose, collapsed = false }) => {
  const { can } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const isCollapsed = collapsed && !isMobile;
  const { prefs: { logoUrl }, pathOn, moduleOn } = useCompanyPrefs();
  const width = isCollapsed ? COLLAPSED_WIDTH : DRAWER_WIDTH;

  // Only the pages this user's role can open.
  // Permission first, then the company's module switches (Settings → Modules).
  const items = menuItems.filter((item) => (!item.perm || can(item.perm)) && pathOn(item.path));

  const handleNav = (path) => {
    navigate(path);
    if (isMobile) onClose();
  };

  const drawer = (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', bgcolor: colors.sidebar }}>
      {/* Logo — the main visual element of the sidebar */}
      <Box
        sx={{
          height: layout.navbarHeight,
          display: 'flex',
          alignItems: 'center',
          px: isCollapsed ? 0 : 2,
          justifyContent: isCollapsed ? 'center' : 'flex-start',
          flexShrink: 0,
          borderBottom: `1px solid ${colors.border}`,
        }}
      >
        {logoUrl ? (
          // The company's own logo (Settings → Company) replaces the product mark.
          <Box
            component="img"
            src={logoUrl}
            alt="Company logo"
            sx={{ maxHeight: isCollapsed ? 34 : 40, maxWidth: isCollapsed ? 44 : 200, width: 'auto', objectFit: 'contain', display: 'block' }}
          />
        ) : isCollapsed ? (
          <Box
            component="img"
            src="/sensovibe-mark.svg"
            alt="SensoVibe"
            sx={{ height: 30, width: 'auto', display: 'block' }}
          />
        ) : (
          <BrandLogo height={28} />
        )}
      </Box>

      {/* Navigation */}
      <Box sx={{ flexGrow: 1, overflowY: 'auto', px: isCollapsed ? 1.25 : 1.5, pt: 1 }}>
        <List disablePadding sx={{ display: 'flex', flexDirection: 'column', gap: 0.25 }}>
          {items.map((item) => {
            const selected = location.pathname.startsWith(item.path);
            const Icon = item.icon;
            const button = (
              <ListItemButton
                key={item.path}
                selected={selected}
                onClick={() => handleNav(item.path)}
                disableRipple
                sx={{
                  position: 'relative',
                  borderRadius: '8px',
                  minHeight: 42,
                  py: 0.5,
                  px: isCollapsed ? 0 : 1.5,
                  justifyContent: isCollapsed ? 'center' : 'flex-start',
                  color: selected ? colors.primary : '#565C68',
                  bgcolor: selected ? colors.sidebarActive : 'transparent',
                  transition: 'background-color .18s ease, color .18s ease, transform .18s ease',
                  '&:hover': { bgcolor: selected ? colors.sidebarActive : colors.hover, color: selected ? colors.primary : colors.textPrimary },
                  '&:hover .nav-ico': { transform: 'scale(1.08)' },
                  '&.Mui-selected': { bgcolor: colors.sidebarActive },
                  '&.Mui-selected:hover': { bgcolor: colors.sidebarActive },
                  ...(selected && !isCollapsed
                    ? { '&::before': { content: '""', position: 'absolute', left: -6, top: 9, bottom: 9, width: 3, borderRadius: '0 3px 3px 0', bgcolor: colors.primary } }
                    : {}),
                }}
              >
                <ListItemIcon className="nav-ico" sx={{ minWidth: isCollapsed ? 0 : 32, color: 'inherit', justifyContent: 'center', transition: 'transform .18s ease' }}>
                  <Icon size={18} strokeWidth={selected ? 2.2 : 1.8} />
                </ListItemIcon>
                {!isCollapsed && (
                  <ListItemText
                    primary={item.label}
                    primaryTypographyProps={{ fontSize: '0.875rem', fontWeight: selected ? 600 : 500, letterSpacing: 0 }}
                  />
                )}
              </ListItemButton>
            );
            return isCollapsed ? (
              <Tooltip key={item.path} title={item.label} placement="right">{button}</Tooltip>
            ) : button;
          })}
        </List>
      </Box>

      {/* Back to the module picker — only when there is another module to pick (F6). */}
      {moduleOn('LIBRARY') && (
      <Box sx={{ px: isCollapsed ? 1.25 : 1.5, pb: 1.5, pt: 1, borderTop: `1px solid ${colors.border}` }}>
        <Tooltip title={isCollapsed ? 'Switch Module' : ''} placement="right">
          <ListItemButton
            onClick={() => handleNav('/modules')}
            disableRipple
            sx={{
              borderRadius: '8px',
              minHeight: 40,
              py: 0.5,
              px: isCollapsed ? 0 : 1.5,
              justifyContent: isCollapsed ? 'center' : 'flex-start',
              color: colors.textSecondary,
              transition: 'background-color .18s ease, color .18s ease',
              '&:hover': { bgcolor: colors.hover, color: colors.textPrimary },
            }}
          >
            <ListItemIcon sx={{ minWidth: isCollapsed ? 0 : 32, color: 'inherit', justifyContent: 'center' }}>
              <ArrowLeftRight size={18} strokeWidth={1.8} />
            </ListItemIcon>
            {!isCollapsed && (
              <ListItemText
                primary="Switch Module"
                primaryTypographyProps={{ fontSize: '0.875rem', fontWeight: 500, letterSpacing: 0 }}
              />
            )}
          </ListItemButton>
        </Tooltip>
      </Box>
      )}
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
            width,
            boxSizing: 'border-box',
            borderRight: `1px solid ${colors.border}`,
            transition: 'width .2s ease',
            overflowX: 'hidden',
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
