export interface PdfReportOptions {
  title: string;
  subtitle?: string;
  farmName: string;
  kpis?: Array<{ label: string; value: string }>;
  columns: string[];
  rows: Array<Array<string | number>>;
}

function escapeHtml(value: string | number): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildPrintableReportHtml(options: PdfReportOptions): string {
  const generatedAt = new Date().toLocaleString('es-CO');
  const kpiHtml =
    options.kpis && options.kpis.length > 0
      ? `<div class="kpis">${options.kpis
          .map(
            k =>
              `<div class="kpi"><div class="kpi-label">${escapeHtml(k.label)}</div><div class="kpi-val">${escapeHtml(k.value)}</div></div>`
          )
          .join('')}</div>`
      : '';

  const thead = `<tr>${options.columns.map(c => `<th>${escapeHtml(c)}</th>`).join('')}</tr>`;
  const tbody = options.rows
    .map(r => `<tr>${r.map(cell => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
    .join('');

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(options.title)} — ${escapeHtml(options.farmName)}</title>
  <style>
    @page { size: landscape; margin: 14mm; }
    body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; color: #173B33; background: #FFFDF9; margin: 0; padding: 20px; }
    .hdr { border-bottom: 2px solid #0F3D36; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end; }
    .brand { font-size: 11px; font-weight: 800; letter-spacing: 0.08em; color: #2F5D3A; text-transform: uppercase; }
    h1 { margin: 2px 0 0; font-size: 20px; color: #0F3D36; }
    .sub { font-size: 12px; color: #6B7A74; margin-top: 2px; }
    .meta { font-size: 11px; color: #6B7A74; text-align: right; }
    .kpis { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; }
    .kpi { border: 1px solid #E8E0D0; background: #FAF6EF; border-radius: 10px; padding: 8px 12px; min-width: 140px; }
    .kpi-label { font-size: 10px; color: #6B7A74; text-transform: uppercase; font-weight: 700; }
    .kpi-val { font-size: 15px; font-weight: 800; color: #173B33; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th { background: #0F3D36; color: #FFFDF9; text-align: left; padding: 7px 8px; font-weight: 700; }
    td { border-bottom: 1px solid #E8E0D0; padding: 6px 8px; vertical-align: top; }
    tr:nth-child(even) td { background: #FAF6EF; }
    .footer { margin-top: 16px; font-size: 10px; color: #6B7A74; text-align: right; }
    .print-hint { background: #EEF4E3; border: 1px solid #C5D9A3; color: #2F5D3A; padding: 8px 12px; border-radius: 8px; font-size: 12px; margin-bottom: 12px; }
    @media print { .print-hint { display: none; } }
  </style>
</head>
<body>
  <div class="print-hint">Presiona <strong>Ctrl+P / Cmd+P</strong> o usa <strong>Imprimir</strong> en tu navegador para guardar como PDF.</div>
  <div class="hdr">
    <div>
      <div class="brand">MUUMORIA · Reporte Ganadero</div>
      <h1>${escapeHtml(options.title)}</h1>
      ${options.subtitle ? `<div class="sub">${escapeHtml(options.subtitle)}</div>` : ''}
    </div>
    <div class="meta">
      <div><strong>Predio:</strong> ${escapeHtml(options.farmName)}</div>
      <div><strong>Generado:</strong> ${escapeHtml(generatedAt)}</div>
    </div>
  </div>
  ${kpiHtml}
  <table>
    <thead>${thead}</thead>
    <tbody>${tbody}</tbody>
  </table>
  <div class="footer">Generado offline-first con MUUMORIA</div>
</body>
</html>`;
}

/**
 * Opens a clean print-ready PDF view via a Blob URL with no inline script or document.write,
 * falling back to downloading an offline printable HTML file if popups are blocked.
 */
export function exportTableToPdf(options: PdfReportOptions): void {
  const html = buildPrintableReportHtml(options);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const popup =
    typeof window !== 'undefined'
      ? window.open(url, '_blank', 'noopener,noreferrer,width=1024,height=740')
      : null;
  if (!popup) {
    const a = document.createElement('a');
    a.href = url;
    a.download = `${options.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}_${new Date().toISOString().split('T')[0]}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
