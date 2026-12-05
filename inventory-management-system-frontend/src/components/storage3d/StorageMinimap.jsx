import { useMemo } from 'react';
import { Box, IconButton, Tooltip, Typography } from '@mui/material';
import { Map as MapIcon, X } from 'lucide-react';
import { colors } from '../../theme/tokens';

const W = 210; // px

/**
 * Top-down floor plan of the room: every unit, where the camera stands and which way it
 * looks. Click a unit to fly to it. Units turn red / amber when alerts are on, and units
 * on the pick route get an orange ring.
 *
 * plan  — wh.getFloorPlan()      view — { x, z, tx, tz } from the scene's onView
 */
const StorageMinimap = ({
  plan, view, alerts, focused, routeCodes, open, onToggle, onPick,
}) => {
  const box = useMemo(() => {
    if (!plan) return null;
    const { minX, maxX, minZ, maxZ } = plan.room;
    const w = maxX - minX; const d = maxZ - minZ;
    return { minX, minZ, w, d, h: Math.round(Math.min(150, Math.max(90, (W * d) / w))) };
  }, [plan]);

  if (!plan || !box) return null;
  if (!open) {
    return (
      <Tooltip title="Show floor plan (M)" placement="left">
        <IconButton size="small" onClick={onToggle} aria-label="Show floor plan"
          sx={{ bgcolor: 'rgba(255,255,255,0.86)', border: `1px solid ${colors.border}`, borderRadius: '8px' }}>
          <MapIcon size={16} />
        </IconButton>
      </Tooltip>
    );
  }

  // Keep the camera marker inside the drawing even when the camera is outside the room.
  const clampX = (x) => Math.min(box.minX + box.w, Math.max(box.minX, x));
  const clampZ = (z) => Math.min(box.minZ + box.d, Math.max(box.minZ, z));
  const s = box.w / 30; // stroke/text scale in metres
  const cam = view && { x: clampX(view.x), z: clampZ(view.z) };
  // Viewing wedge: from the camera towards the point it looks at.
  const look = view && (() => {
    const r = box.w * 0.09;
    const a = Math.atan2(view.tz - view.z, view.tx - view.x); const spread = 0.42;
    return [
      `${cam.x},${cam.z}`,
      `${cam.x + Math.cos(a - spread) * r},${cam.z + Math.sin(a - spread) * r}`,
      `${cam.x + Math.cos(a + spread) * r},${cam.z + Math.sin(a + spread) * r}`,
    ].join(' ');
  })();

  return (
    <Box sx={{
      width: W, bgcolor: 'rgba(255,255,255,0.9)', backdropFilter: 'blur(10px)', border: `1px solid ${colors.border}`,
      borderRadius: '10px', overflow: 'hidden', boxShadow: '0 8px 24px -14px rgba(16,24,40,.45)',
    }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 1, py: 0.25 }}>
        <Typography sx={{ fontSize: '0.68rem', fontWeight: 650, color: colors.textSecondary }}>Floor plan</Typography>
        <IconButton size="small" onClick={onToggle} aria-label="Hide floor plan" sx={{ p: 0.25 }}><X size={13} /></IconButton>
      </Box>
      <svg
        width={W} height={box.h} viewBox={`${box.minX} ${box.minZ} ${box.w} ${box.d}`}
        preserveAspectRatio="xMidYMid meet" style={{ display: 'block' }} role="img" aria-label="Floor plan of the storage room"
      >
        <rect x={box.minX} y={box.minZ} width={box.w} height={box.d} fill="#E3EEE8" stroke="#2F6B52" strokeWidth={s * 0.25} />
        {plan.units.filter((u) => !u.stacked).map((u, i) => {
          // Units stacked on this one share its footprint: fold their alerts in.
          const above = plan.units.filter((o) => o.stacked && Math.abs(o.x - u.x) < 0.01 && Math.abs(o.z - u.z) < 0.01);
          const out = u.out + above.reduce((n, o) => n + o.out, 0);
          const low = u.low + above.reduce((n, o) => n + o.low, 0);
          const fill = alerts && out ? '#C1524A' : alerts && low ? '#C08536' : (u.color || '#1F2023');
          const codes = [u.code, ...above.map((o) => o.code)];
          const onRoute = codes.some((c) => routeCodes?.has(c));
          const isFocus = codes.includes(focused);
          return (
            <g key={u.code} transform={`translate(${u.x} ${u.z}) rotate(${-u.rot})`} style={{ cursor: 'pointer' }}
              onClick={() => onPick(u.code)}>
              <title>{codes.join(' + ')}{alerts && (out || low) ? ` — ${out} out, ${low} low` : ''}</title>
              <rect x={-u.w / 2} y={-u.d / 2} width={u.w} height={u.d} rx={s * 0.15} fill={fill}
                stroke={onRoute ? '#E08A22' : isFocus ? '#22497F' : 'rgba(0,0,0,.25)'} strokeWidth={onRoute || isFocus ? s * 0.45 : s * 0.1} />
              {/* Enlarged invisible hit area: real cabinets are only ~20 cm deep. */}
              <rect x={-u.w / 2} y={-u.d / 2 - s * 0.8} width={u.w} height={u.d + s * 1.6} fill="transparent" />
              {/* Alternate labels below / above so neighbours along a wall don't overlap. */}
              <text y={i % 2 ? -u.d / 2 - s * 0.45 : u.d / 2 + s * 1.15} textAnchor="middle" fontSize={s * 0.95} fontWeight="700" fill="#1E2329"
                style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>{u.code}</text>
            </g>
          );
        })}
        {cam && (
          <g pointerEvents="none">
            <polygon points={look} fill="rgba(34,73,127,0.22)" />
            <circle cx={cam.x} cy={cam.z} r={s * 0.55} fill="#22497F" stroke="#fff" strokeWidth={s * 0.18} />
          </g>
        )}
      </svg>
    </Box>
  );
};

export default StorageMinimap;
