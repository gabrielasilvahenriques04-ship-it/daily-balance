/* =========================================================
   TAREFAS (to-do) + FLORES
   - Três categorias: Pessoal, PhD e Work.
   - Cada tarefa pode ter um dia e uma hora (lembrete), e uma nota.
   - Cada tarefa concluída faz nascer uma flor da cor da categoria
     (Pessoal: rosa, PhD: azul, Work: vermelho beterraba).
   - As flores das tarefas entram no mesmo jardim dos desafios.
   - As flores são calculadas a partir das tarefas: desmarcar ou
     eliminar uma tarefa feita retira a flor.
   - Lista à parte "Coisas que não me posso esquecer" (pessoal,
     sem data): tarefas com pin = true, sempre no topo.
   Os dados ficam só no telemóvel (IndexedDB), como o resto da app.
   ========================================================= */
window.DB = window.DB || {};

DB.todos = (function () {
  const { store, ui } = DB;
  const { esc } = ui;
  const COL = 'todos';

  const CATS = [
    { key: 'pessoal', label: 'Pessoal', petal: '#E098AC', centre: '#68002C' },
    { key: 'phd', label: 'PhD', petal: '#A6C9DD', centre: '#68002C' },
    { key: 'work', label: 'Work', petal: '#68002C', centre: '#E098AC' },
  ];
  const cat = k => CATS.find(c => c.key === k) || CATS[0];

  let filter = 'todas';      // todas | pessoal | phd | work
  let showDone = false;
  let lastCat = 'pessoal';
  let view = null;

  /* ---------- Datas ---------- */
  const today = () => DB.todayKey();
  function whenText(t) {
    if (!t.due) return '';
    const d = today();
    const day = t.due === d ? 'Hoje' : t.due === DB.shiftKey(d, 1) ? 'Amanhã'
      : t.due === DB.shiftKey(d, -1) ? 'Ontem' : ui.shortDate(t.due);
    return t.time ? `${day}, ${t.time}` : day;
  }
  const isLate = t => !t.doneAt && t.due && (t.due < today()
    || (t.due === today() && t.time && t.time < new Date().toTimeString().slice(0, 5)));

  const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999')
    || (a.time || '99').localeCompare(b.time || '99') || (a.createdAt < b.createdAt ? -1 : 1);

  async function all() { return store.all(COL); }

  /* Agrupa as tarefas por fazer: atrasadas, hoje, amanhã, próximos dias, sem data */
  function groups(list) {
    const d = today(), tm = DB.shiftKey(d, 1);
    const open = list.filter(t => !t.doneAt && !t.pin).sort(byDue);
    return [
      ['Atrasadas', open.filter(t => t.due && t.due < d)],
      ['Hoje', open.filter(t => t.due === d)],
      ['Amanhã', open.filter(t => t.due === tm)],
      ['Próximos dias', open.filter(t => t.due && t.due > tm)],
      ['Sem data', open.filter(t => !t.due)],
    ].filter(([, l]) => l.length);
  }

  /* ---------- Flores ---------- */
  function flowerSVG(k) {
    const c = cat(k);
    const petals = Array.from({ length: 5 }, (_, i) =>
      `<ellipse cx="32" cy="22" rx="6" ry="9.5" fill="${c.petal}" transform="rotate(${i * 72} 32 32)"/>`).join('');
    return `
      <svg viewBox="0 0 64 84" aria-hidden="true">
        <path d="M32 82 L32 42" stroke="#7F7350" stroke-width="3" stroke-linecap="round"/>
        <path d="M32 70 C41 68 46 61 45 56 C37 58 33 63 32 70Z" fill="#8C8158"/>
        ${petals}
        <circle cx="32" cy="32" r="5.5" fill="${c.centre}"/>
      </svg>`;
  }

  /* Uma flor por cada tarefa concluída */
  async function flowers() {
    return (await all()).filter(t => t.doneAt).map(t => ({
      kind: 'task', cat: t.cat, date: t.doneDate || t.doneAt.slice(0, 10), title: t.title,
    }));
  }
  const flowerTitle = f => `Flor · ${cat(f.cat).label} · ${f.title} (${ui.shortDate(f.date)})`;
  const flowerHTML = (f, extra = '') =>
    `<span class="flower task${extra}" role="listitem" title="${esc(flowerTitle(f))}" aria-label="${esc(flowerTitle(f))}">${flowerSVG(f.cat)}</span>`;

  /* ---------- Linhas da lista ---------- */
  function row(t) {
    const c = cat(t.cat), late = isLate(t);
    return `<li class="todo ${t.doneAt ? 'done' : ''}" data-cat="${esc(c.key)}">
      <button type="button" class="todo-tick" data-act="todo-toggle" data-id="${esc(t.id)}" aria-pressed="${!!t.doneAt}"
        aria-label="${t.doneAt ? 'Desmarcar' : 'Marcar como feita'}: ${esc(t.title)}"><span class="tick ${t.doneAt ? 'on' : ''}"></span></button>
      <button type="button" class="todo-main" data-act="todo-edit" data-id="${esc(t.id)}">
        <b>${esc(t.title)}</b>
        <span class="todo-meta">${t.pin ? '' : `<span class="cat-tag ${esc(c.key)}">${esc(c.label)}</span>`}${t.due ? `<span class="${late ? 'late' : ''}">${esc(whenText(t))}</span>` : ''}${t.note ? '<span aria-label="tem nota">· nota</span>' : ''}</span>
      </button></li>`;
  }

  /* ---------- Ecrã Tarefas ---------- */
  async function render(el) {
    view = el;
    const list = await all();
    const shown = filter === 'todas' ? list : list.filter(t => t.cat === filter);
    const done = shown.filter(t => t.doneAt).sort((a, b) => (a.doneAt < b.doneAt ? 1 : -1));
    const month = today().slice(0, 7);
    const fl = (await flowers()).filter(f => f.date.slice(0, 7) === month).sort((a, b) => (a.date < b.date ? -1 : 1));
    const seg = [['todas', 'Todas'], ...CATS.map(c => [c.key, c.label])]
      .map(([k, l]) => `<button type="button" data-filter="${k}" aria-pressed="${filter === k}">${l}</button>`).join('');
    const defCat = filter === 'todas' ? lastCat : filter;
    const pins = list.filter(t => t.pin && !t.doneAt).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    const pinCard = filter === 'todas' || filter === 'pessoal' ? `
      <section class="card todo-group todo-pins" aria-label="Coisas que não me posso esquecer">
        <h2>Coisas que não me posso esquecer ${pins.length ? `<span class="muted num">${pins.length}</span>` : ''}</h2>
        ${pins.length ? `<ul class="todo-list">${pins.map(row).join('')}</ul>` : ''}
        <form class="todo-add-row" id="p-add" novalidate>
          <label class="sr" for="p-title">Juntar à lista</label>
          <input class="field" id="p-title" placeholder="Juntar à lista" autocomplete="off" enterkeyhint="done">
          <button type="submit" class="btn">Juntar</button>
        </form>
      </section>` : '';

    view.innerHTML = `
      <header class="top"><p class="weekday">Lembretes</p><h1>Tarefas</h1></header>
      <div class="seg seg4" role="group" aria-label="Categorias">${seg}</div>
      ${DB.persistent ? '' : '<p class="demo-note">Pré-visualização: os dados não ficam guardados depois de fechar.</p>'}

      ${pinCard}

      <form class="card todo-add" id="t-add" novalidate>
        <label class="sr" for="t-title">Nova tarefa</label>
        <div class="todo-add-row">
          <input class="field" id="t-title" placeholder="O que tens a fazer?" autocomplete="off" enterkeyhint="done">
          <button type="submit" class="btn">Juntar</button>
        </div>
        <div class="chips" role="group" aria-label="Categoria">${CATS.map(c =>
          `<button type="button" class="chip cat ${c.key}" data-cat="${c.key}" aria-pressed="${c.key === defCat}">${c.label}</button>`).join('')}</div>
        <div class="chips" role="group" aria-label="Quando">
          <button type="button" class="chip day" data-when="" aria-pressed="true">Sem data</button>
          <button type="button" class="chip day" data-when="${today()}" aria-pressed="false">Hoje</button>
          <button type="button" class="chip day" data-when="${DB.shiftKey(today(), 1)}" aria-pressed="false">Amanhã</button>
          <button type="button" class="chip day" data-when="outro" aria-pressed="false">Outro dia</button>
        </div>
        <div class="todo-when" id="t-when" hidden>
          <label class="lbl" id="t-date-l" hidden><span>Dia</span><input class="field" type="date" id="t-date" min="${today()}"></label>
          <label class="lbl"><span>Hora (opcional)</span><input class="field" type="time" id="t-time"></label>
        </div>
      </form>

      <section class="card todo-flowers" aria-label="Flores das tarefas deste mês">
        <div class="row-between"><h2>Flores deste mês</h2><span class="pill num">${fl.length}</span></div>
        ${fl.length ? `<div class="garden small" role="list">${fl.map(f => flowerHTML(f)).join('')}</div>`
          : '<p class="muted">Cada tarefa concluída faz nascer uma flor no teu jardim.</p>'}
        <a class="card-link" href="#habitos" data-open="desafios">Ver o jardim todo</a>
      </section>

      ${groups(shown).map(([title, l]) => `
        <section class="card todo-group">
          <h2>${esc(title)} <span class="muted num">${l.length}</span></h2>
          <ul class="todo-list">${l.map(row).join('')}</ul>
        </section>`).join('') || `<section class="card"><p class="muted">${list.length ? 'Nada por fazer aqui. 🌸' : 'Ainda sem tarefas. Escreve a primeira lá em cima.'}</p></section>`}

      ${done.length ? `
        <section class="card todo-group">
          <button type="button" class="row-between todo-done-head" data-act="todo-showdone" aria-expanded="${showDone}">
            <h2>Feitas <span class="muted num">${done.length}</span></h2><span class="link-btn">${showDone ? 'Esconder' : 'Mostrar'}</span></button>
          ${showDone ? `<ul class="todo-list">${done.map(row).join('')}</ul>` : ''}
        </section>` : ''}
      <p class="muted lib-hint">Toca no círculo para marcar como feita. Toca no texto para mudar o dia, a hora, a categoria ou juntar uma nota.</p>`;

    view.onclick = onClick;
    bindAdd();
  }
  const rerender = () => render(view);

  function bindAdd() {
    const pf = view.querySelector('#p-add');
    if (pf) pf.addEventListener('submit', async ev => {
      ev.preventDefault();
      const title = pf.querySelector('#p-title').value.trim();
      if (!title) return pf.querySelector('#p-title').focus();
      await save({ title, cat: 'pessoal', pin: true, due: null, time: null, note: '', doneAt: null, doneDate: null });
      await rerender();
      view.querySelector('#p-title').focus();
    });
    const f = view.querySelector('#t-add');
    const $ = s => f.querySelector(s);
    f.addEventListener('click', e => {
      const c = e.target.closest('[data-cat]');
      if (c) f.querySelectorAll('[data-cat]').forEach(b => b.setAttribute('aria-pressed', b === c));
      const w = e.target.closest('[data-when]');
      if (w) {
        f.querySelectorAll('[data-when]').forEach(b => b.setAttribute('aria-pressed', b === w));
        $('#t-when').hidden = w.dataset.when === '';
        $('#t-date-l').hidden = w.dataset.when !== 'outro';
      }
    });
    f.addEventListener('submit', async ev => {
      ev.preventDefault();
      const title = $('#t-title').value.trim();
      if (!title) return $('#t-title').focus();
      const c = f.querySelector('[data-cat][aria-pressed=true]').dataset.cat;
      const w = f.querySelector('[data-when][aria-pressed=true]').dataset.when;
      const due = w === 'outro' ? ($('#t-date').value || null) : (w || null);
      lastCat = c;
      await save({ title, cat: c, due, time: due ? ($('#t-time').value || null) : null, note: '', doneAt: null, doneDate: null });
      await rerender();
      view.querySelector('#t-title').focus();
    });
  }

  /* O índice "date" guarda o dia da tarefa (ou o dia em que foi feita) */
  const save = t => store.save(COL, { ...t, date: t.doneDate || t.due || null });

  /* Marcar / desmarcar. Devolve true quando nasceu uma flor. */
  async function toggle(id) {
    const t = await store.get(COL, id);
    if (!t) return false;
    const now = new Date();
    const doing = !t.doneAt;
    await save({ ...t, doneAt: doing ? now.toISOString() : null, doneDate: doing ? DB.todayKey(now) : null });
    if (doing) bloom(t.cat);
    return doing;
  }

  /* Pequena flor que aparece quando uma tarefa é concluída */
  function bloom(k) {
    document.querySelectorAll('.bloom').forEach(b => b.remove());
    const b = document.createElement('div');
    b.className = 'bloom';
    b.setAttribute('role', 'status');
    b.innerHTML = `<span class="flower task">${flowerSVG(k)}</span><span>Nasceu uma flor no jardim</span>`;
    document.body.append(b);
    setTimeout(() => b.classList.add('out'), 1800);
    setTimeout(() => b.remove(), 2300);
  }

  /* ---------- Editar ---------- */
  async function edit(id, after) {
    const t = await store.get(COL, id);
    if (!t) return;
    const sh = ui.sheet(`
      <h2 class="sheet-title">Tarefa</h2>
      <form id="e-form" novalidate>
        <label class="lbl"><span>O que tens a fazer</span><input class="field" id="e-title" value="${esc(t.title)}" autocomplete="off"></label>
        <fieldset class="opts"><legend>Categoria</legend>
          <div class="chips">${CATS.map(c => `<button type="button" class="chip cat ${c.key}" data-cat="${c.key}" aria-pressed="${c.key === t.cat}">${c.label}</button>`).join('')}</div></fieldset>
        <div class="grid2">
          <label class="lbl"><span>Dia</span><input class="field" type="date" id="e-date" value="${esc(t.due || '')}"></label>
          <label class="lbl"><span>Hora</span><input class="field" type="time" id="e-time" value="${esc(t.time || '')}"></label>
        </div>
        <label class="lbl"><span>Nota</span><textarea class="field" id="e-note" rows="3">${esc(t.note || '')}</textarea></label>
        <label class="check"><input type="checkbox" id="e-pin" ${t.pin ? 'checked' : ''}> Na lista “Coisas que não me posso esquecer”</label>
        ${t.doneAt ? `<p class="muted">Feita ${esc(ui.shortDate(t.doneDate))}. Eliminar esta tarefa tira a flor dela do jardim.</p>` : ''}
        <p class="error" id="e-err" hidden></p>
        <div class="sheet-actions">
          <button type="button" class="btn danger-ghost" id="e-del">Eliminar</button>
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = s => sh.el.querySelector(s);
    sh.el.addEventListener('click', e => {
      const c = e.target.closest('[data-cat]');
      if (c) sh.el.querySelectorAll('[data-cat]').forEach(b => b.setAttribute('aria-pressed', b === c));
    });
    $('#e-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const title = $('#e-title').value.trim();
      if (!title) { $('#e-err').textContent = 'Escreve o que tens a fazer.'; $('#e-err').hidden = false; return; }
      const due = $('#e-date').value || null;
      await save({ ...t, title, cat: sh.el.querySelector('[data-cat][aria-pressed=true]').dataset.cat,
        due, time: due ? ($('#e-time').value || null) : null, note: $('#e-note').value.trim(), pin: $('#e-pin').checked });
      sh.close(); after();
    });
    $('#e-del').addEventListener('click', async () => {
      const msg = t.doneAt ? 'A tarefa e a flor dela saem do jardim.' : 'A tarefa sai da lista.';
      if (await ui.confirm('Eliminar tarefa?', msg)) { await store.remove(COL, t.id); after(); }
    });
  }

  async function onClick(e) {
    const f = e.target.closest('[data-filter]');
    if (f) { filter = f.dataset.filter; return rerender(); }
    const t = e.target.closest('[data-act]');
    if (!t) return;
    switch (t.dataset.act) {
      case 'todo-toggle': await toggle(t.dataset.id); return rerender();
      case 'todo-edit': return edit(t.dataset.id, rerender);
      case 'todo-showdone': showDone = !showDone; return rerender();
    }
  }

  /* ---------- Cartão do ecrã Hoje ---------- */
  async function todayCardHTML() {
    const list = await all();
    const d = today();
    const due = list.filter(t => !t.doneAt && !t.pin && t.due && t.due <= d).sort(byDue);
    const pins = list.filter(t => t.pin && !t.doneAt).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    const doneToday = list.filter(t => t.doneDate === d).length;
    const later = list.filter(t => !t.doneAt && !t.pin && (!t.due || t.due > d)).length;
    const top = due.slice(0, 6);
    return `
      <section class="card todo-today" aria-label="Tarefas">
        <div class="row-between"><h2>Tarefas</h2>
          <span class="num muted">${doneToday ? `<b>${doneToday}</b> ${doneToday === 1 ? 'flor' : 'flores'} hoje` : ''}</span></div>
        ${pins.length ? `<h3 class="sub-title">Não me posso esquecer</h3><ul class="todo-list">${pins.map(row).join('')}</ul>${top.length ? '<h3 class="sub-title">Para hoje</h3>' : ''}` : ''}
        ${top.length ? `<ul class="todo-list">${top.map(row).join('')}</ul>${due.length > top.length ? `<p class="muted small-note">e mais ${due.length - top.length} para hoje</p>` : ''}`
          : pins.length ? '' : `<p class="muted">${later ? 'Nada marcado para hoje.' : 'Sem tarefas. Junta lembretes do que tens a fazer.'}</p>`}
        ${later && top.length ? `<p class="muted small-note">${later} ${later === 1 ? 'tarefa' : 'tarefas'} para outros dias</p>` : ''}
        <a class="card-link" href="#tarefas">${list.length ? 'Abrir tarefas' : 'Juntar tarefa'}</a>
      </section>`;
  }
  /* Toques no cartão do ecrã Hoje (marcar feita / abrir para editar) */
  function bindToday(el, rerenderToday) {
    const card = el.querySelector('.todo-today');
    if (!card) return;
    card.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]');
      if (!t) return;
      if (t.dataset.act === 'todo-toggle') { await toggle(t.dataset.id); return rerenderToday(); }
      if (t.dataset.act === 'todo-edit') return edit(t.dataset.id, rerenderToday);
    });
  }

  return { render, flowers, flowerHTML, todayCardHTML, bindToday, CATS };
})();
