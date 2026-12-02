/**
 * Low-poly but recognisable 3D models of electronic parts — what you actually see through
 * the plastic of a drawer: resistors with colour bands, electrolytic caps, LEDs, DIP ICs,
 * TO-92 transistors, cut tape of SMD parts, ESP32 modules, relays, JST housings, jumpers…
 *
 * Every model is ONE merged BufferGeometry with vertex colours, so a whole part is a
 * single draw call sharing one material. Models are built once per kind and cached.
 * Units below are millimetres; the result is scaled to metres × SCALE (slightly larger
 * than life so parts read well from a normal viewing distance).
 */
import * as THREE from 'three';

const SCALE = 0.0016;
const SILVER = 0xb9bdc3;
const GOLD = 0xd4a84a;
const BLACK = 0x1c1c1f;
const PCB_GREEN = 0x1f6b3a;
const PCB_BLUE = 0x1f4f9c;

// ---- tiny geometry DSL ----------------------------------------------------------------
const AX = {
  x: new THREE.Euler(0, 0, Math.PI / 2),
  y: new THREE.Euler(0, 0, 0),
  z: new THREE.Euler(Math.PI / 2, 0, 0),
};
const box = (w, h, d, c, x = 0, y = 0, z = 0) => ({ g: new THREE.BoxGeometry(w, h, d), c, p: [x, y, z] });
const cyl = (r, len, c, x = 0, y = 0, z = 0, axis = 'x', seg = 14, r2 = r, theta = Math.PI * 2) =>
  ({ g: new THREE.CylinderGeometry(r2, r, len, seg, 1, false, 0, theta), c, p: [x, y, z], e: AX[axis] });
const sph = (r, c, x = 0, y = 0, z = 0) => ({ g: new THREE.SphereGeometry(r, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), c, p: [x, y, z] });
const tor = (r, tube, c, x = 0, y = 0, z = 0) => ({ g: new THREE.TorusGeometry(r, tube, 8, 20), c, p: [x, y, z], e: new THREE.Euler(Math.PI / 2, 0, 0) });

/** Merge parts into one vertex-coloured geometry, resting on y = 0, centred in x/z. */
function merge(parts) {
  const geos = parts.map(({ g, c, p, e }) => {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(e || AX.y), new THREE.Vector3(1, 1, 1));
    n.applyMatrix4(m);
    const col = new THREE.Color(c);
    const cnt = n.attributes.position.count;
    const arr = new Float32Array(cnt * 3);
    for (let i = 0; i < cnt; i += 1) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
    n.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return n;
  });
  const count = geos.reduce((s, g) => s + g.attributes.position.count, 0);
  const pos = new Float32Array(count * 3); const nor = new Float32Array(count * 3); const col = new Float32Array(count * 3);
  let o = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.scale(SCALE, SCALE, SCALE);
  out.computeBoundingBox();
  const b = out.boundingBox;
  out.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

const leads = (len, x0, x1, y = 0.4) => [cyl(0.3, len, SILVER, x0 - len / 2, y, 0), cyl(0.3, len, SILVER, x1 + len / 2, y, 0)];
const legsDown = (n, pitch, len, c = SILVER, z = 0) =>
  Array.from({ length: n }, (_, i) => cyl(0.25, len, c, (i - (n - 1) / 2) * pitch, len / 2, z, 'y', 6));

// ---- models -------------------------------------------------------------------------
const BAND = [0x000000, 0x7a4a1d, 0xc0392b, 0xe67e22, 0xf1c40f, 0x27ae60, 0x2e5fa8, 0x8e44ad, 0x888888, 0xffffff];

const MODELS = {
  resistor: (seed) => [
    cyl(1.25, 6.2, 0xdcc196, 0, 1.3, 0),
    ...[-2, -1, 0, 2.1].map((x, i) => cyl(1.3, 0.55, i === 3 ? GOLD : BAND[(seed >> (i * 3)) % 10], x, 1.3, 0)),
    ...leads(9, -3.1, 3.1, 1.3),
  ],
  electrolytic: (big, sleeve) => {
    const r = big ? 5 : 3.2; const len = big ? 13 : 8;
    return [
      cyl(r, len, sleeve, 0, r, 0),
      box(len * 0.92, 0.3, r * 0.7, 0xd9dde2, 0, r * 1.98, 0), // polarity stripe
      cyl(r * 0.92, 0.4, SILVER, len / 2 + 0.2, r, 0),
      cyl(0.3, 12, SILVER, -len / 2 - 6, r - 1.2, 0), cyl(0.3, 9, SILVER, -len / 2 - 4.5, r + 1.2, 0),
    ];
  },
  ceramic: (c) => [cyl(2.6, 1.4, c, 0, 2.6, 0, 'z'), cyl(0.25, 9, SILVER, -1, -2.4 + 2.6, 0, 'y', 6), cyl(0.25, 9, SILVER, 1, -2.4 + 2.6, 0, 'y', 6)],
  film: () => [box(7, 6, 3.5, 0xe8b631, 0, 3, 0), ...legsDown(2, 5, 0.01)],
  tantalum: () => [box(4.5, 3.8, 2.6, 0xd9a225, 0, 1.9, 0), box(0.8, 3.9, 2.7, 0x6b4a10, -1.6, 1.9, 0), ...leads(6, -2.25, 2.25, 0.5)],
  led: (c) => [
    cyl(2.5, 5, c, 0, 2.6, 0), { ...sph(2.5, c, 2.5, 2.6, 0), e: new THREE.Euler(0, 0, -Math.PI / 2) }, cyl(2.9, 0.9, c, -2.6, 2.6, 0),
    cyl(0.25, 18, SILVER, -12, 1.9, 0), cyl(0.25, 15, SILVER, -10.5, 3.3, 0),
  ],
  diode: (body, band) => [cyl(1.4, 4.2, body, 0, 1.4, 0), cyl(1.45, 0.7, band, 1.5, 1.4, 0), ...leads(10, -2.1, 2.1, 1.4)],
  to92: () => [cyl(2.4, 4.5, BLACK, 0, 2.4, 0, 'z', 14, 2.4, Math.PI), box(4.8, 0.2, 4.5, 0x2a2a2d, 0, 2.4, 0), ...[-1.27, 0, 1.27].map((x) => cyl(0.22, 13, SILVER, x, 2.4, 8.7, 'z', 6))],
  to220: () => [box(10, 4.5, 9, BLACK, 0, 2.25, 0), box(10, 1.3, 6, SILVER, 0, 0.65, -7.4), cyl(1.7, 1.4, 0x8a8f96, 0, 0.8, -7.5, 'y'), ...[-2.54, 0, 2.54].map((x) => cyl(0.4, 13, SILVER, x, 1.6, 11, 'z', 6))],
  tape: (chip, n = 7) => [
    box(8, 0.35, 4 * n + 4, 0xe9e4d6, 0, 0.18, 0),
    ...Array.from({ length: n }, (_, i) => box(chip, 1.1, chip * 0.6 + 0.8, BLACK, 0.6, 0.8, (i - (n - 1) / 2) * 4)),
    ...Array.from({ length: n }, (_, i) => cyl(0.45, 0.4, 0xbfb9a8, -3, 0.38, (i - (n - 1) / 2) * 4, 'y', 8)),
  ],
  dip: (pins = 8) => {
    const len = (pins / 2) * 2.54 + 1;
    const out = [box(6.4, 3.3, len, BLACK, 0, 2.2, 0), cyl(0.6, 0.2, 0x333336, 1.8, 3.9, -len / 2 + 1.4, 'y')];
    for (let i = 0; i < pins / 2; i += 1) {
      const z = (i - (pins / 2 - 1) / 2) * 2.54;
      out.push(box(0.5, 3.6, 0.45, SILVER, -3.5, 1.4, z), box(0.5, 3.6, 0.45, SILVER, 3.5, 1.4, z));
    }
    return out;
  },
  lqfp: () => [box(10, 1.4, 10, BLACK, 0, 0.7, 0), box(12, 0.25, 9, SILVER, 0, 0.3, 0), box(9, 0.25, 12, SILVER, 0, 0.3, 0), cyl(0.7, 0.1, 0x333336, -3.4, 1.45, -3.4, 'y')],
  module: (pcb, can, w = 25, d = 18) => [
    box(w, 1.6, d, pcb, 0, 0.8, 0),
    can ? box(w * 0.7, 3, d * 0.75, SILVER, -w * 0.08, 3.1, 0) : box(w * 0.3, 1.8, d * 0.3, BLACK, -w * 0.15, 2.5, 0),
    box(w * 0.18, 1.2, d * 0.22, BLACK, w * 0.3, 2.2, d * 0.22),
    box(w * 0.9, 2.5, 2.5, BLACK, 0, -1.25 + 0.01, d / 2 - 1.5),
    ...Array.from({ length: 6 }, (_, i) => box(0.6, 6, 0.6, GOLD, (i - 2.5) * (w * 0.14), -1, d / 2 - 1.5)),
  ],
  oled: () => [box(27, 1.6, 27, PCB_BLUE, 0, 0.8, 0), box(26, 1.5, 15, 0x0b0d10, 0, 2.4, 1.5), box(10, 2.4, 2.4, BLACK, 0, 2.8, -11.5)],
  lm2596: () => [box(43, 1.6, 21, PCB_BLUE, 0, 0.8, 0), cyl(5, 5, 0x2b2b2e, -8, 4.1, 0, 'y'), cyl(3.5, 8, 0x1f3b8c, 10, 5.6, -3, 'y'), box(9, 7, 4.5, 0x2c62c8, 12, 5, 6), box(10, 4.5, 9, BLACK, 0, 3, -5)],
  rfid: () => [box(60, 1.6, 40, PCB_BLUE, 0, 0.8, 0), box(5, 1.2, 5, BLACK, 10, 2.2, 5), tor(18, 0.6, GOLD, -5, 1.7, 0), box(20, 2.5, 2.5, BLACK, 0, 2.9, 17)],
  relay: () => [box(19, 15.5, 15.5, 0x2c62c8, 0, 7.75, 0), box(12, 0.3, 6, 0xf0f0f0, 0, 15.6, 0), ...legsDown(5, 3.5, 0.01)],
  tactile: () => [box(6, 3.4, 6, BLACK, 0, 1.7, 0), cyl(1.75, 1.6, 0x45474d, 0, 4.2, 0, 'y'), ...[[-3.2, -2.25], [3.2, -2.25], [-3.2, 2.25], [3.2, 2.25]].map(([x, z]) => box(0.9, 0.3, 0.6, SILVER, x, 0.6, z))],
  slide: () => [box(8.6, 3.6, 3.6, BLACK, 0, 1.8, 0), box(1.5, 2.5, 1.5, 0x3a3a3d, 0.8, 4.4, 0), box(8.6, 0.3, 3.8, SILVER, 0, 3.75, 0)],
  limit: () => [box(20, 6.4, 10, BLACK, 0, 3.2, 0), box(24, 0.35, 4, SILVER, -2, 7, 0), cyl(1.3, 3, SILVER, 9.5, 7.6, 0, 'z')],
  reed: () => [cyl(1.1, 14, 0xc9dbe6, 0, 1.1, 0), cyl(0.3, 12, SILVER, 0, 1.1, 0), ...leads(8, -7, 7, 1.1)],
  jst: (pins = 4) => [box(2.5 * pins + 2.5, 5.8, 6, 0xf2efe6, 0, 2.9, 0), ...Array.from({ length: pins }, (_, i) => box(0.6, 3, 0.6, GOLD, (i - (pins - 1) / 2) * 2.5, 6.5, 0))],
  header: (pins = 10, ra = false) => [
    box(2.54 * pins, 2.5, 2.5, BLACK, 0, 1.25, 0),
    ...Array.from({ length: pins }, (_, i) => (ra
      ? box(0.64, 0.64, 9, GOLD, (i - (pins - 1) / 2) * 2.54, 1.25, 1.5)
      : box(0.64, 9, 0.64, GOLD, (i - (pins - 1) / 2) * 2.54, 1.25, 0))),
  ],
  rj45: () => [box(16, 13.5, 21, SILVER, 0, 6.75, 0), box(11.5, 8, 0.5, 0x2b2b2e, 0, 6, 10.6), box(2.5, 1.2, 0.3, 0x3fbf5b, -5, 12, 10.6), box(2.5, 1.2, 0.3, 0xe6a127, 5, 12, 10.6)],
  sdsocket: () => [box(14, 1.9, 15, SILVER, 0, 0.95, 0), box(11, 0.3, 2, GOLD, 0, 0.15, -7.8)],
  jumpers: () => {
    const cols = [0xd2452f, 0x2b4f8c, 0xe3b23c, 0x3a8f5c, 0x7a5c99, BLACK, 0xf0f0f0];
    const out = [];
    cols.forEach((c, i) => {
      const z = (i - 3) * 1.9;
      out.push(cyl(0.8, 70, c, 0, 0.8 + (i % 2) * 1.4, z), box(14, 2.5, 2.5, BLACK, -40, 1.25 + (i % 2) * 1.4, z), box(14, 2.5, 2.5, BLACK, 40, 1.25 + (i % 2) * 1.4, z));
    });
    return out;
  },
  buzzer: () => [cyl(6, 9, BLACK, 0, 4.5, 0, 'y', 20), cyl(1.2, 0.3, 0x333336, 0, 9.1, 0, 'y'), box(5, 0.2, 3, 0xf0f0f0, 0, 9.1, 3)],
  battery: () => [box(25, 6, 22, BLACK, 0, 3, 0), cyl(10, 3.2, SILVER, 0, 6.3, 0, 'y', 24)],
  cell18650: () => [cyl(9, 65, 0x2f7bbf, 0, 9, 0), cyl(5, 1.2, SILVER, 33, 9, 0)],
  adapter: () => [box(45, 30, 60, 0x18181b, 0, 15, 0), box(10, 3, 18, SILVER, 0, 31, 0), cyl(1.8, 40, BLACK, 0, 6, -50, 'z', 8)],
  hlk: () => [box(34, 15, 20, 0x111114, 0, 7.5, 0), box(14, 0.2, 8, 0xd0d0d0, 0, 15.1, 0)],
  inductorToroid: () => [tor(6, 2.4, 0xb87333, 0, 2.4, 0), tor(6, 2.6, 0xd28a3c, 0, 2.4, 0)],
  inductorDrum: () => [cyl(4, 5, BLACK, 0, 2.5, 0, 'y', 16), cyl(3.2, 5.05, 0xb87333, 0, 2.5, 0, 'y', 16)],
  fuse: () => [cyl(2.6, 15, 0xcfe0ea, 0, 2.6, 0), cyl(2.7, 3, SILVER, -8, 2.6, 0), cyl(2.7, 3, SILVER, 8, 2.6, 0), cyl(0.2, 15, 0x666666, 0, 2.6, 0)],
  fuseHolder: () => [cyl(6, 30, BLACK, 0, 6, 0, 'x', 16), cyl(7, 6, 0x2b2b2e, 15, 6, 0, 'x', 6)],
  varistor: (c) => [cyl(4.5, 2.2, c, 0, 4.5, 0, 'z', 18), cyl(0.3, 10, SILVER, -2.5, -0.5, 0, 'y', 6), cyl(0.3, 10, SILVER, 2.5, -0.5, 0, 'y', 6)],
  sensor: () => [box(15, 1.6, 11, 0x6b3fa0, 0, 0.8, 0), box(3, 1, 3, 0xf0f0f0, -2, 2.1, 0), box(10, 2.5, 2.5, BLACK, 0, -1.25, 4)],
  pcb: () => [box(60, 1.6, 40, PCB_GREEN, 0, 0.8, 0), box(10, 1.4, 10, BLACK, -12, 2.3, -5), box(6, 1.4, 4, BLACK, 10, 2.3, 8), box(5, 6, 5, 0x1f3b8c, 18, 4.6, -10), box(16, 6, 6, 0xf2efe6, -18, 4.6, 14)],
  arduino: () => [box(68.6, 1.6, 53.4, 0x0f7c8c, 0, 0.8, 0), box(16, 11, 12, SILVER, -30, 7, 15), box(13, 11, 9, BLACK, -30, 7, -18), box(38, 3, 7, BLACK, 4, 3.1, -26 + 5), box(50, 3, 7, BLACK, 4, 3.1, 22), box(35, 3.5, 9, BLACK, 10, 3.3, 0)],
  rpi: () => [box(85, 1.6, 56, PCB_GREEN, 0, 0.8, 0), box(21, 16, 17, SILVER, 32, 8.6, -14), box(21, 16, 17, SILVER, 32, 8.6, 10), box(16, 13.5, 21, SILVER, 34, 7.4, 21 - 30), box(14, 1.2, 14, SILVER, -10, 2.2, 0), box(50, 3, 5, BLACK, -6, 3.1, -24)],
  bluepill: () => [box(53, 1.6, 23, PCB_BLUE, 0, 0.8, 0), box(7, 1.4, 7, BLACK, 0, 2.3, 0), box(8, 3, 6, SILVER, -24, 3.1, 0), box(48, 2.5, 2.5, BLACK, 0, -1.25, 10), box(48, 2.5, 2.5, BLACK, 0, -1.25, -10)],
  devkit: () => [box(52, 1.6, 28, 0x18181b, 0, 0.8, 0), box(25, 3, 18, SILVER, -8, 3.1, 0), box(8, 3, 7, SILVER, 24, 3.1, 0), box(48, 2.5, 2.5, BLACK, 0, -1.25, 12.5), box(48, 2.5, 2.5, BLACK, 0, -1.25, -12.5)],
  breadboard: () => [box(165, 8.5, 55, 0xf4f2ec, 0, 4.25, 0), box(165, 0.3, 3, 0xc0392b, 0, 8.6, 22), box(165, 0.3, 3, 0x2e5fa8, 0, 8.6, -22)],
  spool: () => [cyl(16, 4, 0x2b2b2e, 0, 16, -9, 'z', 22), cyl(16, 4, 0x2b2b2e, 0, 16, 9, 'z', 22), cyl(12, 14, 0xb9bdc3, 0, 16, 0, 'z', 22)],
  analyzer: () => [box(55, 12, 30, 0x18181b, 0, 6, 0), box(10, 4, 8, SILVER, -28, 6, 0), ...[0xd2452f, 0xe3b23c, 0x3a8f5c, 0x2b4f8c].map((c, i) => cyl(0.6, 40, c, 45, 2 + i * 0.8, (i - 1.5) * 3))],
  bag: () => [box(50, 2.2, 70, 0xd9dee4, 0, 1.1, 0), box(50, 0.6, 2.5, 0xc0392b, 0, 2.4, -31)],
};

// ---- choosing a model for a component ---------------------------------------------
const LED_COL = { red: 0xe53935, green: 0x43a047, blue: 0x1e63d6, orange: 0xf57c00, yellow: 0xfdd835, white: 0xf5f5f5 };

/** Kind key for a component — decides which model is drawn in its drawer. */
export function partKind(c) {
  const s = `${c.componentName || ''} ${c.type || ''} ${c.value || ''}`.toLowerCase();
  const cat = (c.category || '').toLowerCase();
  const has = (re) => re.test(s);
  if (has(/sot-?23|sot-?223|sot-?563|soic|0603|0805|to-?252|smd/)) return has(/sot-?223|to-?252/) ? 'tape:3.5' : 'tape:2';
  if (has(/lqfp|qfp|w5500/)) return 'lqfp';
  if (cat.includes('led') || has(/\bled\b/)) return `led:${Object.keys(LED_COL).find((k) => s.includes(k)) || 'red'}`;
  if (has(/resistor|ohm/)) return 'resistor';
  if (has(/electrolytic|\d+\s*uf\s*\d+\s*v|1000uf|470uf/)) return has(/1000|bulk/) ? 'elec:big' : 'elec:small';
  if (has(/tantalum/)) return 'tantalum';
  if (has(/film|box/) && cat.includes('capac')) return 'film';
  if (cat.includes('capac')) return 'ceramic';
  if (has(/zener/)) return 'diode:zener';
  if (cat.includes('diode') || has(/1n\d{4}|schottky/)) return 'diode:std';
  if (has(/regulator|lm2950|7805|to-?220/)) return has(/lm2950|to-?92/) ? 'to92' : 'to220';
  if (cat.includes('transistor') || has(/bc\d{3}|2n\d{4}|mosfet|bjt/)) return 'to92';
  if (has(/tl431|lm358n|dip|op-?amp|lm358\b|eeprom|rtc|pcf/)) return 'dip:8';
  if (has(/rs485|sn75176|thvd/)) return 'dip:8';
  if (has(/oled|display/)) return 'oled';
  if (has(/lm2596|buck|dc-dc|boost/)) return 'lm2596';
  if (has(/rfid|rc522|rf card/)) return 'rfid';
  if (has(/raspberry|rpi/)) return 'rpi';
  if (has(/arduino|uno/)) return 'arduino';
  if (has(/blue ?pill|stm32/)) return 'bluepill';
  if (has(/devkit/)) return 'devkit';
  if (has(/esp32|wroom|n16r8|\bn8\b/)) return 'module:can';
  if (has(/usb.*proc|atmega|cp2102|usb-?ttl|mp3|dfplayer/)) return 'module:plain';
  if (has(/hlk|power supply/)) return 'hlk';
  if (has(/adapter/)) return 'adapter';
  if (has(/relay/)) return 'relay';
  if (has(/tactile/)) return 'tactile';
  if (has(/slid/)) return 'slide';
  if (has(/limit/)) return 'limit';
  if (has(/reed/)) return 'reed';
  if (has(/rj45|ethernet/)) return 'rj45';
  if (has(/sd card|microsd|socket/)) return 'sdsocket';
  if (has(/jst/)) return `jst:${(s.match(/(\d+)\s*p(in)?/) || [])[1] || 4}`;
  if (has(/right angle/)) return 'header:ra';
  if (has(/header|burg|male conn|connector/)) return 'header:st';
  if (has(/jumper|wire/) && !has(/solder/)) return 'jumpers';
  if (has(/buzzer/)) return 'buzzer';
  if (has(/18650|li-?ion/)) return 'cell18650';
  if (has(/battery|cell|cr2032/)) return 'battery';
  if (has(/toroid|33uh|inductor 3|power inductor/)) return 'inductorToroid';
  if (cat.includes('induct')) return 'inductorDrum';
  if (has(/fuse holder/)) return 'fuseHolder';
  if (has(/fuse/)) return 'fuse';
  if (has(/varistor|mov/)) return has(/mov|07d/) ? 'varistor:blue' : 'varistor:orange';
  if (cat.includes('sensor') || has(/aht|sensor/)) return 'sensor';
  if (has(/pcb|board/)) return 'pcb';
  if (has(/breadboard/)) return 'breadboard';
  if (has(/solder/)) return 'spool';
  if (has(/analy[sz]er/)) return 'analyzer';
  if (cat.includes('module') || cat.includes('microcontroller') || cat.includes('dev board')) return 'module:plain';
  return 'bag';
}

const cache = new Map();

/** Cached geometry for a kind key (from partKind). */
export function partGeometry(kind, seed = 0) {
  const key = kind === 'resistor' ? `resistor:${seed % 6}` : kind;
  if (cache.has(key)) return cache.get(key);
  const [k, arg] = kind.split(':');
  let parts;
  switch (k) {
    case 'resistor': parts = MODELS.resistor(seed * 2654435761); break;
    case 'elec': parts = MODELS.electrolytic(arg === 'big', arg === 'big' ? 0x1d1d1f : 0x1f3b8c); break;
    case 'ceramic': parts = MODELS.ceramic(0xc77a2a); break;
    case 'led': parts = MODELS.led(LED_COL[arg] || LED_COL.red); break;
    case 'diode': parts = arg === 'zener' ? MODELS.diode(0xd2692f, BLACK) : MODELS.diode(BLACK, 0xcfcfcf); break;
    case 'tape': parts = MODELS.tape(Number(arg)); break;
    case 'dip': parts = MODELS.dip(Number(arg)); break;
    case 'module': parts = arg === 'can' ? MODELS.module(0x18181b, true, 25, 18) : MODELS.module(PCB_BLUE, false, 30, 20); break;
    case 'jst': parts = MODELS.jst(Math.min(8, Number(arg) || 4)); break;
    case 'header': parts = MODELS.header(10, arg === 'ra'); break;
    case 'varistor': parts = MODELS.varistor(arg === 'blue' ? 0x2b5fb0 : 0xd2692f); break;
    default: parts = (MODELS[k] || MODELS.bag)();
  }
  const g = merge(parts);
  cache.set(key, g);
  return g;
}

/** Shared material for every part: vertex colours, slightly glossy. */
export const partMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.15 });

/** How many pieces to show for a quantity — 0 shows an empty drawer. */
export const pieceCount = (qty, kind) => {
  if (!qty || qty <= 0) return 0;
  const big = /^(module|oled|lm2596|rfid|relay|rpi|arduino|bluepill|devkit|adapter|hlk|breadboard|spool|analyzer|pcb|battery|cell18650|limit|jumpers|bag|fuseHolder|rj45)/.test(kind);
  const n = Math.round(Math.log2(qty + 1) * (big ? 0.7 : 1.9));
  return Math.max(1, Math.min(n, big ? 4 : 16));
};

export function disposePartGeometries() {
  for (const g of cache.values()) g.dispose();
  cache.clear();
}
