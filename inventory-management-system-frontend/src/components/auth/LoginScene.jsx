import { useEffect, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { keyframes } from '@mui/system';
import {
  BarChart3, ShieldCheck, Building2, Zap, LayoutDashboard, Boxes, ShoppingCart, Receipt, FileBarChart, Settings,
  Package, AlertTriangle, Layers, ArrowDownLeft, ArrowUpRight, BellRing,
} from 'lucide-react';
import WorldMap from './WorldMap';
import { enter, reduced } from './authStyles';

import { NAVY, ORANGE } from './authStyles';

const floaty = keyframes`0%, 100% { transform: translateY(0); } 50% { transform: translateY(-0.5em); }`;
const draw = keyframes`from { stroke-dashoffset: 700; } to { stroke-dashoffset: 0; }`;
const fillIn = keyframes`from { opacity: 0; } to { opacity: 1; }`;
const toastIn = keyframes`0% { opacity: 0; transform: translateY(0.8em) scale(.96); } 10%, 88% { opacity: 1; transform: none; } 100% { opacity: 0; transform: translateY(-0.4em); }`;
const sweep = keyframes`0% { transform: translateX(-120%) skewX(-18deg); } 100% { transform: translateX(320%) skewX(-18deg); }`;
const shimmer = keyframes`0%, 100% { opacity: .55; } 50% { opacity: 1; }`;

/** Counts up to `to` once. */
const useCountUp = (to, ms = 1500, delay = 300) => {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setV(to); return undefined; }
    let raf;
    let t0;
    const step = (t) => {
      if (t0 == null) t0 = t + delay;
      const p = Math.max(0, Math.min(1, (t - t0) / ms));
      setV(Math.round(to * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms, delay]);
  return v;
};

// ---- laptop dashboard ----------------------------------------------------------------

const NAV = [
  [LayoutDashboard, 'Dashboard'], [Boxes, 'Inventory'], [ShoppingCart, 'Purchases'], [Receipt, 'Sales'], [FileBarChart, 'Reports'], [Settings, 'Settings'],
];

const Kpi = ({ icon: Icon, label, value, tone, delay }) => {
  const n = useCountUp(value, 1500, delay);
  return (
    <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: '0.5em', p: '0.55em 0.6em', borderRadius: '0.5em', bgcolor: '#fff', boxShadow: '0 0.3em 0.8em -0.4em rgba(14,42,92,.25)' }}>
      <Box sx={{ width: '1.9em', height: '1.9em', borderRadius: '0.45em', display: 'grid', placeItems: 'center', bgcolor: `${tone}1F`, color: tone, flexShrink: 0 }}>
        <Icon size="1em" />
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: '0.52em', color: '#5B6B86', fontWeight: 600, whiteSpace: 'nowrap' }}>{label}</Typography>
        <Typography sx={{ fontSize: '1.02em', fontWeight: 800, color: NAVY, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{n.toLocaleString('en-IN')}</Typography>
      </Box>
    </Box>
  );
};

const TREND = 'M0,70 C18,62 26,48 40,52 C55,56 62,40 78,38 C92,36 100,50 116,44 C132,38 138,22 154,26 C170,30 176,16 192,18 C206,20 214,8 230,6';
const SLICES = [['#2F6BD8', 38], ['#F47B20', 24], ['#22B07D', 20], ['#8B5CF6', 18]];
const SLICE_START = SLICES.map((_, i) => SLICES.slice(0, i).reduce((t, [, p]) => t + p, 0));

const Donut = () => {
  const C = 2 * Math.PI * 15.9;
  return (
    <Box component="svg" viewBox="0 0 42 42" sx={{ width: '4.6em', height: '4.6em', transform: 'rotate(-90deg)', flexShrink: 0 }}>
      <circle cx="21" cy="21" r="15.9" fill="none" stroke="#E8EEF8" strokeWidth="6" />
      {SLICES.map(([c, p], i) => (
        <Box component="circle" key={c} cx="21" cy="21" r="15.9" fill="none" stroke={c} strokeWidth="6"
          strokeDasharray={`${(p / 100) * C} ${C}`} strokeDashoffset={-(SLICE_START[i] / 100) * C}
          sx={{ animation: `${fillIn} .6s ${1 + i * 0.18}s both`, ...reduced }} />
      ))}
    </Box>
  );
};

const EVENTS = [
  { icon: ArrowDownLeft, text: 'PO-1042 received', sub: '+240 pcs · Main store', tone: '#22B07D' },
  { icon: ArrowUpRight, text: 'SO-318 dispatched', sub: '−36 pcs · Rack B-04', tone: '#2F6BD8' },
  { icon: BellRing, text: 'Reorder suggested', sub: 'LM358 below minimum', tone: ORANGE },
];

const LiveToast = () => {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 3400);
    return () => clearInterval(t);
  }, []);
  const ev = EVENTS[tick % EVENTS.length];
  return (
    <Box key={tick} sx={{
      position: 'absolute', right: '4%', top: '-1.6em', zIndex: 3, display: 'flex', alignItems: 'center', gap: '0.6em',
      px: '0.8em', py: '0.55em', borderRadius: '0.8em', bgcolor: 'rgba(255,255,255,.96)', border: '1px solid rgba(47,107,216,.16)',
      boxShadow: '0 1em 2em -1em rgba(14,42,92,.45)', animation: `${toastIn} 3.4s ease both`, ...reduced,
    }}>
      <Box sx={{ width: '1.9em', height: '1.9em', borderRadius: '0.55em', display: 'grid', placeItems: 'center', bgcolor: `${ev.tone}1F`, color: ev.tone }}>
        <ev.icon size="1em" />
      </Box>
      <Box>
        <Typography sx={{ fontSize: '0.72em', fontWeight: 700, color: NAVY, lineHeight: 1.25 }}>{ev.text}</Typography>
        <Typography sx={{ fontSize: '0.62em', color: '#5B6B86', whiteSpace: 'nowrap' }}>{ev.sub}</Typography>
      </Box>
    </Box>
  );
};

/** A laptop with a small live dashboard on its screen, built in code so it stays crisp. */
const Laptop = () => (
  <Box sx={{ position: 'relative', width: '100%', maxWidth: '34em', perspective: '90em', animation: `${floaty} 7s ease-in-out infinite`, ...reduced }}>
    <LiveToast />
    <Box sx={{ transform: 'rotateY(14deg) rotateX(6deg) rotateZ(-1deg)', transformOrigin: 'left center', transformStyle: 'preserve-3d' }}>
      {/* lid */}
      <Box sx={{
        position: 'relative', p: '0.7em', borderRadius: '1em 1em 0.3em 0.3em', background: 'linear-gradient(160deg, #1B2333, #0B111C)',
        boxShadow: '0 2.4em 4em -1.6em rgba(10,25,60,.65), inset 0 0 0 1px rgba(255,255,255,.08)',
      }}>
        <Box sx={{ position: 'relative', overflow: 'hidden', display: 'flex', borderRadius: '0.45em', bgcolor: '#F2F6FC', aspectRatio: '16 / 9.4' }}>
          {/* glare */}
          <Box aria-hidden sx={{ position: 'absolute', inset: 0, zIndex: 2, pointerEvents: 'none', overflow: 'hidden' }}>
            <Box sx={{ position: 'absolute', top: 0, bottom: 0, width: '30%', background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.35), transparent)', animation: `${sweep} 6s 2s ease-in-out infinite`, ...reduced }} />
          </Box>
          {/* sidebar */}
          <Box sx={{ width: '22%', bgcolor: NAVY, py: '0.7em', px: '0.45em', display: 'flex', flexDirection: 'column', gap: '0.25em' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: '0.3em', px: '0.35em', mb: '0.5em' }}>
              <Box sx={{ width: '0.9em', height: '0.9em', borderRadius: '0.25em', background: `linear-gradient(135deg, #4F8BEA, ${ORANGE})` }} />
              <Typography sx={{ fontSize: '0.56em', fontWeight: 800, color: '#fff' }}>SensoVibe</Typography>
            </Box>
            {NAV.map(([I, l], i) => (
              <Box key={l} sx={{
                display: 'flex', alignItems: 'center', gap: '0.4em', px: '0.4em', py: '0.3em', borderRadius: '0.3em',
                bgcolor: i === 1 ? 'rgba(255,255,255,.14)' : 'transparent', color: i === 1 ? '#fff' : 'rgba(220,230,250,.7)',
              }}>
                <I size="0.65em" />
                <Typography sx={{ fontSize: '0.5em', fontWeight: 600 }}>{l}</Typography>
              </Box>
            ))}
          </Box>
          {/* content */}
          <Box sx={{ flex: 1, minWidth: 0, p: '0.65em', display: 'flex', flexDirection: 'column', gap: '0.55em' }}>
            <Box sx={{ display: 'flex', gap: '0.45em' }}>
              <Kpi icon={Package} label="Total Stock" value={125000} tone="#2F6BD8" delay={500} />
              <Kpi icon={AlertTriangle} label="Low Stock" value={2340} tone={ORANGE} delay={650} />
              <Kpi icon={Layers} label="Total Items" value={12850} tone="#22B07D" delay={800} />
            </Box>
            <Box sx={{ flex: 1, minHeight: 0, display: 'flex', gap: '0.45em' }}>
              <Box sx={{ flex: 1.6, minWidth: 0, bgcolor: '#fff', borderRadius: '0.5em', p: '0.5em 0.6em', display: 'flex', flexDirection: 'column', boxShadow: '0 0.3em 0.8em -0.4em rgba(14,42,92,.25)' }}>
                <Typography sx={{ fontSize: '0.56em', fontWeight: 700, color: NAVY }}>Stock Trend</Typography>
                <Box component="svg" viewBox="0 0 230 78" preserveAspectRatio="none" sx={{ flex: 1, width: '100%', mt: '0.3em' }}>
                  <defs>
                    <linearGradient id="svTrendFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2F6BD8" stopOpacity="0.28" />
                      <stop offset="100%" stopColor="#2F6BD8" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {[20, 40, 60].map((y) => <line key={y} x1="0" x2="230" y1={y} y2={y} stroke="#E6ECF5" strokeWidth="0.8" />)}
                  <Box component="path" d={`${TREND} L230,78 L0,78 Z`} fill="url(#svTrendFill)" sx={{ animation: `${fillIn} 1s 1.6s both`, ...reduced }} />
                  <Box component="path" d={TREND} fill="none" stroke="#2F6BD8" strokeWidth="2.2" strokeLinecap="round" vectorEffect="non-scaling-stroke"
                    sx={{ strokeDasharray: 700, animation: `${draw} 2.2s .8s cubic-bezier(.4,0,.2,1) both`, ...reduced }} />
                </Box>
              </Box>
              <Box sx={{ flex: 1, minWidth: 0, bgcolor: '#fff', borderRadius: '0.5em', p: '0.5em 0.6em', boxShadow: '0 0.3em 0.8em -0.4em rgba(14,42,92,.25)' }}>
                <Typography sx={{ fontSize: '0.56em', fontWeight: 700, color: NAVY, mb: '0.35em' }}>Stock by Category</Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '0.5em' }}>
                  <Donut />
                  <Box sx={{ display: 'grid', gap: '0.2em', minWidth: 0 }}>
                    {['Components', 'Equipment', 'Consumables', 'Tools'].map((l, i) => (
                      <Box key={l} sx={{ display: 'flex', alignItems: 'center', gap: '0.3em' }}>
                        <Box sx={{ width: '0.45em', height: '0.45em', borderRadius: '50%', bgcolor: SLICES[i][0], flexShrink: 0 }} />
                        <Typography sx={{ fontSize: '0.46em', color: '#5B6B86', whiteSpace: 'nowrap' }}>{l}</Typography>
                      </Box>
                    ))}
                  </Box>
                </Box>
              </Box>
            </Box>
          </Box>
        </Box>
      </Box>
      {/* base */}
      <Box sx={{ position: 'relative', height: '0.9em', mx: '-6%', borderRadius: '0 0 1.4em 1.4em', background: 'linear-gradient(180deg, #D5DCE7, #9AA5B8)', boxShadow: '0 1.6em 2.4em -1em rgba(10,25,60,.55)' }}>
        <Box sx={{ position: 'absolute', left: '42%', right: '42%', top: 0, height: '0.35em', borderRadius: '0 0 0.5em 0.5em', bgcolor: '#7F8AA0' }} />
      </Box>
    </Box>
  </Box>
);

// ---- left column ---------------------------------------------------------------------

const FEATURES = [
  { icon: BarChart3, label: 'Real-time Stock Visibility' },
  { icon: ShieldCheck, label: 'Secure & Reliable' },
  { icon: Building2, label: 'Multi-Company Support' },
  { icon: Zap, label: 'Boost Operational Efficiency' },
];

const FeatureTile = ({ icon: Icon, label, i }) => (
  <Box sx={{
    ...enter(3 + i), flex: '1 1 0', minWidth: 0, maxWidth: '9.5em', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center',
    gap: '0.55em', px: '0.6em', py: '0.95em', borderRadius: '0.9em', bgcolor: 'rgba(255,255,255,.72)', backdropFilter: 'blur(10px)',
    border: '1px solid rgba(255,255,255,.9)', boxShadow: '0 0.8em 1.8em -1em rgba(14,42,92,.35)',
    transition: 'transform .25s ease, box-shadow .25s ease, background-color .25s ease',
    '&:hover': { transform: 'translateY(-0.3em)', bgcolor: '#fff', boxShadow: '0 1.2em 2.2em -1em rgba(14,42,92,.45)' },
    '&:hover svg': { color: ORANGE },
  }}>
    <Box sx={{ color: NAVY, display: 'grid', '& svg': { transition: 'color .25s' } }}><Icon size="1.9em" strokeWidth={1.8} /></Box>
    <Typography sx={{ fontSize: '0.82em', fontWeight: 700, color: NAVY, lineHeight: 1.25 }}>{label}</Typography>
  </Box>
);

/** Brand header: logo, tagline and product name. */
export const SceneHeader = () => (
  <Box sx={{ ...enter(0), display: 'flex', alignItems: 'center', gap: { xs: 1.5, sm: 3 } }}>
    <Box>
      <Box component="img" src="/sensovibe-logo.svg" alt="SensoVibe" sx={{ height: { xs: 34, md: 44 }, display: 'block', ml: '-6px' }} />
      <Typography sx={{ fontSize: { xs: 10.5, md: 12.5 }, color: NAVY, fontWeight: 600, mt: 0.25, whiteSpace: 'nowrap' }}>
        Reliability · Intelligence · Performance
      </Typography>
    </Box>
    <Box sx={{ width: '1.5px', alignSelf: 'stretch', bgcolor: 'rgba(14,42,92,.35)', display: { xs: 'none', sm: 'block' } }} />
    <Typography sx={{ display: { xs: 'none', sm: 'block' }, fontSize: { sm: 14, md: 16 }, fontWeight: 600, color: NAVY, lineHeight: 1.3 }}>
      Inventory Management<br />as a Service
    </Typography>
  </Box>
);

/** The illustrated left half of the sign-in page. Sized in `em` so it scales with the window. */
const LoginScene = () => (
  <Box sx={{ position: 'relative', fontSize: 'clamp(10px, min(1.45vh, 1vw), 17px)', display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%' }}>
    <Box aria-hidden sx={{ position: 'absolute', top: '-6%', right: '-14%', width: '78%', zIndex: 0, opacity: 0.95, animation: `${shimmer} 9s ease-in-out infinite`, ...reduced }}>
      <WorldMap />
    </Box>

    <Box sx={{ position: 'relative', zIndex: 1, maxWidth: '52em' }}>
      <Typography component="h2" sx={{ ...enter(1), fontSize: '3.05em', textShadow: '0 2px 18px rgba(244,248,254,.9)', fontWeight: 800, lineHeight: 1.08, letterSpacing: '-0.035em', color: '#0B1E45' }}>
        Smart Inventory Management<br />for{' '}
        <Box component="span" sx={{ textShadow: 'none', background: `linear-gradient(90deg, ${ORANGE}, #FF9A3D)`, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>
          Every Business
        </Box>
      </Typography>
      <Typography sx={{ ...enter(2), fontSize: '1.22em', color: '#1F2F4E', mt: '0.7em', lineHeight: 1.5, maxWidth: '29em' }}>
        A powerful, scalable and secure inventory solution provided by SensoVibe for multiple companies.
      </Typography>
      <Box sx={{ display: 'flex', gap: '0.9em', mt: '1.6em' }}>
        {FEATURES.map((f, i) => <FeatureTile key={f.label} {...f} i={i} />)}
      </Box>
    </Box>

    <Box sx={{ ...enter(6), position: 'relative', zIndex: 1, flex: 1, minHeight: 0, display: 'flex', alignItems: 'flex-end', pt: '2.6em', pl: '0.5em' }}>
      <Laptop />
    </Box>
  </Box>
);

export default LoginScene;
