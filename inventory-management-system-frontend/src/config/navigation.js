import {
  LayoutDashboard, Cpu, CircuitBoard, LayoutGrid, Boxes, FolderKanban, ShoppingCart, Store, BarChart3, Settings, Gem,
  Warehouse, BookOpenCheck, ScrollText, MapPinned, ClipboardList, Sparkles, ClipboardCheck, ShieldAlert, Undo2, FileSpreadsheet,
  CalendarClock, BookmarkCheck, Puzzle, Scale, ShoppingBag, Stamp,
  ReceiptIndianRupee,
} from 'lucide-react';
import { P, SETTINGS_ACCESS } from '../auth/permissions';

/** Navigation, grouped the way people think about the work. */
export const SECTIONS = [
  {
    key: 'main', items: [
      { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, perm: null },
      { label: 'Approvals', path: '/approvals', icon: Stamp, perm: null },
    ],
  },
  {
    key: 'inventory', title: 'Inventory', items: [
      { label: 'Components', path: '/components', icon: CircuitBoard, perm: P.COMPONENTS_VIEW },
      { label: 'Categories', path: '/component-categories', icon: LayoutGrid, perm: P.COMPONENTS_VIEW },
      { label: 'Stock In / Out', path: '/inventory', icon: Boxes, perm: P.STOCK_ADJUST },
      { label: 'Stock Ledger', path: '/stock-ledger', icon: BookOpenCheck, perm: P.COMPONENTS_VIEW },
      { label: 'Stock Counts', path: '/stock-counts', icon: ClipboardCheck, perm: P.COMPONENTS_VIEW },
      { label: 'Batches & Expiry', path: '/batches', icon: CalendarClock, perm: P.COMPONENTS_VIEW },
      { label: 'Reservations', path: '/reservations', icon: BookmarkCheck, perm: P.COMPONENTS_VIEW },
      { label: 'Variants & Kits', path: '/kits', icon: Puzzle, perm: P.COMPONENTS_VIEW },
    ],
  },
  {
    key: 'warehouse', title: 'Warehouse', items: [
      { label: 'Locations', path: '/locations', icon: MapPinned, perm: P.COMPONENTS_VIEW },
      { label: 'Storage 3D', path: '/storage-3d', icon: Warehouse, perm: P.STORAGE_VIEW },
    ],
  },
  {
    key: 'sales', title: 'Sales', items: [
      { label: 'Sales Orders', path: '/sales-orders', icon: ShoppingBag, perm: P.SALES_VIEW },
      { label: 'Invoices & GST', path: '/invoices', icon: ReceiptIndianRupee, perm: P.SALES_VIEW },
    ],
  },
  {
    key: 'purchasing', title: 'Purchasing', items: [
      { label: 'Reorder Planner', path: '/reorder', icon: Sparkles, perm: P.COMPONENTS_VIEW },
      { label: 'Purchase Orders', path: '/purchase-orders', icon: ClipboardList, perm: P.PURCHASES_VIEW },
      { label: 'Purchases', path: '/purchases', icon: ShoppingCart, perm: P.PURCHASES_VIEW },
      { label: 'Suppliers', path: '/suppliers', icon: Store, perm: P.SUPPLIERS_VIEW },
    ],
  },
  {
    key: 'operations', title: 'Operations', items: [
      { label: 'Equipment', path: '/equipment', icon: Cpu, perm: P.EQUIPMENT_VIEW },
      { label: 'Projects', path: '/projects', icon: FolderKanban, perm: P.PROJECTS_VIEW },
      { label: 'Returns & Scrap', path: '/returns', icon: Undo2, perm: P.COMPONENTS_VIEW },
      { label: 'Faults', path: '/faults', icon: ShieldAlert, perm: [P.COMPONENTS_VIEW, P.EQUIPMENT_VIEW, P.REPORTS_VIEW] },
    ],
  },
  {
    key: 'insights', title: 'Insights', items: [
      { label: 'Reports', path: '/reports', icon: BarChart3, perm: P.REPORTS_VIEW },
      { label: 'Stock Valuation', path: '/valuation', icon: Scale, perm: P.REPORTS_VIEW },
    ],
  },
  {
    key: 'admin', title: 'Admin', items: [
      { label: 'Import / Export', path: '/import-export', icon: FileSpreadsheet, perm: P.COMPONENTS_VIEW },
      { label: 'Audit Log', path: '/audit-log', icon: ScrollText, perm: P.AUDIT_VIEW },
      { label: 'Settings', path: '/settings', icon: Settings, perm: SETTINGS_ACCESS },
      { label: 'Plan & Billing', path: '/billing', icon: Gem, perm: SETTINGS_ACCESS },
    ],
  },
];


const EXTRA_TITLES = { '/notifications': 'Notifications', '/account': 'Account', '/modules': 'Modules' };

/** Page title for a path (longest matching nav entry), for the top bar. */
export const titleForPath = (pathname) => {
  let best = null;
  SECTIONS.forEach((s) => s.items.forEach((i) => {
    if (pathname.startsWith(i.path) && (!best || i.path.length > best.path.length)) best = i;
  }));
  if (best) return best.label;
  const extra = Object.keys(EXTRA_TITLES).find((k) => pathname.startsWith(k));
  return extra ? EXTRA_TITLES[extra] : 'Overview';
};
