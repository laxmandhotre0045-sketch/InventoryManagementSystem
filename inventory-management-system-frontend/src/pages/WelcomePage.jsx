import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box, Typography, Button, TextField, MenuItem, Chip, Switch, Alert, LinearProgress, IconButton,
} from '@mui/material';
import { keyframes } from '@mui/system';
import {
  Cpu, Store, Pill, Factory, UtensilsCrossed, Boxes, Check, ArrowRight, ArrowLeft, Building2, Globe2, MapPin, Tags, Rocket,
  Plus, X, Sparkles, PartyPopper,
} from 'lucide-react';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../auth/AuthContext';
import BrandLogo from '../components/ui/BrandLogo';
import { colors, fade } from '../theme/tokens';
import { MODULES } from '../config/modules';

const slide = keyframes`from { opacity: 0; transform: translateX(24px); } to { opacity: 1; transform: none; }`;
const pop = keyframes`0% { transform: scale(.5); opacity: 0; } 70% { transform: scale(1.08); } 100% { transform: scale(1); opacity: 1; }`;
const drift = keyframes`0%, 100% { transform: translate(0, 0) scale(1); } 50% { transform: translate(30px, -24px) scale(1.12); }`;
const fall = keyframes`0% { transform: translateY(-20vh) rotate(0deg); opacity: 1; } 100% { transform: translateY(110vh) rotate(720deg); opacity: .9; }`;

const ICONS = { cpu: Cpu, store: Store, pill: Pill, factory: Factory, utensils: UtensilsCrossed, boxes: Boxes };
const INDUSTRY_COLORS = { ELECTRONICS: '#3D74C4', RETAIL: '#D9822B', PHARMACY: '#3C8C6A', MANUFACTURING: '#7E6CC4', FOOD: '#C1524A', OTHER: '#3C9C9C' };

const CURRENCIES = [
  { code: 'INR', symbol: '₹', label: 'Indian Rupee (₹)' },
  { code: 'USD', symbol: '$', label: 'US Dollar ($)' },
  { code: 'EUR', symbol: '€', label: 'Euro (€)' },
  { code: 'GBP', symbol: '£', label: 'British Pound (£)' },
  { code: 'AED', symbol: 'AED', label: 'UAE Dirham (AED)' },
  { code: 'SGD', symbol: 'S$', label: 'Singapore Dollar (S$)' },
];
const TIMEZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles', 'UTC'];
const DATE_FORMATS = ['DD MMM YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'];

const STEPS = [
  { key: 'business', label: 'Your business', icon: Building2 },
  { key: 'region', label: 'Money & region', icon: Globe2 },
  { key: 'locations', label: 'Locations', icon: MapPin },
  { key: 'categories', label: 'Categories', icon: Tags },
  { key: 'ready', label: 'Ready to go', icon: Rocket },
];

/** A text box plus a row of removable chips; Enter adds. */
const ChipInput = ({ values, onChange, placeholder, color }) => {
  const [text, setText] = useState('');
  const addOne = () => {
    const t = text.trim();
    if (t && !values.some((v) => v.toLowerCase() === t.toLowerCase())) onChange([...values, t]);
    setText('');
  };
  return (
    <Box>
      <Box sx={{ display: 'flex', gap: 1 }}>
        <TextField size="small" fullWidth placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOne(); } }} />
        <Button variant="outlined" onClick={addOne} startIcon={<Plus size={15} />}>Add</Button>
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1.5 }}>
        {values.map((v, i) => (
          <Chip key={v} label={v} onDelete={() => onChange(values.filter((x) => x !== v))} deleteIcon={<X size={14} />}
            sx={{ fontWeight: 600, bgcolor: fade(color, 0.12), color, border: `1px solid ${fade(color, 0.35)}`, animation: `${pop} .3s ease both`, animationDelay: `${Math.min(i, 12) * 0.03}s`, '& .MuiChip-deleteIcon': { color } }} />
        ))}
      </Box>
    </Box>
  );
};

/** Deterministic 0..1 "random" so renders stay pure. */
const rnd = (n) => { const x = Math.sin(n * 9301 + 49297) * 233280; return x - Math.floor(x); };

const Confetti = () => {
  const bits = useMemo(() => Array.from({ length: 70 }, (_, i) => ({
    left: rnd(i) * 100, delay: rnd(i + 100) * 1.2, dur: 2.4 + rnd(i + 200) * 2, size: 6 + rnd(i + 300) * 8,
    color: ['#3D74C4', '#D9822B', '#3C8C6A', '#7E6CC4', '#C1524A', '#E8B931'][i % 6], round: i % 3 === 0,
  })), []);
  return (
    <Box sx={{ position: 'fixed', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 10 }}>
      {bits.map((b, i) => (
        <Box key={i} sx={{
          position: 'absolute', top: 0, left: `${b.left}%`, width: b.size, height: b.round ? b.size : b.size * 0.45,
          borderRadius: b.round ? '50%' : 1, bgcolor: b.color, animation: `${fall} ${b.dur}s ${b.delay}s cubic-bezier(.2,.6,.4,1) both`,
        }} />
      ))}
    </Box>
  );
};

/**
 * First-time setup for a new company (F2): business type, money and region, locations,
 * categories and optional sample data. Shown once to whoever can manage settings.
 */
const WelcomePage = () => {
  const navigate = useNavigate();
  const { companyName, username, setCompanyName, markOnboarded } = useAuth();
  const [industries, setIndustries] = useState([]);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const [f, setF] = useState({
    companyName: companyName || '', industry: '', currency: 'INR', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
    dateFormat: 'DD MMM YYYY', taxNumber: '', phone: '', address: '', locations: ['Main store'], categories: [], lowStockThreshold: 10,
    sampleData: true,
  });

  useEffect(() => {
    axiosClient.get('/onboarding/industries').then((r) => setIndustries(r.data || [])).catch(() => setIndustries([]));
  }, []);

  const industry = industries.find((i) => i.key === f.industry);
  const color = INDUSTRY_COLORS[f.industry] || colors.primary;
  const pickIndustry = (ind) => setF((cur) => ({ ...cur, industry: ind.key, categories: ind.categories }));
  const canNext = [
    f.companyName.trim().length >= 2 && !!f.industry,
    !!f.currency,
    f.locations.length > 0,
    f.categories.length > 0,
    true,
  ][step];

  const finish = async () => {
    setBusy(true);
    setError('');
    try {
      const cur = CURRENCIES.find((c) => c.code === f.currency);
      const res = await axiosClient.post('/onboarding/complete', {
        ...f, currencySymbol: cur?.symbol, companyName: f.companyName.trim(),
      });
      setCompanyName(f.companyName.trim());
      markOnboarded();
      setDone(res.data);
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not finish the setup');
    } finally {
      setBusy(false);
    }
  };

  const skip = async () => {
    try {
      await axiosClient.post('/onboarding/skip');
    } catch {
      /* the wizard can be finished later from Settings */
    }
    markOnboarded();
    navigate('/dashboard', { replace: true });
  };

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', bgcolor: colors.canvas }}>
      {done && <Confetti />}
      {/* ---- left: story panel ---- */}
      <Box sx={{
        width: 380, flexShrink: 0, display: { xs: 'none', md: 'flex' }, flexDirection: 'column', p: 4, position: 'relative', overflow: 'hidden',
        color: '#fff', background: `linear-gradient(160deg, #1F3A68 0%, ${color} 140%)`, transition: 'background .6s',
      }}>
        {[0, 1, 2].map((i) => (
          <Box key={i} sx={{
            position: 'absolute', width: 260 - i * 60, height: 260 - i * 60, borderRadius: '50%', bgcolor: 'rgba(255,255,255,.07)',
            top: `${15 + i * 28}%`, left: `${-20 + i * 40}%`, animation: `${drift} ${9 + i * 3}s ease-in-out infinite`, animationDelay: `${i}s`,
          }} />
        ))}
        <Box sx={{ position: 'relative', alignSelf: 'flex-start', bgcolor: '#fff', borderRadius: 2.5, px: 1.75, py: 1, boxShadow: '0 8px 24px -12px rgba(0,0,0,.45)' }}>
          <BrandLogo height={26} />
        </Box>
        <Box sx={{ position: 'relative', mt: 6 }}>
          <Typography sx={{ fontSize: '1.75rem', fontWeight: 750, lineHeight: 1.2 }}>Welcome{username ? `, ${username.split(' ')[0]}` : ''}!</Typography>
          <Typography sx={{ opacity: 0.85, mt: 1 }}>Let&apos;s set up {f.companyName || 'your company'} in about a minute. You can change everything later in Settings.</Typography>
        </Box>
        <Box sx={{ position: 'relative', mt: 5, display: 'grid', gap: 0.5 }}>
          {STEPS.map((s, i) => {
            const isDone = i < step || !!done;
            const on = i === step && !done;
            return (
              <Box key={s.key} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 1, opacity: on || isDone ? 1 : 0.55, transition: 'opacity .3s' }}>
                <Box sx={{
                  width: 34, height: 34, borderRadius: '50%', display: 'grid', placeItems: 'center',
                  bgcolor: isDone ? '#fff' : on ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.08)', color: isDone ? color : '#fff',
                  boxShadow: on ? '0 0 0 4px rgba(255,255,255,.18)' : 'none', transition: 'all .3s',
                }}>
                  {isDone ? <Check size={16} /> : <s.icon size={16} />}
                </Box>
                <Typography sx={{ fontWeight: on ? 700 : 550 }}>{s.label}</Typography>
              </Box>
            );
          })}
        </Box>
        <Typography sx={{ position: 'relative', mt: 'auto', fontSize: '0.75rem', opacity: 0.7 }}>Your data stays private to your company.</Typography>
      </Box>

      {/* ---- right: the step ---- */}
      <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', px: { xs: 2.5, md: 5 }, pt: 3 }}>
          <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>{done ? 'All set' : `Step ${step + 1} of ${STEPS.length}`}</Typography>
          {!done && <Button size="small" onClick={skip} sx={{ color: colors.textMuted }}>Skip setup</Button>}
        </Box>
        <LinearProgress variant="determinate" value={done ? 100 : ((step + 1) / STEPS.length) * 100}
          sx={{ mx: { xs: 2.5, md: 5 }, mt: 1, height: 5, borderRadius: 3, bgcolor: colors.border, '& .MuiLinearProgress-bar': { bgcolor: color, transition: 'transform .5s ease' } }} />

        <Box sx={{ flex: 1, px: { xs: 2.5, md: 5 }, py: 4, maxWidth: 820, width: '100%' }}>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

          {done ? (
            <Box sx={{ textAlign: 'center', pt: 6, animation: `${pop} .6s ease both` }}>
              <Box sx={{ display: 'inline-grid', placeItems: 'center', width: 110, height: 110, borderRadius: '50%', bgcolor: fade(color, 0.15), color }}>
                <PartyPopper size={52} />
              </Box>
              <Typography sx={{ fontSize: '2rem', fontWeight: 800, mt: 3 }}>{f.companyName} is ready!</Typography>
              <Typography sx={{ color: colors.textSecondary, mt: 1 }}>
                {f.locations.length} location{f.locations.length === 1 ? '' : 's'} · {f.categories.length} categories
                {done.sampleItems ? ` · ${done.sampleItems} sample items to try things out` : ''}
              </Typography>
              <Box sx={{ display: 'flex', gap: 1.5, justifyContent: 'center', mt: 4, flexWrap: 'wrap' }}>
                <Button variant="contained" size="large" endIcon={<ArrowRight size={18} />} onClick={() => navigate('/dashboard', { replace: true })}>Go to dashboard</Button>
                <Button variant="outlined" size="large" onClick={() => navigate('/import-export', { replace: true })}>Import my items from Excel</Button>
                <Button size="large" onClick={() => navigate('/settings', { replace: true })}>Invite my team</Button>
              </Box>
            </Box>
          ) : (
            <Box key={step} sx={{ animation: `${slide} .4s ease both` }}>
              {step === 0 && (
                <>
                  <Typography sx={{ fontSize: '1.625rem', fontWeight: 750 }}>Tell us about your business</Typography>
                  <Typography sx={{ color: colors.textSecondary, mb: 3 }}>We&apos;ll suggest categories and units that fit.</Typography>
                  <TextField label="Company name" fullWidth value={f.companyName} onChange={(e) => setF({ ...f, companyName: e.target.value })} sx={{ mb: 3 }} />
                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(3, 1fr)' }, gap: 1.5 }}>
                    {industries.map((ind, i) => {
                      const Icon = ICONS[ind.icon] || Boxes;
                      const c = INDUSTRY_COLORS[ind.key] || colors.primary;
                      const on = f.industry === ind.key;
                      return (
                        <Box key={ind.key} onClick={() => pickIndustry(ind)} sx={{
                          p: 2, borderRadius: 3, cursor: 'pointer', position: 'relative', border: `2px solid ${on ? c : colors.border}`,
                          bgcolor: on ? fade(c, 0.08) : colors.paper, transition: 'all .2s', animation: `${pop} .4s ease both`, animationDelay: `${i * 0.05}s`,
                          '&:hover': { borderColor: c, transform: 'translateY(-2px)', boxShadow: `0 10px 24px -14px ${fade(c, 0.8)}` },
                        }}>
                          {on && <Box sx={{ position: 'absolute', top: 10, right: 10, width: 20, height: 20, borderRadius: '50%', bgcolor: c, color: '#fff', display: 'grid', placeItems: 'center' }}><Check size={13} /></Box>}
                          <Box sx={{ width: 44, height: 44, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: fade(c, 0.14), color: c, mb: 1.25 }}><Icon size={22} /></Box>
                          <Typography sx={{ fontWeight: 700, fontSize: '0.9375rem' }}>{ind.label}</Typography>
                          <Typography noWrap sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{ind.categories.slice(0, 3).join(', ')}…</Typography>
                        </Box>
                      );
                    })}
                  </Box>
                </>
              )}

              {step === 1 && (
                <>
                  <Typography sx={{ fontSize: '1.625rem', fontWeight: 750 }}>Money & region</Typography>
                  <Typography sx={{ color: colors.textSecondary, mb: 3 }}>Used for prices, stock value and dates.</Typography>
                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                    <TextField select label="Currency" value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>
                      {CURRENCIES.map((c) => <MenuItem key={c.code} value={c.code}>{c.label}</MenuItem>)}
                    </TextField>
                    <TextField select label="Time zone" value={f.timezone} onChange={(e) => setF({ ...f, timezone: e.target.value })}>
                      {[...new Set([f.timezone, ...TIMEZONES])].map((t) => <MenuItem key={t} value={t}>{t.replace('_', ' ')}</MenuItem>)}
                    </TextField>
                    <TextField select label="Date format" value={f.dateFormat} onChange={(e) => setF({ ...f, dateFormat: e.target.value })}>
                      {DATE_FORMATS.map((d) => <MenuItem key={d} value={d}>{d}</MenuItem>)}
                    </TextField>
                    <TextField label={f.currency === 'INR' ? 'GSTIN (optional)' : 'Tax / VAT number (optional)'} value={f.taxNumber} onChange={(e) => setF({ ...f, taxNumber: e.target.value })} />
                    <TextField label="Phone (optional)" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
                    <TextField label="Address (optional)" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
                  </Box>
                </>
              )}

              {step === 2 && (
                <>
                  <Typography sx={{ fontSize: '1.625rem', fontWeight: 750 }}>Where do you keep stock?</Typography>
                  <Typography sx={{ color: colors.textSecondary, mb: 3 }}>The first one is your main location. Add stores, warehouses, labs or vans; each keeps its own quantities.</Typography>
                  <ChipInput values={f.locations} onChange={(v) => setF({ ...f, locations: v })} placeholder="e.g. Warehouse 2, Service van, Lab" color={color} />
                  <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mt: 3, p: 1.5, borderRadius: 2, bgcolor: fade(color, 0.07) }}>
                    <MapPin size={16} color={color} />
                    <Typography sx={{ fontSize: '0.8125rem' }}>Main location: <b>{f.locations[0] || '—'}</b></Typography>
                  </Box>
                </>
              )}

              {step === 3 && (
                <>
                  <Typography sx={{ fontSize: '1.625rem', fontWeight: 750 }}>How do you group your items?</Typography>
                  <Typography sx={{ color: colors.textSecondary, mb: 3 }}>We picked categories for {industry?.label.toLowerCase() || 'your business'}. Remove any you don&apos;t need and add your own.</Typography>
                  <ChipInput values={f.categories} onChange={(v) => setF({ ...f, categories: v })} placeholder="Add a category" color={color} />
                  <Box sx={{ mt: 3, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2, alignItems: 'center' }}>
                    <TextField type="number" label="Default low-stock level" value={f.lowStockThreshold} inputProps={{ min: 0 }}
                      helperText="Used when an item has no reorder point of its own"
                      onChange={(e) => setF({ ...f, lowStockThreshold: e.target.value === '' ? '' : Number(e.target.value) })} />
                    {industry?.units?.length > 0 && (
                      <Box>
                        <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, mb: 0.5 }}>Common units for you</Typography>
                        <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>{industry.units.map((u) => <Chip key={u} size="small" label={u} />)}</Box>
                      </Box>
                    )}
                  </Box>
                </>
              )}

              {step === 4 && (
                <>
                  <Typography sx={{ fontSize: '1.625rem', fontWeight: 750 }}>Almost there</Typography>
                  <Typography sx={{ color: colors.textSecondary, mb: 3 }}>Want a few sample items to click around with? Delete them any time.</Typography>
                  <Box sx={{ p: 2, borderRadius: 3, border: `2px solid ${f.sampleData ? color : colors.border}`, bgcolor: f.sampleData ? fade(color, 0.05) : colors.paper, transition: 'all .2s' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                      <Sparkles size={20} color={color} />
                      <Box sx={{ flex: 1 }}>
                        <Typography sx={{ fontWeight: 700 }}>Add sample items</Typography>
                        <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>{industry?.samples?.length || 0} items with stock and prices, and one sample supplier</Typography>
                      </Box>
                      <Switch checked={f.sampleData} onChange={(e) => setF({ ...f, sampleData: e.target.checked })} />
                    </Box>
                    {f.sampleData && industry && (
                      <Box sx={{ mt: 1.5, display: 'grid', gap: 0.5 }}>
                        {industry.samples.map((s) => (
                          <Box key={s.name} sx={{ display: 'flex', fontSize: '0.8125rem', gap: 1, py: 0.5, borderTop: `1px dashed ${colors.border}` }}>
                            <span style={{ flex: 1, fontWeight: 600 }}>{s.name}</span>
                            <span style={{ color: colors.textMuted }}>{s.category}</span>
                            <span style={{ width: 90, textAlign: 'right' }}>{s.quantity} {s.unit}</span>
                          </Box>
                        ))}
                      </Box>
                    )}
                  </Box>
                  <Box sx={{ mt: 3, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 1.5 }}>
                    {[
                      ['Business', `${f.companyName} · ${industry?.label || ''}`],
                      ['Region', `${f.currency} · ${f.timezone}`],
                      ['Set up', `${f.locations.length} locations · ${f.categories.length} categories`],
                    ].map(([k, v]) => (
                      <Box key={k} sx={{ p: 1.5, borderRadius: 2, border: `1px solid ${colors.border}`, bgcolor: colors.paper }}>
                        <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{k}</Typography>
                        <Typography sx={{ fontSize: '0.875rem', fontWeight: 650 }}>{v}</Typography>
                      </Box>
                    ))}
                  </Box>
                  {industry?.modulesOff?.length > 0 && (
                    <Box sx={{ mt: 2, p: 1.5, borderRadius: 2, border: `1px dashed ${colors.border}`, display: 'flex', flexWrap: 'wrap', gap: 0.75, alignItems: 'center' }}>
                      <Typography sx={{ fontSize: '0.8125rem', fontWeight: 650, mr: 0.5 }}>Kept simple for {industry.label.toLowerCase()}:</Typography>
                      {MODULES.filter((m) => industry.modulesOff.includes(m.key)).map((m) => (
                        <Chip key={m.key} size="small" icon={<m.icon size={13} />} label={`${m.label} off`}
                          sx={{ bgcolor: fade(m.color, 0.08), color: colors.textSecondary, '& .MuiChip-icon': { color: m.color } }} />
                      ))}
                      <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, width: '100%' }}>Turn any of them on later in Settings → Modules.</Typography>
                    </Box>
                  )}
                </>
              )}
            </Box>
          )}
        </Box>

        {!done && (
          <Box sx={{ display: 'flex', justifyContent: 'space-between', px: { xs: 2.5, md: 5 }, py: 2.5, borderTop: `1px solid ${colors.border}`, bgcolor: colors.paper }}>
            <IconButton onClick={() => setStep((s) => s - 1)} disabled={step === 0 || busy} sx={{ border: `1px solid ${colors.border}` }}><ArrowLeft size={18} /></IconButton>
            {step < STEPS.length - 1 ? (
              <Button variant="contained" size="large" disabled={!canNext} endIcon={<ArrowRight size={18} />} onClick={() => setStep((s) => s + 1)}
                sx={{ bgcolor: color, '&:hover': { bgcolor: color, filter: 'brightness(1.08)' } }}>Continue</Button>
            ) : (
              <Button variant="contained" size="large" disabled={busy} startIcon={<Rocket size={18} />} onClick={finish}
                sx={{ bgcolor: color, '&:hover': { bgcolor: color, filter: 'brightness(1.08)' } }}>{busy ? 'Setting up…' : 'Finish setup'}</Button>
            )}
          </Box>
        )}
      </Box>
    </Box>
  );
};

export default WelcomePage;
