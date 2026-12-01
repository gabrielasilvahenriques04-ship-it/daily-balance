/* =========================================================
   PLANO DE HOJE E DE AMANHÃ
   Cartões no ecrã Hoje com uma linha do tempo do dia: refeições
   (com foto), treino, trabalho, estudo ou outra coisa, cada uma
   com hora e um visto. As consultas desse dia aparecem também
   (só para ver; mudam-se no Work).

   As fotos são reduzidas no telemóvel (máx. 720 px, JPEG) e
   ficam só neste telemóvel (coleção "agenda"), como o resto.
   ========================================================= */
window.DB = window.DB || {};

DB.agenda = (function () {
  const { store, ui } = DB;
  const { esc } = ui;
  const COL = 'agenda';
  const KINDS = [
    { key: 'refeicao', label: 'Refeição', icon: '<path d="M3 12h18a9 9 0 0 1-18 0Z"/><path d="M9 8c0-1.5 1-2 1-3.5M13.5 8c0-1.5 1-2 1-3.5"/>' },
    { key: 'treino', label: 'Treino', icon: '<path d="M7 12h10"/><rect x="3.5" y="8" width="3.5" height="8" rx="1.2"/><rect x="17" y="8" width="3.5" height="8" rx="1.2"/>' },
    { key: 'trabalho', label: 'Trabalho', icon: '<rect x="3.5" y="7.5" width="17" height="12" rx="2.5"/><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5"/>' },
    { key: 'estudo', label: 'Estudo', icon: '<path d="M4 5.5c3-1 5.5-.6 8 1.2 2.5-1.8 5-2.2 8-1.2v13c-3-1-5.5-.6-8 1.2-2.5-1.8-5-2.2-8-1.2Z"/><path d="M12 6.7v13"/>' },
    { key: 'cuidar', label: 'Cuidar de mim', icon: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/>' },
    { key: 'outro', label: 'Outro', icon: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/>' },
  ];
  const kind = k => KINDS.find(x => x.key === k) || KINDS[KINDS.length - 1];
  const svg = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const byTime = (a, b) => (a.time || '99').localeCompare(b.time || '99') || (a.createdAt || '').localeCompare(b.createdAt || '');

  /* Reduz a foto para caber bem no telemóvel */
  function compress(file, max = 720, q = 0.72) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res(c.toDataURL('image/jpeg', q));
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); };
      img.src = url;
    });
  }

  async function dayItems(date) {
    const [items, appts] = await Promise.all([store.byDate(COL, date), store.byDate('appointments', date)]);
    const consult = appts.filter(a => !a.noteOnly).map(a => ({ appt: true, id: a.id, time: a.time, title: `Consulta · ${a.client}`, done: a.done, kind: 'trabalho' }));
    return [...items, ...consult].sort(byTime);
  }

  function rowHTML(it) {
    const k = kind(it.kind);
    if (it.appt) return `<li class="plan-row plan-appt ${it.done ? 'done' : ''}">
        <span class="plan-tick ${it.done ? 'on' : ''}" aria-hidden="true"></span>
        <a class="plan-main" href="#work"><b>${esc(it.title)}</b><span class="muted">${esc(it.time || 'sem hora')}</span></a>
        <span class="plan-ico">${svg(k.icon)}</span></li>`;
    return `<li class="plan-row ${it.done ? 'done' : ''}">
        <button type="button" class="plan-tick-btn" data-act="plan-toggle" data-id="${esc(it.id)}" aria-pressed="${!!it.done}" aria-label="${it.done ? 'Desmarcar' : 'Marcar como feito'}: ${esc(it.title)}"><span class="plan-tick ${it.done ? 'on' : ''}"></span></button>
        <button type="button" class="plan-main" data-act="plan-edit" data-id="${esc(it.id)}"><b>${esc(it.title)}</b>
          <span class="muted">${esc(it.time || 'sem hora')}${it.endTime ? ' – ' + esc(it.endTime) : ''}${it.photo ? '' : ` · ${esc(k.label)}`}</span></button>
        ${it.photo ? `<button type="button" class="plan-photo" data-act="plan-edit" data-id="${esc(it.id)}" aria-label="Ver foto"><img src="${it.photo}" alt=""></button>`
          : `<span class="plan-ico">${svg(k.icon)}</span>`}</li>`;
  }

  async function cardHTML(date, title, icon) {
    const list = await dayItems(date);
    const d = DB.keyToDate(date).toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
    const done = list.filter(x => x.done).length;
    return `
      <section class="card plan-card" data-date="${esc(date)}" aria-label="${esc(title)}">
        <div class="row-between"><div class="dash-tile-head">${icon}<div><h2>${esc(title)}</h2><p class="muted plan-date">${esc(d)}</p></div></div>
          ${list.length ? `<span class="pill num">${done}/${list.length}</span>` : ''}</div>
        ${list.length ? `<ul class="plan-list">${list.map(rowHTML).join('')}</ul>` : `<p class="muted">Nada planeado${title === 'Amanhã' ? ' para amanhã' : ''}.</p>`}
        <button type="button" class="add-btn" data-act="plan-new" data-date="${esc(date)}">+ Acrescentar</button>
      </section>`;
  }

  async function cardsHTML() {
    const t = DB.todayKey();
    const sun = '<span class="dash-ico tone-pink" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg></span>';
    const moon = '<span class="dash-ico tone-blue" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5Z"/></svg></span>';
    return (await cardHTML(t, 'Hoje', sun)) + (await cardHTML(DB.shiftKey(t, 1), 'Amanhã', moon));
  }

  function edit(it, date, rerender) {
    let photo = it ? it.photo || null : null;
    let k = it ? it.kind : 'refeicao';
    const sh = ui.sheet(`
      <h2 class="sheet-title">${it ? 'Editar' : 'Acrescentar ao plano'}</h2>
      <form id="pl-form" novalidate>
        <div class="chips plan-kinds" role="group" aria-label="Tipo">${KINDS.map(x =>
          `<button type="button" class="chip" data-k="${x.key}" aria-pressed="${x.key === k}">${esc(x.label)}</button>`).join('')}</div>
        <label class="lbl"><span>O quê</span><input class="field" id="pl-title" autocomplete="off" placeholder="ex.: Pequeno-almoço" value="${it ? esc(it.title) : ''}"></label>
        <div class="grid2 tight">
          <label class="lbl"><span>Hora</span><input class="field" type="time" id="pl-time" value="${it ? esc(it.time || '') : ''}"></label>
          <label class="lbl"><span>Até (opcional)</span><input class="field" type="time" id="pl-end" value="${it ? esc(it.endTime || '') : ''}"></label>
        </div>
        <label class="lbl"><span>Dia</span><input class="field" type="date" id="pl-date" value="${esc(it ? it.date : date)}"></label>
        <div class="plan-photo-edit">
          <div id="pl-prev">${photo ? `<img src="${photo}" alt="Foto">` : ''}</div>
          <label class="btn ghost plan-photo-btn"><input type="file" accept="image/*" id="pl-file" hidden><span id="pl-file-lbl">${photo ? 'Trocar foto' : 'Tirar ou escolher foto'}</span></label>
          <button type="button" class="link-btn" id="pl-nophoto" ${photo ? '' : 'hidden'}>Tirar a foto</button>
        </div>
        <p class="error" id="pl-err" hidden></p>
        <div class="sheet-actions">
          ${it ? '<button type="button" class="btn danger-ghost" id="pl-del">Apagar</button>' : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = q => sh.el.querySelector(q);
    const placeholder = { refeicao: 'ex.: Almoço', treino: 'ex.: Pilates', trabalho: 'ex.: Supervisão', estudo: 'ex.: Ler artigo da tese', cuidar: 'ex.: Skincare', outro: 'ex.: Ligar à mãe' };
    sh.el.querySelector('.plan-kinds').addEventListener('click', e => {
      const b = e.target.closest('[data-k]'); if (!b) return;
      k = b.dataset.k;
      sh.el.querySelectorAll('.plan-kinds [data-k]').forEach(x => x.setAttribute('aria-pressed', x === b));
      $('#pl-title').placeholder = placeholder[k];
    });
    const showPhoto = () => {
      $('#pl-prev').innerHTML = photo ? `<img src="${photo}" alt="Foto">` : '';
      $('#pl-file-lbl').textContent = photo ? 'Trocar foto' : 'Tirar ou escolher foto';
      $('#pl-nophoto').hidden = !photo;
    };
    $('#pl-file').addEventListener('change', async e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      $('#pl-file-lbl').textContent = 'A preparar…';
      try { photo = await compress(f); } catch (err) { $('#pl-err').textContent = 'Não foi possível abrir esta foto.'; $('#pl-err').hidden = false; }
      showPhoto();
    });
    $('#pl-nophoto').addEventListener('click', () => { photo = null; showPhoto(); });
    if (it) $('#pl-del').addEventListener('click', async () => { await store.remove(COL, it.id); sh.close(); rerender(); });
    $('#pl-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const title = $('#pl-title').value.trim() || kind(k).label, d = $('#pl-date').value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) { $('#pl-err').textContent = 'Escolhe o dia.'; $('#pl-err').hidden = false; return; }
      await store.save(COL, { ...(it || { done: false }), date: d, title, kind: k, time: $('#pl-time').value, endTime: $('#pl-end').value, photo });
      sh.close(); rerender();
    });
  }

  function bind(el, rerender) {
    el.querySelectorAll('.plan-card').forEach(card => card.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      if (t.dataset.act === 'plan-new') return edit(null, t.dataset.date, rerender);
      const it = await store.get(COL, t.dataset.id); if (!it) return;
      if (t.dataset.act === 'plan-toggle') { await store.save(COL, { ...it, done: !it.done }); return rerender(); }
      if (t.dataset.act === 'plan-edit') return edit(it, it.date, rerender);
    }));
  }

  return { cardsHTML, bind };
})();
