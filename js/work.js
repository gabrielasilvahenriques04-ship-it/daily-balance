/* =========================================================
   WORK: agenda de consultas
   Vista diária e semanal. Cada consulta tem data, hora, nome
   da pessoa e valor. Tocar numa consulta marca-a como realizada
   (fica rosa bebé e mostra o valor ganho). Por baixo de cada
   nome há três tarefas: confirmar o horário, pago e
   "Nota de consulta a enviar". A vista "Pendentes" junta quem
   falta confirmar, quem falta pagar e as notas por enviar.

   PRIVACIDADE: os dados das consultas ficam só no telemóvel
   (IndexedDB), tal como o resto da app. Nunca vão para o
   repositório nem para nenhum servidor.
   ========================================================= */
window.DB = window.DB || {};

DB.work = (function () {
  const { store, calc, ui } = DB;
  const { n0, n1, esc, inputVal, bar } = ui;
  const COL = 'appointments';
  const money = v => (v == null || Number.isNaN(v) ? '' : Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', ','));

  let mode = 'semana';   // dia | semana | pendentes | contas
  let month = DB.todayKey().slice(0, 7);   // mês aberto em Contas (AAAA-MM)
  let date = DB.todayKey();
  let view = null;

  const eur = v => new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR', maximumFractionDigits: Number.isInteger(v) ? 0 : 2 }).format(v || 0);
  const isoDay = key => ((DB.keyToDate(key).getDay() + 6) % 7) + 1;
  const weekStart = key => DB.shiftKey(key, 1 - isoDay(key));
  const byTime = (a, b) => (a.time || '').localeCompare(b.time || '') || a.client.localeCompare(b.client, 'pt');

  async function inRange(from, to) {
    const all = await store.all(COL);
    return all.filter(a => !a.noteOnly && a.date >= from && a.date <= to).sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b));
  }

  /* Nota de consulta por enviar: consultas realizadas ou cujo dia já chegou, sem nota enviada */
  const needsNote = a => !a.noteSent && (a.done || a.date <= DB.todayKey());

  const totals = list => {
    const done = list.filter(a => a.done);
    return {
      n: list.length, done: done.length,
      earned: done.reduce((s, a) => s + (a.price || 0), 0),
      expected: list.reduce((s, a) => s + (a.price || 0), 0),
      notes: list.filter(needsNote).length,
      unconfirmed: list.filter(a => !a.confirmed && !a.done).length,
      unpaid: list.filter(a => !a.paid && (a.done || a.confirmed)).length,
    };
  };

  /* ---------- Render principal ---------- */
  async function render(el) {
    view = el;
    const seg = [['dia', 'Dia'], ['semana', 'Semana'], ['pendentes', 'Pendentes'], ['contas', 'Contas']]
      .map(([k, l]) => `<button type="button" data-act="mode" data-mode="${k}" aria-pressed="${mode === k}">${l}</button>`).join('');
    const body = mode === 'dia' ? await dayHTML() : mode === 'semana' ? await weekHTML() : mode === 'pendentes' ? await pendingHTML() : await financeHTML();
    view.innerHTML = `
      <header class="top row-between"><div><p class="weekday">Agenda de consultas</p><h1>Work</h1></div>
        <button type="button" class="btn ghost" data-act="clients">Pacientes</button></header>
      <div class="seg seg4" role="group" aria-label="Vista">${seg}</div>
      ${DB.persistent ? '' : '<p class="demo-note">Pré-visualização: os dados não ficam guardados depois de fechar.</p>'}
      ${body}
      ${mode === 'contas' ? '' : '<button type="button" class="btn full" data-act="new">+ Nova consulta</button>'}
      ${mode === 'pendentes' || mode === 'contas' ? '' : '<p class="muted lib-hint">Toca numa consulta quando ela acontecer: fica rosa e conta o valor ganho. Os dados das consultas ficam só neste telemóvel.</p>'}`;
    view.onclick = onClick;
  }
  const rerender = () => render(view);

  /* Navegação ‹ › para dia ou semana (permite ir para o futuro) */
  function nav(title, sub) {
    return `
      <div class="daynav">
        <button type="button" class="icon-btn" data-act="prev" aria-label="Anterior">‹</button>
        <div class="daynav-label"><b>${esc(title)}</b><span class="muted">${esc(sub)}</span></div>
        <button type="button" class="icon-btn" data-act="next" aria-label="Seguinte">›</button>
      </div>`;
  }

  function summaryHTML(t, label) {
    return `
      <section class="card work-sum" aria-label="Resumo ${esc(label)}">
        <div class="work-sum-main">
          <span class="muted">Ganho ${esc(label)}</span>
          <b class="num">${eur(t.earned)}</b>
          ${t.expected > t.earned ? `<span class="muted num">de ${eur(t.expected)} previstos</span>` : ''}
        </div>
        <dl class="work-kpis">
          <div><dt>Realizadas</dt><dd class="num">${t.done} / ${t.n}</dd></div>
          <div><dt>Por confirmar</dt><dd class="num">${t.unconfirmed}</dd></div>
          <div><dt>Por pagar</dt><dd class="num">${t.unpaid}</dd></div>
          <div><dt>Notas a enviar</dt><dd class="num">${t.notes}</dd></div>
        </dl>
      </section>`;
  }

  /* Uma tarefa com visto (confirmar horário, pago, nota enviada) */
  const task = (a, field, on, off) => `
    <button type="button" class="appt-task${a[field] ? ' on' : ''}" data-act="flag" data-field="${field}" data-id="${esc(a.id)}" aria-pressed="${!!a[field]}">
      <span class="tick sm ${a[field] ? 'on' : ''}" aria-hidden="true"></span><span>${a[field] ? on : off}</span>
    </button>`;

  function apptHTML(a) {
    return `
      <li class="appt${a.done ? ' done' : ''}">
        <button type="button" class="appt-main" data-act="toggle" data-id="${esc(a.id)}" aria-pressed="${!!a.done}">
          <span class="appt-time num">${esc(a.time || '--:--')}</span>
          <span class="appt-name"><b>${esc(a.client)}</b>
            <span class="muted">${a.done ? 'Realizada' : 'Toca quando acontecer'}</span></span>
          <span class="appt-val num">${a.prepaid ? '<span class="prepaid">Já pagou</span>' : a.done ? '+' + eur(a.price) : eur(a.price)}</span>
        </button>
        <div class="appt-foot">
          <div class="appt-tasks">
            ${task(a, 'confirmed', 'Horário confirmado', 'Confirmar horário')}
            ${a.prepaid ? '' : task(a, 'paid', 'Pago', 'Por pagar')}
            ${task(a, 'noteSent', 'Nota de consulta enviada', 'Nota de consulta a enviar')}
          </div>
          <button type="button" class="link-btn" data-act="edit" data-id="${esc(a.id)}">Editar</button>
        </div>
      </li>`;
  }

  async function dayHTML() {
    const list = await inRange(date, date);
    const d = ui.longDate(DB.keyToDate(date)), today = DB.todayKey();
    const title = date === today ? 'Hoje' : date === DB.shiftKey(today, 1) ? 'Amanhã' : date === DB.shiftKey(today, -1) ? 'Ontem' : d.weekday;
    return `
      ${nav(title, d.day)}
      ${date !== today ? '<button type="button" class="link-btn" data-act="today">Voltar a hoje</button>' : ''}
      ${summaryHTML(totals(list), 'no dia')}
      <section class="card">
        ${list.length ? `<ul class="appt-list">${list.map(apptHTML).join('')}</ul>`
          : '<p class="muted">Sem consultas marcadas neste dia.</p>'}
      </section>`;
  }

  async function weekHTML() {
    const ws = weekStart(date), we = DB.shiftKey(ws, 6), today = DB.todayKey();
    const list = await inRange(ws, we);
    const fmt = k => DB.keyToDate(k).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' });
    const title = ws === weekStart(today) ? 'Esta semana' : ws === DB.shiftKey(weekStart(today), 7) ? 'Próxima semana'
      : ws === DB.shiftKey(weekStart(today), -7) ? 'Semana passada' : 'Semana';
    const days = [];
    for (let i = 0; i < 7; i++) {
      const k = DB.shiftKey(ws, i), items = list.filter(a => a.date === k);
      const t = totals(items);
      const lbl = ui.longDate(DB.keyToDate(k));
      // fim de semana sem consultas não aparece, para a lista ficar curta
      if (!items.length && i >= 5) continue;
      days.push(`
        <section class="card work-day${k === today ? ' is-today' : ''}">
          <div class="row-between">
            <button type="button" class="work-day-head" data-act="open-day" data-date="${k}">
              <b>${esc(lbl.weekday)}</b> <span class="muted">${esc(lbl.day)}</span></button>
            ${t.n ? `<span class="pill num">${t.done ? eur(t.earned) : `${t.n} consulta${t.n > 1 ? 's' : ''}`}</span>` : ''}
          </div>
          ${items.length ? `<ul class="appt-list">${items.map(apptHTML).join('')}</ul>`
            : `<button type="button" class="add-btn" data-act="new" data-date="${k}">+ Consulta</button>`}
        </section>`);
    }
    return `
      ${nav(title, `${fmt(ws)} – ${fmt(we)}`)}
      ${ws !== weekStart(today) ? '<button type="button" class="link-btn" data-act="today">Voltar a esta semana</button>' : ''}
      ${summaryHTML(totals(list), 'na semana')}
      ${days.join('')}`;
  }

  /* ---------- PENDENTES ----------
     Mensagens para confirmar horário: consultas das próximas 2 semanas ainda sem confirmação.
     Por pagar: consultas confirmadas ou realizadas ainda sem pagamento.
     Notas a enviar: todas as consultas realizadas ou já passadas sem nota enviada (sem limite de datas). */
  async function pendingHTML() {
    const today = DB.todayKey(), all = await store.all(COL);
    const sort = l => l.sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b));
    const when = a => `${ui.shortDate(a.date)}${a.time ? ' · ' + a.time : ''}`;
    const appts = all.filter(a => !a.noteOnly);
    const toConfirm = sort(appts.filter(a => !a.confirmed && !a.done && a.date >= today && a.date <= DB.shiftKey(today, 13)));
    const toPay = sort(appts.filter(a => !a.paid && (a.done || a.confirmed)));
    // inclui as notas acrescentadas à mão (consultas que não estão na agenda)
    const notes = sort(all.filter(a => a.noteOnly ? !a.noteSent : needsNote(a)));
    const owed = toPay.reduce((s, a) => s + (a.price || 0), 0);
    const row = (a, field, extra = '') => `<li>
        <button type="button" class="pend-row" data-act="flag" data-field="${field}" data-id="${esc(a.id)}" aria-pressed="false">
          <span class="tick sm" aria-hidden="true"></span>
          <span class="pend-main"><b>${esc(a.client)}</b><span class="muted">${esc(when(a))}${extra}</span></span>
          ${field === 'paid' ? `<span class="num pend-val">${eur(a.price)}</span>` : ''}
        </button></li>`;
    const block = (title, sub, list, field, empty, cls) => `
      <section class="card pend ${cls}">
        <div class="row-between"><h2>${title}</h2>${list.length ? `<span class="pill num">${sub}</span>` : ''}</div>
        ${list.length ? `<ul class="pend-list">${list.map(a => row(a, field, field === 'paid' && !a.done ? ' · ainda não realizada' : '')).join('')}</ul>`
          : `<p class="muted">${empty}</p>`}
      </section>`;
    return `
      <p class="muted lib-hint">Toca no círculo quando estiver tratado: a pessoa sai desta lista.</p>
      ${block('Confirmar horário', `${toConfirm.length}`, toConfirm, 'confirmed', 'Ninguém por confirmar nas próximas 2 semanas.', 'pend-blue')}
      ${block('Por pagar', eur(owed), toPay, 'paid', 'Tudo pago.', 'pend-pink')}
      ${block('Notas de consulta a enviar', `${notes.length}`, notes, 'noteSent', 'Não tens notas por enviar.', '').replace('</section>',
        '<button type="button" class="add-btn" data-act="add-notes">+ Acrescentar nomes</button><p class="muted small-note">Para consultas que não estão na agenda (por exemplo, de antes de usares a app).</p></section>')}`;
  }

  /* ---------- Ações ---------- */
  async function onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act, id = b.dataset.id;
    if (act === 'mode') { mode = b.dataset.mode; return rerender(); }
    if (act === 'prev' || act === 'next') { date = DB.shiftKey(date, (act === 'next' ? 1 : -1) * (mode === 'dia' ? 1 : 7)); return rerender(); }
    if (act === 'today') { date = DB.todayKey(); return rerender(); }
    if (act === 'open-day') { date = b.dataset.date; mode = 'dia'; return rerender(); }
    if (act === 'clients') return clientsSheet();
    if (act === 'add-notes') return addNotes();
    if (act === 'm-prev' || act === 'm-next') { month = shiftMonth(month, act === 'm-next' ? 1 : -1); return rerender(); }
    if (act === 'fin-new') return finEdit(null, b.dataset.kind);
    if (act === 'fin-tax') return taxEdit();
    if (act === 'fin-edit') return finEdit(await store.get('finance', id));
    if (act === 'new') return edit(null, b.dataset.date || (mode === 'dia' ? date : null));
    if (act === 'edit') return edit(await store.get(COL, id));
    if (act === 'toggle' || act === 'flag') {
      const a = await store.get(COL, id);
      if (!a) return;
      const f = act === 'toggle' ? 'done' : b.dataset.field;
      if (!['done', 'confirmed', 'paid', 'noteSent'].includes(f)) return;
      a[f] = !a[f];
      await store.save(COL, a);
      return rerender();
    }
  }

  /* Notas por enviar sem consulta na agenda: um nome por linha */
  async function addNotes() {
    const clients = await allClients();
    const sh = ui.sheet(`
      <h2 class="sheet-title">Notas por enviar</h2>
      <p class="muted">Escreve um nome por linha. Aparecem em Pendentes até tocares no círculo.</p>
      <form id="nt-form" novalidate>
        <textarea class="field area" id="nt-names" rows="6" autocomplete="off" placeholder="Um nome por linha"></textarea>
        <div class="ap-picks" id="nt-picks">${clients.slice(0, 60).map(c => `<button type="button" class="chip" data-name="${esc(c.name)}">${esc(c.name)}</button>`).join('')}</div>
        <label class="lbl"><span>Data da consulta</span><input class="field" type="date" id="nt-date" value="${DB.todayKey()}"></label>
        <p class="error" id="nt-err" hidden></p>
        <div class="sheet-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button type="submit" class="btn">Guardar</button></div>
      </form>`);
    const $ = q => sh.el.querySelector(q);
    // tocar num paciente acrescenta-o à lista
    $('#nt-picks').addEventListener('click', e => {
      const b = e.target.closest('[data-name]');
      if (!b) return;
      const t = $('#nt-names'), lines = t.value.split('\n').map(l => l.trim()).filter(Boolean);
      if (!lines.some(l => norm(l) === norm(b.dataset.name))) lines.push(b.dataset.name);
      t.value = lines.join('\n'); b.classList.add('on');
    });
    $('#nt-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const names = $('#nt-names').value.split('\n').map(l => l.trim().replace(/\s+/g, ' ')).filter(Boolean);
      const d = $('#nt-date').value || DB.todayKey();
      if (!names.length) { $('#nt-err').textContent = 'Escreve pelo menos um nome.'; $('#nt-err').hidden = false; return; }
      for (const n of names) {
        const m = clients.filter(c => norm(c.name) === norm(n));
        await store.save(COL, { noteOnly: true, client: m.length === 1 ? m[0].name : n, clientId: m.length === 1 ? m[0].id : null,
          date: d, time: '', price: 0, done: true, paid: true, confirmed: true, noteSent: false });
      }
      sh.close(); rerender();
    });
  }

  /* ---------- PACIENTES (nome + valor por consulta) ---------- */
  const allClients = async () => (await store.all('clients')).filter(c => !c.archived)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt') || (a.price || 0) - (b.price || 0));
  // nomes repetidos mostram o valor, para se distinguirem
  const clientLabel = (c, list) => list.filter(x => x.name.trim().toLowerCase() === c.name.trim().toLowerCase()).length > 1
    ? `${c.name} · ${eur(c.price)}` : c.name;

  /* Lê linhas do tipo "Nome Apelido   € 38,50" (como numa folha de cálculo) */
  function parseList(text) {
    const out = [], bad = [];
    text.split(/\r?\n/).forEach(line => {
      const l = line.trim();
      if (!l) return;
      const m = l.match(/^(.*?)[\s;,\t]*€?\s*(\d+(?:[.,]\d{1,2})?)\s*€?\s*$/);
      if (!m || !m[1].trim()) return bad.push(l);
      const name = m[1].replace(/[\s;\t€-]+$/, '').trim();
      out.push({ name: name.charAt(0).toUpperCase() + name.slice(1), price: calc.parse(m[2]) });
    });
    return { out, bad };
  }

  async function clientsSheet(msg) {
    const list = await allClients();
    const sh = ui.sheet(`
      <h2 class="sheet-title">Pacientes</h2>
      <p class="muted">Ficam só neste telemóvel. Ao marcar uma consulta, o valor preenche-se sozinho.</p>
      ${msg ? `<p class="ok">${esc(msg)}</p>` : ''}
      ${list.length ? `<ul class="lib-list plain">${list.map(c => `<li class="lib-item no-star">
        <button type="button" class="lib-main row-between" data-cl="${esc(c.id)}">
          <b>${esc(c.name)}</b><span class="num muted">${eur(c.price)}</span></button></li>`).join('')}</ul>`
        : '<p class="muted">Ainda sem pacientes.</p>'}
      <button type="button" class="btn full" data-cl-new>+ Paciente</button>
      <details class="paste-box"${list.length ? '' : ' open'}>
        <summary>Colar uma lista</summary>
        <p class="muted">Uma pessoa por linha, com o nome e o valor (ex.: <i>Maria Silva € 38,50</i>). Podes copiar diretamente do Excel ou das Notas.</p>
        <textarea class="field area" id="cl-paste" rows="6" autocomplete="off"></textarea>
        <p class="error" id="cl-err" hidden></p>
        <button type="button" class="btn ghost full" data-cl-import>Juntar à lista</button>
      </details>`);
    const $ = q => sh.el.querySelector(q);
    sh.el.addEventListener('click', async e => {
      const b = e.target.closest('[data-cl],[data-cl-new],[data-cl-import]');
      if (!b) return;
      if (b.hasAttribute('data-cl-new')) return clientEdit(null);
      if (b.hasAttribute('data-cl')) return clientEdit(await store.get('clients', b.dataset.cl));
      const { out, bad } = parseList($('#cl-paste').value);
      if (!out.length) { $('#cl-err').textContent = 'Não encontrei nomes com valor. Confirma que cada linha tem o nome e o valor.'; $('#cl-err').hidden = false; return; }
      // não duplica quem já existe com o mesmo nome e o mesmo valor
      const have = new Set(list.map(c => c.name.trim().toLowerCase() + '|' + c.price));
      let added = 0;
      for (const c of out) {
        const k = c.name.trim().toLowerCase() + '|' + c.price;
        if (have.has(k)) continue;
        have.add(k); added++;
        await store.save('clients', c);
      }
      clientsSheet(`${added} paciente${added === 1 ? '' : 's'} acrescentado${added === 1 ? '' : 's'}.${bad.length ? ` ${bad.length} linha${bad.length === 1 ? '' : 's'} sem valor ficou de fora.` : ''}`);
    });
  }

  function clientEdit(c) {
    const sh = ui.sheet(`
      <h2 class="sheet-title">${c ? 'Editar paciente' : 'Novo paciente'}</h2>
      <form id="cl-form" novalidate>
        <label class="lbl"><span>Nome</span><input class="field" id="cl-name" autocomplete="off" value="${c ? esc(c.name) : ''}"></label>
        <label class="lbl"><span>Valor por consulta (€)</span><input class="field" id="cl-price" inputmode="decimal" autocomplete="off" value="${c ? money(c.price) : ''}"></label>
        <p class="error" id="cl-err" hidden></p>
        <div class="sheet-actions">
          ${c ? '<button type="button" class="btn danger-ghost" id="cl-del">Eliminar</button>' : '<button type="button" class="btn ghost" id="cl-back">Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = q => sh.el.querySelector(q);
    if (!c) { setTimeout(() => $('#cl-name').focus(), 250); $('#cl-back').addEventListener('click', () => clientsSheet()); }
    // eliminar só tira da lista; as consultas já marcadas mantêm-se
    else $('#cl-del').addEventListener('click', async () => { await store.save('clients', { ...c, archived: true }); clientsSheet(); });
    $('#cl-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const name = $('#cl-name').value.trim(), price = calc.parse($('#cl-price').value);
      const err = t => { $('#cl-err').textContent = t; $('#cl-err').hidden = false; };
      if (!name) return err('Escreve o nome.');
      if (!(price >= 0)) return err('Indica o valor (ex.: 38,50).');
      await store.save('clients', { ...(c || {}), name, price });
      clientsSheet();
    });
  }

  /* Compara nomes sem maiúsculas, acentos nem espaços a mais */
  const norm = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

  async function edit(a, presetDate) {
    const clients = await allClients();
    const st = a || { date: presetDate || DB.todayKey(), time: '', client: '', price: '' };
    const sh = ui.sheet(`
      <h2 class="sheet-title">${a ? 'Editar consulta' : 'Nova consulta'}</h2>
      <form id="ap-form" novalidate>
        <label class="lbl"><span>Paciente</span>
          <input class="field" id="ap-name" autocomplete="off" placeholder="Escreve o nome" value="${esc(st.client)}"></label>
        <div class="ap-picks" id="ap-picks" hidden></div>
        ${clients.length ? '' : '<p class="calc-note">Ainda não tens a lista de pacientes. Junta-a em <b>Pacientes</b> (no topo do Work) e o valor passa a aparecer sozinho.</p>'}
        <div class="grid2 tight">
          <label class="lbl"><span>Data</span><input class="field" type="date" id="ap-date" value="${esc(st.date)}"></label>
          <label class="lbl"><span>Hora</span><input class="field" type="time" id="ap-time" value="${esc(st.time)}"></label>
        </div>
        <label class="lbl"><span>Valor da consulta (€)</span>
          <input class="field" id="ap-price" inputmode="decimal" autocomplete="off" value="${st.price === '' ? '' : money(st.price)}">
          <span class="muted small-note" id="ap-price-note"></span></label>
        <label class="check"><input type="checkbox" id="ap-prepaid" ${st.prepaid ? 'checked' : ''}> Já pagou (consulta remarcada)</label>
        ${a ? '' : `<label class="lbl"><span>Repetir à mesma hora</span>
          <select class="field" id="ap-rep">
            <option value="1">Só esta vez</option>
            <option value="4">Todas as semanas, durante 4 semanas</option>
            <option value="8">Todas as semanas, durante 8 semanas</option>
            <option value="12">Todas as semanas, durante 12 semanas</option>
          </select></label>`}
        <p class="error" id="ap-err" hidden></p>
        <div class="sheet-actions">
          ${a ? '<button type="button" class="btn danger-ghost" id="ap-del">Eliminar</button>' : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = q => sh.el.querySelector(q);
    if (!a) setTimeout(() => $('#ap-name').focus(), 250);
    let chosen = a && a.clientId ? clients.find(c => c.id === a.clientId) || null : null;
    let priceTouched = !!a;   // ao editar, não muda o valor que já lá está
    // remarcação já paga: não pede valor (não conta outra vez como ganho nem como dívida)
    const syncPrepaid = () => { const on = $('#ap-prepaid').checked; $('#ap-price').disabled = on; $('#ap-price').closest('.lbl').classList.toggle('off', on); };
    $('#ap-prepaid').addEventListener('change', syncPrepaid); syncPrepaid();
    $('#ap-price').addEventListener('input', () => { priceTouched = true; $('#ap-price-note').textContent = ''; });
    const pick = c => {
      chosen = c;
      $('#ap-name').value = c.name;
      $('#ap-price').value = money(c.price);
      $('#ap-price-note').textContent = 'Valor da lista de pacientes (podes alterar).';
      $('#ap-picks').hidden = true;
      priceTouched = false;
    };
    // enquanto escreve: mostra as pessoas que começam assim; com um só resultado exato, preenche logo o valor
    $('#ap-name').addEventListener('input', () => {
      const q = norm($('#ap-name').value);
      chosen = null;
      if (!q) { $('#ap-picks').hidden = true; return; }
      const exact = clients.filter(c => norm(c.name) === q);
      const starts = clients.filter(c => norm(c.name).split(' ').some((w, i, ws) => ws.slice(i).join(' ').startsWith(q)));
      if (exact.length === 1 && starts.length === 1) return pick(exact[0]);
      if (exact.length === 1 && !priceTouched) { chosen = exact[0]; $('#ap-price').value = money(exact[0].price); $('#ap-price-note').textContent = 'Valor da lista de pacientes (podes alterar).'; }
      const list = starts.slice(0, 6);
      $('#ap-picks').innerHTML = list.map(c => `<button type="button" class="chip" data-pick="${esc(c.id)}">${esc(clientLabel(c, clients))} · ${esc(eur(c.price))}</button>`).join('');
      $('#ap-picks').hidden = !list.length;
    });
    $('#ap-picks').addEventListener('click', e => {
      const b = e.target.closest('[data-pick]');
      if (b) pick(clients.find(c => c.id === b.dataset.pick));
    });
    // ao sair do campo com um nome igual ao da lista, preenche
    $('#ap-name').addEventListener('change', () => {
      const m = clients.filter(c => norm(c.name) === norm($('#ap-name').value));
      if (m.length === 1 && (!chosen || chosen.id !== m[0].id)) pick(m[0]);
    });
    if (a) $('#ap-del').addEventListener('click', async () => {
      const ok = await ui.confirm('Eliminar consulta?', `${a.client}, ${ui.shortDate(a.date)}${a.time ? ' às ' + a.time : ''}.`);
      if (ok) { await store.remove(COL, a.id); rerender(); }
    });
    $('#ap-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const err = t => { $('#ap-err').textContent = t; $('#ap-err').hidden = false; };
      const client = $('#ap-name').value.trim().replace(/\s+/g, ' ');
      let c = chosen && norm(chosen.name) === norm(client) ? chosen : null;
      if (!c) { const m = clients.filter(x => norm(x.name) === norm(client)); if (m.length === 1) c = m[0]; }
      const d = $('#ap-date').value, time = $('#ap-time').value;
      const prepaid = $('#ap-prepaid').checked;
      const pv = prepaid ? '' : $('#ap-price').value.trim(), price = pv === '' ? 0 : calc.parse(pv);
      if (!client) return err('Escreve o nome.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return err('Escolhe a data.');
      if (!(price >= 0)) return err('O valor tem de ser um número (ex.: 38,50).');
      // pessoa nova com valor: entra na lista de pacientes, para a próxima vez já ter o valor
      if (!c && pv !== '' && !clients.some(x => norm(x.name) === norm(client))) c = await store.save('clients', { name: client, price });
      const reps = a ? 1 : Number($('#ap-rep').value) || 1;
      for (let i = 0; i < reps; i++) {
        // só a primeira consulta é a remarcada (já paga); as repetições seguintes têm o valor normal da pessoa
        const pp = prepaid && i === 0, normal = c ? c.price : 0;
        const k = DB.shiftKey(d, 7 * i), base = { client, clientId: c ? c.id : null, date: k, time,
          price: pp ? 0 : (prepaid ? normal : price), prepaid: pp };
        if (pp) base.paid = true; else if (a && a.prepaid) base.paid = false;
        await store.save(COL, i === 0 && a ? { ...a, ...base } : { done: false, confirmed: false, paid: false, noteSent: false, ...base });
      }
      date = d;
      sh.close(); rerender();
    });
  }

  /* Pequeno resumo para o ecrã Hoje (só se houver consultas hoje) */
  async function todaySummary() {
    const list = await inRange(DB.todayKey(), DB.todayKey());
    return list.length ? { list, t: totals(list) } : null;
  }

  /* ---------- CONTAS: ganhos e despesas ----------
     Ganhos das consultas: consultas realizadas no mês, agrupadas por paciente.
     Outros ganhos e despesas: registos à mão (coleção "finance"). */
  const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return DB.todayKey(d).slice(0, 7); };
  // Tipos escolhidos pela utilizadora (dez. 2026). Registos antigos com outros tipos mantêm o seu.
  const CATS = ['Comida', 'Casa', 'Telemóvel', 'Subscrições', 'Gym', 'Roupa', 'Voos', 'Hotéis', 'Cursos', 'Jantares',
    'Multa ClassPass', 'Unhas', 'Compras girlie', 'Dia a dia', 'Transportes', 'Uber Eats', 'Quotas OPP'];
  const INCOME_CATS = ['Salário', 'Prendas', 'Reembolsos'];
  const PATIENTS = 'Pagamentos de pacientes individuais';
  /* Descontos estimados sobre os pagamentos de pacientes (valores brutos, recibos verdes).
     Segurança Social: 21,4% sobre 70% do rendimento; IRS: retenção na fonte de 23% (art. 151.º CIRS, desde 2025).
     São estimativas: a utilizadora pode alterá-las (ex.: isenção no 1.º ano ou dispensa de retenção). */
  const TAX_DEFAULT = { ssPct: 21.4, ssBase: 70, irsPct: 23 };
  const taxSettings = async () => ({ ...TAX_DEFAULT, ...((await store.get('settings', 'finance')) || {}) });

  async function financeHTML() {
    const [y, m] = month.split('-').map(Number);
    const mLabel = (mm, opts) => { const [a, b] = mm.split('-').map(Number); return new Date(a, b - 1, 1).toLocaleDateString('pt-PT', opts); };
    const label = mLabel(month, { month: 'long', year: 'numeric' });
    const inMonth = r => r.date && r.date.slice(0, 7) === month;
    const allAppts = (await store.all(COL)).filter(a => !a.noteOnly && a.done && (a.price || 0) > 0);
    const allFin = await store.all('finance');
    const appts = allAppts.filter(inMonth);
    const fin = allFin.filter(inMonth).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
    const income = fin.filter(f => f.kind === 'income'), expenses = fin.filter(f => f.kind === 'expense');
    // ganhos por paciente
    const by = new Map();
    appts.forEach(a => {
      const k = a.clientId || norm(a.client);
      const g = by.get(k) || { name: a.client, n: 0, total: 0 };
      g.n++; g.total += a.price || 0; by.set(k, g);
    });
    const groups = [...by.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'pt'));
    const sum = l => l.reduce((s, x) => s + (x.amount ?? x.total ?? 0), 0);
    const gIn = sum(groups) + sum(income), gOut = sum(expenses);
    const tx = await taxSettings(), gross = sum(groups);
    const ss = gross * tx.ssBase / 100 * tx.ssPct / 100, irs = gross * tx.irsPct / 100, net = gross - ss - irs;
    // Segurança Social paga de 3 em 3 meses: soma do trimestre deste mês (jan–mar, abr–jun, jul–set, out–dez)
    const qStart = Math.floor((m - 1) / 3) * 3 + 1, qMonths = [0, 1, 2].map(i => `${y}-${String(qStart + i).padStart(2, '0')}`);
    const qGross = allAppts.filter(a => qMonths.includes(a.date.slice(0, 7))).reduce((s, a) => s + a.price, 0);
    const qSS = qGross * tx.ssBase / 100 * tx.ssPct / 100;
    const qLabel = `${mLabel(qMonths[0], { month: 'short' })}–${mLabel(qMonths[2], { month: 'short' })}`.replace(/\./g, '');
    const bal = gIn - ss - irs - gOut;   // saldo com os pagamentos de pacientes já sem descontos (estimativa)
    const owed = appts.filter(a => !a.paid).reduce((s, a) => s + (a.price || 0), 0);

    // Ganhos por tipo: pagamentos de pacientes (automático, das consultas) + tipos escolhidos à mão
    const inMap = new Map([[PATIENTS, sum(groups)]]);
    income.forEach(f => inMap.set(f.cat || 'Outros ganhos', (inMap.get(f.cat || 'Outros ganhos') || 0) + f.amount));
    const inCats = [...inMap.entries()].map(([name, v]) => ({ name, v })).filter(c => c.v > 0).sort((a, b) => b.v - a.v);
    // Despesas por tipo: os 5 maiores + "Outros"
    const PAL = ['#68002C', '#E098AC', '#7FB0CC', '#8AA563', '#E8C468', '#B9A08F'];
    const byCat = new Map();
    expenses.forEach(e => byCat.set(e.cat || 'Sem tipo', (byCat.get(e.cat || 'Sem tipo') || 0) + e.amount));
    let cats = [...byCat.entries()].map(([name, v]) => ({ name, v })).sort((a, b) => b.v - a.v);
    if (cats.length > 6) cats = [...cats.slice(0, 5), { name: 'Outros tipos', v: cats.slice(5).reduce((s, c) => s + c.v, 0) }];
    cats.forEach((c, i) => (c.color = PAL[i]));
    const donut = () => {
      const size = 132, sw = 18, r = (size - sw) / 2, C = 2 * Math.PI * r, h = size / 2, gap = cats.length > 1 ? 2 : 0;
      let off = 0;
      const segs = cats.map(c => {
        const len = c.v / gOut * C, s = `<circle cx="${h}" cy="${h}" r="${r}" fill="none" stroke="${c.color}" stroke-width="${sw}"
          stroke-dasharray="${Math.max(0, len - gap)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 ${h} ${h})"/>`;
        off += len; return s;
      }).join('');
      return `<svg class="ring" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${h}" cy="${h}" r="${r}" fill="none" stroke="var(--track)" stroke-width="${sw}"/>${segs}</svg>`;
    };

    // Últimos 6 meses: ganhos vs despesas
    const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
    const trend = months.map(mm => {
      const inM = r => r.date && r.date.slice(0, 7) === mm;
      const i = allAppts.filter(inM).reduce((s, a) => s + a.price, 0) + allFin.filter(f => f.kind === 'income' && inM(f)).reduce((s, f) => s + f.amount, 0);
      const o = allFin.filter(f => f.kind === 'expense' && inM(f)).reduce((s, f) => s + f.amount, 0);
      return { mm, i, o };
    });
    const tMax = Math.max(1, ...trend.flatMap(x => [x.i, x.o]));
    const withData = trend.filter(x => x.o > 0);
    const avgOut = withData.length ? withData.reduce((s, x) => s + x.o, 0) / withData.length : 0;
    const prev = trend[4].o, vsPrev = prev > 0 ? (gOut - prev) / prev * 100 : null;

    const row = f => `<li><button type="button" class="tx-row" data-act="fin-edit" data-id="${esc(f.id)}">
        <span class="tx-ico ${f.kind}" aria-hidden="true">${f.kind === 'expense' ? '−' : '+'}</span>
        <span class="tx-main"><b>${esc(f.desc || (f.kind === 'income' ? 'Ganho' : 'Despesa'))}</b>
          <span class="muted">${esc(ui.shortDate(f.date))}${f.cat ? ' · ' + esc(f.cat) : ''}</span></span>
        <span class="tx-amt"><span class="num ${f.kind}">${f.kind === 'expense' ? '−' : '+'}${eur(f.amount)}</span>
          <span class="tx-type ${f.kind}">${f.kind === 'expense' ? 'Despesa' : 'Ganho'}</span></span></button></li>`;
    const ic = (p, tone) => `<span class="dash-ico tone-${tone}" aria-hidden="true"><svg viewBox="0 0 24 24">${p}</svg></span>`;
    const pMax = groups.length ? groups[0].total : 1;
    return `
      <div class="daynav">
        <button type="button" class="icon-btn" data-act="m-prev" aria-label="Mês anterior">‹</button>
        <div class="daynav-label"><b class="fin-title">${esc(label.charAt(0).toUpperCase() + label.slice(1))}</b><span class="muted">Ganhos e despesas</span></div>
        <button type="button" class="icon-btn" data-act="m-next" aria-label="Mês seguinte">›</button>
      </div>
      <dl class="fin-kpis">
        <div class="fin-kpi">${ic('<path d="M12 19V5M6 11l6-6 6 6"/>', 'pink')}<dt>Ganhos (bruto)</dt><dd class="num">${eur(gIn)}</dd></div>
        <div class="fin-kpi">${ic('<path d="M12 5v14M6 13l6 6 6-6"/>', 'blue')}<dt>Despesas</dt><dd class="num">${eur(gOut)}</dd></div>
        <div class="fin-kpi bal">${ic('<rect x="3.5" y="6.5" width="17" height="12" rx="2.5"/><path d="M16 12.5h1.5M3.5 10h17"/>', 'beet')}<dt>Saldo líquido</dt><dd class="num ${bal < 0 ? 'neg' : ''}">${bal < 0 ? '−' : ''}${eur(Math.abs(bal))}</dd></div>
        <div class="fin-kpi">${ic('<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>', 'green')}<dt>Por receber</dt><dd class="num">${eur(owed)}</dd></div>
      </dl>

      <section class="card fin-card" aria-label="Despesas por tipo">
        <h2>Despesas por tipo</h2>
        ${cats.length ? `<div class="donut-wrap">
          <div class="donut">${donut()}<span class="ring-center"><b class="num">${eur(gOut)}</b><small>em despesas</small></span></div>
          <ul class="cat-list">${cats.map(c => `<li><i style="background:${c.color}"></i><span>${esc(c.name)}</span><span class="num">${eur(c.v)}</span>
            <span class="pc">${bar(c.v, gOut, c.color)}<span class="num">${n0(c.v / gOut * 100)}%</span></span></li>`).join('')}</ul>
        </div>` : '<p class="muted">Ainda sem despesas neste mês.</p>'}
      </section>

      <section class="card fin-card" aria-label="Últimos 6 meses">
        <div class="row-between"><h2>Últimos 6 meses</h2>
          <span class="trend-legend"><span><i style="background:var(--terra)"></i>Ganhos</span><span><i style="background:var(--blue)"></i>Despesas</span></span></div>
        <div class="trend" style="--n:6">${trend.map((x, i) => `<div class="trend-m${i === 5 ? ' cur' : ''}">
          <div class="trend-bars"><span class="in" style="height:${x.i / tMax * 100}%" title="Ganhos ${eur(x.i)}"></span><span class="out" style="height:${x.o / tMax * 100}%" title="Despesas ${eur(x.o)}"></span></div>
          <span class="trend-lbl">${esc(mLabel(x.mm, { month: 'short' }).replace('.', ''))}</span></div>`).join('')}</div>
        <dl class="fin-foot">
          <div><dt>Média de despesas</dt><dd class="num">${eur(Math.round(avgOut))}</dd></div>
          <div><dt>Vs. mês anterior</dt><dd class="num ${vsPrev == null ? '' : vsPrev > 0 ? 'up' : 'down'}">${vsPrev == null ? '—' : `${vsPrev > 0 ? '↑' : '↓'} ${n0(Math.abs(vsPrev))}%`}</dd></div>
        </dl>
      </section>

      <section class="card fin-card" aria-label="Ganhos por tipo">
        <h2>Ganhos por tipo</h2>
        ${inCats.length ? `<div>${inCats.map(c => `<div class="pat-row"><span><b>${esc(c.name)}</b></span>
            <span class="num"><b>${eur(c.v)}</b> <span class="muted">${n0(c.v / gIn * 100)}%</span></span>${bar(c.v, inCats[0].v, c.name === PATIENTS ? 'var(--brown)' : 'var(--terra)')}</div>`).join('')}</div>`
          : '<p class="muted">Ainda sem ganhos neste mês.</p>'}
      </section>

      <section class="card fin-card" aria-label="Ganhos por paciente">
        <div class="row-between"><h2>Pagamentos de pacientes</h2>${groups.length ? `<span class="pill num">${eur(sum(groups))}</span>` : ''}</div>
        ${gross ? `<dl class="net-box">
          <div><dt>Bruto</dt><dd class="num">${eur(gross)}</dd></div>
          <div><dt>Segurança Social a pôr de parte <small>${n1(tx.ssPct)}% de ${n0(tx.ssBase)}% · trimestre ${esc(qLabel)}: ${eur(Math.round(qSS * 100) / 100)}</small></dt><dd class="num">−${eur(Math.round(ss * 100) / 100)}</dd></div>
          <div><dt>IRS <small>retenção ${n1(tx.irsPct)}%</small></dt><dd class="num">−${eur(Math.round(irs * 100) / 100)}</dd></div>
          <div class="net"><dt>Líquido estimado</dt><dd class="num">${eur(Math.round(net * 100) / 100)}</dd></div>
        </dl>
        <button type="button" class="link-btn net-edit" data-act="fin-tax">Estimativa. Alterar percentagens</button>` : ''}
        ${groups.length ? `<div>${groups.map(g => `<div class="pat-row"><span><b>${esc(g.name)}</b> <span class="muted">· ${g.n} consulta${g.n > 1 ? 's' : ''}</span></span>
            <span class="num"><b>${eur(g.total)}</b></span>${bar(g.total, pMax, 'var(--terra)')}</div>`).join('')}</div>`
          : '<p class="muted">Ainda sem consultas realizadas neste mês. As consultas que marcares como realizadas aparecem aqui.</p>'}
      </section>

      <section class="card fin-card" aria-label="Movimentos do mês">
        <div class="row-between"><h2>Movimentos do mês</h2>${fin.length ? `<span class="pill num">${fin.length}</span>` : ''}</div>
        ${fin.length ? `<ul class="tx-list">${fin.map(row).join('')}</ul>` : '<p class="muted">Ainda sem despesas nem outros ganhos neste mês.</p>'}
        <div class="fin-actions">
          <button type="button" class="btn ghost" data-act="fin-new" data-kind="income">+ Ganho</button>
          <button type="button" class="btn" data-act="fin-new" data-kind="expense">+ Despesa</button>
        </div>
      </section>
      <p class="muted lib-hint">Toca num movimento para o alterar ou apagar. Estes dados ficam só neste telemóvel.</p>`;
  }

  async function taxEdit() {
    const tx = await taxSettings();
    const sh = ui.sheet(`
      <h2 class="sheet-title">Descontos dos pagamentos</h2>
      <p class="muted">Os valores dos pacientes são brutos. Aqui ficam os descontos usados para estimar o líquido. Confirma com a tua contabilista: por exemplo, no 1.º ano há isenção de Segurança Social e, abaixo de certo valor anual, podes pedir dispensa de retenção de IRS (põe 0).</p>
      <form id="tax-form" novalidate>
        <div class="grid2 tight">
          <label class="lbl"><span>Segurança Social (%)</span><input class="field" id="tx-ss" inputmode="decimal" value="${inputVal(tx.ssPct)}"></label>
          <label class="lbl"><span>Sobre (% do rendimento)</span><input class="field" id="tx-base" inputmode="decimal" value="${inputVal(tx.ssBase)}"></label>
        </div>
        <label class="lbl"><span>Retenção de IRS (%)</span><input class="field" id="tx-irs" inputmode="decimal" value="${inputVal(tx.irsPct)}"></label>
        <p class="error" id="tx-err" hidden></p>
        <div class="sheet-actions">
          <button type="button" class="btn ghost" id="tx-reset">Repor valores</button>
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = q => sh.el.querySelector(q);
    $('#tx-reset').addEventListener('click', async () => { await store.save('settings', { id: 'finance', ...TAX_DEFAULT }); sh.close(); rerender(); });
    $('#tax-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const v = ['#tx-ss', '#tx-base', '#tx-irs'].map(q => calc.parse($(q).value));
      if (v.some(x => !(x >= 0 && x <= 100))) { $('#tx-err').textContent = 'Usa números entre 0 e 100.'; $('#tx-err').hidden = false; return; }
      await store.save('settings', { id: 'finance', ssPct: v[0], ssBase: v[1], irsPct: v[2] });
      sh.close(); rerender();
    });
  }

  function finEdit(f, kind) {
    kind = f ? f.kind : kind;
    const isExp = kind === 'expense';
    const base = isExp ? CATS : INCOME_CATS;
    const opts = f && f.cat && !base.includes(f.cat) ? [...base, f.cat] : base;   // tipo antigo fica disponível
    const today = DB.todayKey(), defDate = month === today.slice(0, 7) ? today : month + '-01';
    const sh = ui.sheet(`
      <h2 class="sheet-title">${f ? 'Editar' : 'Nova'} ${isExp ? 'despesa' : 'entrada de ganho'}</h2>
      <form id="fin-form" novalidate>
        <label class="lbl"><span>${isExp ? 'O que foi' : 'De onde veio'}</span>
          <input class="field" id="fin-desc" autocomplete="off" placeholder="${isExp ? 'ex.: Supermercado' : 'ex.: Salário de dezembro'}" value="${f ? esc(f.desc || '') : ''}"></label>
        <div class="grid2 tight">
          <label class="lbl"><span>Valor (€)</span><input class="field" id="fin-amount" inputmode="decimal" autocomplete="off" value="${f ? money(f.amount) : ''}"></label>
          <label class="lbl"><span>Data</span><input class="field" type="date" id="fin-date" value="${esc(f ? f.date : defDate)}"></label>
        </div>
        <label class="lbl"><span>Tipo</span><select class="field" id="fin-cat">
          <option value="">—</option>${opts.map(c => `<option ${f && f.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <p class="error" id="fin-err" hidden></p>
        <div class="sheet-actions">
          ${f ? '<button type="button" class="btn danger-ghost" id="fin-del">Apagar</button>' : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = q => sh.el.querySelector(q);
    if (!f) setTimeout(() => $('#fin-desc').focus(), 250);
    if (f) $('#fin-del').addEventListener('click', async () => { await store.remove('finance', f.id); sh.close(); rerender(); });
    $('#fin-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const err = t => { $('#fin-err').textContent = t; $('#fin-err').hidden = false; };
      const desc = $('#fin-desc').value.trim(), amount = calc.parse($('#fin-amount').value), date = $('#fin-date').value;
      if (!(amount > 0)) return err('Indica o valor (ex.: 25 ou 12,90).');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return err('Escolhe a data.');
      await store.save('finance', { ...(f || {}), kind, desc, amount, date, cat: $('#fin-cat').value });
      month = date.slice(0, 7);
      sh.close(); rerender();
    });
  }

  return { render, todaySummary, eur };
})();
