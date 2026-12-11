import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert, Box, Button, Chip, Collapse, Fade, IconButton, Skeleton, Snackbar, Tab, Tabs, TextField,
  ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import {
  Archive, BellRing, Box as BoxIcon, Camera, Copy, Crosshair, ExternalLink, Eye, Gauge, IndianRupee, Keyboard, ListPlus, Route,
  Layers, Maximize2, Minimize2, Minus, Move3d, PackageOpen, Pencil, Plus, Printer, RotateCcw, RotateCw,
  Search, Trash2, TriangleAlert, View, Warehouse, X, FolderInput, PackagePlus, ShieldAlert, MousePointerClick,
} from 'lucide-react';
import { MetricCard, PageHeader } from '../components/ui';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { createWarehouse, QUALITY } from '../components/storage3d/warehouseScene';
import CabinetFrontView from '../components/storage3d/CabinetFrontView';
import PickListPanel from '../components/storage3d/PickListPanel';
import ConfirmPickDialog from '../components/storage3d/ConfirmPickDialog';
import PickHistoryDialog from '../components/storage3d/PickHistoryDialog';
import StorageMinimap from '../components/storage3d/StorageMinimap';
import useScanner, { parseScan } from '../components/storage3d/useScanner';
import RackFormDialog, { emptyRackForm, rackToForm } from '../components/storage3d/RackFormDialog';
import { printRackLabels } from '../components/storage3d/printLabels';
import PlacePartDialog from '../components/storage3d/PlacePartDialog';
import ComponentFormDialog from '../components/components/ComponentFormDialog';
import ReportFaultDialog from '../components/faults/ReportFaultDialog';
import { getComponentCategories } from '../api/componentCategoryApi';
import {
  STOCK, heatColor, hexCss, itemStock, matchesQuery, rackStats, slotCode, slotValue,
} from '../components/storage3d/rackModel';
import {
  cachedRackLayout, createStorageRack, deleteStorageRack, loadRackLayout, updateStorageRack,
} from '../api/storageRackApi';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import { formatCurrency } from '../utils/currency';
import { colors, shadows, fade } from '../theme/tokens';

const MODES = [
  { id: 'real', label: 'Realistic', icon: Eye, hint: 'Clear drawers with their labels, like the real cabinets' },
  { id: 'stock', label: 'Stock health', icon: TriangleAlert, hint: 'Colour each drawer by its worst stock level' },
  { id: 'value', label: 'Value heatmap', icon: IndianRupee, hint: 'Where the money sits — quantity × unit price' },
  { id: 'fill', label: 'Occupancy', icon: Gauge, hint: 'Used vs empty drawers — find free space' },
];

/** Right-hand camera toolbar; null = separator. */
const CAMERA_TOOLS = [
  { id: 'iso', label: 'Perspective', icon: Move3d },
  { id: 'front', label: 'Front', icon: View },
  { id: 'top', label: 'Top-down', icon: Layers },
  null,
  { id: 'zoomIn', label: 'Zoom in (+)', icon: Plus },
  { id: 'zoomOut', label: 'Zoom out (−)', icon: Minus },
  null,
  { id: 'rotate', label: 'Turntable (A)', onLabel: 'Stop turntable (A)', icon: RotateCw },
  { id: 'snapshot', label: 'Save snapshot', icon: Camera },
  { id: 'quality', label: 'Render quality', icon: Gauge },
  { id: 'fullscreen', label: 'Full screen (F)', onLabel: 'Exit full screen (F)', icon: Maximize2 },
];

const glass = {
  bgcolor: 'rgba(255,255,255,0.86)', backdropFilter: 'blur(10px)', border: `1px solid ${colors.border}`,
  borderRadius: '10px', boxShadow: shadows.sm,
};

const isTyping = (e) => {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
};

/**
 * Storage 3D — a digital twin of the parts organisers. The scene lives in
 * warehouseScene.js (plain three.js); this page owns the data, search, panels and tools.
 *
 * Deep links:
 *   ?component=<id>                 fly to that component's drawer (from Components / Ctrl+K)
 *   ?rack=<code>[&shelf=&bin=]      fly to a unit, or straight into one drawer (QR labels)
 *
 * Also: a pick list with a walking route (from search, an open drawer or a BOM Excel),
 * stock alerts on unit tags, a clickable floor plan, and USB barcode/QR/RFID scanners —
 * a scan of a drawer label, drawer code or item code flies straight to that drawer.
 */
const readJson = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const Storage3DPage = () => {
  const { can } = useAuth();
  const writeAccess = can(P.STORAGE_EDIT);
  const canPick = can(P.STOCK_ADJUST); // confirming a pick takes parts out of stock
  const canAddPart = can(P.COMPONENTS_EDIT); // a new component straight into a drawer
  const canReportFault = can([P.STOCK_ADJUST, P.PROJECTS_EDIT, P.COMPONENTS_EDIT]);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const stageRef = useRef(null);
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const searchRef = useRef(null);
  const firstLoad = useRef(true);

  const [layout, setLayout] = useState(null);
  const [sceneReady, setSceneReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const [hover, setHover] = useState(null);
  const [focusedRack, setFocusedRack] = useState(null);
  const [mode, setMode] = useState(() => localStorage.getItem('storage3d.mode') || 'real');
  const [autoRotate, setAutoRotate] = useState(false);
  // Render quality: 'auto' picks high → medium → low by frame rate; the tier is what runs now.
  const [quality, setQuality] = useState(() => {
    const q = localStorage.getItem('storage3d.quality');
    return QUALITY.includes(q) ? q : 'auto';
  });
  const [tier, setTier] = useState('high');
  const [fullscreen, setFullscreen] = useState(false);
  const [tab, setTab] = useState(0);
  const [rackForm, setRackForm] = useState(null); // null = closed
  const [toDelete, setToDelete] = useState(null);
  const [showKeys, setShowKeys] = useState(false);
  const [toast, setToast] = useState('');
  // Pick list → walking route through the drawers.
  const [pickList, setPickList] = useState(() => readJson('storage3d.picklist', []));
  const [routeInfo, setRouteInfo] = useState(null);
  const [routeIndex, setRouteIndex] = useState(-1);
  // Stock alerts on unit tags (and ghost every healthy drawer).
  const [alerts, setAlerts] = useState(() => localStorage.getItem('storage3d.alerts') === '1');
  // Floor plan: camera position from the scene, unit footprints after each layout.
  const [view, setView] = useState(null);
  const [plan, setPlan] = useState(null);
  const [showMap, setShowMap] = useState(() => localStorage.getItem('storage3d.map') !== '0');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const shortcutTimer = useRef(null);
  const lastKeyAt = useRef(0);
  const pickingRef = useRef(false);
  // Adding and filing parts from the room, and reporting a faulty one.
  const [addPart, setAddPart] = useState(null); // { rackNo, shelfNo, binNo }: new-component form
  const [categories, setCategories] = useState([]);
  const [movePart, setMovePart] = useState(null); // { slot, component? }: file a part in a drawer
  const [faultPart, setFaultPart] = useState(null); // component to report faulty
  // "Choose its drawer": the next drawer clicked (in 3D or the front view) receives this part.
  const [placing, setPlacing] = useState(null);
  const placingRef = useRef(null);
  const [unplacedHit, setUnplacedHit] = useState(null); // located part whose drawer is not recorded
  const [showUnplaced, setShowUnplaced] = useState(false);
  const pendingLocate = useRef(null); // open this component's drawer once the next layout is in
  const autoOpened = useRef(''); // the search hit already opened, so typing on doesn't re-fly

  // ---- layout data -------------------------------------------------------------------
  // JSON of the layout on screen, so a reload that brings nothing new doesn't rebuild.
  const shownJson = useRef('');
  const showLayout = useCallback((data, keepCamera) => {
    const json = JSON.stringify(data);
    if (json === shownJson.current) return false;
    shownJson.current = json;
    setLayout({ ...data, keepCamera });
    return true;
  }, []);
  // initial: join the request the route already started. Every other call (after a pick,
  // a rack edit, Retry) asks the server again.
  const load = useCallback(async ({ keepCamera = false, initial = false } = {}) => {
    setLoading(true);
    setError('');
    let changed = false;
    try {
      const res = await loadRackLayout({ fresh: !initial });
      changed = showLayout(res.data, keepCamera || (initial && !!shownJson.current));
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load the storage layout.');
    } finally {
      setLoading(false);
    }
    return changed;
  }, [showLayout]);
  // Runs before the scene is built below, so the request is already on its way while the
  // renderer starts up. Coming back to the page: draw the last layout at once, then swap
  // in the fresh one only if something changed.
  useEffect(() => {
    const cached = cachedRackLayout();
    if (cached) showLayout(cached.data, false);
    load({ initial: true });
  }, [load, showLayout]);

  // ---- scene lifecycle: create once, dispose on leave --------------------------------
  useEffect(() => {
    const wh = createWarehouse(mountRef.current, {
      // Opening a drawer shows its details on the Find tab — except while walking the
      // pick route, where the pick list should stay in view.
      onSelect: (s) => {
        // Choosing a drawer for a part that has none: the drawer clicked receives it.
        if (s && placingRef.current) {
          setMovePart({ slot: { rackCode: s.rackCode, shelf: s.shelf, bin: s.bin }, component: placingRef.current });
        }
        setSelected(s);
        if (s) { setFocusedRack(s.rackCode); if (!pickingRef.current) setTab(0); }
      },
      onHover: setHover,
      onRackFocus: setFocusedRack,
      onQualityChange: ({ tier: t }) => setTier(t),
      onView: setView,
      // The room's shaders are compiled and it is about to be drawn.
      onReady: () => setSceneReady(true),
      quality: localStorage.getItem('storage3d.quality') || 'auto',
    });
    sceneRef.current = wh;
    wh.setViewMode(localStorage.getItem('storage3d.mode') || 'real');
    return () => { wh.dispose(); sceneRef.current = null; };
  }, []);

  // Push data into the scene whenever it changes.
  useEffect(() => {
    if (!layout || !sceneRef.current) return;
    sceneRef.current.setLayout(layout, { keepCamera: layout.keepCamera });
    // After adding / moving / reporting a part: open its drawer in the rebuilt room.
    if (pendingLocate.current != null) {
      const id = pendingLocate.current;
      pendingLocate.current = null;
      sceneRef.current.locate(id);
    }
  }, [layout]);

  // Honour the deep link once, as soon as the room is on screen.
  useEffect(() => {
    if (!sceneReady || !firstLoad.current) return;
    firstLoad.current = false;
    const s = sceneRef.current;
    const id = params.get('component');
    const rack = params.get('rack');
    const shelf = Number(params.get('shelf'));
    const bin = Number(params.get('bin'));
    if (!s || (!id && !rack)) return;
    if (id && !s.locate(Number(id))) setToast('That component is not in any storage unit yet.');
    if (!id && rack) {
      const ok = shelf && bin ? s.openSlot(rack, shelf, bin) : s.focusRack(rack);
      if (!ok && !s.focusRack(rack)) setToast(`Unit ${rack} not found.`);
    }
  }, [sceneReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- derived data -------------------------------------------------------------------
  const racks = useMemo(() => layout?.racks || [], [layout]);
  const statsByRack = useMemo(() => new Map(racks.map((r) => [r.code, rackStats(r)])), [racks]);
  const totals = useMemo(() => {
    const t = { units: racks.length, drawers: 0, used: 0, low: 0, out: 0, value: 0, unplaced: 0 };
    for (const r of racks) {
      const s = statsByRack.get(r.code);
      t.drawers += s.drawers; t.used += s.used; t.low += s.low; t.out += s.out; t.value += s.value;
      t.unplaced += r.unplaced?.length || 0;
    }
    return t;
  }, [racks, statsByRack]);
  const maxValue = useMemo(() => {
    let m = 1;
    for (const r of racks) for (const s of r.slots) m = Math.max(m, slotValue(s.components));
    return m;
  }, [racks]);

  const allItems = useMemo(() => {
    const out = [];
    for (const r of racks) {
      for (const s of r.slots) for (const c of s.components) out.push({ ...c, rackCode: r.code, shelf: s.shelf, bin: s.bin });
      for (const c of r.unplaced) out.push({ ...c, rackCode: r.code, shelf: null, bin: null });
    }
    return out;
  }, [racks]);

  const byId = useMemo(() => new Map(allItems.map((c) => [String(c.id), c])), [allItems]);

  const q = query.trim().toLowerCase();
  // Search and "alerts only" combine: with both on, only low/out parts that match are lit.
  const filterFn = useMemo(() => {
    const m = q ? (c) => matchesQuery(c, q) : null;
    const a = alerts ? (c) => itemStock(c) !== 'ok' : null;
    if (m && a) return (c) => m(c) && a(c);
    return m || a;
  }, [q, alerts]);
  // Best match first: exact name / code, then starts-with, then a word that starts with the
  // text, then anything containing it. Parts in a known drawer before rack-only ones.
  const hits = useMemo(() => {
    if (!q) return [];
    const rank = (c) => {
      const name = String(c.componentName || '').toLowerCase();
      const code = String(c.itemCode || '').toLowerCase();
      const val = String(c.value || '').toLowerCase();
      let r = 3;
      if (name === q || code === q) r = 0;
      else if (name.startsWith(q) || code.startsWith(q) || val === q) r = 1;
      else if (name.split(/[\s,/·()_-]+/).some((w) => w.startsWith(q)) || val.startsWith(q)) r = 2;
      return r + (c.shelf ? 0 : 0.5);
    };
    return allItems.filter(filterFn)
      .map((c) => ({ c, r: rank(c) }))
      .sort((a, b) => a.r - b.r || String(a.c.componentName).localeCompare(String(b.c.componentName)))
      .slice(0, 60)
      .map((x) => x.c);
  }, [allItems, filterFn, q]);
  useEffect(() => { sceneRef.current?.setFilter(filterFn); }, [filterFn, layout]);

  // ---- floor plan, alerts, pick route: re-applied after every layout load ------------
  useEffect(() => { if (layout) setPlan(sceneRef.current?.getFloorPlan() || null); }, [layout]);
  useEffect(() => {
    sceneRef.current?.setAlerts(alerts);
    localStorage.setItem('storage3d.alerts', alerts ? '1' : '0');
  }, [alerts, layout]);

  useEffect(() => { localStorage.setItem('storage3d.picklist', JSON.stringify(pickList)); }, [pickList]);
  // Rebuild the route only when WHICH parts are on the list changes (not when one is ticked).
  const pickKey = pickList.map((i) => i.componentId).join(',');
  useEffect(() => {
    const s = sceneRef.current;
    if (!s || !layout) return;
    if (!pickList.length) { s.clearRoute(); setRouteInfo(null); setRouteIndex(-1); return; }
    setRouteInfo(s.setRoute(pickList));
    setRouteIndex(-1);
  }, [pickKey, layout]); // eslint-disable-line react-hooks/exhaustive-deps

  const routeCodes = useMemo(() => new Set((routeInfo?.stops || []).map((st) => st.rackCode)), [routeInfo]);

  const changePickList = (next) => {
    // Push ticks to the 3D badges straight away (the route itself is not rebuilt).
    for (const it of next) {
      const before = pickList.find((x) => String(x.componentId) === String(it.componentId));
      if (before && !!before.picked !== !!it.picked) sceneRef.current?.setRoutePicked(it.componentId, it.picked);
    }
    setPickList(next);
  };

  const addToPick = (c, qty = 1) => {
    if (pickList.some((i) => String(i.componentId) === String(c.id))) { setToast(`${c.componentName} is already on the pick list`); return; }
    setPickList([...pickList, { componentId: c.id, qty, name: c.componentName, picked: false }]);
    setToast(`Added ${c.componentName} to the pick list`);
  };

  const goStop = (i) => {
    if (!routeInfo?.stops[i]) return;
    setRouteIndex(i);
    setTab(2);
    pickingRef.current = true;
    sceneRef.current?.routeGo(i);
    pickingRef.current = false;
  };
  /** Mark the current stop picked, then fly to the next one still to pick. */
  const nextStop = () => {
    const stops = routeInfo?.stops || [];
    if (!stops.length) return;
    let list = pickList;
    if (routeIndex >= 0) {
      const id = String(stops[routeIndex].componentId);
      list = pickList.map((it) => (String(it.componentId) === id ? { ...it, picked: true } : it));
      changePickList(list);
    }
    const done = new Set(list.filter((it) => it.picked).map((it) => String(it.componentId)));
    for (let k = 1; k <= stops.length; k += 1) {
      const i = (Math.max(routeIndex, -1) + k) % stops.length;
      if (!done.has(String(stops[i].componentId))) { goStop(i); return; }
    }
    setToast('Every part on the list is picked');
    closeDrawer();
    setRouteIndex(-1);
  };
  const prevStop = () => { if (routeIndex > 0) goStop(routeIndex - 1); };

  // ---- confirm pick: take the parts out of stock on the server -----------------------
  const confirmLines = useMemo(() => (routeInfo?.stops || []).map((st) => {
    const it = pickList.find((i) => String(i.componentId) === String(st.componentId)) || {};
    const c = byId.get(String(st.componentId));
    return {
      componentId: st.componentId, name: c?.componentName || it.name || `#${st.componentId}`,
      location: slotCode(st.rackCode, st.shelf, st.bin), qty: it.qty || 1, stock: c?.quantity ?? null, picked: !!it.picked,
    };
  }), [routeInfo, pickList, byId]);

  const onPickConfirmed = (pick, ids) => {
    setConfirmOpen(false);
    const done = new Set(ids.map(String));
    setPickList((list) => list.filter((i) => !done.has(String(i.componentId))));
    closeDrawer();
    setToast(`${pick.pickNumber} saved · ${pick.totalQuantity} pcs taken out of stock${pick.reference ? ` for ${pick.reference}` : ''}`);
    load({ keepCamera: true }); // new quantities → drawer contents, colours and alerts update
  };

  // ---- USB barcode / QR / RFID scanner ----------------------------------------------
  const onScan = (text) => {
    const s = sceneRef.current;
    if (!s) return;
    const hit = parseScan(text);
    const rackByCode = (code) => racks.find((r) => r.code.toLowerCase() === String(code).toLowerCase());
    let comp = null; let ok;
    if (hit.kind === 'component') { comp = byId.get(String(hit.id)); ok = s.locate(hit.id); }
    else if (hit.kind === 'slot') {
      const r = rackByCode(hit.rack);
      ok = !!r && s.openSlot(r.code, hit.shelf, hit.bin);
      const slot = r?.slots.find((x) => x.shelf === hit.shelf && x.bin === hit.bin);
      comp = slot?.components[0] ? byId.get(String(slot.components[0].id)) : null;
    } else if (hit.kind === 'rack') { ok = s.focusRack(rackByCode(hit.rack)?.code || hit.rack); }
    else {
      const t = hit.text.toLowerCase();
      comp = allItems.find((c) => c.itemCode && c.itemCode.toLowerCase() === t)
        || allItems.find((c) => c.componentName && c.componentName.toLowerCase() === t);
      ok = !!comp && s.locate(comp.id);
    }
    if (!ok) { setTab(0); setQuery(hit.text || text); setToast(`Scanned “${text}” — nothing in a drawer matches, searching instead`); return; }
    if (query && text.toLowerCase().includes(query.toLowerCase())) setQuery(''); // scan typed into the search box
    // Scan-to-confirm: scanning a drawer on the pick list ticks it off.
    const onList = comp && pickList.find((i) => String(i.componentId) === String(comp.id));
    if (onList && !onList.picked) {
      changePickList(pickList.map((i) => (i === onList ? { ...i, picked: true } : i)));
      setToast(`Picked ${comp.componentName} ✓`);
    } else setToast(hit.kind === 'slot' ? `Scanned label ${slotCode(hit.rack, hit.shelf, hit.bin)}` : `Scanned ${hit.kind === 'text' ? text : 'label'}`);
  };
  useScanner(onScan);

  const frontRack = racks.find((r) => r.code === (selected?.rackCode || focusedRack)) || null;

  // ---- actions ------------------------------------------------------------------------
  /** Camera toolbar actions — run from click handlers only, never during render. */
  const runTool = (id) => {
    const s = sceneRef.current;
    if (id === 'iso' || id === 'front' || id === 'top') s?.setCamera(id);
    else if (id === 'zoomIn') s?.zoom(0.75);
    else if (id === 'zoomOut') s?.zoom(1.33);
    else if (id === 'rotate') toggleRotate();
    else if (id === 'snapshot') snapshot();
    else if (id === 'quality') {
      const next = QUALITY[(QUALITY.indexOf(quality) + 1) % QUALITY.length];
      setQuality(next);
      localStorage.setItem('storage3d.quality', next);
      s?.setQuality(next);
      setToast(next === 'auto' ? 'Quality: Auto (adjusts to this computer)' : `Quality: ${next[0].toUpperCase()}${next.slice(1)}`);
    }
    else if (id === 'fullscreen') toggleFullscreen();
  };

  const changeMode = (m) => {
    if (!m) return;
    setMode(m);
    localStorage.setItem('storage3d.mode', m);
    sceneRef.current?.setViewMode(m);
  };

  /**
   * Walk to a part: the camera flies to its cabinet, the drawer slides out and the part
   * lifts up with a callout. A part whose drawer was never recorded can only show its cabinet.
   */
  const locate = (c, { auto = false } = {}) => {
    const s = sceneRef.current;
    if (!s) return;
    s.locate(c.id);
    setParams({ component: String(c.id) }, { replace: true });
    setUnplacedHit(c.shelf ? null : c);
    if (!auto) autoOpened.current = String(c.id);
  };

  // Searching opens the best match by itself once typing pauses — no Enter or click needed.
  // It re-flies only when the best match changes, so refining the text doesn't jolt the room.
  useEffect(() => {
    if (!q) { autoOpened.current = ''; return undefined; }
    if (q.length < 2 || !hits[0] || !sceneReady || placing) return undefined;
    const best = hits[0];
    if (autoOpened.current === String(best.id)) return undefined;
    const t = setTimeout(() => { autoOpened.current = String(best.id); locate(best, { auto: true }); }, 650);
    return () => clearTimeout(t);
  }, [q, hits, sceneReady, placing]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Reload after a change, then open the drawer of `componentId` so the result is visible. */
  const refreshAndShow = async (componentId) => {
    pendingLocate.current = componentId ?? null;
    const changed = await load({ keepCamera: true });
    if (!changed && pendingLocate.current != null) {
      const id = pendingLocate.current;
      pendingLocate.current = null;
      sceneRef.current?.locate(id);
    }
  };

  const startPlacing = (c) => {
    placingRef.current = c;
    setPlacing(c);
    setUnplacedHit(null);
    sceneRef.current?.focusRack(c.rackCode);
    setToast(`Click the drawer where ${c.componentName} is kept`);
  };
  const cancelPlacing = () => { placingRef.current = null; setPlacing(null); };

  const openAddPart = async (slot) => {
    try { const res = await getComponentCategories(); setCategories(res.data || []); } catch { setCategories([]); }
    setAddPart({ rackNo: slot.rackCode, shelfNo: slot.shelf, binNo: slot.bin });
  };

  const resetView = () => {
    sceneRef.current?.resetView();
    setSelected(null);
    setFocusedRack(null);
    setParams({}, { replace: true });
  };

  const closeDrawer = () => { sceneRef.current?.closeAll(); setSelected(null); };

  const toggleMap = () => setShowMap((v) => { localStorage.setItem('storage3d.map', v ? '0' : '1'); return !v; });

  const toggleRotate = () => {
    const next = !autoRotate;
    setAutoRotate(next);
    sceneRef.current?.setAutoRotate(next);
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else stageRef.current?.requestFullscreen?.();
  };
  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const snapshot = () => {
    const url = sceneRef.current?.screenshot();
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `storage-3d-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.png`;
    a.click();
    setToast('Snapshot saved');
  };

  const copyLocation = async (s) => {
    const text = slotCode(s.rackCode, s.shelf, s.bin);
    try { await navigator.clipboard.writeText(text); setToast(`Copied ${text}`); } catch { setToast(text); }
  };

  const printLabels = async (rack) => {
    try { await printRackLabels(rack); } catch (e) { setToast(e.message); }
  };

  // Keyboard: / search · Esc close · R reset · F fullscreen · A auto-rotate · 1–4 modes · +/- zoom
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // A key within 60 ms of the previous one means a scanner is typing a code (e.g.
      // "A1-S3-B2"), not someone pressing shortcuts: cancel the pending one and skip this.
      const now = performance.now();
      const burst = now - lastKeyAt.current < 60;
      lastKeyAt.current = now;
      if (burst) { clearTimeout(shortcutTimer.current); shortcutTimer.current = null; return; }
      if (isTyping(e)) { if (e.key === 'Escape') e.target.blur(); return; }
      const k = e.key.toLowerCase();
      if (k === '/') e.preventDefault();
      if (k.length !== 1 && k !== 'escape') return;
      shortcutTimer.current = setTimeout(() => {
        shortcutTimer.current = null;
        if (k === '/') { setTab(0); searchRef.current?.focus(); }
        else if (k === 'escape') { cancelPlacing(); closeDrawer(); }
        else if (k === 'r') resetView();
        else if (k === 'f') toggleFullscreen();
        else if (k === 'a') toggleRotate();
        else if (k === 'n') nextStop();
        else if (k === 'p') prevStop();
        else if (k === 'l') setAlerts((v) => !v);
        else if (k === 'm') toggleMap();
        else if (k === '+' || k === '=') sceneRef.current?.zoom(0.75);
        else if (k === '-') sceneRef.current?.zoom(1.33);
        else if (['1', '2', '3', '4'].includes(k)) changeMode(MODES[Number(k) - 1].id);
      }, 60);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // re-bind each render so handlers see fresh state

  // ---- unit registration (admin) ------------------------------------------------------
  const saveRack = async (f) => {
    const num = (v) => (v === '' || v == null ? null : Number(v));
    const payload = {
      code: f.code.trim(), name: f.name, style: f.style, frameColor: f.frameColor, rowLayout: f.rowLayout,
      stackOn: f.stackOn || null, shelves: 1, binsPerShelf: 1, // server derives these from rowLayout
      posX: f.stackOn ? null : num(f.posX), posZ: f.stackOn ? null : num(f.posZ),
      rotationDeg: f.stackOn ? null : num(f.rotationDeg), notes: f.notes,
    };
    try {
      if (f.id) await updateStorageRack(f.id, payload); else await createStorageRack(payload);
      setRackForm(null);
      setToast(`Unit ${payload.code} saved`);
      firstLoad.current = false;
      load();
    } catch (err) {
      setToast(err.response?.data?.message || 'Could not save the unit.');
    }
  };

  const removeRack = async () => {
    const r = toDelete;
    try {
      await deleteStorageRack(r.id);
      setToast(`Unit ${r.code} removed from the 3D view (parts keep their Rack No)`);
      setToDelete(null);
      load({ keepCamera: true });
    } catch (err) {
      setToast(err.response?.data?.message || 'Could not delete the unit.');
    }
  };

  const legend = mode === 'value'
    ? (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <span>Low</span>
        <Box sx={{ width: 120, height: 8, borderRadius: 4, background: `linear-gradient(90deg, ${[0, 0.25, 0.5, 0.75, 1].map((t) => hexCss(heatColor(t))).join(',')})` }} />
        <span>High · max {formatCurrency(maxValue)}</span>
      </Box>
    )
    : (
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
        {(mode === 'fill'
          ? [{ label: 'Used', color: '#2F5FA3' }, { label: 'Free', color: '#E4E2DD' }]
          : Object.values(STOCK)
        ).map((s) => (
          <Box key={s.label} sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
            <Box sx={{ width: 10, height: 10, borderRadius: mode === 'real' ? '50%' : '3px', bgcolor: s.color }} />{s.label}
          </Box>
        ))}
      </Box>
    );

  const occupancy = totals.drawers ? Math.round((totals.used / totals.drawers) * 100) : 0;

  return (
    <Box>
      <PageHeader
        title="Storage 3D"
        subtitle="A live digital twin of every cabinet and drawer — find any part in seconds."
        icon={Warehouse}
        actions={(
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Tooltip title="Keyboard shortcuts">
              <IconButton onClick={() => setShowKeys(true)} sx={{ border: `1px solid ${colors.border}`, borderRadius: '8px' }}>
                <Keyboard size={17} />
              </IconButton>
            </Tooltip>
            <Button variant="outlined" startIcon={<RotateCcw size={16} />} onClick={resetView}>Reset view</Button>
            {writeAccess && (
              <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setRackForm({ ...emptyRackForm })}>
                Add unit
              </Button>
            )}
          </Box>
        )}
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => load()}>Retry</Button>}>
          {error}
        </Alert>
      )}

      {/* ---- KPI strip ---- */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(5, 1fr)' }, gap: 1.5, mb: 2 }}>
        <MetricCard icon={Archive} title="Storage units" value={totals.units} caption={`${totals.drawers} drawers`} tone="primary" loading={loading && !layout} />
        <MetricCard icon={Layers} title="Occupancy" value={`${occupancy}%`} caption={`${totals.used} used · ${totals.drawers - totals.used} free`} tone="purple" loading={loading && !layout} />
        <MetricCard icon={TriangleAlert} title="Low stock drawers" value={totals.low} caption="At or below minimum" tone="warning" loading={loading && !layout} />
        <MetricCard icon={PackageOpen} title="Empty-stock drawers" value={totals.out} caption="Quantity is zero" tone="danger" loading={loading && !layout} />
        <MetricCard icon={IndianRupee} title="Stock value" value={formatCurrency(totals.value)} valueSize="1.25rem" caption="In placed drawers" tone="success" loading={loading && !layout} />
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0,1fr) 360px' }, gap: 2 }}>
        {/* ---- 3D stage ---- */}
        <Box
          ref={stageRef}
          sx={{
            position: 'relative', height: fullscreen ? '100vh' : { xs: 460, md: 'calc(100vh - 330px)' }, minHeight: 460,
            borderRadius: fullscreen ? 0 : 3, overflow: 'hidden', border: `1px solid ${colors.border}`,
            background: 'radial-gradient(ellipse at 50% 30%, #FBFAF8 0%, #F3F2EF 70%)',
          }}
        >
          <Box ref={mountRef} sx={{ position: 'absolute', inset: 0 }} />

          {!error && (!layout || !sceneReady) && (
            <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>
              <Box sx={{ textAlign: 'center' }}>
                <Box sx={{
                  width: 46, height: 46, mx: 'auto', mb: 1.5, borderRadius: '12px', display: 'grid', placeItems: 'center',
                  bgcolor: colors.primarySoft, color: colors.primary,
                  animation: 'spin3d 1.6s ease-in-out infinite',
                  '@keyframes spin3d': { '0%': { transform: 'perspective(200px) rotateY(0)' }, '100%': { transform: 'perspective(200px) rotateY(360deg)' } },
                  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
                }}>
                  <BoxIcon size={22} />
                </Box>
                <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary }}>Building your storage room…</Typography>
              </Box>
            </Box>
          )}

          {!loading && layout && racks.length === 0 && (
            <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
              <Box sx={{ ...glass, p: 3, maxWidth: 380, textAlign: 'center' }}>
                <Warehouse size={28} color={colors.primary} />
                <Typography sx={{ fontWeight: 700, mt: 1 }}>No storage units yet</Typography>
                <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary, mt: 0.5, mb: 2 }}>
                  Add a cabinet, or set a Rack No on any component and it will appear here automatically.
                </Typography>
                {writeAccess && <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setRackForm({ ...emptyRackForm })}>Add your first unit</Button>}
              </Box>
            </Box>
          )}

          {/* View modes */}
          <Box sx={{ position: 'absolute', left: 12, top: 12, ...glass, p: 0.5, display: 'flex', alignItems: 'center' }}>
            <ToggleButtonGroup size="small" exclusive value={mode} onChange={(_, v) => changeMode(v)}
              sx={{ '& .MuiToggleButton-root': { border: 0, borderRadius: '7px !important', px: 1.25, py: 0.5, gap: 0.6, fontSize: '0.75rem', textTransform: 'none' } }}>
              {MODES.map((m, i) => (
                <Tooltip key={m.id} title={`${m.hint} (${i + 1})`}>
                  <ToggleButton value={m.id} aria-label={m.label}>
                    <m.icon size={14} />
                    <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>{m.label}</Box>
                  </ToggleButton>
                </Tooltip>
              ))}
            </ToggleButtonGroup>
            <Box sx={{ width: '1px', alignSelf: 'stretch', bgcolor: colors.border, mx: 0.5, my: 0.5 }} />
            <Tooltip title={alerts ? 'Show all drawers (L)' : 'Alerts: counts on every unit, light only low / out drawers (L)'}>
              <ToggleButton size="small" value="alerts" selected={alerts} onChange={() => setAlerts((v) => !v)} aria-label="Stock alerts"
                sx={{
                  border: 0, borderRadius: '7px !important', px: 1.25, py: 0.5, gap: 0.6, fontSize: '0.75rem', textTransform: 'none',
                  '&.Mui-selected': { bgcolor: '#FBE9E7', color: STOCK.out.color }, '&.Mui-selected:hover': { bgcolor: '#F8DCD8' },
                }}>
                <BellRing size={14} />
                <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>Alerts{totals.low + totals.out ? ` · ${totals.low + totals.out}` : ''}</Box>
              </ToggleButton>
            </Tooltip>
          </Box>

          {/* Camera tools */}
          <Box sx={{ position: 'absolute', right: 12, top: 12, ...glass, p: 0.5, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
            {CAMERA_TOOLS.map((b, i) => {
              if (!b) return <Box key={`sep${i}`} sx={{ height: '1px', bgcolor: colors.border, mx: 0.5 }} />;
              const on = (b.id === 'rotate' && autoRotate) || (b.id === 'fullscreen' && fullscreen);
              const cap = (x) => x[0].toUpperCase() + x.slice(1);
              const title = b.id === 'quality'
                ? `Render quality: ${cap(quality)}${quality === 'auto' ? ` (now ${cap(tier)})` : ''} — click to change`
                : (on && b.onLabel ? b.onLabel : b.label);
              const Icon = b.id === 'fullscreen' && fullscreen ? Minimize2 : b.icon;
              return (
                <Tooltip key={b.id} title={title} placement="left">
                  <IconButton size="small" onClick={() => runTool(b.id)} aria-label={title}
                    sx={{ borderRadius: '7px', color: on && b.id === 'rotate' ? colors.primary : colors.textSecondary, bgcolor: on && b.id === 'rotate' ? colors.primarySoft : 'transparent' }}>
                    <Icon size={16} />
                  </IconButton>
                </Tooltip>
              );
            })}
          </Box>

          {/* Hover tooltip that follows the pointer */}
          {hover && (
            <Box sx={{
              position: 'absolute', left: Math.min(hover.x + 16, (hover.w || 600) - 260), top: Math.max(hover.y - 12, 8),
              ...glass, px: 1.5, py: 1, fontSize: '0.78rem', pointerEvents: 'none', width: 240, zIndex: 2,
            }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontWeight: 700 }}>
                <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: STOCK[hover.stock].color }} />
                {slotCode(hover.rackCode, hover.shelf, hover.bin)}
              </Box>
              <Box sx={{ color: colors.textSecondary, mt: 0.25, whiteSpace: 'pre-line' }}>
                {hover.components.length
                  ? hover.components.slice(0, 3).map((c) => `${c.componentName} · ${c.quantity ?? 0}`).join('\n')
                  : 'Empty drawer'}
                {hover.components.length > 3 ? `\n+${hover.components.length - 3} more` : ''}
              </Box>
              {hover.value > 0 && <Box sx={{ mt: 0.25, color: colors.textMuted }}>{formatCurrency(hover.value)}</Box>}
            </Box>
          )}

          {/* Legend + hint */}
          <Box sx={{ position: 'absolute', left: 12, bottom: 12, ...glass, px: 1.5, py: 0.75, fontSize: '0.72rem', color: colors.textSecondary }}>
            {legend}
          </Box>
          <Box sx={{ position: 'absolute', right: 12, bottom: 12, ...glass, px: 1.25, py: 0.6, fontSize: '0.7rem', color: colors.textMuted, display: { xs: 'none', md: 'block' } }}>
            Drag to orbit · Right-drag to pan · Scroll to zoom · Double-click a unit
          </Box>
          {racks.length > 0 && (
            <Box sx={{ position: 'absolute', right: 12, bottom: { xs: 12, md: 46 }, display: { xs: 'none', sm: 'block' } }}>
              <StorageMinimap
                plan={plan} view={view} alerts={alerts} focused={focusedRack} routeCodes={routeCodes}
                open={showMap} onToggle={toggleMap} onPick={(code) => sceneRef.current?.focusRack(code)}
              />
            </Box>
          )}
        </Box>

        {/* ---- side panel ---- */}
        <Box sx={{ display: 'grid', gap: 2, alignContent: 'start', minWidth: 0 }}>
          {placing && (
            <Alert severity="info" icon={<MousePointerClick size={18} />}
              action={<Button size="small" color="inherit" onClick={cancelPlacing}>Cancel</Button>}>
              Click the drawer where <b>{placing.componentName}</b> is kept — in the room, or in the front view below.
            </Alert>
          )}
          {/* Selected drawer */}
          <Collapse in={!!selected} unmountOnExit>
            {selected && (
              <Box sx={{ p: 2, borderRadius: 3, border: `1px solid ${fade(colors.accent, 0.33)}`, bgcolor: colors.paper, boxShadow: '0 12px 28px -16px rgba(224,138,34,0.55)' }}>
                <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1, mb: 1 }}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontSize: '0.7rem', fontWeight: 600, color: colors.accent, letterSpacing: '0.06em', textTransform: 'uppercase' }}>Open drawer</Typography>
                    <Typography sx={{ fontWeight: 700, fontFamily: 'ui-monospace, Consolas, monospace' }}>
                      {slotCode(selected.rackCode, selected.shelf, selected.bin)}
                    </Typography>
                    <Typography sx={{ fontSize: '0.75rem', color: colors.textSecondary }}>
                      {selected.rackName || `Unit ${selected.rackCode}`} · Shelf {selected.shelf} · Bin {selected.bin}
                    </Typography>
                  </Box>
                  <Box sx={{ display: 'flex' }}>
                    <Tooltip title="Copy location"><IconButton size="small" onClick={() => copyLocation(selected)}><Copy size={15} /></IconButton></Tooltip>
                    <Tooltip title="Close (Esc)"><IconButton size="small" onClick={closeDrawer}><X size={16} /></IconButton></Tooltip>
                  </Box>
                </Box>
                {(canAddPart || writeAccess) && (
                  <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 1.25 }}>
                    {canAddPart && (
                      <Button size="small" variant="contained" startIcon={<PackagePlus size={15} />} onClick={() => openAddPart(selected)}>
                        Add new part here
                      </Button>
                    )}
                    {writeAccess && (
                      <Button size="small" variant="outlined" startIcon={<FolderInput size={15} />}
                        onClick={() => setMovePart({ slot: { rackCode: selected.rackCode, shelf: selected.shelf, bin: selected.bin } })}>
                        Move a part here
                      </Button>
                    )}
                  </Box>
                )}
                {selected.components.length === 0 && (
                  <Typography sx={{ fontSize: '0.8rem', color: colors.textMuted, py: 1 }}>
                    This drawer is empty.{canAddPart || writeAccess ? ' Add a new part or move one here.' : ''}
                  </Typography>
                )}
                <Box sx={{ display: 'grid', gap: 1, maxHeight: 300, overflowY: 'auto' }}>
                  {selected.components.map((c, i) => {
                    const st = itemStock(c);
                    return (
                      <Fade in key={c.id} style={{ transitionDelay: `${i * 60}ms` }}>
                        <Box sx={{
                          p: 1.25, borderRadius: 2, border: `1px solid ${c.id === selected.componentId ? colors.accent : colors.border}`,
                          bgcolor: c.id === selected.componentId ? colors.accentSoft : 'transparent',
                        }}>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, alignItems: 'flex-start' }}>
                            <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, minWidth: 0 }}>{c.componentName}</Typography>
                            <Box sx={{ display: 'flex', mt: -0.5, mr: -0.5 }}>
                            <Tooltip title="Add to pick list">
                              <IconButton size="small" onClick={() => addToPick(c)}><ListPlus size={14} /></IconButton>
                            </Tooltip>
                            {canReportFault && (
                              <Tooltip title="Faulty? Report it and take a replacement">
                                <IconButton size="small" sx={{ color: colors.danger }} onClick={() => setFaultPart(c)}><ShieldAlert size={14} /></IconButton>
                              </Tooltip>
                            )}
                            <Tooltip title="Open in Components">
                              <IconButton size="small" onClick={() => navigate(`/components?q=${encodeURIComponent(c.componentName)}`)}>
                                <ExternalLink size={14} />
                              </IconButton>
                            </Tooltip>
                            </Box>
                          </Box>
                          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mt: 0.5, flexWrap: 'wrap' }}>
                            <Chip size="small" label={`${c.quantity ?? 0} ${c.unit || 'pcs'}`}
                              sx={{ bgcolor: STOCK[st].color, color: '#fff', fontWeight: 600, height: 22 }} />
                            {c.minimumQuantity != null && (
                              <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted }}>min {c.minimumQuantity}</Typography>
                            )}
                            <Typography sx={{ fontSize: '0.72rem', color: colors.textSecondary }}>
                              {[c.category, c.type, c.value].filter(Boolean).join(' › ')}
                            </Typography>
                          </Box>
                          {c.itemCode && <Typography sx={{ fontSize: '0.68rem', color: colors.textMuted, mt: 0.5, fontFamily: 'ui-monospace, Consolas, monospace' }}>{c.itemCode}</Typography>}
                        </Box>
                      </Fade>
                    );
                  })}
                </Box>
                {selected.value > 0 && (
                  <Typography sx={{ mt: 1, fontSize: '0.75rem', color: colors.textSecondary }}>
                    Drawer value <b>{formatCurrency(selected.value)}</b>
                  </Typography>
                )}
              </Box>
            )}
          </Collapse>

          <Box sx={{ borderRadius: 3, border: `1px solid ${colors.border}`, bgcolor: colors.paper, overflow: 'hidden' }}>
            <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="fullWidth"
              sx={{ minHeight: 42, borderBottom: `1px solid ${colors.border}`, '& .MuiTab-root': { minHeight: 42, textTransform: 'none', fontSize: '0.8125rem' } }}>
              <Tab icon={<Search size={14} />} iconPosition="start" label="Find a part" />
              <Tab icon={<Archive size={14} />} iconPosition="start" label={`Units (${racks.length})`} />
              <Tab icon={<Route size={14} />} iconPosition="start" label={`Picks${pickList.length ? ` (${pickList.length})` : ''}`} />
            </Tabs>

            {tab === 0 && (
              <Box sx={{ p: 2 }}>
                <TextField
                  inputRef={searchRef}
                  fullWidth size="small" placeholder="Name, value, code…  ( / )"
                  value={query} onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) locate(hits[0]); }}
                  InputProps={{
                    startAdornment: <Search size={16} style={{ marginRight: 8, color: colors.textMuted }} />,
                    endAdornment: query && <IconButton size="small" onClick={() => setQuery('')}><X size={14} /></IconButton>,
                  }}
                />
                {!q && (
                  <Typography sx={{ mt: 1.5, fontSize: '0.78rem', color: colors.textMuted, lineHeight: 1.6 }}>
                    Type a name, value or code: the best match's cabinet lights up and its drawer slides open by itself.
                    Other matches are listed below — click one to open its drawer.
                  </Typography>
                )}
                {unplacedHit && (
                  <Alert severity="warning" sx={{ mt: 1.5, '& .MuiAlert-message': { width: '100%' } }}>
                    <b>{unplacedHit.componentName}</b> is on unit <b>{unplacedHit.rackCode}</b>, but its drawer is not recorded — only the cabinet can be shown.
                    {writeAccess && (
                      <Box sx={{ mt: 0.75 }}>
                        <Button size="small" variant="outlined" color="inherit" startIcon={<MousePointerClick size={14} />} onClick={() => startPlacing(unplacedHit)}>
                          Choose its drawer
                        </Button>
                      </Box>
                    )}
                  </Alert>
                )}
                {q && (
                  <Box sx={{ mt: 1.5, maxHeight: 360, overflowY: 'auto', display: 'grid', gap: 0.25 }}>
                    <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted, mb: 0.5 }}>
                      {hits.length === 60 ? '60+' : hits.length} match{hits.length === 1 ? '' : 'es'}
                    </Typography>
                    {hits.length === 0 && <Typography sx={{ fontSize: '0.8rem', color: colors.textMuted }}>No part matches “{query}”.</Typography>}
                    {hits.map((c) => (
                      <Box key={`${c.id}-${c.rackCode}`} sx={{ display: 'flex', alignItems: 'center', borderRadius: 1.5, '&:hover': { bgcolor: colors.hover }, '&:hover .go': { opacity: 1, transform: 'none' } }}>
                      <Box component="button" type="button" onClick={() => locate(c)}
                        sx={{
                          flex: 1, minWidth: 0, display: 'flex', gap: 1, alignItems: 'center', textAlign: 'left', border: 0, bgcolor: 'transparent', p: 1, borderRadius: 1.5, cursor: 'pointer',
                        }}>
                        <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: STOCK[itemStock(c)].color, flex: 'none' }} />
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <Typography noWrap sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{c.componentName}</Typography>
                          <Typography noWrap sx={{ fontSize: '0.72rem', color: colors.textSecondary, fontFamily: 'ui-monospace, Consolas, monospace' }}>
                            {c.shelf ? slotCode(c.rackCode, c.shelf, c.bin) : `${c.rackCode} · drawer not set`} · {c.quantity ?? 0} {c.unit || ''}
                          </Typography>
                        </Box>
                        <Crosshair className="go" size={15} color={colors.primary} style={{ opacity: 0, transform: 'translateX(-4px)', transition: 'all .15s ease' }} />
                      </Box>
                      {!c.shelf && writeAccess && (
                        <Tooltip title="Choose its drawer">
                          <IconButton size="small" onClick={() => startPlacing(c)} aria-label={`Choose a drawer for ${c.componentName}`}>
                            <MousePointerClick size={15} />
                          </IconButton>
                        </Tooltip>
                      )}
                      <Tooltip title="Add to pick list">
                        <IconButton size="small" onClick={() => addToPick(c)} aria-label={`Add ${c.componentName} to pick list`} sx={{ mr: 0.5 }}>
                          <ListPlus size={15} />
                        </IconButton>
                      </Tooltip>
                      </Box>
                    ))}
                  </Box>
                )}
              </Box>
            )}

            {tab === 1 && (
              <Box sx={{ p: 1.5, display: 'grid', gap: 0.75, maxHeight: 440, overflowY: 'auto' }}>
                {loading && !layout && [0, 1, 2].map((i) => <Skeleton key={i} variant="rounded" height={58} />)}
                {racks.map((r) => {
                  const s = statsByRack.get(r.code);
                  const pct = Math.round(s.occupancy * 100);
                  const active = r.code === frontRack?.code;
                  return (
                    <Box key={r.code} sx={{
                      p: 1.25, borderRadius: 2, border: `1px solid ${active ? colors.primary : colors.border}`,
                      bgcolor: active ? colors.primarySoft : 'transparent', transition: 'all .15s ease',
                      '&:hover': { borderColor: colors.borderStrong }, '&:hover .acts': { opacity: 1 },
                    }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Box sx={{ width: 14, height: 30, borderRadius: '3px', bgcolor: r.frameColor || '#1F2023', flex: 'none', border: '1px solid rgba(0,0,0,0.12)' }} />
                        <Box sx={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => sceneRef.current?.focusRack(r.code)}>
                          <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700 }} noWrap>
                            {r.code}{r.name ? <Box component="span" sx={{ fontWeight: 500, color: colors.textSecondary }}> · {r.name}</Box> : ''}
                          </Typography>
                          <Typography sx={{ fontSize: '0.7rem', color: r.registered ? colors.textSecondary : colors.warning }}>
                            {s.drawers} drawers{r.stackOn ? ` · on ${r.stackOn}` : ''}{r.registered ? '' : ' · size not set'}
                          </Typography>
                        </Box>
                        <Box className="acts" sx={{ display: 'flex', opacity: { xs: 1, md: 0.55 }, transition: 'opacity .15s ease' }}>
                          <Tooltip title="Fly to unit"><IconButton size="small" onClick={() => sceneRef.current?.focusRack(r.code)}><Crosshair size={15} /></IconButton></Tooltip>
                          <Tooltip title="Print drawer labels"><IconButton size="small" onClick={() => printLabels(r)}><Printer size={15} /></IconButton></Tooltip>
                          {writeAccess && (
                            <Tooltip title={r.registered ? 'Edit unit' : 'Set size & look'}>
                              <IconButton size="small" onClick={() => setRackForm(rackToForm(r))}><Pencil size={15} /></IconButton>
                            </Tooltip>
                          )}
                          {writeAccess && r.registered && (
                            <Tooltip title="Remove from 3D view"><IconButton size="small" onClick={() => setToDelete(r)}><Trash2 size={15} /></IconButton></Tooltip>
                          )}
                        </Box>
                      </Box>
                      <Box sx={{ mt: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Box sx={{ flex: 1, height: 5, borderRadius: 3, bgcolor: '#EEECE8', overflow: 'hidden', display: 'flex' }}>
                          <Box sx={{ width: `${pct}%`, bgcolor: colors.primary, transition: 'width .8s cubic-bezier(.4,0,.2,1)' }} />
                        </Box>
                        <Typography sx={{ fontSize: '0.68rem', color: colors.textMuted, width: 34, textAlign: 'right' }}>{pct}%</Typography>
                        {s.low + s.out > 0 && (
                          <Chip size="small" label={`${s.low + s.out} alert${s.low + s.out > 1 ? 's' : ''}`}
                            sx={{ height: 18, fontSize: '0.65rem', bgcolor: colors.warningSoft, color: colors.warning }} />
                        )}
                      </Box>
                    </Box>
                  );
                })}
                {layout?.componentsWithoutRack > 0 && (
                  <Typography sx={{ mt: 0.5, fontSize: '0.72rem', color: colors.textMuted }}>
                    {layout.componentsWithoutRack} component(s) have no Rack No and are not shown.
                  </Typography>
                )}
                {totals.unplaced > 0 && (
                  <Box>
                    <Typography component="button" type="button" onClick={() => setShowUnplaced((v) => !v)}
                      sx={{ border: 0, bgcolor: 'transparent', p: 0, cursor: 'pointer', fontSize: '0.72rem', color: colors.warning, textAlign: 'left', textDecoration: 'underline dotted' }}>
                      {totals.unplaced} part(s) are on a unit but have no shelf/bin yet — {showUnplaced ? 'hide' : 'show them'}
                    </Typography>
                    <Collapse in={showUnplaced}>
                      <Box sx={{ display: 'grid', gap: 0.25, mt: 0.75 }}>
                        {racks.flatMap((r) => (r.unplaced || []).map((c) => ({ ...c, rackCode: r.code, shelf: null, bin: null }))).map((c) => (
                          <Box key={`${c.rackCode}-${c.id}`} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Typography noWrap sx={{ flex: 1, fontSize: '0.75rem' }}>
                              {c.componentName} <Box component="span" sx={{ color: colors.textMuted }}>· {c.rackCode}</Box>
                            </Typography>
                            {writeAccess && (
                              <Button size="small" sx={{ minWidth: 0, py: 0, fontSize: '0.7rem' }} onClick={() => startPlacing(c)}>Choose drawer</Button>
                            )}
                          </Box>
                        ))}
                      </Box>
                    </Collapse>
                  </Box>
                )}
              </Box>
            )}

            {tab === 2 && (
              <PickListPanel
                items={pickList} route={routeInfo} current={routeIndex} byId={byId}
                onChange={changePickList} onGo={goStop} onNext={nextStop} onPrev={prevStop} onToast={setToast}
                canConfirm={canPick} onConfirm={() => setConfirmOpen(true)} onHistory={() => setHistoryOpen(true)}
              />
            )}
          </Box>
        </Box>
      </Box>

      {/* ---- front view of the unit in focus ---- */}
      <Collapse in={!!frontRack} unmountOnExit>
        {frontRack && (
          <Box sx={{ mt: 2, p: 2.5, borderRadius: 3, border: `1px solid ${colors.border}`, bgcolor: colors.paper }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, mb: 2, flexWrap: 'wrap' }}>
              <Box>
                <Typography sx={{ fontWeight: 700 }}>Front view · {frontRack.code}{frontRack.name ? ` — ${frontRack.name}` : ''}</Typography>
                <Typography sx={{ fontSize: '0.78rem', color: colors.textSecondary }}>
                  Exactly as it stands in the room. Click a drawer to slide it out in 3D.
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', gap: 1 }}>
                <Button size="small" variant="outlined" startIcon={<Printer size={15} />} onClick={() => printLabels(frontRack)}>Print labels</Button>
                {writeAccess && <Button size="small" variant="outlined" startIcon={<Pencil size={15} />} onClick={() => setRackForm(rackToForm(frontRack))}>Edit unit</Button>}
                <IconButton size="small" onClick={() => { setFocusedRack(null); closeDrawer(); }}><X size={16} /></IconButton>
              </Box>
            </Box>
            <CabinetFrontView
              rack={frontRack}
              selected={selected}
              mode={mode}
              filter={filterFn}
              maxValue={maxValue}
              onPick={(shelf, bin) => sceneRef.current?.openSlot(frontRack.code, shelf, bin)}
            />
          </Box>
        )}
      </Collapse>

      <RackFormDialog
        open={!!rackForm}
        initial={rackForm}
        otherRacks={racks.map((r) => r.code)}
        onClose={() => setRackForm(null)}
        onSave={saveRack}
      />

      <ConfirmDialog
        open={!!toDelete}
        title={`Remove unit ${toDelete?.code}?`}
        message="Only its size and look are removed. Components keep their Rack No, and the unit reappears with a default size while parts still reference it."
        confirmText="Remove"
        onConfirm={removeRack}
        onCancel={() => setToDelete(null)}
      />

      <ComponentFormDialog
        open={!!addPart}
        component={null}
        initialValues={addPart}
        categories={categories}
        canCreateCategory={canAddPart}
        onCategoryCreated={async () => { try { const res = await getComponentCategories(); setCategories(res.data || []); } catch { /* keep list */ } }}
        onClose={() => setAddPart(null)}
        onSaved={(message, saved) => {
          const where = addPart ? slotCode(addPart.rackNo, addPart.shelfNo, addPart.binNo) : '';
          setAddPart(null);
          setToast(`${message}${where ? ` · filed in ${where}` : ''}`);
          refreshAndShow(saved?.id);
        }}
        notify={(m) => setToast(m)}
      />

      <PlacePartDialog
        open={!!movePart}
        slot={movePart?.slot}
        component={movePart?.component}
        unplaced={racks.find((r) => r.code === movePart?.slot?.rackCode)?.unplaced || []}
        onClose={() => setMovePart(null)}
        onDone={(message, componentId) => {
          setMovePart(null);
          cancelPlacing();
          setToast(message);
          refreshAndShow(componentId);
        }}
      />

      <ReportFaultDialog
        open={!!faultPart}
        initial={{ itemType: 'COMPONENT', component: faultPart && { ...faultPart, id: faultPart.id } }}
        onClose={() => setFaultPart(null)}
        onDone={(message, fault) => {
          const id = faultPart?.id;
          setFaultPart(null);
          setToast(message);
          refreshAndShow(fault?.replacementComponentId && fault.replacementComponentId !== id ? fault.replacementComponentId : id);
        }}
      />

      <ConfirmPickDialog open={confirmOpen} lines={confirmLines} onClose={() => setConfirmOpen(false)} onConfirmed={onPickConfirmed} />
      <PickHistoryDialog open={historyOpen} onClose={() => setHistoryOpen(false)} />

      {/* Shortcut sheet */}
      <ShortcutSheet open={showKeys} onClose={() => setShowKeys(false)} />

      <Snackbar open={!!toast} autoHideDuration={3500} onClose={() => setToast('')} message={toast}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
    </Box>
  );
};

const KEYS = [
  ['/', 'Search parts'], ['Esc', 'Close drawer'], ['R', 'Reset view'], ['F', 'Full screen'],
  ['A', 'Turntable'], ['1 – 4', 'View modes'], ['L', 'Stock alerts'], ['M', 'Floor plan'],
  ['N / P', 'Next / previous pick'], ['+ / −', 'Zoom'], ['Double-click', 'Focus a unit'], ['Scanner', 'Scan a label to jump'],
];

/** Small shortcut reference, styled like the rest of the dialogs. */
const ShortcutSheet = ({ open, onClose }) => (
  <Snackbar
    open={open}
    onClose={onClose}
    autoHideDuration={9000}
    anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
    sx={{ mt: 7 }}
  >
    <Box sx={{ ...glass, p: 2, width: 280, bgcolor: '#fff' }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
        <Typography sx={{ fontWeight: 700, fontSize: '0.875rem' }}>Keyboard shortcuts</Typography>
        <IconButton size="small" onClick={onClose}><X size={14} /></IconButton>
      </Box>
      {KEYS.map(([k, d]) => (
        <Box key={k} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.4, fontSize: '0.8rem' }}>
          <span>{d}</span>
          <Box component="kbd" sx={{ px: 0.75, borderRadius: '5px', border: `1px solid ${colors.borderStrong}`, bgcolor: colors.canvas, fontSize: '0.72rem', fontFamily: 'ui-monospace, Consolas, monospace' }}>{k}</Box>
        </Box>
      ))}
    </Box>
  </Snackbar>
);

export default Storage3DPage;
