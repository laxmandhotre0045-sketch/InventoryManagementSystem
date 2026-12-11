// Central design tokens — Scandinavian-minimal light theme for SensoVibe.
// Calm, warm, spacious. Brand navy is used only for primary actions and
// selected states; orange is a rare accent (notifications / alerts).

// Raw palettes. Components use `colors` / `tints` below, which are CSS variables
// that switch with the light / dark mode (see ColorModeProvider).
export const lightColors = {
  // Surfaces — warm off-white canvas, white cards, WHITE sidebar
  canvas: '#F7F6F3',
  paper: '#FFFFFF',
  sidebar: '#FFFFFF',
  sidebarHover: '#F5F4F1',
  sidebarActive: '#EEF3FA',
  border: '#EAE8E3',
  borderStrong: '#DEDCD6',
  hover: '#F5F4F1',
  tableHead: '#F5F4F1',
  rowHover: '#FAF9F7',
  glass: 'rgba(255,255,255,0.85)',
  overlay: 'rgba(255,255,255,0.9)',

  // Brand — deep navy-blue from the SensoVibe logo, used sparingly
  primary: '#22497F',
  primaryHover: '#1A3A66',
  primaryDark: '#16305C',
  primarySoft: '#EEF3FA',

  // Orange accent — used only for notifications / small highlights
  accent: '#E08A22',
  accentSoft: '#FBF1E2',

  // Semantic — muted, calm variants
  success: '#3C8C6A',
  successSoft: '#EDF5F0',
  warning: '#C08536',
  warningSoft: '#FAF3E8',
  danger: '#C1524A',
  dangerSoft: '#FBEDEB',
  info: '#22497F',
  infoSoft: '#EEF3FA',

  // Text — warm ink
  textPrimary: '#1E2329',
  textSecondary: '#6B7280',
  textMuted: '#9CA3AF',
  textInverse: '#FFFFFF',
};

export const darkColors = {
  // Deep navy-slate surfaces, layered so cards lift off the canvas.
  canvas: '#0E131D',
  paper: '#161D2B',
  sidebar: '#121826',
  sidebarHover: '#1B2333',
  sidebarActive: '#1C2A45',
  border: '#253047',
  borderStrong: '#33405A',
  hover: '#1B2333',
  tableHead: '#1A2232',
  rowHover: '#1A2232',
  glass: 'rgba(255,255,255,0.04)',
  overlay: 'rgba(22,29,43,0.92)',

  primary: '#5B8FDE',
  primaryHover: '#76A3E6',
  primaryDark: '#3F72C2',
  primarySoft: '#1B2944',

  accent: '#F0A44B',
  accentSoft: '#36281A',

  success: '#4FBF8F',
  successSoft: '#14302A',
  warning: '#E2A957',
  warningSoft: '#342816',
  danger: '#EF7B72',
  dangerSoft: '#3A1E1F',
  info: '#5B8FDE',
  infoSoft: '#1B2944',

  textPrimary: '#E7EBF3',
  textSecondary: '#A3ADC2',
  textMuted: '#6F7A90',
  textInverse: '#0E131D',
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
  card: 12,
  button: 8,
  input: 8,
  table: 12,
  modal: 14,
  pill: 999,
};

// Very subtle, soft shadows — barely-there at rest, gentle lift on hover.
export const shadows = {
  xs: '0 1px 2px rgba(16,24,40,0.04)',
  sm: '0 1px 2px rgba(16,24,40,0.05)',
  card: '0 1px 2px rgba(16,24,40,0.03)',
  cardHover: '0 8px 24px rgba(16,24,40,0.06)',
  lg: '0 16px 40px rgba(16,24,40,0.10)',
  navbar: '0 1px 0 rgba(16,24,40,0.04)',
};

// Chrome dimensions follow enterprise dashboard norms (Linear/Notion ≈240px rail,
// Fiori/MS Admin ≈48–56px top bar) rather than the previous oversized values.
export const layout = {
  sidebarWidth: 248,
  sidebarCollapsedWidth: 64,
  navbarHeight: 56,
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
