// Central design tokens for SensoVibe (UI v2): cool slate neutrals, white cards with
// real depth, a deep-navy sidebar, royal-blue actions and clear semantic colours.

// Raw palettes. Components use `colors` / `tints` below, which are CSS variables
// that switch with the light / dark mode (see ColorModeProvider).
export const lightColors = {
  // Surfaces — cool, crisp canvas; white cards that lift off it
  canvas: '#F3F5F9',
  paper: '#FFFFFF',
  sidebar: '#0F1B33',
  sidebarHover: 'rgba(255,255,255,0.06)',
  sidebarActive: 'rgba(99,140,255,0.16)',
  border: '#E3E7EE',
  borderStrong: '#CFD6E1',
  hover: '#F1F4F9',
  tableHead: '#F8FAFC',
  rowHover: '#F6F8FC',
  glass: 'rgba(255,255,255,0.85)',
  overlay: 'rgba(255,255,255,0.82)',

  // Brand — royal blue for actions, deep navy for chrome
  primary: '#2454C5',
  primaryHover: '#1C45A8',
  primaryDark: '#163784',
  primarySoft: '#EAF0FD',

  accent: '#F08A1C',
  accentSoft: '#FEF1E2',

  // Semantic — clear and confident, not neon
  success: '#0F9469',
  successSoft: '#E6F6EF',
  warning: '#D27C0A',
  warningSoft: '#FDF2E1',
  danger: '#D93B3B',
  dangerSoft: '#FDECEC',
  info: '#2454C5',
  infoSoft: '#EAF0FD',

  // Text — slate ink
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#94A3B8',
  textInverse: '#FFFFFF',
};

export const darkColors = {
  canvas: '#0B1120',
  paper: '#121A2B',
  sidebar: '#0A1224',
  sidebarHover: 'rgba(255,255,255,0.06)',
  sidebarActive: 'rgba(99,140,255,0.18)',
  border: '#1F2A40',
  borderStrong: '#2E3B55',
  hover: '#182236',
  tableHead: '#141D30',
  rowHover: '#162033',
  glass: 'rgba(255,255,255,0.04)',
  overlay: 'rgba(14,21,36,0.85)',

  primary: '#5B8CFF',
  primaryHover: '#7AA2FF',
  primaryDark: '#3E6FE6',
  primarySoft: '#17264A',

  accent: '#F5A54A',
  accentSoft: '#36281A',

  success: '#34C98F',
  successSoft: '#10302A',
  warning: '#F0B04F',
  warningSoft: '#342816',
  danger: '#F27C74',
  dangerSoft: '#3A1E1F',
  info: '#5B8CFF',
  infoSoft: '#17264A',

  textPrimary: '#E8EDF6',
  textSecondary: '#A6B1C6',
  textMuted: '#6C7890',
  textInverse: '#0B1120',
};

const lightTints = {
  blue: { bg: '#F4F7FC', border: '#E4ECF6', fg: '#2C5C9E', chip: '#E7EFFA' },
  green: { bg: '#F2F8F4', border: '#E0EDE4', fg: '#3C8C6A', chip: '#E3F1E8' },
  orange: { bg: '#FCF7EF', border: '#F3E9D8', fg: '#B47B2E', chip: '#F6EAD6' },
  purple: { bg: '#F6F3FB', border: '#EAE4F4', fg: '#6B5CA5', chip: '#ECE6F6' },
  red: { bg: '#FCF2F0', border: '#F4E1DD', fg: '#BC4F47', chip: '#F7E2DE' },
};
const darkTints = {
  blue: { bg: '#152036', border: '#22345A', fg: '#82A9EC', chip: '#1D2C4A' },
  green: { bg: '#12261F', border: '#1F3D31', fg: '#5CCB9A', chip: '#183326' },
  orange: { bg: '#2A2114', border: '#45351C', fg: '#E8AE5C', chip: '#382B17' },
  purple: { bg: '#1F1B33', border: '#332C52', fg: '#AB9DEC', chip: '#2A2445' },
  red: { bg: '#2B1818', border: '#4A2626', fg: '#F08A80', chip: '#3A1F1F' },
};

const cssVar = (name) => `var(--sv-${name})`;

/** Colour tokens as CSS variables — they follow the active mode automatically. */
export const colors = Object.fromEntries(Object.keys(lightColors).map((k) => [k, cssVar(k)]));

/** Soft pastel tints for KPI cards, also mode-aware. */
export const tints = Object.fromEntries(Object.entries(lightTints).map(([tone, t]) => [
  tone, Object.fromEntries(Object.keys(t).map((k) => [k, cssVar(`tint-${tone}-${k}`)])),
]));

/** The CSS custom properties for a mode, for the global stylesheet. */
export const cssVariables = (mode) => {
  const c = mode === 'dark' ? darkColors : lightColors;
  const t = mode === 'dark' ? darkTints : lightTints;
  const vars = {};
  Object.entries(c).forEach(([k, v]) => { vars[`--sv-${k}`] = v; });
  Object.entries(t).forEach(([tone, o]) => Object.entries(o).forEach(([k, v]) => { vars[`--sv-tint-${tone}-${k}`] = v; }));
  return vars;
};

/** Mix a colour (hex or CSS variable) with transparency — works for both modes. */
export const fade = (color, amount) => `color-mix(in srgb, ${color} ${Math.round(amount * 100)}%, transparent)`;

export const radii = {
  card: 14,
  button: 9,
  input: 9,
  table: 14,
  modal: 16,
  pill: 999,
};

// Very subtle, soft shadows — barely-there at rest, gentle lift on hover.
export const shadows = {
  xs: '0 1px 2px rgba(15,23,42,0.05)',
  sm: '0 1px 3px rgba(15,23,42,0.06), 0 1px 2px rgba(15,23,42,0.04)',
  card: '0 1px 2px rgba(15,23,42,0.04), 0 2px 8px -2px rgba(15,23,42,0.05)',
  cardHover: '0 12px 28px -8px rgba(15,23,42,0.14), 0 2px 6px rgba(15,23,42,0.04)',
  lg: '0 24px 56px -12px rgba(15,23,42,0.22)',
  navbar: '0 1px 0 rgba(16,24,40,0.04)',
};

// Chrome dimensions follow enterprise dashboard norms (Linear/Notion ≈240px rail,
// Fiori/MS Admin ≈48–56px top bar) rather than the previous oversized values.
export const layout = {
  sidebarWidth: 256,
  sidebarCollapsedWidth: 64,
  navbarHeight: 60,
  gap: 20,
};

// Status badges — calm, desaturated tones on soft neutral backgrounds.
//
// Component availability is deliberately binary: green "Available" or red
// "Not Available". Running low is a separate signal (the amber warning beside the
// quantity, the low-stock chip and the dashboard alerts) rather than a third state,
// so the status column answers one question only — can this be used right now.
export const statusPalette = {
  available: { label: 'Available', fg: colors.success, bg: colors.successSoft },
  not_available: { label: 'Not Available', fg: colors.danger, bg: colors.dangerSoft },
  in_stock: { label: 'Available', fg: colors.success, bg: colors.successSoft },
  low_stock: { label: 'Low Stock', fg: colors.warning, bg: colors.warningSoft },
  out_of_stock: { label: 'Not Available', fg: colors.danger, bg: colors.dangerSoft },
  pending: { label: 'Pending', fg: colors.warning, bg: colors.warningSoft },
  in_progress: { label: 'In Progress', fg: colors.info, bg: colors.infoSoft },
  maintenance: { label: 'Maintenance', fg: colors.warning, bg: colors.warningSoft },
  active: { label: 'Active', fg: colors.info, bg: colors.infoSoft },
  completed: { label: 'Completed', fg: colors.success, bg: colors.successSoft },
  cancelled: { label: 'Cancelled', fg: colors.textSecondary, bg: colors.hover },
  stock_in: { label: 'Stock In', fg: colors.success, bg: colors.successSoft },
  stock_out: { label: 'Stock Out', fg: colors.warning, bg: colors.warningSoft },
  // Fault reports (own keys so other 'Open'/'Closed' badges keep their colours).
  fault_open: { label: 'Open', fg: colors.danger, bg: colors.dangerSoft },
  fault_replaced: { label: 'Replaced', fg: colors.warning, bg: colors.warningSoft },
  fault_closed: { label: 'Closed', fg: colors.success, bg: colors.successSoft },
  default: { label: '', fg: colors.textSecondary, bg: colors.hover },
};
