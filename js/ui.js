/* =========================================================
   COMPONENTES VISUAIS reutilizáveis: anel de progresso,
   barra de progresso, formatação de números e datas.
   ========================================================= */
window.DB = window.DB || {};

DB.ui = (function () {
  const nf0 = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 1 });
  const n0 = v => nf0.format(Math.round(v));
  const n1 = v => nf1.format(v);

  const esc = s => String(s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const pct = (v, max) => (max > 0 ? Math.max(0, Math.min(1, v / max)) : 0);

  function ring(value, max, { size = 120, stroke = 10, color = 'var(--brown)', track = 'var(--track)' } = {}) {
    const r = (size - stroke) / 2, c = 2 * Math.PI * r, p = pct(value, max), h = size / 2;
    return `<svg class="ring" viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle cx="${h}" cy="${h}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"/>
      <circle class="ring-val" cx="${h}" cy="${h}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}"
        stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}"
        style="--c:${c}" transform="rotate(-90 ${h} ${h})"/>
    </svg>`;
  }

  const bar = (value, max, color = 'var(--brown)') =>
    `<div class="bar" role="presentation"><span style="width:${pct(value, max) * 100}%;background:${color}"></span></div>`;

  function longDate(d = new Date()) {
    const wd = d.toLocaleDateString('pt-PT', { weekday: 'long' });
    const day = d.toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' });
    return { weekday: wd.charAt(0).toUpperCase() + wd.slice(1), day };
  }

  return { n0, n1, esc, pct, ring, bar, longDate };
})();
