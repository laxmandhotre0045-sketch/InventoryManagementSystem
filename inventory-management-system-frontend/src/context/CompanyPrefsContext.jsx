import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../auth/AuthContext';
import { configureCurrency } from '../utils/currency';
import { configureDates } from '../utils/dates';

/**
 * Company preferences (F5): currency, date format, time zone, tax details and logo.
 *
 * Loaded once per sign-in from /settings and /company/logo, cached in localStorage so
 * the first paint already uses the right currency, and pushed into the shared
 * formatters (utils/currency, utils/dates). Layout reads this context, so a change
 * saved in Settings re-renders every page with the new formats.
 */
const CACHE_KEY = 'sv-company-prefs';

const DEFAULTS = {
  currency: 'INR', currencySymbol: '₹', dateFormat: 'DD MMM YYYY', timezone: 'Asia/Kolkata',
  taxNumber: '', defaultTaxRate: 18, address: '', phone: '', email: '', website: '', logoUrl: null,
};

const apply = (p) => {
  configureCurrency({ currency: p.currency, currencySymbol: p.currencySymbol });
  configureDates({ dateFormat: p.dateFormat, timezone: p.timezone });
};

const readCache = () => {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') }; } catch { return DEFAULTS; }
};

// Apply the cached preferences before anything renders.
apply(readCache());

/** Flattens the grouped /settings payload into { key: value }. */
const flatten = (grouped) => {
  const out = {};
  Object.values(grouped || {}).forEach((list) => (list || []).forEach((s) => { out[s.key] = s.value; }));
  return out;
};

const CompanyPrefsContext = createContext({ prefs: DEFAULTS, reload: () => {} });

export const CompanyPrefsProvider = ({ children }) => {
  const { token } = useAuth();
  const [prefs, setPrefs] = useState(readCache);

  const reload = useCallback(async () => {
    try {
      const [settingsRes, logoRes] = await Promise.all([
        axiosClient.get('/settings'),
        axiosClient.get('/company/logo').catch(() => ({ data: { data: null } })),
      ]);
      const s = flatten(settingsRes.data?.data);
      const next = {
        currency: s['inventory.currency'] || DEFAULTS.currency,
        currencySymbol: s['inventory.currencySymbol'] || '',
        dateFormat: s['preferences.dateFormat'] || DEFAULTS.dateFormat,
        timezone: s['preferences.timezone'] || DEFAULTS.timezone,
        taxNumber: s['company.taxNumber'] || '',
        defaultTaxRate: Number(s['inventory.defaultTaxRate'] ?? DEFAULTS.defaultTaxRate),
        address: s['company.address'] || '',
        phone: s['company.phone'] || '',
        email: s['company.email'] || '',
        website: s['company.website'] || '',
        logoUrl: logoRes.data?.data?.dataUrl || null,
      };
      apply(next);
      // The logo can be large, so it is not cached; everything else is.
      localStorage.setItem(CACHE_KEY, JSON.stringify({ ...next, logoUrl: null }));
      setPrefs(next);
    } catch {
      /* keep the cached preferences */
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads remote prefs on sign-in
    reload();
  }, [token, reload]);

  const value = useMemo(() => ({ prefs, reload }), [prefs, reload]);
  return <CompanyPrefsContext.Provider value={value}>{children}</CompanyPrefsContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useCompanyPrefs = () => useContext(CompanyPrefsContext);
