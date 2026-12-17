import { createTheme } from '@mui/material/styles';
import { colors, darkColors, lightColors, radii, shadows } from './tokens';

/** Builds the MUI theme for 'light' or 'dark'. Palette uses real colours (MUI does colour
 * maths on them); component styles use the CSS-variable tokens, which follow the mode. */
export const buildTheme = (mode = 'light') => {
  const raw = mode === 'dark' ? darkColors : lightColors;
  const dark = mode === 'dark';
  return createTheme({
  palette: {
    mode,
    primary: { main: raw.primary, light: dark ? '#8EAEFF' : '#5079D9', dark: raw.primaryHover, contrastText: '#FFFFFF' },
    secondary: { main: raw.success, light: '#3DB38A', dark: '#0B7553', contrastText: '#FFFFFF' },
    error: { main: raw.danger, light: '#E76A6A', dark: '#B42D2D' },
    warning: { main: raw.warning, light: '#E89B3A', dark: '#A86207' },
    info: { main: raw.info, light: '#5079D9', dark: raw.primaryHover },
    success: { main: raw.success, light: '#3DB38A', dark: '#0B7553', contrastText: '#FFFFFF' },
    background: { default: raw.canvas, paper: raw.paper },
    text: { primary: raw.textPrimary, secondary: raw.textSecondary, disabled: raw.textMuted },
    divider: raw.border,
    ...(dark ? { action: { hover: 'rgba(255,255,255,0.05)', selected: 'rgba(91,143,222,0.16)' } } : {}),
    grey: {
      50: '#F9FAFB', 100: '#F3F4F6', 200: '#E5E7EB', 300: '#D1D5DB',
      400: '#9CA3AF', 500: '#6B7280', 600: '#4B5563', 700: '#374151',
      800: '#1F2937', 900: '#111827',
    },
  },

  /**
   * Type scale calibrated against enterprise dashboards (SAP Fiori, Microsoft
   * Admin Center, Atlassian, Linear, Notion), all of which set body text at
   * 14px rather than 16px and keep headings tight above it.
   *
   * The root stays at 16px so rem maths is predictable; 0.875rem = 14px is the
   * workhorse size. Each step was chosen for its role, not by scaling the old
   * values by a fixed ratio — headings tightened most, small text least, so the
   * hierarchy stays legible instead of collapsing.
   */
  typography: {
    fontFamily: '"Inter", "Manrope", "Poppins", "Roboto", "Helvetica", "Arial", sans-serif',
    // Dashboard greeting / hero (28px)
    h1: { fontWeight: 800, fontSize: '1.875rem', lineHeight: 1.25, letterSpacing: '-0.021em' },
    // Page title (22px)
    h2: { fontWeight: 750, fontSize: '1.5rem', lineHeight: 1.25, letterSpacing: '-0.025em' },
    // Section title (18px)
    h3: { fontWeight: 700, fontSize: '1.125rem', lineHeight: 1.35, letterSpacing: '-0.012em' },
    // Panel / chart-card title (16px)
    h4: { fontWeight: 700, fontSize: '1rem', lineHeight: 1.4, letterSpacing: '-0.008em' },
    // Dialog title (15px)
    h5: { fontWeight: 600, fontSize: '0.9375rem', lineHeight: 1.45 },
    // Card title (14px)
    h6: { fontWeight: 600, fontSize: '0.875rem', lineHeight: 1.45 },
    subtitle1: { fontSize: '0.875rem', fontWeight: 550, lineHeight: 1.5 },
    subtitle2: { fontSize: '0.8125rem', fontWeight: 600, lineHeight: 1.5, color: colors.textSecondary },
    // Body (14px / 13px)
    body1: { fontSize: '0.875rem', lineHeight: 1.55 },
    body2: { fontSize: '0.8125rem', lineHeight: 1.5 },
    button: { textTransform: 'none', fontWeight: 600, fontSize: '0.875rem', letterSpacing: 0 },
    caption: { fontSize: '0.75rem', lineHeight: 1.45, color: colors.textMuted },
    overline: { fontSize: '0.6875rem', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase' },
  },

  shape: { borderRadius: radii.button },

  components: {
    MuiCssBaseline: {
      styleOverrides: {
        // Our password fields have their own show/hide button; hide Edge's built-in one.
        'input::-ms-reveal, input::-ms-clear': { display: 'none' },
        html: {
          // Prevents mobile/embedded browsers (iOS Safari, some Android WebViews)
          // from auto-inflating font sizes — the usual cause of "fonts look much
          // bigger in the deployed build than in dev".
          WebkitTextSizeAdjust: '100%',
          textSizeAdjust: '100%',
          // rem base stays a predictable 16px regardless of the platform.
          fontSize: '16px',
        },
        body: {
          transition: 'background-color .3s ease, color .3s ease',
          backgroundColor: colors.canvas,
          color: colors.textPrimary,
          scrollBehavior: 'smooth',
          overflowX: 'hidden',
        },
        '*::-webkit-scrollbar': { width: 10, height: 10 },
        '*::-webkit-scrollbar-track': { background: 'transparent' },
        '*::-webkit-scrollbar-thumb': {
          background: colors.borderStrong, borderRadius: 8, border: '2px solid transparent', backgroundClip: 'content-box',
        },
        '*::-webkit-scrollbar-thumb:hover': { background: colors.textMuted, backgroundClip: 'content-box' },
      },
    },

    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          fontSize: '0.875rem',
          lineHeight: 1.5,
          borderRadius: radii.button,
          padding: '7px 16px',
          minHeight: 36,
          boxShadow: 'none',
          transition: 'background-color .18s ease, box-shadow .18s ease, transform .15s ease',
          '&:active': { transform: 'translateY(0)' },
        },
        containedPrimary: {
          backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.14), rgba(255,255,255,0) 60%)',
          boxShadow: '0 1px 2px rgba(15,23,42,0.18), inset 0 -1px 0 rgba(0,0,0,0.12)',
          '&:hover': { backgroundColor: colors.primaryHover, boxShadow: '0 8px 18px -6px rgba(36,84,197,0.55)', transform: 'translateY(-1px)' },
        },
        containedSuccess: {
          backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.14), rgba(255,255,255,0) 60%)',
          '&:hover': { boxShadow: '0 8px 18px -6px rgba(15,148,105,0.5)', transform: 'translateY(-1px)' },
        },
        outlinedPrimary: { borderColor: colors.borderStrong, color: colors.textPrimary, backgroundColor: colors.paper,
          '&:hover': { borderColor: colors.primary, color: colors.primary, backgroundColor: colors.primarySoft } },
        outlined: { borderColor: colors.border, '&:hover': { backgroundColor: colors.hover, borderColor: colors.borderStrong, transform: 'translateY(-1px)' } },
        sizeLarge: { padding: '9px 20px', fontSize: '0.9375rem', minHeight: 42 },
        sizeSmall: { padding: '4px 10px', fontSize: '0.8125rem', minHeight: 30 },
      },
    },

    MuiIconButton: {
      styleOverrides: {
        root: { borderRadius: radii.button, transition: 'background-color .18s ease' },
      },
    },

    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: radii.card,
          border: `1px solid ${colors.border}`,
          boxShadow: shadows.card,
          backgroundImage: 'none',
          transition: 'box-shadow .22s ease, border-color .22s ease, transform .22s ease',
        },
      },
    },
    MuiCardContent: {
      styleOverrides: { root: { padding: 20, '&:last-child': { paddingBottom: 20 } } },
    },

    MuiPaper: {
      styleOverrides: {
        root: { backgroundImage: 'none' },
        outlined: { borderColor: colors.border },
      },
    },

    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: radii.input,
          backgroundColor: colors.paper,
          transition: 'box-shadow .18s ease, border-color .18s ease',
          '& fieldset': { borderColor: colors.border },
          '&:hover fieldset': { borderColor: colors.borderStrong },
          '&.Mui-focused fieldset': { borderColor: colors.primary, borderWidth: 1 },
          '&.Mui-focused': { boxShadow: `0 0 0 3px ${colors.primarySoft}` },
        },
        input: { padding: '9px 12px', fontSize: '0.875rem', height: '1.4375em' },
        inputSizeSmall: { padding: '7px 10px', fontSize: '0.8125rem' },
      },
    },
    MuiInputLabel: {
      styleOverrides: {
        root: { fontSize: '0.875rem', color: colors.textSecondary },
        sizeSmall: { fontSize: '0.8125rem' },
      },
    },
    MuiFormHelperText: { styleOverrides: { root: { marginLeft: 2, fontSize: '0.75rem' } } },
    MuiFormControlLabel: {
      styleOverrides: { label: { fontSize: '0.875rem' } },
    },

    MuiChip: {
      styleOverrides: {
        root: { fontWeight: 650, fontSize: '0.6875rem', borderRadius: radii.pill, height: 22, letterSpacing: '0.01em' },
        label: { paddingLeft: 8, paddingRight: 8 },
        sizeSmall: { height: 20, fontSize: '0.6875rem' },
      },
    },

    MuiTableContainer: {
      styleOverrides: { root: { borderRadius: radii.table } },
    },
    MuiTableCell: {
      styleOverrides: {
        // 13px cells on a 40px row — dense enough to show a useful number of
        // records without the cramped feel of a 12px grid.
        root: { borderColor: colors.border, padding: '11px 16px', fontSize: '0.8125rem', lineHeight: 1.45, color: colors.textPrimary },
        head: {
          fontWeight: 600,
          fontSize: '0.6875rem',
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          backgroundColor: colors.tableHead,
          color: colors.textMuted,
          borderBottom: `1px solid ${colors.border}`,
          padding: '9px 16px',
          whiteSpace: 'nowrap',
        },
        sizeSmall: { padding: '7px 12px' },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          transition: 'background-color .15s ease',
          '&:last-child td': { borderBottom: 0 },
          '&:hover': { backgroundColor: colors.rowHover },
        },
      },
    },

    MuiDialog: {
      styleOverrides: {
        paper: { borderRadius: radii.modal, boxShadow: shadows.lg, border: `1px solid ${colors.border}` },
      },
    },
    MuiDialogTitle: {
      styleOverrides: { root: { fontSize: '1.0625rem', fontWeight: 600, letterSpacing: '-0.011em', padding: '18px 20px 14px' } },
    },
    MuiDialogContent: { styleOverrides: { root: { padding: '4px 20px 8px' } } },
    MuiDialogActions: { styleOverrides: { root: { padding: '14px 20px 18px', gap: 8 } } },

    MuiTooltip: {
      styleOverrides: {
        tooltip: { backgroundColor: '#0F172A', fontSize: '0.72rem', fontWeight: 500, borderRadius: 7, padding: '6px 10px', boxShadow: '0 8px 20px -6px rgba(15,23,42,0.35)' },
      },
    },

    MuiMenu: {
      styleOverrides: {
        paper: { borderRadius: 10, border: `1px solid ${colors.border}`, boxShadow: shadows.cardHover, marginTop: 6 },
      },
    },
    MuiMenuItem: {
      styleOverrides: {
        root: { fontSize: '0.875rem', borderRadius: 6, margin: '2px 6px', padding: '7px 10px', minHeight: 34 },
      },
    },
    MuiListItemIcon: {
      styleOverrides: { root: { minWidth: 32 } },
    },
    MuiTab: {
      styleOverrides: {
        root: { textTransform: 'none', fontSize: '0.875rem', fontWeight: 600, minHeight: 44, padding: '10px 14px', color: colors.textSecondary, '&.Mui-selected': { color: colors.primary } },
      },
    },
    MuiTabs: {
      styleOverrides: { indicator: { height: 3, borderRadius: '3px 3px 0 0' } },
    },
    MuiToggleButton: {
      styleOverrides: {
        root: { textTransform: 'none', fontWeight: 600, fontSize: '0.8125rem', color: colors.textSecondary, borderColor: colors.border,
          '&.Mui-selected': { backgroundColor: colors.primarySoft, color: colors.primary, '&:hover': { backgroundColor: colors.primarySoft } } },
      },
    },
    MuiTablePagination: {
      styleOverrides: {
        root: { fontSize: '0.8125rem' },
        selectLabel: { fontSize: '0.8125rem' },
        displayedRows: { fontSize: '0.8125rem' },
      },
    },
    MuiBreadcrumbs: {
      styleOverrides: { root: { fontSize: '0.75rem' } },
    },

    MuiListItemButton: {
      styleOverrides: { root: { borderRadius: radii.button } },
    },

    MuiAlert: {
      styleOverrides: { root: { borderRadius: 8, fontSize: '0.8125rem', alignItems: 'center', padding: '5px 12px' } },
    },

    MuiAppBar: {
      styleOverrides: { root: { backgroundImage: 'none' } },
    },

    MuiLinearProgress: {
      styleOverrides: { root: { borderRadius: 999, height: 6, backgroundColor: colors.hover } },
    },
  },
  });
};

export default buildTheme('light');
