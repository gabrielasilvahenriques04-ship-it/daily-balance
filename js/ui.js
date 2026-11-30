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

  /* Valor para preencher um campo de texto (vírgula decimal, sem zeros inúteis) */
  const inputVal = v => (v == null || Number.isNaN(v) ? '' : String(Math.round(v * 100) / 100).replace('.', ','));

  /* Painel que sobe do fundo do ecrã (formulários, escolhas) */
  let current = null;
  function sheet(html) {
    if (current) current.close(true);
    const wrap = document.createElement('div');
    wrap.className = 'sheet-wrap';
    wrap.innerHTML = `<div class="sheet-backdrop" data-close></div><div class="sheet" role="dialog" aria-modal="true"></div>`;
    const el = wrap.querySelector('.sheet');
    const api = {
      el,
      set(h) { el.innerHTML = `<div class="sheet-grip" aria-hidden="true"></div><button type="button" class="sheet-x" data-close aria-label="Fechar">✕</button>${h}`; el.scrollTop = 0; return api; },
      close(instant) {
        if (current === api) current = null;
        document.body.classList.remove('locked');
        if (instant) return wrap.remove();
        wrap.classList.add('closing');
        setTimeout(() => wrap.remove(), 200);
      },
    };
    wrap.addEventListener('click', e => { if (e.target.closest('[data-close]')) api.close(); });
    document.body.append(wrap);
    document.body.classList.add('locked');
    current = api;
    return api.set(html);
  }

  /* Pergunta de confirmação (sim/não) */
  function confirm(title, text, okLabel = 'Eliminar') {
    return new Promise(resolve => {
      const sh = sheet(`
        <h2 class="sheet-title">${esc(title)}</h2>
        <p class="muted">${esc(text)}</p>
        <div class="sheet-actions">
          <button type="button" class="btn ghost" data-no>Cancelar</button>
          <button type="button" class="btn danger" data-yes>${esc(okLabel)}</button>
        </div>`);
      sh.el.addEventListener('click', e => {
        if (e.target.closest('[data-yes]')) { sh.close(); resolve(true); }
        else if (e.target.closest('[data-no]')) { sh.close(); resolve(false); }
      });
      sh.el.closest('.sheet-wrap').querySelector('.sheet-backdrop').addEventListener('click', () => resolve(false));
    });
  }

  function shortDate(key) {
    const d = DB.keyToDate(key);
    return d.toLocaleDateString('pt-PT', { weekday: 'short', day: 'numeric', month: 'short' });
  }

  return { n0, n1, esc, pct, ring, bar, longDate, shortDate, inputVal, sheet, confirm };
})();
