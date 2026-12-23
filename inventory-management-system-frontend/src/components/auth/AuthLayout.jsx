import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Link, Typography } from '@mui/material';
import { keyframes } from '@mui/system';
import {
  PackageCheck, AlertTriangle, ClipboardList, ArrowDownLeft, ArrowUpRight, Warehouse, ShieldCheck, FileSpreadsheet,
} from 'lucide-react';
import BrandLogo from '../ui/BrandLogo';
import { colors } from '../../theme/tokens';
import { APP_VERSION, enter, reduced } from './authStyles';


// ---- motion -----------------------------------------------------------------------
const orbit = keyframes`0% { transform: translate(0, 0) scale(1); } 50% { transform: translate(4%, -6%) scale(1.08); } 100% { transform: translate(0, 0) scale(1); }`;
const draw = keyframes`from { stroke-dashoffset: 900; } to { stroke-dashoffset: 0; }`;
const fillIn = keyframes`from { opacity: 0; } to { opacity: 1; }`;
const pulse = keyframes`0% { box-shadow: 0 0 0 0 rgba(52,211,153,.55); } 70% { box-shadow: 0 0 0 8px rgba(52,211,153,0); } 100% { box-shadow: 0 0 0 0 rgba(52,211,153,0); }`;
const toastIn = keyframes`0% { opacity: 0; transform: translateY(10px) scale(.97); } 12%, 88% { opacity: 1; transform: none; } 100% { opacity: 0; transform: translateY(-6px); }`;
const grow = keyframes`from { transform: scaleY(0); } to { transform: scaleY(1); }`;


const NAVY = '#0B1730';
const INK = 'rgba(226,236,255,.92)';
const INK_SOFT = 'rgba(203,216,240,.66)';
const GLASS = 'rgba(255,255,255,.055)';
const GLASS_LINE = 'rgba(255,255,255,.11)';

/** Counts up to `to` once, for the preview tiles. */
const useCountUp = (to, ms = 1400) => {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setV(to); return undefined; }
    let raf;
    const t0 = performance.now();
    const step = (t) => {
      const p = Math.min(1, (t - t0) / ms);
      setV(Math.round(to * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return v;
};

const Tile = ({ icon: Icon, label, value, delta, tone }) => {
  const n = useCountUp(value);
  return (
    <Box sx={{ p: '0.85em', borderRadius: '0.8em', bgcolor: GLASS, border: `1px solid ${GLASS_LINE}`, minWidth: 0 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: '0.45em', mb: '0.5em' }}>
        <Box sx={{ width: '1.7em', height: '1.7em', borderRadius: '0.5em', display: 'grid', placeItems: 'center', bgcolor: `${tone}26`, color: tone }}>
          <Icon size="0.95em" />
        </Box>
        <Typography sx={{ fontSize: '0.72em', color: INK_SOFT, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</Typography>
      </Box>
      <Typography sx={{ fontSize: '1.45em', fontWeight: 800, color: '#fff', letterSpacing: '-0.02em', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
        {n.toLocaleString('en-IN')}
      </Typography>
      <Typography sx={{ fontSize: '0.66em', color: tone, fontWeight: 700, mt: '0.35em' }}>{delta}</Typography>
    </Box>
  );
};

// Stock-in vs stock-out bars for the mini chart (illustrative, fixed so renders stay pure).
const BARS = [38, 52, 44, 66, 58, 74, 62, 81, 70, 88, 79, 94];
const LINE = 'M0,92 C30,86 50,70 80,72 C110,74 130,52 160,50 C190,48 210,60 240,44 C270,28 290,34 320,22 C345,12 365,16 380,8';

const EVENTS = [
  { icon: ArrowDownLeft, text: 'PO-1042 received', sub: '+240 pcs · Main store', tone: '#34D399' },
  { icon: ArrowUpRight, text: 'Issued to Project Atlas', sub: '−36 pcs · Rack B-04', tone: '#60A5FA' },
  { icon: AlertTriangle, text: 'Reorder suggested', sub: 'LM358 below minimum', tone: '#FBBF24' },
];

/** A small, live-feeling product preview built in code — crisp at any size and in both themes. */
const ProductPreview = () => {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 3200);
    return () => clearInterval(t);
  }, []);
  const ev = EVENTS[tick % EVENTS.length];

  return (
    <Box sx={{ position: 'relative', ...enter(3) }}>
      <Box sx={{
        borderRadius: '1.1em', p: '1.1em', bgcolor: 'rgba(255,255,255,.045)', border: `1px solid ${GLASS_LINE}`,
        backdropFilter: 'blur(14px)', boxShadow: '0 2.5em 5em -2em rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.08)',
      }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: '0.9em' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '0.5em' }}>
            <Box sx={{ display: 'flex', gap: '0.3em' }}>
              {['#F87171', '#FBBF24', '#34D399'].map((c) => <Box key={c} sx={{ width: '0.55em', height: '0.55em', borderRadius: '50%', bgcolor: c, opacity: 0.85 }} />)}
            </Box>
            <Typography sx={{ fontSize: '0.78em', color: INK, fontWeight: 700, ml: '0.4em' }}>Stock overview</Typography>
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '0.4em', px: '0.6em', py: '0.2em', borderRadius: 999, bgcolor: 'rgba(52,211,153,.12)' }}>
            <Box sx={{ width: '0.45em', height: '0.45em', borderRadius: '50%', bgcolor: '#34D399', animation: `${pulse} 2s infinite`, ...reduced }} />
            <Typography sx={{ fontSize: '0.66em', color: '#6EE7B7', fontWeight: 700, letterSpacing: '0.06em' }}>LIVE</Typography>
          </Box>
        </Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.6em', mb: '0.9em' }}>
          <Tile icon={PackageCheck} label="Items in stock" value={12480} delta="▲ 4.2% this week" tone="#34D399" />
          <Tile icon={AlertTriangle} label="Below minimum" value={18} delta="6 already on order" tone="#FBBF24" />
          <Tile icon={ClipboardList} label="Open orders" value={27} delta="₹4.8L to receive" tone="#60A5FA" />
        </Box>

        <Box sx={{ position: 'relative', borderRadius: '0.8em', bgcolor: GLASS, border: `1px solid ${GLASS_LINE}`, p: '0.8em 0.9em 0.6em' }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: '0.4em' }}>
            <Typography sx={{ fontSize: '0.7em', color: INK_SOFT, fontWeight: 600 }}>Stock movement · last 12 weeks</Typography>
            <Box sx={{ display: 'flex', gap: '0.8em' }}>
              {[['In', '#60A5FA'], ['Value', '#2DD4BF']].map(([l, c]) => (
                <Box key={l} sx={{ display: 'flex', alignItems: 'center', gap: '0.3em' }}>
                  <Box sx={{ width: '0.5em', height: '0.5em', borderRadius: '0.15em', bgcolor: c }} />
                  <Typography sx={{ fontSize: '0.64em', color: INK_SOFT }}>{l}</Typography>
                </Box>
              ))}
            </Box>
          </Box>
          <Box sx={{ position: 'relative', height: '6.2em' }}>
            <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'flex-end', gap: '4%', px: '1%' }}>
              {BARS.map((h, i) => (
                <Box key={i} sx={{
                  flex: 1, height: `${h}%`, borderRadius: '0.25em 0.25em 0.1em 0.1em', transformOrigin: 'bottom',
                  background: 'linear-gradient(180deg, rgba(96,165,250,.55), rgba(96,165,250,.12))',
                  animation: `${grow} .8s cubic-bezier(.2,.7,.2,1) both`, animationDelay: `${0.5 + i * 0.05}s`, ...reduced,
                }} />
              ))}
            </Box>
            <Box component="svg" viewBox="0 0 380 100" preserveAspectRatio="none" sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
              <defs>
                <linearGradient id="svAuthArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2DD4BF" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#2DD4BF" stopOpacity="0" />
                </linearGradient>
              </defs>
              <Box component="path" d={`${LINE} L380,100 L0,100 Z`} fill="url(#svAuthArea)" sx={{ animation: `${fillIn} 1s 1.2s both`, ...reduced }} />
              <Box component="path" d={LINE} fill="none" stroke="#2DD4BF" strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke"
                sx={{ strokeDasharray: 900, animation: `${draw} 2s .6s cubic-bezier(.4,0,.2,1) both`, ...reduced }} />
            </Box>
          </Box>
        </Box>
      </Box>

      {/* rotating activity toast */}
      <Box key={tick} sx={{
        position: 'absolute', right: '-1.2em', bottom: '-1.4em', display: 'flex', alignItems: 'center', gap: '0.65em',
        px: '0.85em', py: '0.65em', borderRadius: '0.85em', bgcolor: 'rgba(15,28,56,.92)', border: `1px solid ${GLASS_LINE}`,
        backdropFilter: 'blur(10px)', boxShadow: '0 1.2em 2.4em -1em rgba(0,0,0,.6)',
        animation: `${toastIn} 3.2s ease both`, ...reduced,
      }}>
        <Box sx={{ width: '2em', height: '2em', borderRadius: '0.6em', display: 'grid', placeItems: 'center', bgcolor: `${ev.tone}22`, color: ev.tone }}>
          <ev.icon size="1.05em" />
        </Box>
        <Box>
          <Typography sx={{ fontSize: '0.76em', fontWeight: 700, color: '#fff', lineHeight: 1.25 }}>{ev.text}</Typography>
          <Typography sx={{ fontSize: '0.66em', color: INK_SOFT, whiteSpace: 'nowrap' }}>{ev.sub}</Typography>
        </Box>
      </Box>
    </Box>
  );
};

const HIGHLIGHTS = [
  { icon: Warehouse, title: 'Every location', sub: 'Racks, bins and warehouses' },
  { icon: FileSpreadsheet, title: 'Buy & sell', sub: 'POs, sales orders, GST' },
  { icon: ShieldCheck, title: 'Secure', sub: '2FA, roles, audit trail' },
];

/** Height-driven root size: everything inside is in `em`, so the panel always fits the screen. */
const PANEL_SCALE = 'clamp(9.5px, min(1.85vh, 1.12vw), 15px)';

/**
 * The deep-navy brand panel on the left of every public account page.
 * `children` replaces the product preview (sign-up shows its benefits there instead).
 */
export const BrandPanel = ({ eyebrow, title, accent, subtitle, children }) => (
  <Box sx={{ display: { xs: 'none', md: 'flex' }, p: '14px', pr: 0, minHeight: 0 }}>
    <Box sx={{
      fontSize: PANEL_SCALE, position: 'relative', overflow: 'hidden', isolation: 'isolate', flex: 1, borderRadius: '22px',
      display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1.8em',
      px: 'clamp(1.6rem, 4.2vw, 4.5rem)', py: '2.4em', color: INK,
      background: `linear-gradient(155deg, #13284F 0%, ${NAVY} 55%, #08111F 100%)`,
    }}>
      {/* decor: glows, grid, ring */}
      <Box aria-hidden sx={{ position: 'absolute', inset: 0, zIndex: -1, pointerEvents: 'none' }}>
        <Box sx={{ position: 'absolute', width: '70%', aspectRatio: '1', top: '-30%', right: '-22%', borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(45,212,191,.28), transparent 62%)', animation: `${orbit} 16s ease-in-out infinite`, ...reduced }} />
        <Box sx={{ position: 'absolute', width: '80%', aspectRatio: '1', bottom: '-45%', left: '-30%', borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(59,130,246,.32), transparent 62%)', animation: `${orbit} 20s ease-in-out infinite reverse`, ...reduced }} />
        <Box sx={{ position: 'absolute', inset: 0, opacity: 0.5,
          backgroundImage: 'linear-gradient(rgba(255,255,255,.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.045) 1px, transparent 1px)',
          backgroundSize: '3.4em 3.4em', maskImage: 'radial-gradient(ellipse at 30% 40%, #000 20%, transparent 75%)' }} />
        <Box sx={{ position: 'absolute', width: '34em', height: '34em', right: '-12em', top: '30%', borderRadius: '50%', border: '1px solid rgba(255,255,255,.06)' }} />
        <Box sx={{ position: 'absolute', width: '24em', height: '24em', right: '-7em', top: '40%', borderRadius: '50%', border: '1px solid rgba(255,255,255,.05)' }} />
      </Box>

      <Box sx={{ ...enter(0), display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Box component="img" src="/sensovibe-logo-dark.svg" alt="SensoVibe" sx={{ height: '2.6em', display: 'block' }} />
        <Typography sx={{ fontSize: '0.72em', color: INK_SOFT, fontWeight: 600, letterSpacing: '0.04em' }}>Inventory OS</Typography>
      </Box>

      <Box sx={{ maxWidth: '36em', width: '100%' }}>
        {eyebrow && (
          <Box sx={{ ...enter(1), display: 'inline-flex', alignItems: 'center', gap: '0.5em', px: '0.8em', py: '0.32em', mb: '1em',
            borderRadius: 999, bgcolor: 'rgba(255,255,255,.06)', border: `1px solid ${GLASS_LINE}` }}>
            <Box sx={{ width: '0.45em', height: '0.45em', borderRadius: '50%', bgcolor: '#2DD4BF' }} />
            <Typography sx={{ fontSize: '0.7em', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: INK_SOFT }}>{eyebrow}</Typography>
          </Box>
        )}
        <Typography component="h2" sx={{ ...enter(2), fontSize: '2.75em', fontWeight: 800, lineHeight: 1.07, letterSpacing: '-0.035em', color: '#fff' }}>
          {title}{' '}
          {accent && (
            <Box component="span" sx={{ background: 'linear-gradient(90deg, #93C5FD, #5EEAD4)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>
              {accent}
            </Box>
          )}
        </Typography>
        {subtitle && (
          <Typography sx={{ ...enter(2), fontSize: '1.02em', color: INK_SOFT, mt: '0.8em', lineHeight: 1.6, maxWidth: '31em' }}>{subtitle}</Typography>
        )}
        <Box sx={{ mt: '2.2em', mr: '1.2em' }}>{children ?? <ProductPreview />}</Box>
      </Box>

      <Box sx={{ ...enter(5), display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '1em', pt: '1.4em', borderTop: `1px solid ${GLASS_LINE}`, maxWidth: '40em' }}>
        {HIGHLIGHTS.map((h) => (
          <Box key={h.title} sx={{ display: 'flex', gap: '0.65em', alignItems: 'flex-start', minWidth: 0 }}>
            <Box sx={{ width: '2.1em', height: '2.1em', flexShrink: 0, borderRadius: '0.6em', display: 'grid', placeItems: 'center', bgcolor: 'rgba(255,255,255,.07)', color: '#93C5FD' }}>
              <h.icon size="1.05em" />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontSize: '0.84em', fontWeight: 700, color: '#fff' }}>{h.title}</Typography>
              <Typography sx={{ fontSize: '0.74em', color: INK_SOFT, lineHeight: 1.4 }}>{h.sub}</Typography>
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  </Box>
);

/**
 * Split page for every public account screen: brand panel on the left, the form on a clean
 * surface on the right with a top bar (switch link) and a quiet footer.
 */
const AuthLayout = ({ panel, topLink, children, formMaxWidth = 420 }) => (
  <Box sx={{
    height: '100dvh', display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1.08fr) minmax(0, 1fr)' },
    bgcolor: colors.paper, overflow: 'hidden',
  }}>
    {panel}
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflowY: 'auto', px: { xs: 2.5, sm: 4 }, py: 2.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: { xs: 'space-between', md: 'flex-end' }, gap: 2, minHeight: 40 }}>
        <Box sx={{ display: { xs: 'block', md: 'none' } }}><BrandLogo width={150} /></Box>
        {topLink && (
          <Typography sx={{ fontSize: 13.5, color: colors.textSecondary, display: { xs: 'none', sm: 'block' } }}>
            {topLink.prompt}{' '}
            <Link component={RouterLink} to={topLink.to} underline="hover" sx={{ fontWeight: 700 }}>{topLink.label}</Link>
          </Typography>
        )}
      </Box>
      <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', py: 3, '@media (max-height: 760px)': { py: 1 } }}>
        <Box sx={{ width: '100%', maxWidth: formMaxWidth, ...enter(1) }}>{children}</Box>
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 1, color: colors.textMuted }}>
        <Typography sx={{ fontSize: 12 }}>© 2026 SensoVibe Reliability Pvt. Ltd.</Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
          <ShieldCheck size={13} />
          <Typography sx={{ fontSize: 12 }}>Encrypted connection · {APP_VERSION}</Typography>
        </Box>
      </Box>
    </Box>
  </Box>
);

/** Heading block used at the top of each form. */
export const AuthHeading = ({ icon: Icon, kicker, title, subtitle, tone = colors.primary }) => (
  <Box sx={{ mb: 3 }}>
    {Icon && (
      <Box sx={{
        width: 46, height: 46, borderRadius: '13px', display: 'grid', placeItems: 'center', mb: 2, color: '#fff',
        '@media (max-height: 760px)': { display: 'none' },
        background: `linear-gradient(135deg, ${tone}, #2DD4BF)`, boxShadow: '0 10px 22px -10px rgba(36,84,197,.7)',
      }}>
        <Icon size={22} />
      </Box>
    )}
    {kicker && <Typography sx={{ fontSize: 13, fontWeight: 600, color: colors.textMuted, mb: 0.5 }}>{kicker}</Typography>}
    <Typography component="h1" sx={{ fontSize: { xs: 26, sm: 30 }, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.15 }}>{title}</Typography>
    {subtitle && <Typography sx={{ fontSize: 14.5, color: colors.textSecondary, mt: 1, lineHeight: 1.55 }}>{subtitle}</Typography>}
  </Box>
);

export default AuthLayout;
