// Tiny CSV helpers shared by the dashboard export and DataTable's "Export CSV".

// RFC 4180 quoting so names containing commas, quotes or newlines survive Excel.
export const csvCell = (value) => {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Download `rows` (an array of arrays, header first) as a CSV file. */
export const downloadCsv = (filename, rows) => {
  // BOM so Excel reads the file as UTF-8 (₹ and accented names stay intact).
  const blob = new Blob(['﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
