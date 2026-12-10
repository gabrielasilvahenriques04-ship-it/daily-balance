/* =========================================================
   PLANO DE HOJE E DE AMANHÃ
   Cartões no ecrã Hoje com uma linha do tempo do dia: refeições
   (com foto), treino, trabalho, estudo ou outra coisa, cada uma
   com hora e um visto. As consultas desse dia aparecem também
   (só para ver; mudam-se no Work).
   Cores (escolha da utilizadora): azul consultas de psicologia, amarelo refeições,
   rosa cuidado pessoal e voos/viagens, bordô hábitos (e treino); o resto neutro.

   Numa refeição pode escolher-se uma receita do ebook: a foto é a
   da receita (que já está no telemóvel; nunca vai para o repositório).
   As fotos tiradas são reduzidas no telemóvel (máx. 720 px, JPEG) e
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
    { key: 'estudo', label: 'PhD', icon: '<path d="M4 5.5c3-1 5.5-.6 8 1.2 2.5-1.8 5-2.2 8-1.2v13c-3-1-5.5-.6-8 1.2-2.5-1.8-5-2.2-8-1.2Z"/><path d="M12 6.7v13"/>' },
    { key: 'habito', label: 'Hábito', icon: '<circle cx="12" cy="12" r="8.5"/><path d="m8.3 12.2 2.6 2.6 4.9-5.3"/>' },
    { key: 'viagem', label: 'Voo / viagem', icon: '<path d="M10.5 13.5 4 11l1.2-1.2 7.3.9 3.6-3.6a1.8 1.8 0 0 1 2.6 2.6l-3.6 3.6.9 7.3L14.8 21l-2.5-6.5-2.8 2.8.3 2.2-1 1-1.4-2.9L4.5 16.2l1-1 2.2.3Z"/>' },
    { key: 'cuidar', label: 'Cuidar de mim', icon: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/>' },
    { key: 'outro', label: 'To do', icon: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/>' },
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

  const okPhoto = p => typeof p === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(p);
  async function recipesWithPhoto() {
    const all = await store.all('recipes');
    return new Map(all.filter(r => okPhoto(r.photo)).map(r => [r.id, r]));
  }

  async function dayItems(date) {
    const [items0, appts, recipes] = await Promise.all([store.byDate(COL, date), store.byDate('appointments', date), recipesWithPhoto()]);
    // refeição ligada a uma receita do ebook: usa a foto da receita (guardada só no telemóvel)
    const items = items0.map(i => (!i.photo && i.recipeId && recipes.has(i.recipeId) ? { ...i, photo: recipes.get(i.recipeId).photo } : i));
    const consult = appts.filter(a => !a.noteOnly).map(a => ({ appt: true, id: a.id, time: a.time, title: `Consulta · ${a.client}`, client: a.client, done: a.done, kind: 'trabalho' }));
    // tarefas (Pessoal/PhD/Work) desse dia; no dia de hoje também as atrasadas e as feitas hoje
    const today = DB.todayKey();
    const tasks = (await store.all('todos')).filter(t => t.doneAt ? t.doneDate === date && !!t.due
      : t.due && (date === today ? t.due <= today : t.due === date))
      .map(t => ({ task: true, id: t.id, time: t.time, title: t.title, done: !!t.doneAt, cat: t.cat, due: t.due,
        late: DB.todos.isLate(t) }));
    // eventos dos calendários do Google/iPhone (só para ver)
    const ext = DB.extcal ? DB.extcal.on(date).map((e, i) => ({ ext: true, id: 'ext-' + i, title: e.title, time: e.time, endTime: e.endTime, cal: e.cal, color: e.color, kind: 'externo' })) : [];
    return [...items, ...consult, ...tasks, ...ext].sort(byTime);
  }

  function rowHTML(it) {
    if (it.ext) return `<li class="plan-row plan-ext" data-color="externo" style="--k:${esc(it.color || '#7FA7D9')}">
        <span class="plan-ext-dot" aria-hidden="true"></span>
        <span class="plan-main"><b>${esc(it.title)}</b><span class="muted">${esc(it.time || 'dia inteiro')}${it.endTime ? ' – ' + esc(it.endTime) : ''} · ${esc(it.cal || 'Calendário')}</span></span>
        <span></span></li>`;
    if (it.task) {
      const c = DB.todos.cat(it.cat), today = DB.todayKey();
      const when = it.late && it.due < today ? `atrasada · ${ui.shortDate(it.due)}` : it.time || 'sem hora';
      return `<li class="plan-row plan-task ${it.done ? 'done' : ''}" data-color="tarefa">
        <button type="button" class="plan-tick-btn" data-act="todo-toggle" data-id="${esc(it.id)}" aria-pressed="${it.done}" aria-label="${it.done ? 'Desmarcar' : 'Marcar como feita'}: ${esc(it.title)}"><span class="plan-tick ${it.done ? 'on' : ''}"></span></button>
        <button type="button" class="plan-main" data-act="todo-edit" data-id="${esc(it.id)}"><b>${esc(it.title)}</b>
          <span class="muted"><span class="${it.late ? 'late' : ''}">${esc(when)}</span> · tarefa</span></button>
        <span class="cat-tag ${esc(c.key)}">${esc(c.label)}</span></li>`;
    }
    const k = kind(it.kind);
    if (it.appt) return `<li class="plan-row plan-appt ${it.done ? 'done' : ''}" data-color="consulta">
        <span class="plan-tick ${it.done ? 'on' : ''}" aria-hidden="true"></span>
        <a class="plan-main" href="#work"><b>${esc(it.title)}</b><span class="muted">${esc(it.time || 'sem hora')}</span></a>
        <span class="plan-ico">${svg(k.icon)}</span></li>`;
    return `<li class="plan-row ${it.done ? 'done' : ''}" data-color="${esc(k.key)}">
        <button type="button" class="plan-tick-btn" data-act="plan-toggle" data-id="${esc(it.id)}" aria-pressed="${!!it.done}" aria-label="${it.done ? 'Desmarcar' : 'Marcar como feito'}: ${esc(it.title)}"><span class="plan-tick ${it.done ? 'on' : ''}"></span></button>
        <button type="button" class="plan-main" data-act="plan-edit" data-id="${esc(it.id)}"><b>${esc(it.title)}</b>
          <span class="muted">${esc(it.time || 'sem hora')}${it.endTime ? ' – ' + esc(it.endTime) : ''}${it.photo ? '' : ` · ${esc(k.label)}`}</span></button>
        ${it.photo ? `<button type="button" class="plan-photo" data-act="plan-edit" data-id="${esc(it.id)}" aria-label="Ver foto"><img src="${it.photo}" alt=""></button>`
          : `<span class="plan-ico">${svg(k.icon)}</span>`}</li>`;
  }

  /* Evento do Calendário do iPhone (duração pela hora de fim; sem fim, 30 min; consultas 50 min) */
  const mins = (a, b) => { if (!a || !b) return 0; const [h1, m1] = a.split(':').map(Number), [h2, m2] = b.split(':').map(Number); return (h2 * 60 + m2) - (h1 * 60 + m1); };
  const ini = s => String(s || '').trim().split(/\s+/).filter(Boolean).map(p => p[0].toUpperCase() + '.').slice(0, 3).join(' ');
  const calEvent = (it, date) => ({ uid: (it.appt ? 'consulta-' : it.task ? 'tarefa-' : 'plano-') + it.id, title: it.appt ? `Consulta · ${ini(it.client)}` : it.title, date: it.date || date,
    time: it.time || null, minutes: it.appt ? 50 : (mins(it.time, it.endTime) > 0 ? mins(it.time, it.endTime) : 30) });

  async function cardHTML(date, title, icon, extra = '') {
    const list = await dayItems(date);
    const d = DB.keyToDate(date).toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
    const done = list.filter(x => x.done).length, own = list.filter(x => !x.ext).length;
    return `
      <section class="card plan-card" data-date="${esc(date)}" aria-label="${esc(title)}">
        <div class="row-between"><div class="dash-tile-head">${icon}<div><h2>${esc(title)}</h2><p class="muted plan-date">${esc(d)}</p></div></div>
          ${own ? `<span class="pill num">${done}/${own}</span>` : ''}</div>
        ${list.length ? `<ul class="plan-list">${list.map(rowHTML).join('')}</ul>` : '<p class="muted">Nada planeado.</p>'}
        <div class="row-between plan-foot"><button type="button" class="add-btn" data-act="plan-new" data-date="${esc(date)}">+ Acrescentar</button>
          ${list.length ? `<button type="button" class="link-btn" data-act="plan-cal" data-date="${esc(date)}">Pôr no Calendário</button>` : ''}</div>
        ${extra}
      </section>`;
  }

  async function cardsHTML() {
    const t = DB.todayKey();
    const sun = '<span class="dash-ico tone-pink" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg></span>';
    const moon = '<span class="dash-ico tone-blue" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5Z"/></svg></span>';
    const cal = '<span class="dash-ico tone-beet" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h20M8 3v4M16 3v4"/></svg></span>';
    // tarefas sem dia: não entram em nenhuma caixa; ficam acessíveis pelo ecrã Tarefas
    const todos = await store.all('todos');
    const undated = todos.filter(x => !x.doneAt && !x.due).length;
    const link = `<a class="plan-tasks-link" href="#tarefas">${undated ? `${undated} ${undated === 1 ? 'tarefa' : 'tarefas'} sem dia · ` : ''}Abrir tarefas</a>`;
    // 7 dias seguidos: hoje primeiro, depois amanhã e os dias seguintes (a semana toda, de segunda a domingo)
    const out = [];
    for (let i = 0; i < 7; i++) {
      const k = DB.shiftKey(t, i);
      const wd = DB.keyToDate(k).toLocaleDateString('pt-PT', { weekday: 'long' });
      const title = i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : wd.charAt(0).toUpperCase() + wd.slice(1);
      out.push(await cardHTML(k, title, i === 0 ? sun : i === 1 ? moon : cal, i === 0 ? link : ''));
    }
    return out.join('');
  }

  async function edit(it, date, rerender, opts = {}) {
    const recipes = [...(await store.all('recipes'))].sort((a, b) => a.name.localeCompare(b.name, 'pt'));
    const rmap = new Map(recipes.map(r => [r.id, r]));
    let recipeId = it ? it.recipeId || null : null;
    let photo = it ? it.photo || null : null;   // foto própria (tirada ou escolhida)
    const shownPhoto = () => photo || (recipeId && rmap.has(recipeId) && okPhoto(rmap.get(recipeId).photo) ? rmap.get(recipeId).photo : null);
    let k = it ? it.kind : opts.kind || 'refeicao';
    const sh = ui.sheet(`
      <h2 class="sheet-title">${it ? 'Editar' : 'Acrescentar ao plano'}</h2>
      <form id="pl-form" novalidate>
        <div class="chips plan-kinds" role="group" aria-label="Tipo">${KINDS.map(x =>
          `<button type="button" class="chip" data-k="${x.key}" aria-pressed="${x.key === k}">${esc(x.label)}</button>`).join('')}</div>
        ${recipes.length ? `<div class="plan-recipe" id="pl-recipe-box">
          <label class="lbl"><span>Receita do ebook</span>
            <input class="field" id="pl-rsearch" type="search" autocomplete="off" placeholder="Procurar receita (ex.: panquecas)"></label>
          <ul class="plan-rlist" id="pl-rlist"></ul>
          <p class="muted plan-rchosen" id="pl-rchosen"></p>
        </div>` : ''}
        <label class="lbl"><span>O quê</span><input class="field" id="pl-title" autocomplete="off" placeholder="ex.: Pequeno-almoço" value="${it ? esc(it.title) : ''}"></label>
        <div class="grid2 tight">
          <label class="lbl"><span>Hora</span><input class="field" type="time" id="pl-time" value="${it ? esc(it.time || '') : ''}"></label>
          <label class="lbl"><span>Até (opcional)</span><input class="field" type="time" id="pl-end" value="${it ? esc(it.endTime || '') : ''}"></label>
        </div>
        <label class="lbl"><span>Dia</span><input class="field" type="date" id="pl-date" value="${esc(it ? it.date : date)}"></label>
        <div class="plan-photo-edit">
          <div id="pl-prev"></div>
          <label class="btn ghost plan-photo-btn"><input type="file" accept="image/*" id="pl-file" hidden><span id="pl-file-lbl">Tirar ou escolher foto</span></label>
          <button type="button" class="link-btn" id="pl-nophoto" hidden>Tirar a foto</button>
        </div>
        ${it ? '<button type="button" class="btn ghost full cal-btn" id="pl-cal">Adicionar ao Calendário</button>' : ''}
        <p class="error" id="pl-err" hidden></p>
        <div class="sheet-actions">
          ${it ? '<button type="button" class="btn danger-ghost" id="pl-del">Apagar</button>' : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = q => sh.el.querySelector(q);
    const placeholder = { refeicao: 'ex.: Almoço', treino: 'ex.: Pilates', trabalho: 'ex.: Supervisão', estudo: 'ex.: Ler artigo da tese', cuidar: 'ex.: Skincare', habito: 'ex.: Meditar 10 min', viagem: 'ex.: Voo para Londres', outro: 'ex.: Ligar à mãe' };
    sh.el.querySelector('.plan-kinds').addEventListener('click', e => {
      const b = e.target.closest('[data-k]'); if (!b) return;
      k = b.dataset.k;
      sh.el.querySelectorAll('.plan-kinds [data-k]').forEach(x => x.setAttribute('aria-pressed', x === b));
      $('#pl-title').placeholder = placeholder[k];
      if ($('#pl-recipe-box')) $('#pl-recipe-box').hidden = k !== 'refeicao';
    });
    const showPhoto = () => {
      const p = shownPhoto();
      $('#pl-prev').innerHTML = p ? `<img src="${p}" alt="Foto">` : '';
      $('#pl-file-lbl').textContent = photo ? 'Trocar foto' : 'Tirar ou escolher foto';
      $('#pl-nophoto').hidden = !photo;
      if ($('#pl-rchosen')) $('#pl-rchosen').innerHTML = recipeId && rmap.has(recipeId)
        ? `Escolhida: <b>${esc(rmap.get(recipeId).name)}</b> · <button type="button" class="link-btn" id="pl-rclear">tirar</button>` : '';
    };
    const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const showRecipes = () => {
      const q = norm($('#pl-rsearch').value.trim());
      const hits = q ? recipes.filter(r => norm(r.name).includes(q)).slice(0, 6) : [];
      $('#pl-rlist').innerHTML = hits.map(r => `<li><button type="button" class="plan-rpick" data-rid="${esc(r.id)}">
        ${okPhoto(r.photo) ? `<img src="${r.photo}" alt="">` : '<span class="plan-rnoimg"></span>'}<span>${esc(r.name)}</span></button></li>`).join('')
        || (q ? '<li class="muted">Nenhuma receita com esse nome.</li>' : '');
    };
    if ($('#pl-recipe-box')) {
      $('#pl-recipe-box').hidden = k !== 'refeicao';
      $('#pl-rsearch').addEventListener('input', showRecipes);
      $('#pl-recipe-box').addEventListener('click', e => {
        if (e.target.closest('#pl-rclear')) { recipeId = null; return showPhoto(); }
        const b = e.target.closest('[data-rid]'); if (!b) return;
        recipeId = b.dataset.rid;
        const r = rmap.get(recipeId);
        $('#pl-title').value = r.name;
        photo = null;   // a foto passa a ser a do ebook
        $('#pl-rsearch').value = ''; showRecipes(); showPhoto();
      });
    }
    showPhoto();
    $('#pl-file').addEventListener('change', async e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      $('#pl-file-lbl').textContent = 'A preparar…';
      try { photo = await compress(f); } catch (err) { $('#pl-err').textContent = 'Não foi possível abrir esta foto.'; $('#pl-err').hidden = false; }
      showPhoto();
    });
    $('#pl-nophoto').addEventListener('click', () => { photo = null; showPhoto(); });
    if (it && $('#pl-cal')) $('#pl-cal').addEventListener('click', () => DB.cal.open([calEvent({ ...it,
      title: $('#pl-title').value.trim() || it.title, date: $('#pl-date').value || it.date, time: $('#pl-time').value, endTime: $('#pl-end').value })], 'plano'));
    if (it) $('#pl-del').addEventListener('click', async () => { await store.remove(COL, it.id); sh.close(); rerender(); });
    $('#pl-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const title = $('#pl-title').value.trim() || kind(k).label, d = $('#pl-date').value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) { $('#pl-err').textContent = 'Escolhe o dia.'; $('#pl-err').hidden = false; return; }
      await store.save(COL, { ...(it || { done: false }), date: d, title, kind: k, time: $('#pl-time').value, endTime: $('#pl-end').value, photo,
        recipeId: k === 'refeicao' ? recipeId : null });
      sh.close(); rerender();
    });
  }

  function bind(el, rerender) {
    el.querySelectorAll('.plan-card').forEach(card => card.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      if (t.dataset.act === 'plan-new') return edit(null, t.dataset.date, rerender);
      if (t.dataset.act === 'todo-toggle') { await DB.todos.toggle(t.dataset.id); return rerender(); }
      if (t.dataset.act === 'todo-edit') return DB.todos.edit(t.dataset.id, rerender);
      if (t.dataset.act === 'plan-cal') return DB.cal.open((await dayItems(t.dataset.date)).filter(i => !i.ext).map(i => calEvent(i, t.dataset.date)), 'plano');
      const it = await store.get(COL, t.dataset.id); if (!it) return;
      if (t.dataset.act === 'plan-toggle') { await store.save(COL, { ...it, done: !it.done }); return rerender(); }
      if (t.dataset.act === 'plan-edit') return edit(it, it.date, rerender);
    }));
  }

  return { cardsHTML, cardHTML, dayItems, bind, edit };
})();
