/**
 * 3D storage room for the SensoVibe inventory — a digital twin of the R&D lab's parts
 * organisers, built to look like the real room rather than a diagram.
 *
 * Framework-free on purpose: plain three.js driven by a small API. React owns the
 * container <div> and the panels around it; everything inside the canvas lives here.
 *
 *   const wh = createWarehouse(div, { onSelect, onHover, onRackFocus });
 *   wh.setLayout(layout);               // racks + slots from GET /storage-racks/layout
 *   wh.locate(componentId);             // walk to the drawer, pull it out, lift the part
 *   wh.openSlot('A1', shelf, bin);      // same, by position (2D front view / QR labels)
 *   wh.focusRack('A1');                 // walk up to a whole cabinet
 *   wh.setFilter((component) => bool);  // ghost drawers with no matching part
 *   wh.setViewMode('real'|'stock'|'value'|'fill');
 *   wh.setCamera('iso'|'front'|'top');  wh.setAutoRotate(bool);  wh.zoom(f);
 *   wh.screenshot();  wh.resetView();  wh.closeAll();  wh.dispose();
 *
 * What makes it "real":
 *   - a lab room: green ESD epoxy floor, walls with skirting, a window, a lab bench with
 *     monitor and soldering station — walls between you and the cabinets fade away
 *     (dollhouse view), so the room never blocks the camera;
 *   - cabinets with rounded plastic frames, clear glossy drawers with pull lips and
 *     hand-written paper labels, exactly like the organisers in the office;
 *   - modelled parts inside each drawer (resistors, caps, LEDs, ICs, ESP32 modules,
 *     relays, connectors, wires…), and how full it looks follows the real quantity —
 *     a part with zero stock shows an empty drawer.
 *
 * Animations (all reduced to instant changes when the OS asks for reduced motion):
 *   lights flicker on as the camera walks in from the door · the camera moves in soft
 *   arcs · drawers slide out with a little overshoot, and the parts inside lag behind
 *   and settle (inertia) · the located part lifts out of its drawer, turns slowly under a
 *   callout card, and drops back with a bounce when closed · hovered drawers peek out ·
 *   view modes and search cross-fade drawer colours.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import {
  STYLES, STOCK, rackRows, slotMap, slotStock, slotValue, heatColor, itemStock,
} from './rackModel';
import { partGeometry, partKind, partMaterial, pieceCount } from './partModels';

// ---- dimensions (metres) — close to the real organisers ------------------------------
const SPEC = {
  [STYLES.CABINET]: { colW: 0.085, rowH: 0.062, gap: 0.006, wall: 0.014, depth: 0.17, slide: 0.115 },
  [STYLES.SHELF]: { colW: 0.2, rowH: 0.17, gap: 0.02, wall: 0.025, depth: 0.3, slide: 0.16 },
};
const ROOM_H = 2.6;
const VIEW_MODES = ['real', 'stock', 'value', 'fill'];

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const ease = {
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  outCubic: (t) => 1 - (1 - t) ** 3,
  // Drawer pull: quick start, friction slow-down, a small overshoot against the stop.
  drawer: (t) => { const c1 = 0.9, c3 = c1 + 1; return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2; },
  outBounce: (t) => {
    const n1 = 7.5625; const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) { t -= 1.5 / d1; return n1 * t * t + 0.75; }
    if (t < 2.5 / d1) { t -= 2.25 / d1; return n1 * t * t + 0.9375; }
    t -= 2.625 / d1; return n1 * t * t + 0.984375;
  },
};

const hexNum = (css, fallback) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(css || '');
  return m ? parseInt(m[1], 16) : fallback;
};
const isLight = (n) => ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 150;
const hash = (s) => { let h = 2166136261; for (const ch of String(s ?? '')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
/** Small deterministic random generator, so a drawer's contents look the same every visit. */
const rng = (seed) => { let s = seed || 1; return () => { s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909); s ^= s >>> 16; return (s >>> 0) / 4294967296; }; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Canvas texture with text — paper labels and stickers. */
const textTexture = (lines, {
  w = 256, h = 112, bg = '#ffffff', fg = '#1e2329', weight = 600,
  family = 'Inter, system-ui, sans-serif', radius = 0,
} = {}) => {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  if (radius) { ctx.beginPath(); ctx.roundRect(0, 0, w, h, radius); ctx.fill(); } else ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const arr = (Array.isArray(lines) ? lines : [lines]).filter((t) => t != null && t !== '');
  const n = Math.max(arr.length, 1);
  arr.forEach((t, i) => {
    let s = Math.floor((h / (n + 0.5)) * (i === 0 ? 0.92 : 0.72));
    ctx.font = `${i === 0 ? weight : 400} ${s}px ${family}`;
    while (s > 10 && ctx.measureText(String(t)).width > w - 14) { s -= 2; ctx.font = `${i === 0 ? weight : 400} ${s}px ${family}`; }
    ctx.fillText(String(t), w / 2, (h / (n + 1)) * (i + 1) + (n === 1 ? 0 : (i === 0 ? 3 : -2)));
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
};

/** Short text for a drawer's paper label, like the hand-written ones in the office. */
const labelLines = (components) => {
  if (!components.length) return [''];
  const first = components[0];
  const name = String(first.componentName || first.itemCode || '').trim();
  const words = name.split(/\s+/);
  let l1 = name; let l2 = first.value || '';
  if (name.length > 13 && words.length > 1) {
    l1 = ''; let i = 0;
    while (i < words.length && (`${l1} ${words[i]}`).trim().length <= 13) { l1 = (`${l1} ${words[i]}`).trim(); i += 1; }
    if (!l1) { l1 = words[0]; i = 1; }
    l2 = words.slice(i).join(' ');
  }
  if (components.length > 1) l2 = `+${components.length - 1} more`;
  return [l1, l2];
};

/** Merge geometries (already positioned) into one non-indexed geometry. */
function mergeGeos(list) {
  const parts = list.map((g) => { const n = g.index ? g.toNonIndexed() : g; if (n !== g) g.dispose(); return n; });
  const count = parts.reduce((n, g) => n + g.attributes.position.count, 0);
  const pos = new Float32Array(count * 3); const nor = new Float32Array(count * 3);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    o += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}
const boxAt = ([sx, sy, sz, x, y, z]) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
const rboxAt = ([sx, sy, sz, x, y, z], r = 0.004) =>
  new RoundedBoxGeometry(sx, sy, sz, 2, Math.min(r, Math.min(sx, sy, sz) * 0.45)).translate(x, y, z);

/** Overall size of a rack from its rows. */
const rackSize = (rows, style) => {
  const sp = SPEC[style];
  const cols = Math.max(...rows.map((r) => r.n));
  const innerW = cols * sp.colW + (cols - 1) * sp.gap;
  const innerH = rows.reduce((h, r) => h + r.h * sp.rowH, 0) + (rows.length - 1) * sp.gap;
  const base = style === STYLES.SHELF ? 0.08 : 0.012;
  return { innerW, innerH, W: innerW + 2 * sp.wall, H: innerH + 2 * sp.wall + base, D: sp.depth, base };
};

/** Soft round shadow texture used under every unit and piece of furniture. */
const contactShadowTexture = () => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 6, 64, 64, 64);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)'); grd.addColorStop(0.55, 'rgba(0,0,0,0.22)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

export function createWarehouse(container, {
  onSelect, onHover, onRackFocus, background = 0xe8e7e3,
} = {}) {
  // ---- renderer, overlays, camera ----------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  container.appendChild(renderer.domElement);
  Object.assign(renderer.domElement.style, { display: 'block', touchAction: 'none', outline: 'none' });

  // Crisp HTML labels in 3D: unit tags and the "located" callout.
  const css = new CSS2DRenderer();
  Object.assign(css.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
  container.appendChild(css.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);
  scene.fog = new THREE.Fog(background, 9, 26);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(42, 1, 0.02, 80);
  camera.position.set(1.5, 1.5, 3.5);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 0.16;
  controls.maxDistance = 9;
  controls.autoRotateSpeed = 0.5;
  controls.zoomToCursor = true;
  controls.screenSpacePanning = true;

  // ---- lights: ceiling panels (key + fill), window daylight ---------------------------
  const hemi = new THREE.HemisphereLight(0xffffff, 0x9fb5a8, 0.5);
  scene.add(hemi);
  const ceiling = new THREE.DirectionalLight(0xfff6ea, 1.7);
  ceiling.castShadow = true;
  ceiling.shadow.mapSize.set(2048, 2048);
  ceiling.shadow.bias = -0.0003;
  ceiling.shadow.normalBias = 0.015;
  ceiling.shadow.radius = 4;
  scene.add(ceiling); scene.add(ceiling.target);
  const windowLight = new THREE.DirectionalLight(0xd6e6ff, 0.55);
  scene.add(windowLight); scene.add(windowLight.target);
  const lights = [{ l: hemi, on: 0.5 }, { l: ceiling, on: 1.7 }, { l: windowLight, on: 0.55 }];

  // ---- shared materials ---------------------------------------------------------------
  const shadowTex = contactShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.9 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xc3c7cc, roughness: 0.32, metalness: 0.8 });
  const blankLabelTex = textTexture([''], { w: 32, h: 16, bg: '#f4f3ef' });
  const geoCache = new Map();

  // ---- state --------------------------------------------------------------------------
  const world = new THREE.Group();
  scene.add(world);
  let room = null;                   // { group, walls: [{ mesh, mats, n, p }], ... }
  let racks = [];
  const bins = [];
  const pickables = [];
  const byComponent = new Map();
  let tweens = [];
  let hovered = null;
  let located = null;
  let lifted = null;                 // { mesh, home: Vector3, k }
  let filterFn = null;
  let viewMode = 'real';
  let maxValue = 1;
  let frame = 0;
  let disposed = false;
  let introDone = false;
  let perf = { frames: 0, time: 0, checked: false };
  const clock = new THREE.Clock();

  // ---- tween engine -------------------------------------------------------------------
  const tween = ({ duration = 0.6, delay = 0, easing = ease.inOutCubic, update, done, key }) => {
    if (key) tweens = tweens.filter((t) => t.key !== key);
    if (reducedMotion()) { update(1); done?.(); return; }
    tweens.push({ t: -delay, duration, easing, update, done, key });
  };
  const stepTweens = (dt) => {
    if (!tweens.length) return;
    const running = tweens; tweens = [];
    for (const tw of running) {
      tw.t += dt;
      if (tw.t < 0) { tweens.push(tw); continue; }
      const k = Math.min(tw.t / tw.duration, 1);
      tw.update(tw.easing(k));
      if (k < 1) tweens.push(tw); else tw.done?.();
    }
  };

  // ---- callout (HTML card that floats above the located drawer) -----------------------
  const calloutEl = document.createElement('div');
  Object.assign(calloutEl.style, {
    pointerEvents: 'none', transform: 'translateY(-12px)', opacity: '0',
    transition: 'opacity .35s ease, transform .35s cubic-bezier(.2,.8,.2,1)',
    font: '500 12px Inter, system-ui, sans-serif', color: '#1e2329',
  });
  const callout = new CSS2DObject(calloutEl);
  callout.center.set(0.5, 1.15);
  scene.add(callout);
  const showCallout = (bin, componentId) => {
    const comps = bin.userData.slot.components;
    const c = comps.find((x) => x.id === componentId) || comps[0];
    const st = c ? itemStock(c) : 'empty';
    calloutEl.innerHTML = `
      <div style="background:rgba(255,255,255,.96);backdrop-filter:blur(8px);border:1px solid #EAE8E3;border-radius:10px;
        box-shadow:0 12px 30px -10px rgba(16,24,40,.35);padding:8px 11px;min-width:150px;max-width:220px">
        <div style="font:700 10px ui-monospace,Consolas,monospace;color:#E08A22;letter-spacing:.04em">
          ${esc(bin.userData.rackCode)}-S${bin.userData.slot.shelf}-B${bin.userData.slot.bin}</div>
        <div style="font-weight:650;font-size:13px;margin-top:2px;line-height:1.25">${esc(c ? c.componentName : 'Empty drawer')}</div>
        ${c ? `<div style="display:flex;gap:6px;align-items:center;margin-top:5px">
          <span style="background:${STOCK[st].color};color:#fff;border-radius:999px;padding:1px 8px;font-weight:600;font-size:11px">
            ${esc(c.quantity ?? 0)} ${esc(c.unit || 'pcs')}</span>
          <span style="color:#6B7280;font-size:11px">${esc([c.value, c.type].filter(Boolean).join(' · '))}</span></div>` : ''}
      </div>
      <div style="width:2px;height:16px;background:#E08A22;margin:0 auto;border-radius:2px"></div>`;
    calloutEl.style.opacity = '1';
    calloutEl.style.transform = 'translateY(0)';
  };
  const hideCallout = () => { calloutEl.style.opacity = '0'; calloutEl.style.transform = 'translateY(-12px)'; };

  // ---- room ---------------------------------------------------------------------------
  function buildRoom(bbox) {
    if (room) disposeGroup(room.group);
    const group = new THREE.Group();
    const minX = bbox.min.x - 1.1; const maxX = bbox.max.x + 2.3;
    const backZ = bbox.min.z - 0.06; const frontZ = bbox.max.z + 2.8;
    const W = maxX - minX; const D = frontZ - backZ;
    const cx = (minX + maxX) / 2; const cz = (backZ + frontZ) / 2;

    // Green ESD epoxy floor, like the lab — glossy, with a faint tile seam grid.
    const fc = document.createElement('canvas'); fc.width = fc.height = 256;
    const g = fc.getContext('2d');
    g.fillStyle = '#2f6f55'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i += 1) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.035})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
    g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 2; g.strokeRect(0, 0, 256, 256);
    const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace;
    ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(W / 0.6, D / 0.6); ft.anisotropy = 8;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshPhysicalMaterial({
      map: ft, roughness: 0.32, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.25,
    }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(cx, 0, cz); floor.receiveShadow = true;
    group.add(floor);

    // Walls: each knows its inward normal so it can fade when the camera is behind it.
    const walls = [];
    const wall = (len, x, z, rotY, n) => {
      const mats = [
        new THREE.MeshStandardMaterial({ color: 0xf1f0ec, roughness: 0.92, transparent: true }),
        new THREE.MeshStandardMaterial({ color: 0x23523f, roughness: 0.6, transparent: true }),
      ];
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, ROOM_H, 0.08), mats[0]);
      m.position.set(x, ROOM_H / 2, z); m.rotation.y = rotY; m.receiveShadow = true;
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(len, 0.1, 0.012), mats[1]);
      skirt.position.set(0, -ROOM_H / 2 + 0.05, 0.046); m.add(skirt);
      group.add(m);
      walls.push({ mesh: m, mats, n: new THREE.Vector3(...n), p: new THREE.Vector3(x, 0, z), o: 1 });
      return m;
    };
    wall(W, cx, backZ - 0.04, 0, [0, 0, 1]);
    const left = wall(D, minX - 0.04, cz, Math.PI / 2, [1, 0, 0]);
    wall(D, maxX + 0.04, cz, -Math.PI / 2, [-1, 0, 0]);
    wall(W, cx, frontZ + 0.04, Math.PI, [0, 0, -1]);

    // Window in the left wall, with daylight coming through.
    const win = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.0), new THREE.MeshBasicMaterial({ color: 0xdfeefc, transparent: true }));
    glass.position.z = 0.045;
    win.add(glass);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, transparent: true });
    for (const [w, h, x, y] of [[1.5, 0.05, 0, 0.52], [1.5, 0.05, 0, -0.52], [0.05, 1.1, -0.72, 0], [0.05, 1.1, 0.72, 0], [0.04, 1.0, 0, 0], [1.5, 0.08, 0, -0.56]]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), frameMat); f.position.set(x, y, 0.05); win.add(f);
    }
    win.position.set(0, 0.25, 0);
    left.add(win);
    walls[1].mats.push(glass.material, frameMat);
    windowLight.position.set(minX - 3, 3, cz + 0.5);
    windowLight.target.position.set(cx, 0, cz);

    // Lab bench on the right: ESD mat, monitor showing this app, soldering station, stool.
    const bench = new THREE.Group();
    const bx = Math.min(bbox.max.x + 0.55, maxX - 1.6); const bw = 1.5; const bd = 0.7; const bh = 0.75;
    const wood = new THREE.MeshStandardMaterial({ color: 0xcfc6b6, roughness: 0.7 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.5, metalness: 0.6 });
    const top = new THREE.Mesh(new RoundedBoxGeometry(bw, 0.035, bd, 2, 0.008), wood);
    top.position.set(0, bh, 0); top.castShadow = true; top.receiveShadow = true; bench.add(top);
    const mat = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.8, 0.003, bd * 0.6), new THREE.MeshStandardMaterial({ color: 0x5b7f9a, roughness: 0.85 }));
    mat.position.set(0, bh + 0.019, 0.04); mat.receiveShadow = true; bench.add(mat);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, bh, 0.04), legMat);
      leg.position.set(sx * (bw / 2 - 0.05), bh / 2, sz * (bd / 2 - 0.05)); leg.castShadow = true; bench.add(leg);
    }
    const screen = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.34, 0.025, 2, 0.006), new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.4 }));
    screen.position.set(-0.1, bh + 0.33, -0.2); screen.castShadow = true; bench.add(screen);
    const ui = new THREE.Mesh(new THREE.PlaneGeometry(0.53, 0.31), new THREE.MeshBasicMaterial({
      map: textTexture(['SensoVibe Inventory', 'Storage 3D · live'], { w: 512, h: 300, bg: '#22497f', fg: '#ffffff', weight: 700 }),
    }));
    ui.position.set(-0.1, bh + 0.33, -0.187); bench.add(ui);
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.04), legMat); stand.position.set(-0.1, bh + 0.09, -0.22); bench.add(stand);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.14), legMat); foot.position.set(-0.1, bh + 0.024, -0.2); bench.add(foot);
    const station = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.1, 0.16, 2, 0.01), new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.5 }));
    station.position.set(0.5, bh + 0.068, -0.12); station.castShadow = true; bench.add(station);
    const display = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.035), new THREE.MeshBasicMaterial({ color: 0xff5a36 }));
    display.position.set(0.5, bh + 0.08, -0.039); bench.add(display);
    const iron = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.2, 10), new THREE.MeshStandardMaterial({ color: 0x1b6fd6, roughness: 0.4 }));
    iron.rotation.z = Math.PI / 2.4; iron.position.set(0.32, bh + 0.05, 0.05); iron.castShadow = true; bench.add(iron);
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 24), new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.6 }));
    stool.position.set(0.1, 0.5, 0.65); stool.castShadow = true; bench.add(stool);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.47, 10), steelMat); pole.position.set(0.1, 0.25, 0.65); bench.add(pole);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 5), legMat); base.position.set(0.1, 0.01, 0.65); bench.add(base);
    bench.position.set(bx + bw / 2, 0, backZ + bd / 2 + 0.02);
    group.add(bench);
    const benchShadow = new THREE.Mesh(new THREE.PlaneGeometry(bw * 1.25, bd * 1.6), shadowMat);
    benchShadow.rotation.x = -Math.PI / 2; benchShadow.position.set(bench.position.x, 0.002, bench.position.z); group.add(benchShadow);

    // White parts basket next to the first cabinet (there is one in the photo).
    const basket = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.18, 0.24, 2, 0.02), new THREE.MeshStandardMaterial({ color: 0xf6f6f4, roughness: 0.6 }));
    basket.position.set(bbox.min.x - 0.35, 0.09, backZ + 0.25); basket.rotation.y = 0.3; basket.castShadow = true;
    group.add(basket);

    // Ceiling light sits above the room centre; shadows sized to the room.
    ceiling.position.set(cx + 0.4, ROOM_H + 1.6, cz + 0.6);
    ceiling.target.position.set(cx, 0, cz - 0.4);
    const r = Math.max(W, D) * 0.6;
    Object.assign(ceiling.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.5, far: ROOM_H + 6 });
    ceiling.shadow.camera.updateProjectionMatrix();

    scene.add(group);
    controls.maxDistance = Math.max(W, D) * 1.3;
    room = { group, walls, minX, maxX, backZ, frontZ, cx, cz };
  }

  /** Fade walls that stand between the camera and the room (dollhouse view). */
  function updateWalls(dt) {
    if (!room) return;
    for (const w of room.walls) {
      const outside = camera.position.clone().sub(w.p).dot(w.n) < 0.05 || camera.position.y > ROOM_H + 0.3 && w.n.z < 0;
      const goal = outside ? 0.0 : 1;
      w.o += (goal - w.o) * Math.min(1, dt * 6);
      for (const m of w.mats) { m.opacity = w.o; m.depthWrite = w.o > 0.95; }
      w.mesh.visible = w.o > 0.02;
    }
  }

  // ---- building units -----------------------------------------------------------------
  function drawerGeometry(w, h, d, style) {
    const key = `${style}:${w.toFixed(4)}:${h.toFixed(4)}`;
    if (geoCache.has(key)) return geoCache.get(key);
    const t = style === STYLES.SHELF ? 0.006 : 0.0022;
    const front = style === STYLES.SHELF ? h * 0.55 : h;
    const defs = [
      [w, t, d, 0, -h / 2 + t / 2, 0],
      [t, h, d, -w / 2 + t / 2, 0, 0],
      [t, h, d, w / 2 - t / 2, 0, 0],
      [w, h, t, 0, 0, -d / 2 + t / 2],
      [w, front, t * 1.4, 0, -h / 2 + front / 2, d / 2 - t / 2],
    ].map((b) => boxAt(b));
    if (style === STYLES.CABINET) defs.push(rboxAt([w * 0.48, t * 2.2, 0.013, 0, h / 2 - t, d / 2 + 0.0055], 0.002)); // pull lip
    const g = mergeGeos(defs);
    geoCache.set(key, g);
    return g;
  }

  function cabinetFrame(rows, size, sp) {
    const { W, H, D, innerW, base } = size;
    const r = 0.005;
    const defs = [
      rboxAt([W, sp.wall, D, 0, H - sp.wall / 2, 0], r),
      rboxAt([W, sp.wall, D, 0, base + sp.wall / 2, 0], r),
      rboxAt([sp.wall, H - base, D, -W / 2 + sp.wall / 2, base + (H - base) / 2, 0], r),
      rboxAt([sp.wall, H - base, D, W / 2 - sp.wall / 2, base + (H - base) / 2, 0], r),
      boxAt([W - 0.004, H - base, 0.004, 0, base + (H - base) / 2, -D / 2 + 0.002]),
      rboxAt([W + 0.014, 0.012, D + 0.014, 0, H + 0.006, 0], 0.005),
      boxAt([W - 0.03, base, D - 0.03, 0, base / 2, 0]),
    ];
    let y = H - sp.wall;
    rows.forEach((row, i) => {
      const rh = row.h * sp.rowH;
      const dw = (innerW - (row.n - 1) * sp.gap) / row.n;
      for (let j = 1; j < row.n; j += 1) {
        const x = -innerW / 2 + j * dw + (j - 0.5) * sp.gap;
        defs.push(boxAt([sp.gap * 0.6, rh, D * 0.96, x, y - rh / 2, 0]));
      }
      y -= rh;
      if (i < rows.length - 1) { defs.push(boxAt([innerW, sp.gap, D * 0.98, 0, y - sp.gap / 2, 0])); y -= sp.gap; }
    });
    return mergeGeos(defs);
  }

  function shelfFrame(rows, size, sp, group, frameMat) {
    const { W, H, D, base } = size;
    const post = new THREE.BoxGeometry(sp.wall, H, sp.wall);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const p = new THREE.Mesh(post, frameMat);
      p.position.set(sx * (W / 2 - sp.wall / 2), H / 2, sz * (D / 2 - sp.wall / 2));
      p.castShadow = true; group.add(p);
    }
    const shelfGeo = new THREE.BoxGeometry(W - sp.wall, 0.014, D);
    let y = H - sp.wall; const ys = [];
    rows.forEach((r) => { y -= r.h * sp.rowH; ys.push(y - 0.007); y -= sp.gap; });
    ys.push(base);
    for (const sy of ys) {
      const sh = new THREE.Mesh(shelfGeo, steelMat);
      sh.position.y = sy; sh.castShadow = true; sh.receiveShadow = true; group.add(sh);
    }
  }

  function buildRack(data, place, index) {
    const style = data.style === STYLES.SHELF ? STYLES.SHELF : STYLES.CABINET;
    const sp = SPEC[style];
    const rows = rackRows(data);
    const size = rackSize(rows, style);
    const { W, H, D, innerW } = size;
    const frameColor = hexNum(data.frameColor, style === STYLES.SHELF ? 0x22497f : 0x1f2023);

    const group = new THREE.Group();
    group.position.set(place.x, place.y, place.z);
    group.rotation.y = THREE.MathUtils.degToRad(place.rot);
    group.userData.rackCode = data.code;

    const frameMat = style === STYLES.SHELF
      ? new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.4, metalness: 0.55 })
      : new THREE.MeshPhysicalMaterial({ color: frameColor, roughness: 0.38, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.35 });
    if (style === STYLES.CABINET) {
      const body = new THREE.Mesh(cabinetFrame(rows, size, sp), frameMat);
      body.castShadow = true; body.receiveShadow = true;
      group.add(body);
      // Paper sticker on the lid front, like "Transistor" / "IC SMD" in the photo.
      const sticker = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(0.16, W * 0.4), 0.03), new THREE.MeshStandardMaterial({
        map: textTexture([data.name || data.code], { w: 256, h: 48, bg: '#fbfbf8', fg: '#20242a', family: '"Segoe Print", "Comic Sans MS", cursive', weight: 700 }),
        roughness: 0.9,
      }));
      sticker.position.set(-W * 0.22, H - sp.wall / 2, D / 2 + 0.0015);
      group.add(sticker);
    } else {
      shelfFrame(rows, size, sp, group, frameMat);
    }

    // Contact shadow (floor units only) — grounds the unit like ambient occlusion.
    if (!place.stacked) {
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.5, D * 2.6), shadowMat);
      sh.rotation.x = -Math.PI / 2; sh.position.y = 0.002;
      group.add(sh);
    }

    // Floating tag (HTML) with the unit code — click it to walk up to the unit.
    const tagEl = document.createElement('button');
    tagEl.type = 'button';
    tagEl.innerHTML = `<b>${esc(data.code)}</b>${data.name ? `<span style="opacity:.7;font-weight:500"> · ${esc(data.name)}</span>` : ''}`;
    Object.assign(tagEl.style, {
      pointerEvents: 'auto', cursor: 'pointer', border: '0', borderRadius: '999px', padding: '3px 10px',
      font: '600 11px Inter, system-ui, sans-serif', whiteSpace: 'nowrap',
      background: data.registered === false ? 'rgba(107,114,128,.92)' : 'rgba(34,73,127,.92)', color: '#fff',
      boxShadow: '0 6px 16px -6px rgba(16,24,40,.45)', transition: 'opacity .25s ease, transform .2s ease',
    });
    tagEl.onmouseenter = () => { tagEl.style.transform = 'scale(1.06)'; };
    tagEl.onmouseleave = () => { tagEl.style.transform = ''; };
    const tag = new CSS2DObject(tagEl);
    tag.position.set(0, H + 0.06, 0);
    tag.center.set(0.5, 1);
    group.add(tag);

    const rackRef = { data, group, rows, size, style, frameMat, place, tag, tagEl };
    tagEl.onclick = () => focusRackObj(rackRef);

    const slots = slotMap(data);
    let y = H - sp.wall;
    rows.forEach((r) => {
      const rh = r.h * sp.rowH;
      const dw = (innerW - (r.n - 1) * sp.gap) / r.n;
      for (let b = 1; b <= r.n; b += 1) {
        const slot = slots.get(`${r.shelf}-${b}`) || { shelf: r.shelf, bin: b, components: [] };
        const x = -innerW / 2 + dw / 2 + (b - 1) * (dw + sp.gap);
        const bin = buildDrawer(data, slot, { w: dw - 0.003, h: rh - 0.004, d: D - (style === STYLES.SHELF ? 0.03 : 0.012), style });
        bin.position.set(x, y - rh / 2, style === STYLES.SHELF ? 0 : 0.004);
        bin.userData.home = bin.position.clone();
        group.add(bin);
      }
      y -= rh + sp.gap;
    });
    for (const c of data.unplaced || []) byComponent.set(c.id, { rackCode: data.code, bin: null });

    world.add(group);
    void index;
    return rackRef;
  }

  /** Fill a drawer with modelled parts; how many follows the real quantity. */
  function fillDrawer(stuff, comps, { w, h, d, style }) {
    const rand = rng(hash(comps.map((c) => c.id).join(',')));
    const floorY = -h / 2 + 0.003;
    const share = comps.slice(0, 3);
    const items = [];
    share.forEach((c, ci) => {
      const kind = partKind(c);
      const n = pieceCount(c.quantity, kind);
      for (let i = 0; i < n; i += 1) items.push({ kind, seed: hash(c.id) + i, ci });
    });
    const sx = style === STYLES.SHELF ? 1.9 : 1;
    const margin = 0.006;
    let layerH = 0;
    items.forEach((it, i) => {
      const geo = partGeometry(it.kind, it.seed);
      const m = new THREE.Mesh(geo, partMaterial);
      m.scale.setScalar(sx);
      const bb = geo.boundingBox;
      const ex = (bb.max.x - bb.min.x) * sx; const ez = (bb.max.z - bb.min.z) * sx; const ey = (bb.max.y - bb.min.y) * sx;
      // If the part is too long for the drawer, turn it to lie along the depth.
      const along = ex > w - 2 * margin;
      m.rotation.y = (along ? Math.PI / 2 : 0) + (rand() - 0.5) * (along ? 0.4 : 1.2);
      const fx = Math.max(0, (w - 2 * margin - (along ? ez : ex)) / 2);
      const fz = Math.max(0, (d - 2 * margin - (along ? ex : ez)) / 2);
      // Lower pieces first, later ones pile on top a bit — like a real heap.
      const layer = Math.floor(i / 6);
      layerH = Math.max(layerH, ey);
      m.position.set((rand() * 2 - 1) * fx, floorY + layer * ey * 0.55 + rand() * 0.0015, (rand() * 2 - 1) * fz);
      if (m.position.y + ey > h / 2 - 0.004) m.position.y = Math.max(floorY, h / 2 - 0.004 - ey);
      m.rotation.z = (rand() - 0.5) * 0.15;
      stuff.add(m);
    });
    return items.length;
  }

  function buildDrawer(rack, slot, { w, h, d, style }) {
    const comps = slot.components || [];
    const stock = slotStock(comps);
    const value = slotValue(comps);
    const isShelf = style === STYLES.SHELF;
    const clear = { color: 0xf4f7f9, opacity: 0.3 };
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: isShelf ? 0x2f5fa3 : clear.color, roughness: isShelf ? 0.55 : 0.06, metalness: 0,
      clearcoat: isShelf ? 0 : 1, clearcoatRoughness: 0.08, transparent: true,
      opacity: isShelf ? 1 : clear.opacity, depthWrite: isShelf, emissive: 0x000000, envMapIntensity: 1.4,
    });
    const body = new THREE.Mesh(drawerGeometry(w, h, d, style), bodyMat);
    body.renderOrder = 2;
    if (isShelf) { body.castShadow = true; body.receiveShadow = true; }

    const bin = new THREE.Group();
    const stuff = new THREE.Group();
    bin.add(stuff);
    bin.add(body);
    if (comps.length) fillDrawer(stuff, comps, { w, h, d, style });

    // Hand-written paper label.
    const labelH = isShelf ? h * 0.22 : h * 0.44;
    const labelW = w * 0.8;
    const label = new THREE.Mesh(new THREE.PlaneGeometry(labelW, labelH), new THREE.MeshStandardMaterial({
      map: comps.length ? textTexture(labelLines(comps), {
        w: 224, h: Math.max(64, Math.round(224 * (labelH / labelW))), bg: '#fbfbf8', fg: '#20242a',
        family: '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive', weight: 700,
      }) : blankLabelTex,
      roughness: 0.9, transparent: true,
    }));
    label.position.set(0, isShelf ? -h / 2 + h * 0.28 : -h * 0.06, d / 2 + 0.0024);
    label.renderOrder = 3;
    bin.add(label);

    // Stock LED dot on the drawer front.
    const led = new THREE.Mesh(new THREE.CircleGeometry(1, 18), new THREE.MeshBasicMaterial({ color: STOCK[stock].hex, transparent: true }));
    const r = Math.min(w, h) * 0.065;
    led.scale.setScalar(r);
    led.position.set(-w / 2 + r * 2.3, h / 2 - r * 2.5 - (isShelf ? h * 0.42 : 0), d / 2 + 0.0028);
    led.renderOrder = 4;
    bin.add(led);

    bin.userData = {
      isBin: true, rackCode: rack.code, rack, slot, stock, value, body, label, led, stuff,
      w, h, d, style, open: false, openK: 0, prevZ: 0, inertia: 0, peek: 0, dim: 1,
      clear: isShelf ? { color: 0x2f5fa3, opacity: 1 } : clear,
    };
    for (const m of [body, label, led]) { m.userData.bin = bin; pickables.push(m); }
    bins.push(bin);
    for (const c of comps) byComponent.set(c.id, { rackCode: rack.code, bin });
    return bin;
  }

  function disposeGroup(group) {
    group.traverse((o) => {
      if (o.isCSS2DObject) o.element.remove();
      if (o.geometry && ![...geoCache.values()].includes(o.geometry) && o.material !== partMaterial) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
      for (const m of mats) {
        if (m === partMaterial || m === steelMat || m === shadowMat) continue;
        if (m.map && m.map !== blankLabelTex) m.map.dispose();
        m.dispose();
      }
    });
    group.parent?.remove(group);
  }

  function clear() {
    tweens = tweens.filter((t) => t.key === 'intro');
    hovered = null; located = null; lifted = null; hideCallout();
    bins.length = 0; pickables.length = 0; byComponent.clear();
    racks.forEach((r) => disposeGroup(r.group));
    racks = [];
    for (const g of geoCache.values()) g.dispose();
    geoCache.clear();
  }

  function placeAll(list) {
    const key = (s) => String(s || '').toUpperCase().replace(/^RACK/, '').replace(/[^A-Z0-9]/g, '');
    const byKey = new Map(list.map((r) => [key(r.code), r]));
    const sizes = new Map(list.map((r) => [r, rackSize(rackRows(r), r.style === STYLES.SHELF ? STYLES.SHELF : STYLES.CABINET)]));
    const places = new Map();
    const floorRacks = list.filter((r) => !r.stackOn || !byKey.has(key(r.stackOn)) || key(r.stackOn) === key(r.code));
    // Units without a saved spot line up along the back wall, like in the lab.
    let x = 0;
    const explicit = floorRacks.filter((r) => r.posX != null && r.posZ != null);
    if (explicit.length) x = Math.max(...explicit.map((r) => r.posX + sizes.get(r).W / 2)) + 0.3;
    for (const r of floorRacks) {
      const s = sizes.get(r);
      if (r.posX != null && r.posZ != null) { places.set(r, { x: r.posX, y: 0, z: r.posZ, rot: r.rotationDeg || 0 }); continue; }
      places.set(r, { x: x + s.W / 2, y: 0, z: 0, rot: r.rotationDeg || 0, auto: true });
      x += s.W + 0.3;
    }
    if (!explicit.length) {
      const auto = [...places.values()];
      const span = auto.length ? Math.max(...auto.map((p) => p.x)) : 0;
      for (const p of auto) p.x -= span / 2;
    }
    let pending = list.filter((r) => !places.has(r));
    for (let pass = 0; pass < 6 && pending.length; pass += 1) {
      pending = pending.filter((r) => {
        const below = byKey.get(key(r.stackOn));
        const bp = below && places.get(below);
        if (!bp) return true;
        places.set(r, { x: bp.x, y: bp.y + sizes.get(below).H + 0.012, z: bp.z, rot: bp.rot, stacked: true });
        return false;
      });
    }
    for (const r of pending) places.set(r, { x: 0, y: 0, z: 0, rot: 0 });
    return list.map((r) => places.get(r));
  }

  // ---- camera moves -------------------------------------------------------------------
  /** Glide along a gentle arc (raised midpoint), like someone walking up to look. */
  function flyTo(target, camPos, duration = 1.2, done) {
    const fromT = controls.target.clone();
    const fromP = camera.position.clone();
    const dist = fromP.distanceTo(camPos);
    const mid = fromP.clone().lerp(camPos, 0.5).add(new THREE.Vector3(0, Math.min(dist * 0.18, 0.8), 0));
    controls.enabled = false;
    controls.autoRotate = false;
    const p = new THREE.Vector3();
    tween({
      key: 'camera', duration, easing: ease.inOutSine,
      update: (k) => {
        controls.target.lerpVectors(fromT, target, k);
        // quadratic bezier from → mid → to
        p.copy(fromP).multiplyScalar((1 - k) ** 2).addScaledVector(mid, 2 * (1 - k) * k).addScaledVector(camPos, k * k);
        camera.position.copy(p);
      },
      done: () => { controls.enabled = true; done?.(); },
    });
  }

  const rackNormal = (group) => new THREE.Vector3(0, 0, 1).applyQuaternion(group.getWorldQuaternion(new THREE.Quaternion()));

  function overview(kind = 'iso') {
    const box = new THREE.Box3().setFromObject(world);
    if (box.isEmpty()) return { target: new THREE.Vector3(0, 0.5, 0), cam: new THREE.Vector3(1.4, 1.5, 3) };
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const r = Math.max(size.x, size.y, 0.9);
    c.y = Math.min(c.y, size.y * 0.5);
    if (kind === 'front') return { target: c, cam: new THREE.Vector3(c.x, c.y + 0.15, c.z + r * 1.25 + 0.4) };
    if (kind === 'top') return { target: c.clone().setY(0), cam: new THREE.Vector3(c.x + 0.6, r * 2.2 + 2.2, c.z + 1.4) };
    return { target: c, cam: new THREE.Vector3(c.x + r * 0.55, c.y + r * 0.45 + 0.35, c.z + r * 1.05 + 0.5) };
  }

  // ---- drawers ------------------------------------------------------------------------
  function setOpen(bin, open) {
    if (bin.userData.open === open) return;
    bin.userData.open = open;
    const from = bin.userData.openK;
    const to = open ? 1 : 0;
    tween({
      key: bin.uuid, duration: open ? 0.7 : 0.45, easing: open ? ease.drawer : ease.outCubic,
      update: (k) => { bin.userData.openK = from + (to - from) * k; },
    });
  }

  function dropLifted() {
    if (!lifted) return;
    const { mesh, home } = lifted;
    const from = mesh.position.clone();
    const fromRot = mesh.rotation.y;
    lifted = null;
    tween({
      key: `lift:${mesh.uuid}`, duration: 0.7, easing: ease.outBounce,
      update: (k) => { mesh.position.lerpVectors(from, home, k); mesh.rotation.y = fromRot + (home.rotY - fromRot) * Math.min(1, k * 1.5); },
    });
  }

  function liftPart(bin) {
    dropLifted();
    const pieces = bin.userData.stuff.children;
    if (!pieces.length) return;
    // The highest piece in the heap is the one we pick up.
    const mesh = pieces.reduce((a, b) => (b.position.y > a.position.y ? b : a));
    const home = mesh.position.clone(); home.rotY = mesh.rotation.y;
    const target = new THREE.Vector3(0, bin.userData.h / 2 + 0.035, bin.userData.d * 0.15);
    lifted = { mesh, home, spin: mesh.rotation.y };
    tween({
      key: `lift:${mesh.uuid}`, delay: 0.55, duration: 0.8, easing: ease.outCubic,
      update: (k) => { mesh.position.lerpVectors(home, target, k); },
    });
  }

  function closeAll() {
    for (const b of bins) setOpen(b, false);
    dropLifted();
    located = null;
    hideCallout();
    paintAll();
  }

  // ---- colouring ----------------------------------------------------------------------
  function drawerLook(b) {
    const u = b.userData;
    switch (viewMode) {
      case 'stock': return { color: STOCK[u.stock].hex, opacity: u.stock === 'empty' ? 0.35 : 0.88 };
      case 'value': {
        if (!u.slot.components.length) return { color: 0xdedcd7, opacity: 0.35 };
        const t = maxValue > 0 ? Math.log1p(u.value) / Math.log1p(maxValue) : 0;
        return { color: heatColor(t), opacity: 0.9 };
      }
      case 'fill': return u.slot.components.length ? { color: 0x2f5fa3, opacity: 0.86 } : { color: 0xe4e2dd, opacity: 0.3 };
      default: return u.clear;
    }
  }

  function paintAll(animate = true) {
    for (const b of bins) {
      const u = b.userData;
      const look = drawerLook(b);
      const match = !filterFn || u.slot.components.some(filterFn);
      const dimTo = match ? 1 : 0.1;
      const fromC = u.body.material.color.clone();
      const toC = new THREE.Color(look.color);
      const fromO = u.body.material.opacity / Math.max(u.dim, 0.01);
      const fromDim = u.dim;
      const apply = (k) => {
        u.body.material.color.lerpColors(fromC, toC, k);
        u.dim = fromDim + (dimTo - fromDim) * k;
        const op = (fromO + (look.opacity - fromO) * k) * u.dim;
        u.body.material.opacity = op;
        u.body.material.transparent = op < 0.99;
        u.label.material.opacity = Math.max(0.12, u.dim);
        u.led.material.opacity = Math.max(0.12, u.dim);
        u.stuff.visible = u.dim > 0.5 && (viewMode === 'real' || op < 0.6);
      };
      if (animate) tween({ key: `paint:${b.uuid}`, duration: 0.5, easing: ease.outCubic, update: apply });
      else apply(1);
    }
  }

  // ---- picking ------------------------------------------------------------------------
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let downAt = null;
  const pick = (ev) => {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(pickables, false)[0];
    return hit ? hit.object.userData.bin : null;
  };
  const describe = (bin) => ({
    rackCode: bin.userData.rackCode, rackName: bin.userData.rack.name,
    shelf: bin.userData.slot.shelf, bin: bin.userData.slot.bin,
    stock: bin.userData.stock, value: bin.userData.value, components: bin.userData.slot.components,
  });
  const onMove = (ev) => {
    if (downAt && Math.hypot(ev.clientX - downAt.x, ev.clientY - downAt.y) > 5) return;
    const b = pick(ev);
    if (b !== hovered) { hovered = b; renderer.domElement.style.cursor = b ? 'pointer' : ''; }
    const r = renderer.domElement.getBoundingClientRect();
    onHover?.(hovered ? { ...describe(hovered), x: ev.clientX - r.left, y: ev.clientY - r.top, w: r.width } : null);
  };
  const onLeave = () => { hovered = null; renderer.domElement.style.cursor = ''; onHover?.(null); };
  const skipIntro = () => {
    if (introDone) return;
    tweens = tweens.filter((t) => t.key !== 'intro');
    renderer.toneMappingExposure = 1; lights.forEach(({ l, on }) => { l.intensity = on; });
    introDone = true;
  };
  const onDown = (ev) => { downAt = { x: ev.clientX, y: ev.clientY }; controls.autoRotate = false; skipIntro(); };
  const onUp = (ev) => {
    if (!downAt) return;
    const moved = Math.hypot(ev.clientX - downAt.x, ev.clientY - downAt.y);
    downAt = null;
    if (moved > 5) return;
    const b = pick(ev);
    if (!b) return;
    if (b === located && b.userData.open) { closeAll(); onSelect?.(null); return; }
    openBin(b, { fly: true });
  };
  const onDbl = (ev) => {
    const b = pick(ev);
    const r = b && racks.find((x) => x.data.code === b.userData.rackCode);
    if (r) focusRackObj(r);
  };
  renderer.domElement.addEventListener('pointermove', onMove);
  renderer.domElement.addEventListener('pointerleave', onLeave);
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointerup', onUp);
  renderer.domElement.addEventListener('dblclick', onDbl);
  renderer.domElement.addEventListener('wheel', skipIntro, { passive: true });

  function openBin(bin, { fly = true, componentId = null } = {}) {
    for (const b of bins) if (b !== bin && b.userData.open) setOpen(b, false);
    if (located && located !== bin) dropLifted();
    located = bin;
    hideCallout();
    const show = () => {
      setOpen(bin, true);
      liftPart(bin);
      setTimeout(() => { if (located === bin) showCallout(bin, componentId); }, reducedMotion() ? 0 : 900);
    };
    if (fly) {
      const n = rackNormal(bin.parent);
      const p = bin.getWorldPosition(new THREE.Vector3());
      const dist = bin.userData.style === STYLES.SHELF ? 1.0 : 0.5;
      const side = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0, 1, 0)).multiplyScalar(-dist * 0.22);
      const cam = p.clone().addScaledVector(n, dist).add(new THREE.Vector3(0, dist * 0.55, 0)).add(side);
      flyTo(p.clone().addScaledVector(n, bin.userData.d * 0.55), cam, 1.15, show);
    } else show();
    onSelect?.({ ...describe(bin), componentId });
  }

  function focusRackObj(r) {
    closeAll();
    const p = r.group.position.clone().setY(r.place.y + r.size.H / 2);
    const n = rackNormal(r.group);
    const dist = Math.max(r.size.W, r.size.H) * 1.7 + 0.25;
    const side = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0, 1, 0)).multiplyScalar(-dist * 0.2);
    flyTo(p, p.clone().addScaledVector(n, dist).add(new THREE.Vector3(0, dist * 0.15, 0)).add(side), 1.2);
    onRackFocus?.(r.data.code);
  }

  // ---- loop ---------------------------------------------------------------------------
  const resize = () => {
    const w = container.clientWidth || 1; const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    css.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  ro?.observe(container);
  resize();

  const tmp = new THREE.Vector3();
  const loop = () => {
    if (disposed) return;
    frame = requestAnimationFrame(loop);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    const still = reducedMotion();
    stepTweens(dt);

    for (const b of bins) {
      const u = b.userData;
      const goal = b === hovered && !u.open ? 0.012 : 0;
      u.peek += (goal - u.peek) * Math.min(1, dt * 14);
      const z = u.home.z + u.openK * SPEC[u.style].slide + u.peek;
      // Contents lag behind the drawer's motion and settle back — they're loose parts.
      const vel = dt > 0 ? (z - u.prevZ) / dt : 0;
      u.prevZ = z;
      const lagGoal = still ? 0 : THREE.MathUtils.clamp(-vel * 0.025, -0.008, 0.008);
      u.inertia += (lagGoal - u.inertia) * Math.min(1, dt * (Math.abs(lagGoal) > Math.abs(u.inertia) ? 18 : 6));
      u.stuff.position.z = u.inertia;
      b.position.z = z;
      if (b !== located) u.body.material.emissive.setHex(b === hovered ? 0x1b2a3f : 0x000000);
    }
    if (located) {
      const pulse = still ? 0.35 : 0.22 + 0.22 * (0.5 + 0.5 * Math.sin(t * 4.5));
      located.userData.body.material.emissive.setRGB(pulse * 0.9, pulse * 0.5, pulse * 0.08);
      located.getWorldPosition(tmp);
      callout.position.copy(tmp).addScaledVector(rackNormal(located.parent), located.userData.d * 0.4);
      callout.position.y += located.userData.h / 2 + 0.05;
    }
    if (lifted && !still) {
      lifted.spin += dt * 0.9;
      lifted.mesh.rotation.y = lifted.spin;
      lifted.mesh.position.y += Math.sin(t * 2.4) * 0.00006;
    }
    // Unit tags fade with distance so they never clutter a close-up.
    for (const r of racks) {
      const dist = camera.position.distanceTo(r.group.position);
      r.tagEl.style.opacity = String(THREE.MathUtils.clamp((dist - 0.5) / 0.8, 0, 1));
    }
    updateWalls(dt);
    controls.update();
    renderer.render(scene, camera);
    css.render(scene, camera);

    // Adaptive quality: if this machine can't hold ~30 fps, render at 1× and drop soft shadows.
    if (introDone && !perf.checked) {
      perf.frames += 1; perf.time += dt;
      if (perf.frames >= 90) {
        perf.checked = true;
        if (perf.time / perf.frames > 1 / 30 && pixelRatio > 1) {
          pixelRatio = 1; renderer.setPixelRatio(1); resize();
        }
        if (perf.time / perf.frames > 1 / 24) { renderer.shadowMap.type = THREE.PCFShadowMap; ceiling.shadow.mapSize.set(1024, 1024); ceiling.shadow.map?.dispose(); ceiling.shadow.map = null; }
      }
    }
  };
  loop();

  /** Lights flicker on (fluorescent tubes) while the camera walks in from the door. */
  function playIntro(target, cam) {
    if (reducedMotion()) { introDone = true; controls.target.copy(target); camera.position.copy(cam); return; }
    introDone = false;
    const door = new THREE.Vector3(room ? room.cx + 0.2 : 0, 1.6, room ? room.frontZ - 0.25 : 4);
    controls.target.copy(target);
    camera.position.copy(door);
    renderer.toneMappingExposure = 0.05;
    lights.forEach(({ l }) => { l.intensity = 0.05; });
    const flicker = (k) => {
      // dark → two quick flickers → full, like tubes starting up
      let v;
      if (k < 0.12) v = 0.06;
      else if (k < 0.18) v = 0.7;
      else if (k < 0.24) v = 0.15;
      else if (k < 0.3) v = 0.85;
      else if (k < 0.36) v = 0.35;
      else v = 0.35 + (k - 0.36) / 0.64 * 0.65;
      renderer.toneMappingExposure = v;
      lights.forEach(({ l, on }) => { l.intensity = on * Math.max(0.05, v); });
    };
    tween({ key: 'intro', duration: 1.5, easing: (k) => k, update: flicker, done: () => { introDone = true; } });
    setTimeout(() => { if (!disposed) flyTo(target, cam, 2.2); }, 550);
  }

  // ---- public API ---------------------------------------------------------------------
  let firstLayout = true;
  const api = {
    setLayout(layout, { keepCamera = false } = {}) {
      const prevTarget = controls.target.clone();
      const prevCam = camera.position.clone();
      clear();
      const list = layout?.racks || [];
      const places = placeAll(list);
      racks = list.map((r, i) => buildRack(r, places[i], i));
      maxValue = Math.max(1, ...bins.map((b) => b.userData.value));
      paintAll(false);
      world.updateMatrixWorld(true);
      const bbox = new THREE.Box3().setFromObject(world);
      if (bbox.isEmpty()) bbox.set(new THREE.Vector3(-0.5, 0, -0.2), new THREE.Vector3(0.5, 1, 0.2));
      buildRoom(bbox);

      if (keepCamera && !firstLayout) {
        controls.target.copy(prevTarget); camera.position.copy(prevCam);
      } else {
        const { target, cam } = overview();
        playIntro(target, cam);
      }
      firstLayout = false;
      perf = { frames: 0, time: 0, checked: false };
    },

    locate(componentId) {
      const hit = byComponent.get(componentId) ?? byComponent.get(Number(componentId));
      if (!hit) return false;
      skipIntro();
      if (hit.bin) { openBin(hit.bin, { fly: true, componentId }); return true; }
      api.focusRack(hit.rackCode);
      return true;
    },

    openSlot(rackCode, shelf, bin) {
      const b = bins.find((x) => x.userData.rackCode === rackCode && x.userData.slot.shelf === shelf && x.userData.slot.bin === bin);
      if (!b) return false;
      skipIntro();
      openBin(b, { fly: true });
      return true;
    },

    focusRack(code) {
      const r = racks.find((x) => String(x.data.code).toLowerCase() === String(code).toLowerCase());
      if (!r) return false;
      skipIntro();
      focusRackObj(r);
      return true;
    },

    setFilter(fn) { filterFn = fn || null; paintAll(); },

    setViewMode(mode) {
      if (!VIEW_MODES.includes(mode) || mode === viewMode) return;
      viewMode = mode;
      paintAll();
    },

    setCamera(kind) { const { target, cam } = overview(kind); flyTo(target, cam, 1.1); },
    setAutoRotate(on) { controls.autoRotate = !!on; },
    isAutoRotating: () => controls.autoRotate,

    zoom(factor) {
      const dir = camera.position.clone().sub(controls.target);
      const len = THREE.MathUtils.clamp(dir.length() * factor, controls.minDistance, controls.maxDistance);
      flyTo(controls.target.clone(), controls.target.clone().add(dir.setLength(len)), 0.4);
    },

    screenshot() { renderer.render(scene, camera); return renderer.domElement.toDataURL('image/png'); },

    resetView() { closeAll(); const { target, cam } = overview(); flyTo(target, cam, 1.2); },

    closeAll,

    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      ro?.disconnect();
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerleave', onLeave);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('dblclick', onDbl);
      renderer.domElement.removeEventListener('wheel', skipIntro);
      clear();
      if (room) disposeGroup(room.group);
      calloutEl.remove();
      blankLabelTex.dispose(); steelMat.dispose(); shadowMat.dispose(); shadowTex.dispose();
      envTex.dispose(); pmrem.dispose();
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      css.domElement.remove();
    },
  };
  return api;
}

/** Light vs dark text on a frame colour — used by the 2D views. */
export const frameTextColor = (css) => (isLight(hexNum(css, 0x1f2023)) ? '#1e2329' : '#ffffff');
