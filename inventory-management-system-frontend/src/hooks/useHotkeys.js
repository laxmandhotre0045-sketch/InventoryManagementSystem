import { useEffect, useRef } from 'react';

/**
 * Global keyboard shortcuts, Linear-style.
 *
 *   useHotkeys({
 *     'mod+k': { handler: openPalette, allowInInputs: true },
 *     'g d':   () => navigate('/dashboard'),
 *     '?':     openHelp,
 *   });
 *
 * Key syntax
 *  - A single key:      'k', '?', '/', 'escape'
 *  - A modifier chord:  'mod+k'  (mod = Ctrl on Windows/Linux, ⌘ on macOS)
 *  - A two-key sequence: 'g d'   (press g, release, then d within SEQUENCE_MS)
 *
 * Shortcuts are ignored while the user is typing in an input, textarea, select or
 * contenteditable, or while focus is inside a dialog — unless the binding sets
 * `allowInInputs`. Plain-key bindings never
 * fire when Ctrl/⌘/Alt is held, so browser shortcuts like Ctrl+C keep working.
 *
 * The bindings object may be recreated every render; the latest one is always used
 * without re-attaching the listener.
 */

// How long the first key of a sequence ("g") waits for its partner.
const SEQUENCE_MS = 1000;

const isTypingTarget = (el) => {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
};

/** Normalise a binding value to { handler, allowInInputs }. */
const toBinding = (value) => (typeof value === 'function' ? { handler: value, allowInInputs: false } : value);

/** True on macOS / iOS, where the command key plays Ctrl's role. */
export const isMac = typeof navigator !== 'undefined'
  && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');

/** Display label for the platform's modifier key. */
export const modKeyLabel = isMac ? '⌘' : 'Ctrl';

export default function useHotkeys(bindings, enabled = true) {
  const bindingsRef = useRef(bindings);
  useEffect(() => {
    bindingsRef.current = bindings;
  });

  useEffect(() => {
    if (!enabled) return undefined;

    let pendingPrefix = null; // first key of a possible sequence, e.g. 'g'
    let pendingTimer = null;
    const clearPending = () => {
      pendingPrefix = null;
      clearTimeout(pendingTimer);
    };

    const onKeyDown = (e) => {
      if (e.defaultPrevented || e.isComposing || e.repeat) return;
      const map = bindingsRef.current || {};
      const key = (e.key || '').toLowerCase();
      if (!key || key === 'shift' || key === 'control' || key === 'meta' || key === 'alt') return;
      // Inside an open dialog counts as "busy" too, so "g c" can never navigate away
      // from a half-filled form.
      const typing = isTypingTarget(e.target) || Boolean(e.target?.closest?.('[role="dialog"]'));

      const fire = (combo) => {
        const binding = map[combo] && toBinding(map[combo]);
        if (!binding?.handler) return false;
        if (typing && !binding.allowInInputs) return false;
        e.preventDefault();
        binding.handler(e);
        return true;
      };

      // Modifier chords (Ctrl/⌘ + key). Alt is left alone for the OS / browser.
      if (e.ctrlKey || e.metaKey) {
        clearPending();
        fire(`mod+${key}`);
        return;
      }
      if (e.altKey) {
        clearPending();
        return;
      }

      // Second half of a sequence: "g" was pressed a moment ago.
      if (pendingPrefix) {
        const prefix = pendingPrefix;
        clearPending();
        if (fire(`${prefix} ${key}`)) return;
      }

      // Single-key binding.
      if (fire(key)) return;

      // Could this key start a sequence? Remember it briefly.
      if (!typing && Object.keys(map).some((combo) => combo.startsWith(`${key} `))) {
        pendingPrefix = key;
        pendingTimer = setTimeout(clearPending, SEQUENCE_MS);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearPending();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [enabled]);
}
