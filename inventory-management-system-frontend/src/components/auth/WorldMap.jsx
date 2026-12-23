import { Box } from '@mui/material';
import { keyframes } from '@mui/system';
import { reduced } from './authStyles';

// Equirectangular projection onto a 1000 x 500 canvas.
const px = ([lon, lat]) => [((lon + 180) * 1000) / 360, ((90 - lat) * 500) / 180];
const poly = (pts) => `M${pts.map((p) => px(p).map((n) => n.toFixed(1)).join(',')).join(' L')} Z`;

// Simplified continent outlines (lon, lat) — decorative, filled with a dot pattern.
const LAND = [
  // North America
  [[-168, 66], [-160, 71], [-140, 70], [-120, 72], [-95, 73], [-80, 73], [-62, 66], [-55, 52], [-66, 45], [-70, 42], [-76, 35], [-81, 30],
    [-80, 25], [-82, 28], [-90, 29], [-97, 26], [-97, 20], [-94, 18], [-88, 15], [-83, 9], [-78, 8], [-85, 12], [-92, 15], [-105, 20],
    [-110, 24], [-115, 31], [-118, 34], [-124, 40], [-124, 48], [-130, 55], [-140, 59], [-152, 58], [-165, 60]],
  // Greenland
  [[-55, 60], [-45, 60], [-20, 70], [-20, 80], [-40, 83], [-65, 80], [-70, 77], [-55, 70]],
  // South America
  [[-78, 8], [-72, 12], [-62, 10], [-50, 0], [-35, -5], [-38, -13], [-40, -22], [-48, -27], [-58, -38], [-65, -42], [-68, -55], [-75, -50],
    [-73, -40], [-71, -30], [-70, -18], [-76, -14], [-81, -5], [-80, 1]],
  // Eurasia
  [[-10, 36], [-9, 43], [-2, 44], [-5, 48], [2, 51], [8, 54], [6, 58], [12, 65], [20, 70], [30, 71], [45, 68], [60, 70], [80, 73], [100, 77],
    [115, 74], [140, 72], [160, 70], [180, 68], [180, 64], [165, 60], [160, 55], [142, 52], [140, 45], [130, 42], [127, 38], [122, 30],
    [120, 24], [110, 20], [108, 12], [104, 9], [100, 13], [98, 8], [103, 1], [98, 4], [95, 16], [90, 22], [80, 15], [77, 8], [73, 18],
    [67, 25], [57, 25], [56, 27], [50, 30], [48, 29], [55, 22], [58, 18], [52, 15], [44, 12], [38, 20], [34, 28], [35, 36], [28, 36],
    [26, 40], [23, 36], [20, 40], [15, 40], [12, 44], [8, 44], [3, 42], [0, 39], [-5, 36]],
  // Africa
  [[-17, 21], [-17, 15], [-12, 8], [-8, 4], [5, 4], [9, 4], [10, -2], [13, -8], [12, -18], [15, -27], [18, -34], [25, -34], [33, -27],
    [35, -20], [40, -15], [40, -5], [51, 12], [44, 11], [38, 18], [33, 30], [25, 32], [20, 31], [11, 33], [10, 37], [0, 36], [-6, 36],
    [-10, 30], [-15, 27]],
  // Australia
  [[113, -22], [114, -34], [118, -35], [130, -32], [138, -35], [146, -39], [150, -37], [153, -28], [153, -25], [146, -19], [142, -11],
    [136, -12], [131, -11], [122, -17]],
  // Great Britain, Japan, Indonesia, Madagascar, New Zealand
  [[-6, 50], [2, 51], [0, 53], [-2, 56], [-5, 58], [-6, 56], [-3, 54], [-5, 52]],
  [[130, 31], [135, 34], [141, 36], [142, 40], [141, 43], [145, 44], [140, 38], [135, 35]],
  [[95, 5], [106, -6], [115, -8], [125, -8], [118, -3], [110, -2], [104, -1]],
  [[44, -25], [47, -25], [50, -15], [49, -12], [44, -17]],
  [[166, -46], [172, -41], [175, -37], [178, -38], [173, -44], [168, -47]],
];

// Hub in India, routes out to the other pins.
const HUB = [78, 21];
const PINS = [[-98, 39], [-48, -12], [10, 50], [22, 2], [139, 36], [134, -25], [37, 56]];

const arc = (a, b) => {
  const [x1, y1] = px(a);
  const [x2, y2] = px(b);
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2 - Math.hypot(x2 - x1, y2 - y1) * 0.28;
  return `M${x1.toFixed(1)},${y1.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
};

const flow = keyframes`to { stroke-dashoffset: -40; }`;
const drawIn = keyframes`from { stroke-dashoffset: 1400; } to { stroke-dashoffset: 0; }`;
const ping = keyframes`0% { transform: scale(.4); opacity: .8; } 100% { transform: scale(2.6); opacity: 0; }`;
const drop = keyframes`0% { transform: translateY(-14px); opacity: 0; } 60% { transform: translateY(2px); opacity: 1; } 100% { transform: none; opacity: 1; }`;

/** Pin marker (a teardrop) drawn so its tip sits on (0,0). */
const Pin = ({ at, delay, hub }) => {
  const [x, y] = px(at);
  return (
    <g transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`}>
      <Box component="circle" r={hub ? 7 : 5} fill={hub ? '#F47B20' : '#FFFFFF'} sx={{
        transformBox: 'fill-box', transformOrigin: 'center', animation: `${ping} 2.4s ${delay}s ease-out infinite`, ...reduced,
      }} opacity="0" />
      <Box component="g" sx={{ animation: `${drop} .7s ${0.6 + delay * 0.3}s cubic-bezier(.2,.8,.2,1) both`, ...reduced }}>
        <path d="M0,0 C-3,-6 -8,-10 -8,-16 A8,8 0 1 1 8,-16 C8,-10 3,-6 0,0 Z"
          fill={hub ? '#F47B20' : '#FFFFFF'} stroke={hub ? '#FFFFFF' : '#2F6BD8'} strokeWidth="1.6" />
        <circle cy="-16" r="3.2" fill={hub ? '#FFFFFF' : '#2F6BD8'} />
      </Box>
    </g>
  );
};

/** Dotted world map with pins and animated supply routes. Purely decorative. */
const WorldMap = ({ sx }) => (
  <Box component="svg" viewBox="0 20 1000 440" aria-hidden sx={{ display: 'block', width: '100%', height: 'auto', overflow: 'visible', ...sx }}>
    <defs>
      <pattern id="svDots" width="7" height="7" patternUnits="userSpaceOnUse">
        <circle cx="3.5" cy="3.5" r="1.9" fill="#3D7BE0" />
      </pattern>
      <radialGradient id="svMapFade" cx="55%" cy="45%" r="60%">
        <stop offset="0%" stopColor="#fff" stopOpacity="1" />
        <stop offset="100%" stopColor="#fff" stopOpacity="0.15" />
      </radialGradient>
      <mask id="svMapMask"><rect x="0" y="0" width="1000" height="500" fill="url(#svMapFade)" /></mask>
      <linearGradient id="svRoute" x1="0" x2="1">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.2" />
        <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.95" />
        <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.2" />
      </linearGradient>
    </defs>
    <g mask="url(#svMapMask)">
      {LAND.map((p, i) => <path key={i} d={poly(p)} fill="url(#svDots)" opacity="0.75" />)}
      {LAND.map((p, i) => <path key={`g${i}`} d={poly(p)} fill="#4F8BEA" opacity="0.12" />)}
    </g>
    {PINS.map((p, i) => (
      <g key={i}>
        <Box component="path" d={arc(HUB, p)} fill="none" stroke="url(#svRoute)" strokeWidth="1.4"
          sx={{ strokeDasharray: 1400, animation: `${drawIn} 1.8s ${0.4 + i * 0.15}s cubic-bezier(.4,0,.2,1) both`, ...reduced }} />
        <Box component="path" d={arc(HUB, p)} fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round"
          sx={{ strokeDasharray: '3 37', animation: `${flow} ${2.2 + i * 0.25}s linear infinite`, opacity: 0.9, ...reduced }} />
      </g>
    ))}
    {PINS.map((p, i) => <Pin key={i} at={p} delay={i * 0.35} />)}
    <Pin at={HUB} delay={0} hub />
  </Box>
);

export default WorldMap;
