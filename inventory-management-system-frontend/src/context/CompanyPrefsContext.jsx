import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../auth/AuthContext';
import { configureCurrency } from '../utils/currency';
import { configureDates } from '../utils/dates';
import { MODULES, moduleForPath } from '../config/modules';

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
  modules: {},
  billing: null,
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

const CompanyPrefsContext = createContext({ prefs: DEFAULTS, reload: () => {}, moduleOn: () => true, switchOn: () => true, inPlan: () => true, pathOn: () => true });

export const CompanyPrefsProvider = ({ children }) => {
  const { token } = useAuth();
  const [prefs, setPrefs] = useState(readCache);
  // True once this sign-in's settings have arrived (the cache may belong to an earlier session).
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [settingsRes, logoRes, billingRes] = await Promise.all([
        axiosClient.get('/settings'),
        axiosClient.get('/company/logo').catch(() => ({ data: { data: null } })),
        axiosClient.get('/billing').catch(() => ({ data: { data: null } })),
      ]);
      const b = billingRes.data?.data;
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
        // Missing keys count as on, matching the server.
        modules: Object.fromEntries(MODULES.map((m) => [m.key, String(s[m.setting] ?? 'true') !== 'false'])),
        // Plan summary (F7): which modules the plan leaves out, and the trial countdown.
        billing: b ? { plan: b.plan, planLabel: b.planLabel, status: b.status, daysLeft: b.daysLeft, excludedModules: b.excludedModules || [] } : null,
      };
      apply(next);
      // The logo can be large, so it is not cached; everything else is.
      localStorage.setItem(CACHE_KEY, JSON.stringify({ ...next, logoUrl: null }));
      setPrefs(next);
    } catch {
      /* keep the cached preferences */
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    reload();
  }, [token, reload]);

  const value = useMemo(() => {
    // A module is usable when the company's plan includes it and its switch is on.
    const inPlan = (key) => !(prefs.billing?.excludedModules || []).includes(key);
    const switchOn = (key) => prefs.modules?.[key] !== false;
    const moduleOn = (key) => inPlan(key) && switchOn(key);
    // Core pages are always on; module pages follow their switch.
    const pathOn = (path) => { const m = moduleForPath(path); return !m || moduleOn(m.key); };
    return { prefs, reload, moduleOn, switchOn, inPlan, pathOn, loaded };
  }, [prefs, reload, loaded]);
  return <CompanyPrefsContext.Provider value={value}>{children}</CompanyPrefsContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useCompanyPrefs = () => useContext(CompanyPrefsContext);
