import { useEffect, useRef } from 'react';

/**
 * Listens for a USB barcode / QR / RFID reader. These "keyboard wedge" readers type the
 * scanned text very fast (a few ms per character) and press Enter. People never type
 * 4+ characters that fast, so a burst like that ending in Enter is treated as a scan.
 *
 *   useScanner((text) => ..., { enabled: true });
 *
 * Works whether or not a text box has focus. When it fires, the Enter is swallowed so a
 * focused search box doesn't also act on it.
 */
const MAX_GAP_MS = 50;  // longest pause between two characters of one scan
const MIN_LENGTH = 4;   // shortest text treated as a scan

export default function useScanner(onScan, { enabled = true } = {}) {
  const cb = useRef(onScan);
  // Keep the latest callback without re-binding the listener on every render.
  useEffect(() => { cb.current = onScan; });

  useEffect(() => {
    if (!enabled) return undefined;
    let buf = '';
    let last = 0;
    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const now = performance.now();
      if (e.key === 'Enter') {
        const text = buf;
        buf = '';
        if (text.length >= MIN_LENGTH && now - last < MAX_GAP_MS * 3) {
          e.preventDefault();
          e.stopPropagation();
          cb.current?.(text.trim());
        }
        return;
      }
      if (e.key.length !== 1) return; // Shift, arrows, F-keys…
      if (now - last > MAX_GAP_MS) buf = ''; // too slow: a new sequence starts here
      buf += e.key;
      last = now;
    };
    // Capture phase, so we see the keys before inputs and page shortcuts do.
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [enabled]);
}

/**
 * Work out what a scanned text points at. Returns one of:
 *   { kind: 'component', id }                 — ?component=ID link
 *   { kind: 'slot', rack, shelf, bin }        — QR label link, or a drawer code "A1-S3-B2"
 *   { kind: 'rack', rack }                    — ?rack=CODE link without a drawer
 *   { kind: 'text', text }                    — anything else (item code, name, RFID UID…)
 */
export function parseScan(text) {
  const t = String(text || '').trim();
  try {
    const u = new URL(t);
    const id = u.searchParams.get('component');
    if (id) return { kind: 'component', id: Number(id) };
    const rack = u.searchParams.get('rack');
    const shelf = Number(u.searchParams.get('shelf'));
    const bin = Number(u.searchParams.get('bin'));
    if (rack && shelf && bin) return { kind: 'slot', rack, shelf, bin };
    if (rack) return { kind: 'rack', rack };
  } catch { /* not a URL */ }
  const m = /^(.+)-S(\d+)-B(\d+)$/i.exec(t);
  if (m) return { kind: 'slot', rack: m[1], shelf: Number(m[2]), bin: Number(m[3]) };
  return { kind: 'text', text: t };
}
