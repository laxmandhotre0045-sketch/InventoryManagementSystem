import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { ThemeProvider, CssBaseline, GlobalStyles } from '@mui/material';
import { buildTheme } from './theme';
import { cssVariables } from './tokens';

const STORAGE_KEY = 'sv-color-mode';
const ColorModeContext = createContext({ mode: 'light', toggle: () => {} });

const initialMode = () => {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

/**
 * Light / dark mode. Colour tokens are CSS variables, so switching only swaps the variable
 * values and rebuilds the MUI theme. Where the browser supports view transitions, the new
 * mode grows out of the toggle button as a circle.
 */
export const ColorModeProvider = ({ children }) => {
  const [mode, setMode] = useState(initialMode);
  const theme = useMemo(() => buildTheme(mode), [mode]);

  useEffect(() => {
    document.documentElement.dataset.theme = mode;
    localStorage.setItem(STORAGE_KEY, mode);
  }, [mode]);

  const toggle = useCallback((event) => {
    const next = mode === 'dark' ? 'light' : 'dark';
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!document.startViewTransition || reduce) {
      setMode(next);
      return;
    }
    const x = event?.clientX ?? window.innerWidth - 40;
    const y = event?.clientY ?? 30;
    const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const t = document.startViewTransition(() => { flushSync(() => setMode(next)); });
    t.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 550, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' },
      );
    }).catch(() => {});
  }, [mode]);

  const value = useMemo(() => ({ mode, toggle }), [mode, toggle]);

  return (
    <ColorModeContext.Provider value={value}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <GlobalStyles styles={{
          ':root': { ...cssVariables(mode), colorScheme: mode },
          '::view-transition-old(root), ::view-transition-new(root)': { animation: 'none', mixBlendMode: 'normal' },
        }} />
        {children}
      </ThemeProvider>
    </ColorModeContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useColorMode = () => useContext(ColorModeContext);
