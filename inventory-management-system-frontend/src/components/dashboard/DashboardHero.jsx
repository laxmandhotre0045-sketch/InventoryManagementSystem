import { Box, Typography } from '@mui/material';
import { keyframes } from '@mui/system';
import { CalendarDays } from 'lucide-react';

const float = keyframes`0%, 100% { transform: translateY(0); } 50% { transform: translateY(-8px); }`;
const floatSlow = keyframes`0%, 100% { transform: translateY(0) rotate(0deg); } 50% { transform: translateY(-5px) rotate(-2deg); }`;
const shimmer = keyframes`0% { transform: translateX(-120%) skewX(-20deg); } 100% { transform: translateX(320%) skewX(-20deg); }`;
const blob = keyframes`0%, 100% { transform: translate(0, 0) scale(1); } 50% { transform: translate(-24px, 16px) scale(1.15); }`;
const twinkle = keyframes`0%, 100% { opacity: .25; } 50% { opacity: 1; }`;

/** One isometric carton: top, left and right faces plus a tape strip. */
const Box3D = ({ x, y, s = 1, top = '#F6C77B', left = '#E0A04C', right = '#C9853A' }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M0 -14 L24 -26 L48 -14 L24 -2 Z" fill={top} />
    <path d="M0 -14 L24 -2 L24 26 L0 14 Z" fill={left} />
    <path d="M24 -2 L48 -14 L48 14 L24 26 Z" fill={right} />
    <path d="M10 -19 L34 -7 L38 -9 L14 -21 Z" fill="rgba(255,255,255,.45)" />
  </g>
);

/** Flat warehouse scene: a shelving rack stocked with cartons, a scanner tablet and a chart card. */
const WarehouseArt = () => (
  <Box component="svg" viewBox="0 0 360 230" aria-hidden sx={{ width: '100%', height: '100%', overflow: 'visible' }}>
    <defs>
      <linearGradient id="hero-card" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#FFFFFF" stopOpacity=".95" />
        <stop offset="1" stopColor="#E8F0FB" stopOpacity=".9" />
      </linearGradient>
      <linearGradient id="hero-bar" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#5EEAD4" />
        <stop offset="1" stopColor="#3B82F6" />
      </linearGradient>
    </defs>
    {/* floor shadow */}
    <ellipse cx="190" cy="214" rx="150" ry="12" fill="rgba(5,15,40,.28)" />
    {/* rack */}
    <g>
      {[60, 118, 176].map((y) => <rect key={y} x="92" y={y} width="180" height="7" rx="2" fill="#B9CBEA" />)}
      <rect x="92" y="34" width="8" height="178" rx="2" fill="#DCE7F7" />
      <rect x="264" y="34" width="8" height="178" rx="2" fill="#DCE7F7" />
    </g>
    {/* stock on shelves */}
    <Box component="g" sx={{ animation: `${floatSlow} 6s ease-in-out infinite` }}>
      <Box3D x={108} y={40} s={0.75} />
      <Box3D x={150} y={40} s={0.75} top="#9AD9C4" left="#5FB89A" right="#3F9A7C" />
      <Box3D x={198} y={40} s={0.75} />
      <Box3D x={118} y={98} s={0.75} top="#B9A8F2" left="#8E78DE" right="#7360C4" />
      <Box3D x={170} y={98} s={0.75} />
      <Box3D x={120} y={156} s={0.75} top="#9AD9C4" left="#5FB89A" right="#3F9A7C" />
      <Box3D x={160} y={156} s={0.75} />
      <Box3D x={204} y={156} s={0.75} top="#F2A7A0" left="#DD7A70" right="#C25E55" />
    </Box>
    {/* floating chart card */}
    <Box component="g" sx={{ animation: `${float} 5s ease-in-out infinite` }}>
      <rect x="250" y="8" width="104" height="74" rx="12" fill="url(#hero-card)" />
      <rect x="262" y="20" width="46" height="6" rx="3" fill="#C7D5EC" />
      {[14, 26, 20, 34, 42].map((h, i) => (
        <rect key={i} x={264 + i * 17} y={72 - h} width="10" height={h} rx="3" fill="url(#hero-bar)" />
      ))}
    </Box>
    {/* floating scanner / phone */}
    <Box component="g" sx={{ animation: `${float} 4.2s ease-in-out infinite`, animationDelay: '-1.5s' }}>
      <rect x="10" y="100" width="70" height="104" rx="14" fill="#0F1D3A" />
      <rect x="16" y="108" width="58" height="80" rx="8" fill="url(#hero-card)" />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <rect key={i} x={24 + i * 6.5} y="120" width={i % 3 === 0 ? 3.5 : 2} height="28" fill="#1E2A44" />
      ))}
      <rect x="22" y="134" width="46" height="2" fill="#EF4444" opacity=".85" />
      <rect x="24" y="158" width="42" height="6" rx="3" fill="#86EFAC" />
      <rect x="24" y="169" width="28" height="5" rx="2.5" fill="#C7D5EC" />
    </Box>
    {/* sparkles */}
    {[[236, 110], [40, 70], [330, 120], [300, 196]].map(([cx, cy], i) => (
      <Box component="path" key={i} d={`M${cx} ${cy - 7} L${cx + 2} ${cy - 2} L${cx + 7} ${cy} L${cx + 2} ${cy + 2} L${cx} ${cy + 7} L${cx - 2} ${cy + 2} L${cx - 7} ${cy} L${cx - 2} ${cy - 2} Z`}
        fill="#FDE68A" sx={{ animation: `${twinkle} ${2 + i * 0.7}s ease-in-out infinite` }} />
    ))}
  </Box>
);

/**
 * Gradient welcome banner at the top of the dashboard: greeting, a status line,
 * quick stats as glass chips, the page actions, and an illustrated warehouse.
 */
const DashboardHero = ({ greeting, name, today, statusLine, stats = [], health, actions }) => (
  <Box sx={{
    position: 'relative', overflow: 'hidden', borderRadius: 4, mb: 2.5, color: '#fff',
    px: { xs: 2.5, md: 4 }, py: { xs: 2.5, md: 3 }, minHeight: { md: 210 },
    background: 'linear-gradient(120deg, #172E5C 0%, #22497F 38%, #2F6DB5 70%, #2AA5A0 120%)',
    boxShadow: '0 24px 50px -28px rgba(23,46,92,.75)',
    display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 340px' }, gap: 2, alignItems: 'center',
  }}>
    {/* decorative layers */}
    <Box sx={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.18,
      backgroundImage: 'radial-gradient(rgba(255,255,255,.9) 1px, transparent 1.2px)', backgroundSize: '18px 18px',
      maskImage: 'linear-gradient(90deg, transparent 0%, #000 55%, #000 100%)' }} />
    <Box sx={{ position: 'absolute', width: 320, height: 320, borderRadius: '50%', top: -160, right: 120, pointerEvents: 'none',
      background: 'radial-gradient(circle, rgba(250,204,21,.35), transparent 65%)', animation: `${blob} 12s ease-in-out infinite` }} />
    <Box sx={{ position: 'absolute', width: 280, height: 280, borderRadius: '50%', bottom: -170, left: -60, pointerEvents: 'none',
      background: 'radial-gradient(circle, rgba(94,234,212,.35), transparent 65%)', animation: `${blob} 15s ease-in-out infinite reverse` }} />
    <Box sx={{ position: 'absolute', top: 0, bottom: 0, width: 90, left: 0, pointerEvents: 'none',
      background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.12), transparent)', animation: `${shimmer} 7s ease-in-out infinite`,
      '@media (prefers-reduced-motion: reduce)': { animation: 'none', display: 'none' } }} />

    <Box sx={{ position: 'relative', minWidth: 0 }}>
      <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, px: 1.25, py: 0.4, borderRadius: 999, mb: 1.25,
        bgcolor: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.22)', fontSize: '0.75rem', fontWeight: 600 }}>
        <CalendarDays size={13} /> {today}
      </Box>
      <Typography variant="h1" sx={{ color: '#fff', fontSize: { xs: '1.5rem', md: '2rem' }, fontWeight: 800, letterSpacing: '-0.02em' }}>
        {greeting}, {name} <Box component="span" sx={{ display: 'inline-block', animation: `${floatSlow} 3s ease-in-out infinite` }}>👋</Box>
      </Typography>
      <Typography sx={{ mt: 0.5, color: 'rgba(255,255,255,.82)', fontSize: '0.9375rem' }}>{statusLine}</Typography>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 2 }}>
        {health != null && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: 0.75, pr: 1.5, py: 0.6, borderRadius: 999,
            bgcolor: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.22)', backdropFilter: 'blur(6px)' }}>
            <Box sx={{ width: 26, height: 26, borderRadius: '50%', display: 'grid', placeItems: 'center',
              background: `conic-gradient(#86EFAC ${health * 3.6}deg, rgba(255,255,255,.2) 0)` }}>
              <Box sx={{ width: 18, height: 18, borderRadius: '50%', bgcolor: '#22497F' }} />
            </Box>
            <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700 }}>{health}% <Box component="span" sx={{ fontWeight: 500, opacity: 0.8 }}>stock health</Box></Typography>
          </Box>
        )}
        {stats.map((s) => (
          <Box key={s.label} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, px: 1.5, py: 0.6, borderRadius: 999,
            bgcolor: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.22)', backdropFilter: 'blur(6px)' }}>
            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: s.color, boxShadow: `0 0 8px ${s.color}` }} />
            <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700 }}>{s.value} <Box component="span" sx={{ fontWeight: 500, opacity: 0.8 }}>{s.label}</Box></Typography>
          </Box>
        ))}
      </Box>
      {actions && <Box sx={{ display: 'flex', gap: 1.25, mt: 2.25, flexWrap: 'wrap' }}>{actions}</Box>}
    </Box>

    <Box sx={{ position: 'relative', height: 200, display: { xs: 'none', md: 'block' } }}>
      <WarehouseArt />
    </Box>
  </Box>
);

export default DashboardHero;
