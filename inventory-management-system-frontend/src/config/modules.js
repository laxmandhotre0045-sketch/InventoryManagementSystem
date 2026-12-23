import {
  Cpu, Warehouse, MapPinned, ClipboardCheck, CalendarClock, BookmarkCheck, Puzzle, ShoppingBag, Undo2, ShieldAlert, FolderKanban, ClipboardList, ShoppingCart, Library,
} from 'lucide-react';

/**
 * Optional modules a company can switch off (F6). Mirrors the backend AppModule enum:
 * `setting` is the Settings key, `paths` the app routes the module owns. Core pages
 * (dashboard, components, stock, ledger, suppliers, reports, import/export, audit,
 * settings) are always on and are not listed here.
 */
export const MODULES = [
  { key: 'EQUIPMENT', setting: 'modules.equipment', label: 'Equipment', icon: Cpu, color: '#7E6CC4',
    desc: 'Instruments and tools with serial numbers, calibration and service status.', paths: ['/equipment'] },
  { key: 'STORAGE_3D', setting: 'modules.storage3d', label: 'Storage 3D', icon: Warehouse, color: '#2F6DB5',
    desc: 'Racks, shelves and bins in 3D, pick lists and printable rack labels.', paths: ['/storage-3d'] },
  { key: 'LOCATIONS', setting: 'modules.locations', label: 'Multiple locations', icon: MapPinned, color: '#3C9C9C',
    desc: 'Stores, warehouses, labs and vans, each with its own stock, plus transfers.', paths: ['/locations'] },
  { key: 'STOCK_COUNTS', setting: 'modules.stockcounts', label: 'Stock counts', icon: ClipboardCheck, color: '#3C8C6A',
    desc: 'Physical stock-takes and cycle counts with variance review.', paths: ['/stock-counts'] },
  { key: 'BATCHES', setting: 'modules.batches', label: 'Batches & expiry', icon: CalendarClock, color: '#B9772B',
    desc: 'Batch and serial numbers, expiry dates, first-expiry-first picking and recalls.', paths: ['/batches'] },
  { key: 'RESERVATIONS', setting: 'modules.reservations', label: 'Reservations', icon: BookmarkCheck, color: '#3D74C4',
    desc: 'Set stock aside for customers and orders, deliver in parts, holds that expire.', paths: ['/reservations'] },
  { key: 'KITS', setting: 'modules.kits', label: 'Variants & kits', icon: Puzzle, color: '#2E8FA3',
    desc: 'Item groups with a variant grid, and kits built from parts in one step.', paths: ['/kits'] },
  { key: 'SALES', setting: 'modules.sales', label: 'Sales orders', icon: ShoppingBag, color: '#3466B5',
    desc: 'Customers, sales orders that reserve stock, part shipments, back-orders and GST invoices.', paths: ['/sales-orders', '/invoices'] },
  { key: 'RETURNS', setting: 'modules.returns', label: 'Returns & scrap', icon: Undo2, color: '#D9822B',
    desc: 'Return goods to suppliers, track credit notes and write off scrap.', paths: ['/returns'] },
  { key: 'FAULTS', setting: 'modules.faults', label: 'Faults & replacements', icon: ShieldAlert, color: '#C1524A',
    desc: 'Report faulty parts or equipment and track the replacement.', paths: ['/faults'] },
  { key: 'PROJECTS', setting: 'modules.projects', label: 'Projects', icon: FolderKanban, color: '#B45FA8',
    desc: 'Builds and jobs, parts used per project, BOM checks and team members.', paths: ['/projects'] },
  { key: 'PURCHASE_ORDERS', setting: 'modules.purchaseorders', label: 'Purchase orders & reorder', icon: ClipboardList, color: '#22497F',
    desc: 'Reorder planner, purchase orders with approval, sending and receiving.', paths: ['/purchase-orders', '/reorder'] },
  { key: 'PURCHASES', setting: 'modules.purchases', label: 'Purchases & invoices', icon: ShoppingCart, color: '#E08A22',
    desc: 'Supplier invoices with AI reading, phone capture and purchase history.', paths: ['/purchases'] },
  { key: 'LIBRARY', setting: 'modules.library', label: 'Book library', icon: Library, color: '#5B8C3C',
    desc: 'A separate workspace for a company library: books, members, issues and returns.', paths: ['/library'] },
];

const matches = (path, prefix) => path === prefix || path.startsWith(`${prefix}/`);

/** The optional module that owns an app path, or null for core pages. */
export const moduleForPath = (path) => MODULES.find((m) => m.paths.some((p) => matches(path || '', p))) || null;
