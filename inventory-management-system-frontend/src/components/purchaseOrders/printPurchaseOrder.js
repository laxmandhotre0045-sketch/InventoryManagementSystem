import { formatCurrency } from '../../utils/currency';
import { fmtDate, statusMeta } from './poStatus';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Opens a print-ready purchase order in a new window. */
export const printPurchaseOrder = (po, companyName, company = {}) => {
  const s = po.summary;
  const rows = po.lines.map((l, i) => `
    <tr><td>${i + 1}</td><td><b>${esc(l.componentName)}</b><div class="muted">${esc(l.itemCode)}</div></td>
    <td class="r">${l.quantity} ${esc(l.unit || '')}</td><td class="r">${formatCurrency(l.unitPrice)}</td>
    <td class="r">${l.taxPercent ?? 0}%</td><td class="r">${formatCurrency(l.lineTotal)}</td></tr>`).join('');
  const html = `<!doctype html><html><head><title>${esc(s.poNumber)}</title><style>
    body{font-family:Segoe UI,Arial,sans-serif;color:#1E2329;margin:32px;font-size:13px}
    .top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #22497F;padding-bottom:14px}
    h1{margin:0;font-size:22px;color:#22497F;letter-spacing:.04em}.muted{color:#6B7280;font-size:11px}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:18px 0}
    .box{border:1px solid #EAE8E3;border-radius:8px;padding:12px}.box h3{margin:0 0 6px;font-size:11px;text-transform:uppercase;color:#6B7280;letter-spacing:.08em}
    table{width:100%;border-collapse:collapse}th{background:#22497F;color:#fff;text-align:left;padding:8px;font-size:11px;text-transform:uppercase}
    td{padding:8px;border-bottom:1px solid #EAE8E3;vertical-align:top}.r{text-align:right}
    .tot{width:280px;margin-left:auto;margin-top:12px}.tot div{display:flex;justify-content:space-between;padding:4px 0}
    .grand{font-size:16px;font-weight:700;border-top:2px solid #22497F;margin-top:4px;padding-top:8px!important}
    .sign{margin-top:60px;display:flex;justify-content:space-between}.sign div{border-top:1px solid #9CA3AF;width:220px;text-align:center;padding-top:6px;color:#6B7280}
    @media print{body{margin:12mm}}</style></head><body>
    <div class="top"><div>${company.logoUrl ? `<img src="${esc(company.logoUrl)}" alt="" style="max-height:54px;max-width:220px;display:block;margin-bottom:8px">` : ''}
    <h1>PURCHASE ORDER</h1><div style="font-weight:600;margin-top:2px">${esc(companyName || '')}</div>
    ${company.address ? `<div class="muted">${esc(company.address)}</div>` : ''}
    ${[company.phone, company.email].filter(Boolean).length ? `<div class="muted">${esc([company.phone, company.email].filter(Boolean).join(' · '))}</div>` : ''}
    ${company.taxNumber ? `<div class="muted">GSTIN / Tax no: ${esc(company.taxNumber)}</div>` : ''}</div>
    <div style="text-align:right"><div style="font-size:18px;font-weight:700">${esc(s.poNumber)}</div>
    <div class="muted">Date: ${fmtDate(s.orderDate)}</div><div class="muted">Expected: ${fmtDate(s.expectedDate)}</div>
    <div class="muted">Status: ${esc(statusMeta(s.status).label)}</div></div></div>
    <div class="grid"><div class="box"><h3>Supplier</h3><b>${esc(s.supplierName || '—')}</b>
      ${po.supplierContact ? `<div>Attn: ${esc(po.supplierContact)}</div>` : ''}${po.supplierAddress ? `<div>${esc(po.supplierAddress)}</div>` : ''}
      ${po.supplierEmail ? `<div>${esc(po.supplierEmail)}</div>` : ''}${po.supplierPhone ? `<div>${esc(po.supplierPhone)}</div>` : ''}
      ${po.supplierTaxNumber ? `<div>GSTIN: ${esc(po.supplierTaxNumber)}</div>` : ''}</div>
    <div class="box"><h3>Deliver to</h3><b>${esc(po.warehouseName || 'Main store')}</b>
      ${po.notes ? `<div style="margin-top:6px" class="muted">${esc(po.notes)}</div>` : ''}</div></div>
    <table><thead><tr><th>#</th><th>Item</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Tax</th><th class="r">Amount</th></tr></thead>
    <tbody>${rows}</tbody></table>
    <div class="tot"><div><span>Subtotal</span><span>${formatCurrency(po.subtotal)}</span></div>
    <div><span>Tax</span><span>${formatCurrency(po.taxAmount)}</span></div>
    <div class="grand"><span>Total</span><span>${formatCurrency(s.total)}</span></div></div>
    <div class="sign"><div>Prepared by ${esc(po.createdBy || '')}</div><div>Approved by ${esc(po.approvedBy || '')}</div></div>
    </body></html>`;
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(html);
  w.document.close();
  // Printed from here rather than an inline script, which the Content-Security-Policy blocks.
  w.focus();
  setTimeout(() => w.print(), 300);
};
