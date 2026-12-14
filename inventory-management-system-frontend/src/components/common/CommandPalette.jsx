import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Dialog, Fade, InputBase, CircularProgress, Typography, useMediaQuery } from '@mui/material';
import {
  Search, CornerDownLeft, ArrowUp, ArrowDown, Box as BoxIcon, Clock, CircuitBoard,
  LayoutDashboard, Cpu, LayoutGrid, Warehouse, Boxes, FolderKanban, ShoppingCart, Store,
  BarChart3, Settings, Gem, Bell, FileSpreadsheet, Keyboard, ArrowLeftRight, ArrowRight, MapPin, ShieldCheck,
  BookOpenCheck, ScrollText, MapPinned,
  ClipboardList, Sparkles, ShieldAlert, ClipboardCheck, Undo2, CalendarClock, BookmarkCheck, Puzzle, Scale, ShoppingBag, Stamp,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { P, SETTINGS_ACCESS } from '../../auth/permissions';
import { searchComponents } from '../../api/componentApi';
import useDebouncedValue from '../../hooks/useDebouncedValue';
import { modKeyLabel } from '../../hooks/useHotkeys';
import { formatLocation, locateIn3dPath } from '../../utils/location';
import { colors, radii } from '../../theme/tokens';
import { useCompanyPrefs } from '../../context/CompanyPrefsContext';

/**
 * Global command palette (Ctrl/⌘ + K).
 *
 * One box to jump anywhere: pages, quick actions and a live component search. Fully
 * keyboard driven — ↑/↓ to move, Enter to open, Tab or → to switch a component row to
 * its "Locate in 3D" action, Esc to close. The last few things opened are remembered
 * in localStorage and offered first when the box is empty.
 */

// Inventory pages, mirroring the sidebar's menu and its role rules
// (USER cannot reach inventory, purchases, suppliers, reports or settings).
const PAGES = [
  { path: '/dashboard', title: 'Dashboard', icon: LayoutDashboard, keywords: 'home overview kpi', perm: null },
  { path: '/equipment', title: 'Equipment', icon: Cpu, keywords: 'instruments tools assets', perm: P.EQUIPMENT_VIEW },
  { path: '/components', title: 'Components', icon: CircuitBoard, keywords: 'parts catalogue stock', perm: P.COMPONENTS_VIEW },
  { path: '/component-categories', title: 'Categories', icon: LayoutGrid, keywords: 'component categories types values', perm: P.COMPONENTS_VIEW },
  { path: '/storage-3d', title: 'Storage 3D', icon: Warehouse, keywords: 'racks shelves bins drawers storage', perm: P.STORAGE_VIEW },
  { path: '/inventory', title: 'Inventory', icon: Boxes, keywords: 'stock movements in out transactions', perm: P.STOCK_ADJUST },
  { path: '/locations', title: 'Locations', icon: MapPinned, keywords: 'warehouse store branch lab van transfer move stock where', perm: P.COMPONENTS_VIEW },
  { path: '/stock-ledger', title: 'Stock Ledger', icon: BookOpenCheck, keywords: 'movements history balance adjust count valuation opening closing', perm: P.COMPONENTS_VIEW },
  { path: '/faults', title: 'Faults & Replacements', icon: ShieldAlert, keywords: 'faulty broken defective damaged replace replacement swap scrap repair rma', perm: [P.COMPONENTS_VIEW, P.EQUIPMENT_VIEW, P.REPORTS_VIEW] },
  { path: '/stock-counts', title: 'Stock Counts', icon: ClipboardCheck, keywords: 'stock take stocktake cycle count physical inventory audit variance', perm: P.COMPONENTS_VIEW },
  { path: '/returns', title: 'Returns & Scrap', icon: Undo2, keywords: 'return rma supplier credit note replacement scrap write off damaged expired obsolete', perm: P.COMPONENTS_VIEW },
  { path: '/audit-log', title: 'Audit Log', icon: ScrollText, keywords: 'history who changed deleted activity trail', perm: P.AUDIT_VIEW },
  { path: '/projects', title: 'Projects', icon: FolderKanban, keywords: 'project folders builds', perm: P.PROJECTS_VIEW },
  { path: '/approvals', title: 'Approvals', icon: Stamp, keywords: 'approve approval approvals rules limit sign off inbox pending', perm: null },
  { path: '/sales-orders', title: 'Sales Orders', icon: ShoppingBag, keywords: 'sales order customer quote ship dispatch invoice sell so', perm: P.SALES_VIEW },
  { path: '/sales-orders?tab=customers', title: 'Customers', icon: ShoppingBag, keywords: 'customer client buyer', perm: P.SALES_VIEW },
  { path: '/kits', title: 'Variants & Kits', icon: Puzzle, keywords: 'kit kits bundle assembly build variant variants group size colour value matrix', perm: P.COMPONENTS_VIEW },
  { path: '/reservations', title: 'Reservations', icon: BookmarkCheck, keywords: 'reserve reservation hold set aside customer order committed allocate', perm: P.COMPONENTS_VIEW },
  { path: '/batches', title: 'Batches & Expiry', icon: CalendarClock, keywords: 'batch lot serial expiry expired fefo shelf life recall', perm: P.COMPONENTS_VIEW },
  { path: '/reorder', title: 'Reorder Planner', icon: Sparkles, keywords: 'reorder low stock forecast run out min max what to buy', perm: P.COMPONENTS_VIEW },
  { path: '/purchase-orders', title: 'Purchase Orders', icon: ClipboardList, keywords: 'po order supplier approve receive goods', perm: P.PURCHASES_VIEW },
  { path: '/purchases', title: 'Purchases', icon: ShoppingCart, keywords: 'invoices orders buy', perm: P.PURCHASES_VIEW },
  { path: '/suppliers', title: 'Suppliers', icon: Store, keywords: 'vendors distributors', perm: P.SUPPLIERS_VIEW },
  { path: '/valuation', title: 'Stock Valuation', icon: Scale, keywords: 'valuation value fifo average weighted cogs cost of goods turnover ageing aging worth', perm: P.REPORTS_VIEW },
  { path: '/reports', title: 'Reports', icon: BarChart3, keywords: 'analytics charts export', perm: P.REPORTS_VIEW },
  { path: '/import-export', title: 'Import / Export', icon: FileSpreadsheet, keywords: 'excel csv xlsx upload import export template migrate tally zoho bulk opening stock', perm: P.COMPONENTS_VIEW },
  { path: '/notifications', title: 'Notifications', icon: Bell, keywords: 'alerts inbox', perm: null },
  { path: '/settings', title: 'Settings', icon: Settings, keywords: 'preferences users configuration', perm: SETTINGS_ACCESS },
  { path: '/billing', title: 'Plan & Billing', icon: Gem, keywords: 'subscription upgrade pricing invoice trial limits', perm: SETTINGS_ACCESS },
  { path: '/account/security', title: 'Security & sign-in', icon: ShieldCheck, keywords: 'password two-step 2fa authenticator devices sign out login history', perm: null },
];

const PAGE_BY_PATH = Object.fromEntries(PAGES.map((p) => [p.path, p]));

const RECENT_KEY = 'sv.commandPalette.recent';
const MAX_RECENT = 5;

const readRecent = () => {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const pushRecent = (entry) => {
  try {
    const next = [entry, ...readRecent().filter((r) => r.key !== entry.key)].slice(0, MAX_RECENT);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Storage full or disabled — recents are a nicety, never an error.
  }
};

/**
 * Small fuzzy matcher: every query character must appear in order. Consecutive runs
 * and word starts score higher, so "stor" ranks "Storage 3D" above "Suppliers".
 * Returns a score (higher = better) or -1 for no match.
 */
const fuzzyScore = (query, text) => {
  const q = query.toLowerCase().replace(/\s+/g, '');
  const t = text.toLowerCase();
  if (!q) return 0;
  if (t.includes(q)) return 100 - t.indexOf(q); // plain substring beats any fuzzy hit
  let score = 0; let ti = 0; let run = 0;
  for (const ch of q) {
    const found = t.indexOf(ch, ti);
    if (found === -1) return -1;
    run = found === ti ? run + 1 : 0;
    const wordStart = found === 0 || /[\s\-_/]/.test(t[found - 1]);
    score += 1 + run * 2 + (wordStart ? 3 : 0);
    ti = found + 1;
  }
  return score;
};

const matchScore = (query, title, keywords = '') =>
  Math.max(fuzzyScore(query, title) * 2, fuzzyScore(query, keywords));

// Keyboard key cap used in the footer hints and the trigger.
export const Kbd = ({ children, sx }) => (
  <Box component="kbd" sx={{
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 20, height: 20, px: 0.5,
    borderRadius: '5px', border: `1px solid ${colors.border}`, borderBottomWidth: 2, bgcolor: colors.paper,
    fontFamily: 'inherit', fontSize: '0.6875rem', fontWeight: 600, color: colors.textSecondary, lineHeight: 1, ...sx,
  }}>
    {children}
  </Box>
);

const SectionLabel = ({ children }) => (
  <Typography sx={{
    px: 1.5, pt: 1.5, pb: 0.5, fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.06em',
    textTransform: 'uppercase', color: colors.textMuted,
  }}>
    {children}
  </Typography>
);

const CommandPalette = ({ open, onClose, onCheckBom, onShowShortcuts }) => {
  const navigate = useNavigate();
  const { can } = useAuth();
  const { pathOn } = useCompanyPrefs();
  // Hidden when the user lacks the permission or the company switched the module off.
  const allowed = (p) => (!p.perm || can(p.perm)) && pathOn(p.path);
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  // True when the active component row has its secondary "Locate in 3D" action focused.
  const [altActive, setAltActive] = useState(false);
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [recent, setRecent] = useState(readRecent);
  const listRef = useRef(null);

  const term = query.trim();
  const debouncedTerm = useDebouncedValue(term, 200);

  // Fresh start every time the palette opens.
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    setAltActive(false);
    setResults([]);
    setRecent(readRecent());
  }, [open]);

  // Live component search. Stale responses are dropped so fast typing never shows
  // results for an older term.
  useEffect(() => {
    if (!open || !debouncedTerm) {
      setResults([]);
      setSearching(false);
      return undefined;
    }
    let stale = false;
    setSearching(true);
    searchComponents({ keyword: debouncedTerm, size: 8 })
      .then((res) => { if (!stale) setResults(res?.data?.content || []); })
      .catch(() => { if (!stale) setResults([]); })
      .finally(() => { if (!stale) setSearching(false); });
    return () => { stale = true; };
  }, [open, debouncedTerm]);

  // ---- Build the item list -----------------------------------------------------------
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pages = useMemo(() => PAGES.filter(allowed), [can, pathOn]);

  const actions = useMemo(() => [
    ...(!pathOn('/storage-3d') ? [] : [{ id: 'open-3d', title: 'Open 3D storage', subtitle: 'Walk the racks and find a drawer', icon: BoxIcon, keywords: 'storage racks locate find', run: () => navigate('/storage-3d') }]),
    { id: 'check-bom', title: 'Check a BOM file', subtitle: 'Upload a BOM / Excel to see what is in stock', icon: FileSpreadsheet, keywords: 'bom excel upload availability', run: () => (onCheckBom ? onCheckBom() : navigate('/components')) },
    ...(can(P.STOCK_ADJUST) ? [{ id: 'record-movement', title: 'Record stock movement', subtitle: 'Stock in or stock out', icon: Boxes, keywords: 'inventory stock in out issue receive', run: () => navigate('/inventory') }] : []),
    { id: 'shortcuts', title: 'Keyboard shortcuts', subtitle: 'See every shortcut', icon: Keyboard, keywords: 'help hotkeys keys', run: () => onShowShortcuts?.() },
    ...(pathOn('/library') ? [{ id: 'switch-module', title: 'Switch module', subtitle: 'Back to the module picker', icon: ArrowLeftRight, keywords: 'library books modules', run: () => navigate('/modules') }] : []),
  ], [can, navigate, onCheckBom, onShowShortcuts, pathOn]);

  const openComponent = (c) => (c.id ? navigate(`/components/${c.id}`) : navigate(`/components?q=${encodeURIComponent(c.componentName || c.itemCode || '')}`));

  const componentItem = (c, keyPrefix = 'c') => ({
    key: `${keyPrefix}-${c.id}`,
    kind: 'component',
    title: c.componentName,
    component: c,
    icon: CircuitBoard,
    run: () => openComponent(c),
    // Secondary action only when the part actually has a place on a rack.
    alt: c.rackNo ? { label: 'Locate in 3D', run: () => navigate(locateIn3dPath(c.id)) } : null,
    recent: {
      key: `component:${c.id}`, kind: 'component',
      component: { id: c.id, componentName: c.componentName, itemCode: c.itemCode, rackNo: c.rackNo, shelfNo: c.shelfNo, binNo: c.binNo, quantity: c.quantity, minimumQuantity: c.minimumQuantity, unit: c.unit },
    },
  });

  const pageItem = (p) => ({
    key: `page-${p.path}`, kind: 'page', title: p.title, subtitle: p.path, icon: p.icon,
    run: () => navigate(p.path), recent: { key: `page:${p.path}`, kind: 'page', path: p.path },
  });

  const actionItem = (a) => ({
    key: `action-${a.id}`, kind: 'action', title: a.title, subtitle: a.subtitle, icon: a.icon,
    run: a.run, recent: { key: `action:${a.id}`, kind: 'action', id: a.id },
  });

  // Cheap to rebuild (a dozen pages + ≤ 8 results), so it is simply derived each render.
  const buildSections = () => {
    if (!term) {
      // Empty box: recents first, then everything browsable.
      const recentItems = recent.map((r) => {
        if (r.kind === 'page' && PAGE_BY_PATH[r.path] && allowed(PAGE_BY_PATH[r.path])) return pageItem(PAGE_BY_PATH[r.path]);
        if (r.kind === 'action') { const a = actions.find((x) => x.id === r.id); return a ? actionItem(a) : null; }
        if (r.kind === 'component' && r.component) return componentItem(r.component, 'recent');
        return null;
      }).filter(Boolean).map((item) => ({ ...item, key: `recent-${item.key}`, isRecent: true }));
      return [
        { label: 'Recent', items: recentItems },
        { label: 'Pages', items: pages.map(pageItem) },
        { label: 'Actions', items: actions.map(actionItem) },
      ].filter((s) => s.items.length);
    }

    const rank = (list, getText) => list
      .map((x) => ({ x, score: matchScore(term, ...getText(x)) }))
      .filter((r) => r.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map((r) => r.x);

    const matchedPages = rank(pages, (p) => [p.title, p.keywords]).slice(0, 5);
    const matchedActions = rank(actions, (a) => [a.title, `${a.subtitle} ${a.keywords}`]).slice(0, 4);
    const searchAll = {
      key: 'search-all', kind: 'action', title: `Search all components for “${term}”`, subtitle: 'Open the Components list filtered by this text',
      icon: Search, run: () => navigate(`/components?q=${encodeURIComponent(term)}`),
    };
    return [
      { label: 'Components', items: [...results.map((c) => componentItem(c)), searchAll], loading: searching },
      { label: 'Pages', items: matchedPages.map(pageItem) },
      { label: 'Actions', items: matchedActions.map(actionItem) },
    ].filter((s) => s.items.length);
  };

  const sections = buildSections();
  const flat = sections.flatMap((s) => s.items);
  const activeItem = flat[Math.min(active, flat.length - 1)];
  const activeKey = activeItem?.key;

  // Keep the selection valid as the list changes under it.
  useEffect(() => {
    setActive(0);
    setAltActive(false);
  }, [term, results]);

  // Keep the highlighted row in view while arrowing through a long list.
  useEffect(() => {
    if (!open || !activeKey) return;
    const el = listRef.current?.querySelector(`[data-key="${CSS.escape(activeKey)}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [open, activeKey]);

  const runItem = (item, useAlt = false) => {
    if (!item) return;
    if (item.recent) pushRecent(item.recent);
    onClose();
    (useAlt && item.alt ? item.alt.run : item.run)();
  };

  const onKeyDown = (e) => {
    const count = flat.length;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (count) setActive((i) => (i + 1) % count);
      setAltActive(false);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (count) setActive((i) => (i - 1 + count) % count);
      setAltActive(false);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runItem(activeItem, altActive);
    } else if ((e.key === 'Tab' && !e.shiftKey) || (e.key === 'ArrowRight' && activeItem?.alt && e.target.selectionStart === query.length)) {
      // Tab / → (at the end of the text) focuses the row's "Locate in 3D" action.
      if (activeItem?.alt) {
        e.preventDefault();
        setAltActive(true);
      } else if (e.key === 'Tab') {
        e.preventDefault(); // keep focus in the search box
      }
    } else if ((e.key === 'Tab' && e.shiftKey) || (e.key === 'ArrowLeft' && altActive)) {
      e.preventDefault();
      setAltActive(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      TransitionComponent={Fade}
      transitionDuration={reduceMotion ? 0 : { enter: 160, exit: 120 }}
      fullWidth
      maxWidth={false}
      aria-label="Command palette"
      slotProps={{ backdrop: { sx: { bgcolor: 'rgba(30,35,41,0.28)', backdropFilter: 'blur(2px)' } } }}
      sx={{ '& .MuiDialog-container': { alignItems: 'flex-start' } }}
      PaperProps={{
        sx: {
          width: 'min(640px, calc(100vw - 32px))', m: 0, mt: { xs: '8vh', md: '12vh' },
          borderRadius: `${radii.modal}px`, border: `1px solid ${colors.border}`, overflow: 'hidden',
          boxShadow: '0 24px 64px -16px rgba(16,24,40,0.28), 0 0 0 1px rgba(16,24,40,0.03)',
          // Gentle scale-in on top of the Fade.
          animation: reduceMotion ? 'none' : 'svPaletteIn .18s cubic-bezier(.2,.8,.3,1)',
          '@keyframes svPaletteIn': {
            from: { transform: 'scale(.97) translateY(-6px)' },
            to: { transform: 'scale(1) translateY(0)' },
          },
        },
      }}
    >
      {/* Search input */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 2, height: 54, borderBottom: `1px solid ${colors.border}` }}>
        {searching ? <CircularProgress size={17} thickness={5} sx={{ color: colors.textMuted }} /> : <Search size={18} color={colors.textMuted} />}
        <InputBase
          autoFocus
          fullWidth
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search components, pages and actions…"
          inputProps={{
            'aria-label': 'Search components, pages and actions',
            role: 'combobox',
            'aria-expanded': true,
            'aria-controls': 'command-palette-list',
            'aria-activedescendant': activeItem ? `cp-${activeItem.key}` : undefined,
          }}
          sx={{ fontSize: '0.9375rem', '& input::placeholder': { color: colors.textMuted, opacity: 1 } }}
        />
        <Kbd>Esc</Kbd>
      </Box>

      {/* Results */}
      <Box
        ref={listRef}
        id="command-palette-list"
        role="listbox"
        sx={{ maxHeight: 'min(440px, 60vh)', overflowY: 'auto', pb: 1, overscrollBehavior: 'contain' }}
      >
        {flat.length === 0 && !searching && (
          <Box sx={{ py: 6, textAlign: 'center' }}>
            <Typography sx={{ fontSize: '0.875rem', color: colors.textSecondary }}>No results for “{term}”</Typography>
          </Box>
        )}
        {sections.map((section) => (
          <Box key={section.label} role="group" aria-label={section.label}>
            <SectionLabel>{section.label}</SectionLabel>
            <Box sx={{ px: 0.75 }}>
              {section.items.map((item) => {
                const index = flat.indexOf(item);
                const selected = item === activeItem;
                return (
                  <PaletteRow
                    key={item.key}
                    item={item}
                    selected={selected}
                    altSelected={selected && altActive}
                    onHover={() => { if (!selected) { setActive(index); setAltActive(false); } }}
                    onRun={(useAlt) => runItem(item, useAlt)}
                  />
                );
              })}
            </Box>
          </Box>
        ))}
      </Box>

      {/* Footer hints */}
      <Box sx={{
        display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 2, px: 2, py: 1.1,
        borderTop: `1px solid ${colors.border}`, bgcolor: colors.canvas, color: colors.textMuted, fontSize: '0.6875rem',
      }}>
        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
          <Kbd><ArrowUp size={11} /></Kbd><Kbd><ArrowDown size={11} /></Kbd> navigate
        </Box>
        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
          <Kbd><CornerDownLeft size={11} /></Kbd> open
        </Box>
        <Box sx={{ display: { xs: 'none', sm: 'inline-flex' }, alignItems: 'center', gap: 0.5 }}>
          <Kbd>Tab</Kbd> locate in 3D
        </Box>
        <Box sx={{ flexGrow: 1 }} />
        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
          <Kbd>{modKeyLabel}</Kbd><Kbd>K</Kbd> toggle
        </Box>
      </Box>
    </Dialog>
  );
};

/** One result row. Component rows carry stock, location and a "Locate in 3D" pill. */
const PaletteRow = ({ item, selected, altSelected, onHover, onRun }) => {
  const Icon = item.isRecent ? Clock : item.icon;
  const c = item.component;
  const qty = Number(c?.quantity ?? 0);
  const lowStock = c && qty <= Number(c.minimumQuantity ?? 0);
  const location = c ? formatLocation(c) : '';

  return (
    <Box
      id={`cp-${item.key}`}
      data-key={item.key}
      role="option"
      aria-selected={selected}
      onMouseMove={onHover}
      onClick={() => onRun(false)}
      sx={{
        display: 'flex', alignItems: 'center', gap: 1.25, px: 1.25, py: 0.875, borderRadius: '8px', cursor: 'pointer',
        bgcolor: selected ? colors.primarySoft : 'transparent',
        transition: 'background-color .12s ease',
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
      }}
    >
      <Box sx={{
        width: 30, height: 30, borderRadius: '8px', display: 'grid', placeItems: 'center', flexShrink: 0,
        bgcolor: selected ? colors.paper : colors.hover, color: selected ? colors.primary : colors.textSecondary,
        border: `1px solid ${selected ? colors.border : 'transparent'}`,
      }}>
        <Icon size={15} />
      </Box>

      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: colors.textPrimary }} noWrap>
          {item.title}
        </Typography>
        {c ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, fontSize: '0.6875rem', color: colors.textMuted, minWidth: 0 }}>
            {c.itemCode && <Box component="span" sx={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', flexShrink: 0 }}>{c.itemCode}</Box>}
            <Box component="span" sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: qty <= 0 ? colors.danger : lowStock ? colors.warning : colors.textSecondary, flexShrink: 0 }}>
              {qty.toLocaleString()} {c.unit || 'pcs'}
            </Box>
            {location && (
              <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.4, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <MapPin size={11} style={{ flexShrink: 0 }} />{location}
              </Box>
            )}
          </Box>
        ) : item.subtitle ? (
          <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }} noWrap>{item.subtitle}</Typography>
        ) : null}
      </Box>

      {item.alt && (
        <Box
          component="button"
          type="button"
          tabIndex={-1}
          onClick={(e) => { e.stopPropagation(); onRun(true); }}
          sx={{
            all: 'unset', display: 'inline-flex', alignItems: 'center', gap: 0.5, flexShrink: 0, cursor: 'pointer',
            px: 1, height: 24, borderRadius: '6px', fontSize: '0.6875rem', fontWeight: 600,
            color: altSelected ? colors.textInverse : colors.primary,
            bgcolor: altSelected ? colors.primary : selected ? colors.paper : 'transparent',
            border: `1px solid ${altSelected ? colors.primary : selected ? colors.border : 'transparent'}`,
            opacity: selected ? 1 : 0.55,
            transition: 'background-color .12s ease, color .12s ease, opacity .12s ease',
            '&:hover': { opacity: 1, borderColor: colors.primary },
            '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
          }}
        >
          <BoxIcon size={12} /> Locate in 3D
        </Box>
      )}
      {selected && !item.alt && (
        <ArrowRight size={14} color={colors.textMuted} style={{ flexShrink: 0 }} />
      )}
    </Box>
  );
};

export default CommandPalette;
