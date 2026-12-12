import QRCode from 'qrcode';
import { rackRows, slotCode, slotMap } from './rackModel';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Opens a print-ready sheet of drawer labels for one cabinet: part name, value, drawer
 * code and a QR code. Scanning the QR opens the 3D view with that drawer slid out.
 *
 * `onlyFilled` skips empty drawers. Labels are sized for 38 × 21 mm sticker sheets
 * (A4, 5 × 13) but print fine on plain paper too.
 */
export async function printRackLabels(rack, { onlyFilled = true } = {}) {
  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) throw new Error('Allow pop-ups to print labels.');
  win.document.write('<p style="font-family:system-ui;padding:24px">Preparing labels…</p>');

  const slots = slotMap(rack);
  const base = `${window.location.origin}/storage-3d`;
  const cells = [];
  for (const r of rackRows(rack)) {
    for (let b = 1; b <= r.n; b += 1) {
      const comps = slots.get(`${r.shelf}-${b}`)?.components || [];
      if (onlyFilled && !comps.length) continue;
      const url = `${base}?rack=${encodeURIComponent(rack.code)}&shelf=${r.shelf}&bin=${b}`;
      const qr = await QRCode.toDataURL(url, { margin: 0, width: 120, errorCorrectionLevel: 'M' });
      const c = comps[0];
      cells.push(`
        <div class="label">
          <img src="${qr}" alt="" />
          <div class="txt">
            <div class="name">${esc(c ? c.componentName : 'Empty')}</div>
            <div class="sub">${esc(c ? [c.value, c.type].filter(Boolean).join(' · ') : '')}${comps.length > 1 ? ` +${comps.length - 1}` : ''}</div>
            <div class="code">${esc(slotCode(rack.code, r.shelf, b))}</div>
          </div>
        </div>`);
    }
  }

  win.document.open();
  win.document.write(`<!doctype html><html><head><meta charset="utf-8" />
    <title>Labels · ${esc(rack.code)}</title>
    <style>
      @page { size: A4; margin: 10mm 8mm; }
      * { box-sizing: border-box; }
      body { font-family: Inter, system-ui, sans-serif; margin: 0; color: #1e2329; }
      header { display: flex; justify-content: space-between; align-items: center; padding: 12px 4px; }
      header h1 { font-size: 16px; margin: 0; }
      header button { font: inherit; padding: 8px 14px; border-radius: 8px; border: 0; background: #22497f; color: #fff; cursor: pointer; }
      .grid { display: grid; grid-template-columns: repeat(5, 38mm); gap: 1mm 2mm; }
      .label { width: 38mm; height: 21mm; border: 0.2mm dashed #c9c7c1; border-radius: 1.5mm; padding: 1.4mm; display: flex; gap: 1.4mm; align-items: center; break-inside: avoid; }
      .label img { width: 15mm; height: 15mm; flex: none; }
      .txt { min-width: 0; line-height: 1.15; }
      .name { font-weight: 700; font-size: 8.5pt; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
      .sub { font-size: 6.5pt; color: #6b7280; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .code { font-size: 6.5pt; font-weight: 600; color: #22497f; margin-top: 0.6mm; font-family: ui-monospace, Consolas, monospace; }
      @media print { header { display: none; } }
    </style></head><body>
    <header><h1>${esc(rack.code)}${rack.name ? ` · ${esc(rack.name)}` : ''} — ${cells.length} labels</h1>
      <button id="sv-print">Print</button></header>
    <div class="grid">${cells.join('') || '<p>No filled drawers to label.</p>'}</div>
    </body></html>`);
  win.document.close();
  // Wired from here: inline onclick handlers are blocked by the Content-Security-Policy.
  win.document.getElementById('sv-print')?.addEventListener('click', () => win.print());
}
