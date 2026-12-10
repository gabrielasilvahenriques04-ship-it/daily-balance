/* =========================================================
   A MINHA VIDA NUM SÍTIO SÓ (dez. 2026)
   Ecrãs novos ao estilo dos planners:
   - Self-care: rotinas de manhã, noite e cabelo, com vistos por dia.
   - Caderno: páginas de notas com títulos, negrito, listas…
   - Calendário: o mês em grelha com o plano, consultas e tarefas.
   - Compras: lista de compras e refeições da semana.
   - Lembretes: ficam no ecrã Hoje até serem marcados.
   Os dados ficam no aparelho (IndexedDB), como o resto da app.
   ========================================================= */
window.DB = window.DB || {};

DB.life = (function () {
  const { store, ui } = DB;
  const { esc, n0 } = ui;
  const WD = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  const isoDow = key => (DB.keyToDate(key).getDay() + 6) % 7;            // 0 = segunda
  const mondayOf = key => DB.shiftKey(key, -isoDow(key));
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const svg = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;

  /* ================= SELF-CARE ================= */
  const SC_DEFAULT = {
    id: 'selfcare',
    routines: [
      { id: 'manha', name: 'Pele · manhã', icon: 'sun', days: [0, 1, 2, 3, 4, 5, 6], steps: [
        { id: 'm1', label: 'Lavar a cara' }, { id: 'm2', label: 'Sérum de vitamina C' },
        { id: 'm3', label: 'Hidratante' }, { id: 'm4', label: 'Protetor solar' }] },
      { id: 'noite', name: 'Pele · noite', icon: 'moon', days: [0, 1, 2, 3, 4, 5, 6], steps: [
        { id: 'n1', label: 'Desmaquilhar' }, { id: 'n2', label: 'Limpeza' },
        { id: 'n3', label: 'Sérum ou retinol' }, { id: 'n4', label: 'Hidratante' }] },
      { id: 'cabelo', name: 'Cabelo e corpo', icon: 'drop', days: [2, 6], steps: [
        { id: 'c1', label: 'Óleo no couro cabeludo' }, { id: 'c2', label: 'Máscara de cabelo' }, { id: 'c3', label: 'Esfoliar o corpo' }] },
    ],
  };
  const SC_ICON = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    moon: '<path d="M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5Z"/>',
    drop: '<path d="M12 3.5c3 3.6 6 7 6 10.3a6 6 0 0 1-12 0c0-3.3 3-6.7 6-10.3Z"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/>',
  };
  const scSettings = async () => (await store.get('settings', 'selfcare')) || structuredClone(SC_DEFAULT);
  const scLog = async date => (await store.get('selfcare', 'sc-' + date)) || { id: 'sc-' + date, date, done: {} };
  const routinesOn = (s, date) => s.routines.filter(r => (r.days || []).includes(isoDow(date)) && r.steps.length);

  /* Resumo para o ecrã Hoje */
  async function selfcareSummary(date = DB.todayKey()) {
    const [s, log] = await Promise.all([scSettings(), scLog(date)]);
    const rs = routinesOn(s, date).map(r => ({ r, n: r.steps.length, d: r.steps.filter(x => log.done[r.id + ':' + x.id]).length }));
    return { rows: rs, done: rs.reduce((a, x) => a + x.d, 0), total: rs.reduce((a, x) => a + x.n, 0) };
  }

  let scDate = DB.todayKey();
  async function renderSelfcare(view) {
    const today = DB.todayKey();
    const [s, log] = await Promise.all([scSettings(), scLog(scDate)]);
    const on = routinesOn(s, scDate), off = s.routines.filter(r => !on.includes(r));
    const total = on.reduce((a, r) => a + r.steps.length, 0);
    const done = on.reduce((a, r) => a + r.steps.filter(x => log.done[r.id + ':' + x.id]).length, 0);
    // últimos 7 dias, para ver a constância de cada rotina
    const days = Array.from({ length: 7 }, (_, i) => DB.shiftKey(scDate, i - 6));
    const logs = await Promise.all(days.map(scLog));
    const d = ui.longDate(DB.keyToDate(scDate));
    const card = r => {
      const n = r.steps.filter(x => log.done[r.id + ':' + x.id]).length;
      return `<section class="card sc-card" aria-label="${esc(r.name)}">
        <div class="row-between"><div class="dash-tile-head"><span class="dash-ico tone-pink">${svg(SC_ICON[r.icon] || SC_ICON.heart)}</span><h2>${esc(r.name)}</h2></div>
          <span class="pill num">${n}/${r.steps.length}</span></div>
        ${ui.bar(n, r.steps.length, 'var(--acc-self)')}
        <ul class="check-list">${r.steps.map(x => {
          const on = !!log.done[r.id + ':' + x.id];
          return `<li><button type="button" class="check-row ${on ? 'done' : ''}" data-act="sc-tick" data-k="${esc(r.id + ':' + x.id)}" aria-pressed="${on}">
            <span class="tick sm ${on ? 'on' : ''}" aria-hidden="true"></span><span>${esc(x.label)}</span></button></li>`;
        }).join('')}</ul>
        <div class="row-between"><div class="sc-dots" aria-label="Últimos 7 dias">${days.map((k, i) => {
          const applies = (r.days || []).includes(isoDow(k));
          const all = applies && r.steps.every(x => logs[i].done[r.id + ':' + x.id]);
          const some = applies && r.steps.some(x => logs[i].done[r.id + ':' + x.id]);
          return `<i class="${!applies ? 'off' : all ? 'on' : some ? 'half' : ''}" title="${esc(ui.shortDate(k))}"></i>`;
        }).join('')}</div>
        <button type="button" class="link-btn" data-act="sc-edit" data-id="${esc(r.id)}">Editar</button></div>
      </section>`;
    };
    view.innerHTML = `
      <header class="top row-between"><div><p class="weekday">Cuidar de mim</p><h1>Self-care</h1></div>
        <span class="big-pct num">${total ? Math.round(done / total * 100) : 0}%</span></header>
      <div class="daynav">
        <button type="button" class="icon-btn" data-act="sc-prev" aria-label="Dia anterior">‹</button>
        <div class="daynav-label"><b>${scDate === today ? 'Hoje' : esc(d.weekday)}</b><span class="muted">${esc(d.day)} · ${done} de ${total} feitos</span></div>
        <button type="button" class="icon-btn" data-act="sc-next" aria-label="Dia seguinte">›</button>
      </div>
      ${scDate !== today ? '<button type="button" class="link-btn" data-act="sc-today">Voltar a hoje</button>' : ''}
      <div class="wide-grid">${on.map(card).join('') || '<section class="card"><p class="muted">Nenhuma rotina para este dia.</p></section>'}</div>
      ${off.length ? `<section class="card"><h2>Noutros dias</h2><ul class="ex-list">${off.map(r => `<li><span>${esc(r.name)}</span>
        <button type="button" class="link-btn" data-act="sc-edit" data-id="${esc(r.id)}">${esc(daysText(r.days))} · Editar</button></li>`).join('')}</ul></section>` : ''}
      <button type="button" class="btn ghost full" data-act="sc-new">+ Nova rotina</button>
      <p class="muted lib-hint">Os pontinhos mostram os últimos 7 dias: cheio é rotina completa, meio é só parte.</p>`;
    view.onclick = async e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const re = () => renderSelfcare(view);
      if (b.dataset.act === 'sc-prev') { scDate = DB.shiftKey(scDate, -1); return re(); }
      if (b.dataset.act === 'sc-next') { scDate = DB.shiftKey(scDate, 1); return re(); }
      if (b.dataset.act === 'sc-today') { scDate = today; return re(); }
      if (b.dataset.act === 'sc-tick') {
        const l = await scLog(scDate); l.done[b.dataset.k] = !l.done[b.dataset.k];
        await store.save('selfcare', l); return re();
      }
      if (b.dataset.act === 'sc-edit') return routineForm(s, s.routines.find(r => r.id === b.dataset.id), re);
      if (b.dataset.act === 'sc-new') return routineForm(s, null, re);
    };
  }
  const daysText = days => (days || []).length === 7 ? 'Todos os dias' : (days || []).length ? days.slice().sort().map(i => WD[i]).join(', ') : 'Nenhum dia';

  function routineForm(s, r, after) {
    const draft = r ? structuredClone(r) : { id: DB.uid(), name: '', icon: 'heart', days: [0, 1, 2, 3, 4, 5, 6], steps: [] };
    const sh = ui.sheet('');
    const paint = () => sh.set(`
      <h2 class="sheet-title">${r ? 'Editar rotina' : 'Nova rotina'}</h2>
      <form id="rt-form" novalidate class="form-grid">
        <label class="lbl"><span>Nome</span><input class="field" id="rt-name" value="${esc(draft.name)}" placeholder="ex.: Pele · noite"></label>
        <div class="lbl"><span>Dias</span><div class="chips">${WD.map((w, i) => `<button type="button" class="chip day" data-day="${i}" aria-pressed="${draft.days.includes(i)}">${w}</button>`).join('')}</div></div>
        <div class="lbl"><span>Passos</span>
          <ul class="shop-list">${draft.steps.map((x, i) => `<li><span class="muted num">${i + 1}</span>
            <input class="field sm-left" data-step="${i}" value="${esc(x.label)}" aria-label="Passo ${i + 1}">
            <button type="button" class="x-btn" data-del="${i}" aria-label="Tirar passo">✕</button></li>`).join('')}</ul>
          <div class="inline-new"><input class="field" id="rt-new" placeholder="Novo passo (ex.: Protetor solar)"><button type="button" class="btn" id="rt-add">Adicionar</button></div>
        </div>
        <div class="sheet-actions">
          ${r ? '<button type="button" class="btn danger-ghost" id="rt-del">Eliminar rotina</button>' : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button></div>
      </form>`);
    const sync = () => {
      draft.name = sh.el.querySelector('#rt-name').value;
      sh.el.querySelectorAll('[data-step]').forEach(i => (draft.steps[+i.dataset.step].label = i.value));
    };
    paint();
    sh.el.addEventListener('click', async e => {
      const day = e.target.closest('[data-day]');
      if (day) { sync(); const i = +day.dataset.day; draft.days = draft.days.includes(i) ? draft.days.filter(x => x !== i) : [...draft.days, i]; return paint(); }
      const del = e.target.closest('[data-del]');
      if (del) { sync(); draft.steps.splice(+del.dataset.del, 1); return paint(); }
      if (e.target.closest('#rt-add')) {
        sync(); const v = sh.el.querySelector('#rt-new').value.trim(); if (!v) return;
        draft.steps.push({ id: DB.uid().slice(0, 8), label: v }); paint(); sh.el.querySelector('#rt-new').focus(); return;
      }
      if (e.target.closest('#rt-del')) {
        if (!(await ui.confirm('Eliminar rotina?', 'Os vistos dos dias anteriores ficam guardados.'))) return;
        s.routines = s.routines.filter(x => x.id !== draft.id); await store.save('settings', s); after(); return;
      }
    });
    sh.el.addEventListener('keydown', e => { if (e.target.id === 'rt-new' && e.key === 'Enter') { e.preventDefault(); sh.el.querySelector('#rt-add').click(); } });
    sh.el.addEventListener('submit', async e => {
      e.preventDefault(); sync();
      const pend = sh.el.querySelector('#rt-new').value.trim();
      if (pend) draft.steps.push({ id: DB.uid().slice(0, 8), label: pend });
      draft.name = draft.name.trim() || 'Rotina';
      draft.steps = draft.steps.filter(x => x.label.trim());
      const i = s.routines.findIndex(x => x.id === draft.id);
      if (i >= 0) s.routines[i] = draft; else s.routines.push(draft);
      await store.save('settings', s); sh.close(); after();
    });
  }

  /* ================= CADERNO ================= */
  let noteId = null;
  const plain = html => { const d = document.createElement('div'); d.innerHTML = (html || '').replace(/<\/(p|div|h\d|li)>|<br\s*\/?>/gi, ' '); return (d.textContent || '').replace(/\s+/g, ' ').trim(); };
  /* Limpa o HTML guardado: só ficam etiquetas de texto simples (sem scripts, imagens externas ou atributos) */
  const ALLOWED = new Set(['P', 'DIV', 'BR', 'H1', 'H2', 'H3', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'UL', 'OL', 'LI', 'HR', 'MARK', 'SPAN', 'BLOCKQUOTE']);
  function clean(html) {
    const t = document.createElement('template'); t.innerHTML = html || '';
    const walk = n => [...n.childNodes].forEach(c => {
      if (c.nodeType === 1) {
        if (!ALLOWED.has(c.tagName)) { if (/^(SCRIPT|STYLE|IFRAME|OBJECT|IMG|SVG|LINK|META)$/.test(c.tagName)) c.remove(); else { walk(c); c.replaceWith(...c.childNodes); } return; }
        const bg = c.tagName === 'SPAN' || c.tagName === 'MARK' ? (c.style && c.style.backgroundColor) : '';
        [...c.attributes].forEach(a => c.removeAttribute(a.name));
        if (bg && /^(rgb|#)/.test(bg)) c.style.backgroundColor = bg;
        walk(c);
      } else if (c.nodeType !== 3) c.remove();
    });
    walk(t.content);
    return t.innerHTML;
  }

  async function renderNotebook(view) {
    const notes = (await store.all('notes')).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    const cur = notes.find(n => n.id === noteId) || null;
    const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const dShort = iso => { const d = new Date(iso); return `${d.getDate()} ${MES[d.getMonth()]}`; };
    const TB = [
      ['formatBlock:H1', 'H1'], ['formatBlock:H2', 'H2'], ['formatBlock:P', 'Aa'], ['|'],
      ['bold', '<b>B</b>'], ['italic', '<i>I</i>'], ['underline', '<u>U</u>'], ['strikeThrough', '<s>S</s>'], ['|'],
      ['insertUnorderedList', '•≡'], ['insertOrderedList', '1.'], ['insertHorizontalRule', '—'], ['hilite', '<mark>M</mark>'], ['|'],
      ['undo', '↶'], ['redo', '↷'],
    ];
    view.innerHTML = `
      <header class="top row-between"><div><p class="weekday">Ideias, notas e listas</p><h1>Caderno</h1></div></header>
      <div class="nb ${cur ? 'has-cur' : ''}">
        <section class="card nb-pages" aria-label="Páginas">
          <div class="row-between"><h2>Páginas</h2><button type="button" class="round-add" data-act="nb-new" aria-label="Nova página">+</button></div>
          ${notes.length ? `<ul class="nb-list">${notes.map(n => `<li><button type="button" class="nb-item ${n.id === noteId ? 'on' : ''}" data-act="nb-open" data-id="${esc(n.id)}">
            <span class="row-between"><b>${esc(n.title || 'Sem título')}</b><small class="num">${esc(dShort(n.updatedAt))}</small></span>
            <small class="muted">${esc(plain(n.html).slice(0, 60)) || '…'}</small></button></li>`).join('')}</ul>`
            : '<p class="muted">Ainda sem páginas. Toca em + para escrever a primeira.</p>'}
        </section>
        ${cur ? `<section class="nb-editor" aria-label="Página">
          <div class="card nb-toolbar" role="toolbar" aria-label="Formatação">
            <button type="button" class="nb-back" data-act="nb-close" aria-label="Voltar às páginas">‹ Páginas</button>
            ${TB.map(([c, l]) => c === '|' ? '<span class="nb-sep"></span>' : `<button type="button" data-cmd="${c}" aria-label="${esc(c)}">${l}</button>`).join('')}
            <button type="button" class="nb-del" data-act="nb-del" aria-label="Eliminar página">Eliminar</button>
          </div>
          <article class="nb-paper">
            <input class="nb-title" id="nb-title" value="${esc(cur.title || '')}" placeholder="Sem título" aria-label="Título">
            <div class="nb-body" id="nb-body" contenteditable="true" data-placeholder="Começa a escrever…">${clean(cur.html)}</div>
            <p class="muted nb-saved" id="nb-saved">Guardado</p>
          </article>
        </section>` : ''}
      </div>`;
    view.onclick = async e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'nb-new') { const n = await store.save('notes', { title: '', html: '' }); noteId = n.id; await renderNotebook(view); const t = view.querySelector('#nb-title'); if (t) t.focus(); return; }
      if (b.dataset.act === 'nb-open') { noteId = b.dataset.id; await renderNotebook(view); if (innerWidth < 760) scrollTo(0, 0); return; }
      if (b.dataset.act === 'nb-close') { noteId = null; return renderNotebook(view); }
      if (b.dataset.act === 'nb-del') {
        if (!(await ui.confirm('Eliminar página?', 'Esta página desaparece do caderno.'))) return;
        await store.remove('notes', noteId); noteId = null; return renderNotebook(view);
      }
    };
    if (!cur) return;
    const body = view.querySelector('#nb-body'), title = view.querySelector('#nb-title'), saved = view.querySelector('#nb-saved');
    let t = null;
    const save = () => { saved.textContent = 'A guardar…'; clearTimeout(t); t = setTimeout(async () => {
      const n = await store.get('notes', cur.id); if (!n) return;
      await store.save('notes', { ...n, title: title.value.trim(), html: clean(body.innerHTML) });
      saved.textContent = 'Guardado';
      const it = view.querySelector('.nb-item.on');
      if (it) { it.querySelector('b').textContent = title.value.trim() || 'Sem título'; it.querySelector('small.muted').textContent = plain(body.innerHTML).slice(0, 60) || '…'; }
    }, 500); };
    body.addEventListener('input', save); title.addEventListener('input', save);
    title.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); body.focus(); } });
    // colar só texto (evita trazer cores e letras de outros sítios)
    body.addEventListener('paste', e => { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain')); });
    view.querySelector('.nb-toolbar').addEventListener('mousedown', e => { if (e.target.closest('[data-cmd]')) e.preventDefault(); });
    view.querySelector('.nb-toolbar').addEventListener('click', e => {
      const b = e.target.closest('[data-cmd]'); if (!b) return;
      const [cmd, arg] = b.dataset.cmd.split(':');
      body.focus();
      if (cmd === 'hilite') document.execCommand('hiliteColor', false, '#FBE6EC');
      else document.execCommand(cmd, false, arg ? `<${arg}>` : null);
      save();
    });
  }

  /* ================= LEMBRETES (Hoje) ================= */
  async function remindersHTML() {
    const open = (await store.all('reminders')).filter(r => !r.doneAt).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    return `<section class="card side-card rem-card" aria-label="Lembretes">
      <div class="row-between"><h2>Lembretes</h2><span class="muted num">${open.length} por fazer</span></div>
      ${open.length ? `<ul class="check-list">${open.map(r => `<li><button type="button" class="check-row" data-act="rem-done" data-id="${esc(r.id)}">
        <span class="tick sm" aria-hidden="true"></span><span>${esc(r.text)}</span></button></li>`).join('')}</ul>`
        : '<p class="muted">Nada para lembrar. O que escreveres aqui fica todos os dias até o marcares.</p>'}
      <form class="inline-new rem-form" novalidate><input class="field" name="t" placeholder="Lembrar-me de…" autocomplete="off" aria-label="Novo lembrete"><button type="submit" class="round-add" aria-label="Acrescentar">+</button></form>
    </section>`;
  }
  function bindReminders(el, rerender) {
    const card = el.querySelector('.rem-card'); if (!card) return;
    card.addEventListener('submit', async e => {
      e.preventDefault(); const v = e.target.t.value.trim(); if (!v) return;
      await store.save('reminders', { text: v }); rerender();
    });
    card.addEventListener('click', async e => {
      const b = e.target.closest('[data-act=rem-done]'); if (!b) return;
      const r = await store.get('reminders', b.dataset.id); if (!r) return;
      b.classList.add('done'); b.querySelector('.tick').classList.add('on');
      await store.save('reminders', { ...r, doneAt: new Date().toISOString() });
      setTimeout(rerender, 350);
    });
  }

  /* ================= PRÓXIMOS DIAS (Hoje) ================= */
  async function comingUpHTML() {
    const today = DB.todayKey(), rows = [];
    for (let i = 1; i <= 7; i++) {
      const k = DB.shiftKey(today, i);
      (await DB.agenda.dayItems(k)).filter(x => !x.done && !(x.task && x.late)).forEach(x => rows.push({ k, x }));
    }
    const shown = rows.slice(0, 6);
    return `<section class="card side-card" aria-label="Próximos dias">
      <div class="row-between"><h2>A seguir</h2><a class="mini-pill" href="#calendario">Calendário</a></div>
      ${shown.length ? `<ul class="up-list">${shown.map(({ k, x }) => `<li><span class="up-date"><b class="num">${DB.keyToDate(k).getDate()}</b><small>${WD[isoDow(k)]}</small></span>
        <span><b>${esc(x.title)}</b><small class="muted">${esc(x.time || 'sem hora')}</small></span></li>`).join('')}</ul>
        ${rows.length > shown.length ? `<p class="muted">+ ${rows.length - shown.length} nos próximos 7 dias</p>` : ''}`
        : '<p class="muted">Nada nos próximos 7 dias.</p>'}
    </section>`;
  }

  /* ================= CALENDÁRIO ================= */
  let calMonth = DB.todayKey().slice(0, 7), calSel = DB.todayKey();
  async function renderCalendar(view) {
    const today = DB.todayKey();
    const [y, m] = calMonth.split('-').map(Number);
    const first = `${calMonth}-01`, start = mondayOf(first);
    const last = DB.todayKey(new Date(y, m, 0));
    const cells = []; for (let k = start; cells.length < 42; k = DB.shiftKey(k, 1)) { cells.push(k); if (cells.length % 7 === 0 && k >= last) break; }
    const [agenda, appts, todos] = await Promise.all([store.all('agenda'), store.all('appointments'), store.all('todos')]);
    const by = new Map(cells.map(k => [k, []]));
    agenda.forEach(a => by.has(a.date) && by.get(a.date).push({ t: a.title, k: a.kind, time: a.time, done: a.done }));
    const apptN = new Map();
    appts.filter(a => !a.noteOnly).forEach(a => by.has(a.date) && apptN.set(a.date, (apptN.get(a.date) || 0) + 1));
    todos.filter(t => t.due && !t.doneAt).forEach(t => by.has(t.due) && by.get(t.due).push({ t: t.title, k: 'tarefa', time: t.time }));
    cells.forEach(k => DB.extcal.on(k).forEach(e => by.get(k).push({ t: e.title, k: 'externo', time: e.time, color: e.color })));
    by.forEach(l => l.sort((a, b) => (a.time || '99').localeCompare(b.time || '99')));
    const label = cap(new Date(y, m - 1, 1).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' }));
    const monthItems = agenda.filter(a => a.date && a.date.slice(0, 7) === calMonth);
    const stats = [
      ['Consultas', appts.filter(a => !a.noteOnly && a.date && a.date.slice(0, 7) === calMonth).length],
      ['Treinos', monthItems.filter(a => a.kind === 'treino').length],
      ['Refeições planeadas', monthItems.filter(a => a.kind === 'refeicao').length],
      ['Tarefas por fazer', todos.filter(t => t.due && !t.doneAt && t.due.slice(0, 7) === calMonth).length],
    ];
    const selD = DB.keyToDate(calSel).toLocaleDateString('pt-PT', { weekday: 'long' });
    view.innerHTML = `
      <header class="top row-between"><div class="cal-head">
          <button type="button" class="icon-btn sm" data-act="c-prev" aria-label="Mês anterior">‹</button>
          <h1>${esc(label)}</h1>
          <button type="button" class="icon-btn sm" data-act="c-next" aria-label="Mês seguinte">›</button>
          ${calMonth !== today.slice(0, 7) ? '<button type="button" class="mini-pill" data-act="c-today">Este mês</button>' : ''}</div>
        <button type="button" class="round-add dark" data-act="c-add" aria-label="Acrescentar">+</button></header>
      <section class="card cal-card">
        <div class="cal-grid">${WD.map(w => `<span class="cal-wd">${w}</span>`).join('')}
          ${cells.map(k => {
            const l = by.get(k), n = apptN.get(k) || 0, other = k.slice(0, 7) !== calMonth;
            const chips = [...(n ? [{ t: `${n} ${n > 1 ? 'consultas' : 'consulta'}`, k: 'consulta' }] : []), ...l];
            return `<button type="button" class="cal-cell ${other ? 'other' : ''} ${k === today ? 'today' : ''} ${k === calSel ? 'sel' : ''}" data-act="c-day" data-day="${k}"
                aria-label="${esc(ui.shortDate(k))}${chips.length ? `, ${chips.length} itens` : ''}">
              <span class="cal-n num">${DB.keyToDate(k).getDate()}</span>
              <span class="cal-chips">${chips.slice(0, 3).map(c => `<i class="cal-chip" data-color="${esc(c.k)}"${c.color ? ` style="--k:${esc(c.color)}"` : ''}>${esc(c.t)}</i>`).join('')}${chips.length > 3 ? `<i class="cal-more">+${chips.length - 3}</i>` : ''}</span>
              <span class="cal-dots">${chips.slice(0, 4).map(c => `<i data-color="${esc(c.k)}"${c.color ? ` style="--k:${esc(c.color)}"` : ''}></i>`).join('')}</span>
            </button>`;
          }).join('')}</div>
      </section>
      <div class="wide-grid two">
        <div id="cal-day">${await DB.agenda.cardHTML(calSel, cap(selD), '')}</div>
        <div class="tg-col"><section class="card" aria-label="Este mês"><h2>Este mês</h2>
          <dl class="month-stats">${stats.map(([l, v]) => `<div><dt>${l}</dt><dd class="num">${v}</dd></div>`).join('')}</dl>
          <p class="muted">Toca num dia para ver e acrescentar o que tens. O que acrescentares aparece também no ecrã Hoje.</p>
        </section>
        ${await DB.extcal.cardHTML()}</div>
      </div>`;
    const re = () => renderCalendar(view);
    DB.agenda.bind(view, re);
    view.onclick = e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'c-prev' || b.dataset.act === 'c-next') { const d = new Date(y, m - 1 + (b.dataset.act === 'c-next' ? 1 : -1), 1); calMonth = DB.todayKey(d).slice(0, 7); return re(); }
      if (b.dataset.act === 'c-today') { calMonth = today.slice(0, 7); calSel = today; return re(); }
      if (b.dataset.act === 'c-day') { calSel = b.dataset.day; if (calSel.slice(0, 7) !== calMonth) calMonth = calSel.slice(0, 7);
        return re().then(() => { if (innerWidth < 760) view.querySelector('#cal-day').scrollIntoView({ behavior: 'smooth', block: 'start' }); }); }
      if (b.dataset.act === 'c-add') return DB.agenda.edit(null, calSel, re, { kind: 'outro' });
      if (b.dataset.act.startsWith('cl-')) return DB.extcal.onAct(b, re);
    };
    DB.extcal.refresh().then(ch => { if (ch && location.hash === '#calendario') re(); });
  }

  /* ================= COMPRAS E REFEIÇÕES ================= */
  let mealWeek = mondayOf(DB.todayKey());
  async function renderGroceries(view) {
    const days = Array.from({ length: 7 }, (_, i) => DB.shiftKey(mealWeek, i));
    const all = await store.all('agenda');
    const meals = days.map(k => all.filter(a => a.date === k && a.kind === 'refeicao').sort((a, b) => (a.time || '99').localeCompare(b.time || '99')));
    const today = DB.todayKey();
    const fmt = k => DB.keyToDate(k).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' }).replace('.', '');
    view.innerHTML = `
      <header class="top"><p class="weekday">Listas e refeições</p><h1>Compras</h1></header>
      <div class="groc">${await DB.kitchen.html('listas', today)}</div>
      <section class="card meals-week" aria-label="Refeições da semana">
        <div class="row-between"><h2>Refeições da semana</h2><button type="button" class="mini-pill" data-act="mw-copy">Copiar semana anterior</button></div>
        <div class="cal-head sm">
          <button type="button" class="icon-btn sm" data-act="mw-prev" aria-label="Semana anterior">‹</button>
          <b class="num">${esc(fmt(days[0]))} – ${esc(fmt(days[6]))}</b>
          <button type="button" class="icon-btn sm" data-act="mw-next" aria-label="Semana seguinte">›</button></div>
        <div class="mw-grid">${days.map((k, i) => `<div class="mw-day ${k === today ? 'today' : ''}">
            <div class="row-between"><b>${WD[i]}</b><small class="num muted">${DB.keyToDate(k).getDate()}</small></div>
            ${meals[i].map(a => `<button type="button" class="mw-meal ${a.done ? 'done' : ''}" data-act="mw-edit" data-id="${esc(a.id)}">
              ${a.photo ? `<img src="${a.photo}" alt="">` : ''}<small class="muted">${esc(a.time || '')}</small><span>${esc(a.title)}</span></button>`).join('')}
            <button type="button" class="mw-add" data-act="mw-add" data-day="${k}">+ Refeição</button></div>`).join('')}</div>
        <p class="muted">As refeições aparecem no plano do dia, no ecrã Hoje. Podes escolher uma receita do ebook.</p>
      </section>`;
    const re = () => renderGroceries(view);
    DB.kitchen.bind(view, re);
    view.onclick = async e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const a = b.dataset.act;
      if (a.startsWith('k-')) return DB.kitchen.onAct(b, today, re);
      if (a === 'mw-prev' || a === 'mw-next') { mealWeek = DB.shiftKey(mealWeek, a === 'mw-next' ? 7 : -7); return re(); }
      if (a === 'mw-add') return DB.agenda.edit(null, b.dataset.day, re, { kind: 'refeicao' });
      if (a === 'mw-edit') { const it = await store.get('agenda', b.dataset.id); if (it) DB.agenda.edit(it, it.date, re); return; }
      if (a === 'mw-copy') {
        const prev = all.filter(x => x.kind === 'refeicao' && x.date >= DB.shiftKey(mealWeek, -7) && x.date < mealWeek);
        if (!prev.length) return ui.confirm('Semana anterior vazia', 'Não há refeições planeadas na semana anterior para copiar.', 'OK');
        for (const x of prev) {
          const date = DB.shiftKey(x.date, 7);
          if (all.some(y => y.kind === 'refeicao' && y.date === date && y.title === x.title)) continue;
          const { id, createdAt, updatedAt, done, ...rest } = x;
          await store.save('agenda', { ...rest, date, done: false });
        }
        return re();
      }
    };
  }

  return { renderSelfcare, renderNotebook, renderCalendar, renderGroceries, selfcareSummary, remindersHTML, bindReminders, comingUpHTML, mondayOf, isoDow, WD };
})();
