import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Code 128 bars as inline SVG markup (works for any letters / digits). */
const barcodeSvg = (text) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  JsBarcode(svg, text, { format: 'CODE128', displayValue: false, margin: 0, height: 40, width: 1.4 });
  svg.setAttribute('preserveAspectRatio', 'none');
  return svg.outerHTML;
};

export const LABEL_LAYOUTS = {
  sheet: { label: 'A4 sheet · 3 × 8 (63.5 × 33.9 mm)', page: 'A4', margin: '13mm 7mm', cols: 3, w: '63.5mm', h: '33.9mm', gap: '0 2.5mm' },
  roll: { label: 'Label printer · 50 × 25 mm', page: '50mm 25mm', margin: '0', cols: 1, w: '50mm', h: '25mm', gap: '0' },
};

/**
 * Opens a print-ready window of part labels: name, value, rack position, a Code 128 barcode of
 * the part's own barcode (or its item code) and a QR code that opens the part in the app.
 * Every one of those scans straight back to the part from the app's Scan window.
 */
export async function printPartLabels(parts, { layout = 'sheet', copies = 1 } = {}) {
  const win = window.open('', '_blank', 'width=900,height=720');
  if (!win) throw new Error('Allow pop-ups to print labels.');
  win.document.write('<p style="font-family:system-ui;padding:24px">Preparing labels…</p>');
  const L = LABEL_LAYOUTS[layout] || LABEL_LAYOUTS.sheet;
  const cells = [];
  for (const p of parts) {
    const code = p.barcode || p.itemCode || String(p.id);
    const qr = await QRCode.toDataURL(`${window.location.origin}/components?component=${p.id}`,
      { margin: 0, width: 140, errorCorrectionLevel: 'M' });
    const where = [p.rackNo && `Rack ${p.rackNo}`, p.shelfNo && `S${p.shelfNo}`, p.binNo && `B${p.binNo}`].filter(Boolean).join(' · ');
    const sub = [p.value, p.type].filter(Boolean).join(' · ');
    const cell = `
      <div class="label">
        <div class="top">
          <div class="txt">
            <div class="name">${esc(p.componentName)}</div>
            ${sub ? `<div class="sub">${esc(sub)}</div>` : ''}
            <div class="meta">${esc(p.itemCode || '')}${where ? ` · ${esc(where)}` : ''}</div>
          </div>
          <img class="qr" src="${qr}" alt="" />
        </div>
        <div class="bars">${barcodeSvg(code)}</div>
        <div class="code">${esc(code)}</div>
      </div>`;
    for (let i = 0; i < Math.max(1, copies); i += 1) cells.push(cell);
  }
  win.document.open();
  win.document.write(`<!doctype html><html><head><meta charset="utf-8" />
    <title>Part labels (${cells.length})</title>
    <style>
      @page { size: ${L.page}; margin: ${L.margin}; }
      * { box-sizing: border-box; }
      body { font-family: Inter, system-ui, sans-serif; margin: 0; color: #1e2329; }
      header { display: flex; justify-content: space-between; align-items: center; padding: 12px; gap: 12px; }
      header h1 { font-size: 16px; margin: 0; }
      header button { font: inherit; padding: 8px 14px; border-radius: 8px; border: 0; background: #22497f; color: #fff; cursor: pointer; }
      .grid { display: grid; grid-template-columns: repeat(${L.cols}, ${L.w}); gap: ${L.gap}; }
      .label { width: ${L.w}; height: ${L.h}; padding: 1.6mm 2mm; display: flex; flex-direction: column; gap: 0.6mm;
               border: 0.2mm dashed #c9c7c1; border-radius: 1.5mm; break-inside: avoid; overflow: hidden; }
      .top { display: flex; gap: 1.5mm; min-height: 0; flex: 1; }
      .txt { flex: 1; min-width: 0; line-height: 1.15; }
      .name { font-weight: 700; font-size: 8pt; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
      .sub, .meta { font-size: 6pt; color: #6b7280; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .meta { color: #22497f; font-weight: 600; }
      .qr { width: 11mm; height: 11mm; flex: none; }
      .bars { height: 6.5mm; }
      .bars svg { width: 100%; height: 100%; display: block; }
      .code { font-family: ui-monospace, Consolas, monospace; font-size: 6pt; text-align: center; letter-spacing: 0.4pt; }
      @media print { header { display: none; } .label { border-color: transparent; } }
    </style></head><body>
    <header><h1>${cells.length} label${cells.length === 1 ? '' : 's'} · ${esc(L.label)}</h1>
      <button id="sv-print">Print</button></header>
    <div class="grid">${cells.join('')}</div>
    </body></html>`);
  win.document.close();
  // Wired from here: inline onclick handlers are blocked by the Content-Security-Policy.
  win.document.getElementById('sv-print')?.addEventListener('click', () => win.print());
}
