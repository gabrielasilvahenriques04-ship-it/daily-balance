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

  let mode = 'semana';   // dia | semana | pendentes | contas | pacientes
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
  const needsNote = a => !a.noteSent && !a.resched && (a.done || a.date <= DB.todayKey());

  const totals = all => {
    // remarcadas não contam no dia/semana (a consulta passa para outra data)
    const resched = all.filter(a => a.resched).length;
    const list = all.filter(a => !a.resched);
    const done = list.filter(a => a.done);
    // ganho: consultas realizadas ou já pagas (carregar em "Pago" também conta)
    const got = list.filter(a => a.done || a.paid);
    return {
      n: list.length, done: done.length,
      earned: got.reduce((s, a) => s + (a.price || 0), 0),
      paidN: list.filter(a => a.paid && !a.prepaid).length,
      payable: list.filter(a => !a.prepaid).length,
      expected: list.reduce((s, a) => s + (a.price || 0), 0),
      notes: list.filter(needsNote).length,
      resched,
      unpaid: list.filter(a => !a.paid && (a.done || a.confirmed)).length,
    };
  };

  /* ---------- Render principal ---------- */
  // moneyView: ecrã Dinheiro (só as contas); sem moneyView: Work (agenda de consultas)
  let moneyView = false;
  async function render(el, opts) {
    view = el;
    if (opts) moneyView = !!opts.money;
    if (moneyView) mode = 'contas';
    else if (mode === 'contas') mode = 'dia';
    await teamMigrate();
    await prepaidMigrate();
    const seg = [['dia', 'Dia'], ['semana', 'Semana'], ['pendentes', 'Pendentes']]
      .map(([k, l]) => `<button type="button" data-act="mode" data-mode="${k}" aria-pressed="${mode === k}">${l}</button>`).join('');
    const body = mode === 'dia' ? await dayHTML() : mode === 'semana' ? await weekHTML() : mode === 'pendentes' ? await pendingHTML()
      : mode === 'pacientes' ? await patientsHTML() : await financeHTML();
    view.innerHTML = moneyView ? `
      <header class="top"><p class="weekday">Ganhos, despesas e poupança</p><h1>Dinheiro</h1></header>
      ${body}` : `
      <header class="top row-between"><div><p class="weekday">Agenda de consultas</p><h1>Work</h1></div>
        <button type="button" class="btn ghost" data-act="mode" data-mode="pacientes" aria-pressed="${mode === 'pacientes'}">Pacientes</button></header>
      <div class="seg" role="group" aria-label="Vista">${seg}</div>
      ${DB.persistent ? '' : '<p class="demo-note">Pré-visualização: os dados não ficam guardados depois de fechar.</p>'}
      ${body}
      ${mode === 'contas' || mode === 'pacientes' ? '' : '<button type="button" class="btn full" data-act="new">+ Nova consulta</button>'}
      ${mode === 'pendentes' || mode === 'contas' || mode === 'pacientes' ? '' : '<p class="muted lib-hint">Toca numa consulta quando ela acontecer: fica rosa e conta o valor ganho. Os dados das consultas ficam guardados na tua app.</p>'}`;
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
          <div><dt>Presentes</dt><dd class="num">${t.done} / ${t.n}</dd></div>
          <div><dt>Remarcadas</dt><dd class="num">${t.resched}</dd></div>
          <div><dt>Pagas</dt><dd class="num">${t.paidN} / ${t.payable}</dd></div>
          <div><dt>Notas a enviar</dt><dd class="num">${t.notes}</dd></div>
        </dl>
      </section>`;
  }

  /* Uma tarefa com visto (confirmar horário, pago, nota enviada) */
  const task = (a, field, on, off) => `
    <button type="button" class="appt-task${a[field] ? ' on' : ''}" data-act="flag" data-field="${field}" data-id="${esc(a.id)}" aria-pressed="${!!a[field]}">
      <span class="tick sm ${a[field] ? 'on' : ''}" aria-hidden="true"></span><span>${a[field] ? on : off}</span>
    </button>`;

  /* Calendário do iPhone: a consulta vira um evento (50 min) com o mesmo identificador,
     para que voltar a adicioná-la atualize o evento em vez de o duplicar */
  const CAL_ICO = '<svg class="cal-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/></svg>';
  // no calendário do iPhone/Google só aparecem as iniciais (escolha dela, dez. 2026)
  const ini = s => String(s || '').trim().split(/\s+/).filter(Boolean).map(p => p[0].toUpperCase() + '.').slice(0, 3).join(' ');
  const calEvent = a => ({ uid: 'consulta-' + a.id, title: `Consulta · ${ini(a.client)}`, date: a.date, time: a.time || null, minutes: 50 });

  function apptHTML(a) {
    return `
      <li class="appt${a.done ? ' done' : ''}${a.resched ? ' resched' : ''}">
        <button type="button" class="appt-main" data-act="toggle" data-id="${esc(a.id)}" aria-pressed="${!!a.done}">
          <span class="appt-time num">${esc(a.time || '--:--')}</span>
          <span class="appt-name"><b>${esc(a.client)}</b>
            <span class="muted">${a.done ? 'Presente' : a.resched ? 'Remarcada' : 'Toca quando acontecer'}</span></span>
          <span class="appt-val num">${a.prepaid ? '<span class="prepaid">Já pagou</span>' : a.done || a.paid ? '+' + eur(a.price) : eur(a.price)}</span>
        </button>
        <div class="appt-foot">
          <div class="appt-tasks">
            <div class="appt-pr" role="group" aria-label="Presença">
              <button type="button" class="pr-btn" data-act="presence" data-v="done" data-id="${esc(a.id)}" aria-pressed="${!!a.done}">Presente</button>
              <button type="button" class="pr-btn" data-act="presence" data-v="resched" data-id="${esc(a.id)}" aria-pressed="${!!a.resched}">Remarcado</button>
            </div>
            ${a.prepaid ? '' : task(a, 'paid', 'Pago', 'Pago')}
            ${task(a, 'noteSent', 'Nota de consulta enviada', 'Nota de consulta a enviar')}
          </div>
          <div class="appt-links">
            <button type="button" class="link-btn" data-act="cal" data-id="${esc(a.id)}" aria-label="Adicionar ao Calendário">${CAL_ICO}</button>
            <button type="button" class="link-btn" data-act="edit" data-id="${esc(a.id)}">Editar</button>
          </div>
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
      ${list.length ? `<button type="button" class="btn ghost full cal-btn" data-act="cal-week" data-from="${ws}" data-to="${we}">${CAL_ICO} Pôr a semana no Calendário</button>` : ''}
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
    const clientsP = await allClients();
    const clinic = a => !isOwn(clientOf(a, clientsP));
    // as da clínica não entram aqui: são pagas todas juntas no fim do mês (ver Pacientes)
    const toPay = sort(appts.filter(a => !a.paid && !a.resched && !a.prepaid && (a.done || a.confirmed || a.date <= today) && !clinic(a)));
    const keepMonth = month; month = today.slice(0, 7);
    const pr = await patientRows(); month = keepMonth;
    const tx = await taxSettings();
    const clinicDue = pr.plan.clinicPaid ? 0 : pr.rows.filter(r => r.split > 0 && r.n > 0).reduce((s, r) => s + r.her, 0) * (1 - tx.irsPct / 100);
    // inclui as notas acrescentadas à mão (consultas que não estão na agenda)
    const notes = sort(all.filter(a => a.noteOnly ? !a.noteSent : needsNote(a)));
    const owed = toPay.reduce((s, a) => s + (a.price || 0), 0);
    // faturas-recibo por passar: consultas pagas dos pacientes dela (não as partilhadas com a colega)
    const clients = await allClients();
    const toInvoice = sort(appts.filter(a => a.paid && !a.prepaid && (a.price || 0) >= 40 && !a.invoiced && isOwn(clientOf(a, clients))));
    const row = (a, field, extra = '') => `<li>
        <button type="button" class="pend-row" data-act="flag" data-field="${field}" data-id="${esc(a.id)}" aria-pressed="false">
          <span class="tick sm" aria-hidden="true"></span>
          <span class="pend-main"><b>${esc(a.client)}</b><span class="muted">${esc(when(a))}${extra}</span></span>
          ${field === 'paid' || field === 'invoiced' ? `<span class="num pend-val">${eur(a.price)}</span>` : ''}
        </button>${field === 'invoiced' ? `<button type="button" class="chip inv-go" data-act="inv" data-id="${esc(a.id)}">Passar</button>` : ''}</li>`;
    const block = (title, sub, list, field, empty, cls) => `
      <section class="card pend ${cls}">
        <div class="row-between"><h2>${title}</h2>${list.length ? `<span class="pill num">${sub}</span>` : ''}</div>
        ${list.length ? `<ul class="pend-list">${list.map(a => row(a, field, field === 'paid' && !a.done ? ' · ainda não realizada' : '')).join('')}</ul>`
          : `<p class="muted">${empty}</p>`}
      </section>`;
    return `
      <p class="muted lib-hint">Toca no círculo quando estiver tratado: a pessoa sai desta lista.</p>
      ${block('Por pagar', eur(owed), toPay, 'paid', 'Tudo pago.', 'pend-pink').replace('</section>', clinicDue > 0
        ? `<button type="button" class="add-btn" data-act="mode" data-mode="pacientes">Equipa: ${eur(clinicDue)} a receber no fim do mês ›</button></section>` : '</section>')}
      ${block('Faturas-recibo por passar', `${toInvoice.length}`, toInvoice, 'invoiced', 'Não tens faturas-recibo por passar.', 'pend-inv')}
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
    if (act === 'client-edit') return clientEdit(await store.get('clients', id));
    if (act === 'pt-n' || act === 'pt-paid' || act === 'pt-book') { await patientAction(act, b.dataset.k, Number(b.dataset.d || 0)); return rerender(); }
    if (act === 'pt-paste') return pastePlan();
    if (act === 'pt-team') return teamSheet();
    if (act === 'clinic-paid') { await clinicToggle(); return rerender(); }
    if (act === 'pt-inv') return invoiceForMonth(b.dataset.k);
    if (act === 'inv') return invoiceForAppt(id);
    if (act === 'add-notes') return addNotes();
    if (act === 'm-prev' || act === 'm-next') { month = shiftMonth(month, act === 'm-next' ? 1 : -1); return rerender(); }
    if (act === 'fin-new') return finEdit(null, b.dataset.kind);
    if (act === 'fin-tax') return taxEdit();
    if (act === 'fin-budget') return budgetEdit();
    if (act === 'fin-edit') return finEdit(await store.get('finance', id));
    if (act === 'fx-new') return fixedEdit(null);
    if (act === 'fx-edit') return fixedEdit(id);
    if (act === 'new') return edit(null, b.dataset.date || (mode === 'dia' ? date : null));
    if (act === 'edit') return edit(await store.get(COL, id));
    if (act === 'cal') { const a = await store.get(COL, id); return a && DB.cal.open([calEvent(a)], 'consulta'); }
    if (act === 'cal-week') return DB.cal.open((await inRange(b.dataset.from, b.dataset.to)).map(calEvent), 'semana');
    if (act === 'presence') {
      const a = await store.get(COL, id);
      if (!a) return;
      // Presente = consulta realizada; Remarcado = não aconteceu nesta data. Só uma das duas.
      if (b.dataset.v === 'done') { a.done = !a.done; if (a.done) a.resched = false; }
      else { a.resched = !a.resched; if (a.resched) a.done = false; }
      await store.save(COL, a);
      return rerender();
    }
    if (act === 'toggle' || act === 'flag') {
      const a = await store.get(COL, id);
      if (!a) return;
      const f = act === 'toggle' ? 'done' : b.dataset.field;
      if (!['done', 'confirmed', 'paid', 'noteSent', 'invoiced'].includes(f)) return;
      a[f] = !a[f];
      if (f === 'done' && a.done) a.resched = false;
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
      rerender();
      clientsSheet(`${added} paciente${added === 1 ? '' : 's'} acrescentado${added === 1 ? '' : 's'}.${bad.length ? ` ${bad.length} linha${bad.length === 1 ? '' : 's'} sem valor ficou de fora.` : ''}`);
    });
  }

  function clientEdit(c) {
    const sh = ui.sheet(`
      <h2 class="sheet-title">${c ? 'Editar paciente' : 'Novo paciente'}</h2>
      <form id="cl-form" novalidate>
        <label class="lbl"><span>Nome</span><input class="field" id="cl-name" autocomplete="off" value="${c ? esc(c.name) : ''}"></label>
        <label class="lbl"><span>Valor por consulta (€)</span><input class="field" id="cl-price" inputmode="decimal" autocomplete="off" value="${c ? money(c.price) : ''}"></label>
        <label class="lbl"><span>Paciente da equipa: parte da clínica (%)</span><input class="field" id="cl-split" inputmode="decimal" autocomplete="off" placeholder="0" value="${c && c.split ? money(c.split) : ''}"></label>
        <p class="muted">O valor por consulta é a tua parte. Para os pacientes da equipa (70/30) escreve 30; para os autónomos deixa vazio.</p>
        <label class="lbl"><span>Contribuinte (NIF)</span><input class="field" id="cl-nif" inputmode="numeric" autocomplete="off" maxlength="11" placeholder="Para a fatura-recibo" value="${c && c.nif ? esc(c.nif) : ''}"></label>
        <p class="error" id="cl-err" hidden></p>
        <div class="sheet-actions">
          ${c ? '<button type="button" class="btn danger-ghost" id="cl-del">Eliminar</button>' : '<button type="button" class="btn ghost" id="cl-back">Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = q => sh.el.querySelector(q);
    if (!c) { setTimeout(() => $('#cl-name').focus(), 250); $('#cl-back').addEventListener('click', () => clientsSheet()); }
    // eliminar só tira da lista; as consultas já marcadas mantêm-se
    else $('#cl-del').addEventListener('click', async () => { await store.save('clients', { ...c, archived: true }); clientsSheet(); rerender(); });
    $('#cl-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const name = $('#cl-name').value.trim(), price = calc.parse($('#cl-price').value);
      const err = t => { $('#cl-err').textContent = t; $('#cl-err').hidden = false; };
      if (!name) return err('Escreve o nome.');
      if (!(price >= 0)) return err('Indica o valor (ex.: 38,50).');
      const split = calc.parse($('#cl-split').value || '0');
      if (!(split >= 0 && split < 100)) return err('A parte da colega é uma percentagem entre 0 e 99.');
      const nif = $('#cl-nif').value.replace(/\D/g, '');
      if (nif && !nifOk(nif)) return err('Este NIF não parece certo. Confirma os 9 dígitos.');
      await store.save('clients', { ...(c || {}), name, price, split, nif });
      clientsSheet(); rerender();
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
    // "Já pagou" (remarcada, paga antes): fica a 0. Ao tirar o visto, volta o valor do paciente.
    $('#ap-prepaid').addEventListener('change', () => {
      if ($('#ap-prepaid').checked) return;
      const v = calc.parse($('#ap-price').value || '0');
      const c = chosen || clients.find(x => norm(x.name) === norm($('#ap-name').value));
      if (!(v > 0) && c) { $('#ap-price').value = money(c.price); $('#ap-price-note').textContent = 'Valor da lista de pacientes (podes alterar).'; }
    });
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
      // sem valor escrito, usa o valor do paciente da lista
      const pv = $('#ap-price').value.trim(), price = pv === '' ? (c ? c.price || 0 : 0) : calc.parse(pv);
      if (!client) return err('Escreve o nome.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return err('Escolhe a data.');
      if (!(price >= 0)) return err('O valor tem de ser um número (ex.: 38,50).');
      // pessoa nova com valor: entra na lista de pacientes, para a próxima vez já ter o valor
      if (!c && pv !== '' && !clients.some(x => norm(x.name) === norm(client))) c = await store.save('clients', { name: client, price });
      const reps = a ? 1 : Number($('#ap-rep').value) || 1;
      for (let i = 0; i < reps; i++) {
        // só a primeira consulta é a remarcada (já paga); as repetições seguintes têm o valor normal da pessoa
        const pp = prepaid && i === 0;
        // "Já pagou" (remarcada): o dinheiro já entrou antes, por isso fica a 0 e não conta outra vez
        const k = DB.shiftKey(d, 7 * i), base = { client, clientId: c ? c.id : null, date: k, time, price: pp ? 0 : price, prepaid: pp };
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
  const TEAM = 'Equipa (paga no fim do mês)';
  /* Descontos estimados sobre os pagamentos de pacientes (valores brutos, recibos verdes).
     Segurança Social: 21,4% sobre 70% do rendimento; IRS: retenção na fonte de 23% (art. 151.º CIRS, desde 2025).
     São estimativas: a utilizadora pode alterá-las (ex.: isenção no 1.º ano ou dispensa de retenção). */
  const TAX_DEFAULT = { ssPct: 21.4, ssBase: 70, irsPct: 23 };
  // Orçamento: meta de poupança mensal e tipos de despesa que são custos fixos (alteráveis)
  const FIXED_DEFAULT = ['Casa', 'Telemóvel', 'Subscrições', 'Gym', 'Quotas OPP', 'Transportes'];
  const taxSettings = async () => ({ ...TAX_DEFAULT, savingsGoal: 0, savingsStart: 0, fixedCats: FIXED_DEFAULT, ...((await store.get('settings', 'finance')) || {}) });

  /* ---------- Pacientes: previsão do mês (como a folha de Excel dela) ----------
     Para cada paciente: valor da consulta (a parte dela), parte da colega
     quando a consulta é partilhada (ex.: 70/30), número de consultas no mês,
     se já pagou e como se marca ("A marcar na C.", "Enviar Mp").
     O número de consultas vem da agenda; pode ser mudado à mão com − e +.
     O plano do mês fica em settings, id "wplan-AAAA-MM" (só no telemóvel). */
  const BOOK = ['', 'A marcar na C.', 'Enviar Mp', 'Marcado'];
  const planId = mm => 'wplan-' + mm;
  const getPlan = async mm => (await store.get('settings', planId(mm))) || { id: planId(mm), rows: {} };
  const totalOf = (her, split) => (split > 0 && split < 100 ? her / (1 - split / 100) : her);
  const r2 = v => Math.round(v * 100) / 100;

  async function patientRows() {
    const clients = await allClients();
    const appts = (await store.all(COL)).filter(a => !a.noteOnly && !a.resched && a.date && a.date.slice(0, 7) === month);
    const plan = await getPlan(month);
    const rows = new Map();
    const blank = (k, name, price, split, id) => ({ k, id, name, price, split: split || 0, appts: [], done: 0, planned: 0, prepaid: 0, agendaSum: 0 });
    clients.forEach(c => rows.set(c.id, blank(c.id, c.name, c.price || 0, c.split, c.id)));
    const byName = new Map(clients.map(c => [norm(c.name), c.id]));
    appts.forEach(a => {
      let k = a.clientId && rows.has(a.clientId) ? a.clientId : byName.get(norm(a.client));
      if (!k) { k = 'n:' + norm(a.client); if (!rows.has(k)) rows.set(k, blank(k, a.client, a.price || 0, 0, null)); }
      const r = rows.get(k);
      r.appts.push(a);
      if (a.done) r.done++; else r.planned++;
      if (a.prepaid) r.prepaid++;
      r.agendaSum += a.price || 0;
    });
    rows.forEach(r => {
      const p = plan.rows[r.k] || {};
      r.manual = p.n != null;
      r.n = r.manual ? p.n : r.appts.length;
      r.her = r.manual ? r.n * r.price : r.agendaSum;
      r.total = r2(totalOf(r.her, r.split));
      r.colega = r2(r.total - r.her);
      const toPay = r.appts.filter(a => !a.prepaid);
      // pacientes da clínica (partilhados): a clínica paga tudo junto no fim do mês, com retenção na fonte
      r.paid = r.split > 0 ? !!plan.clinicPaid : p.paid != null ? p.paid : (r.appts.length > 0 && toPay.every(a => a.paid));
      r.book = p.book || '';
      const toInv = r.appts.filter(a => !a.prepaid && (a.price || 0) > 0);
      r.inv = !!p.inv || (toInv.length > 0 && toInv.every(a => a.invoiced));
    });
    return { rows: [...rows.values()], clients, plan };
  }

  async function patientsHTML() {
    const [y, m] = month.split('-').map(Number);
    const label = new Date(y, m - 1, 1).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
    const { rows, clients, plan } = await patientRows();
    const clinicPaid = !!plan.clinicPaid;
    const byName = (a, b) => a.name.localeCompare(b.name, 'pt');
    const withS = rows.filter(r => r.n > 0);
    const none = rows.filter(r => r.n === 0).sort(byName);
    const shared = withS.filter(r => r.split > 0).sort(byName);
    const solo = withS.filter(r => !(r.split > 0)).sort(byName);
    const tx = await taxSettings();
    const keep = 1 - tx.ssBase * tx.ssPct / 1e4 - tx.irsPct / 100;   // o que fica depois do IRS e da Segurança Social
    const sum = (l, f) => l.reduce((s, r) => s + f(r), 0);
    const her = sum(withS, r => r.her), paid = sum(withS, r => (r.paid ? r.her : 0)), nS = sum(withS, r => r.n);
    const spent = (await store.all('finance')).filter(f => f.kind === 'expense' && f.date && f.date.slice(0, 7) === month).reduce((s, f) => s + (f.amount || 0), 0);
    const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;
    const pctTxt = `IRS ${n1(tx.irsPct)}% e Segurança Social`;

    const row = r => {
      const pct = r.split > 0 ? ` (${100 - r.split}/${r.split})` : '';
      const ag = r.appts.length ? [r.done ? pl(r.done, 'feita', 'feitas') : '', r.planned ? pl(r.planned, 'marcada', 'marcadas') : '',
        r.prepaid ? `${r.prepaid} já paga${r.prepaid > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ') + ' na agenda' : '';
      const sub = [`${eur(r.price)} por consulta${pct}`, ag].filter(Boolean).join(' · ');
      const name = `<b>${esc(r.name)}</b><span class="muted">${esc(sub)}</span>`;
      return `<li class="pt-item">
        <div class="pt-top">
          ${r.id ? `<button type="button" class="pt-name" data-act="client-edit" data-id="${esc(r.id)}">${name}</button>` : `<div class="pt-name">${name}</div>`}
          <b class="num pt-her">${r.n ? eur(r.her) : ''}</b>
        </div>
        ${r.n && r.split > 0 ? `<p class="pt-split muted">Cliente ${eur(r.total)} · tua ${eur(r.her)} · colega ${eur(r.colega)}</p>` : ''}
        <div class="pt-ctrl">
          <span class="stepper" role="group" aria-label="Consultas de ${esc(r.name)}">
            <button type="button" data-act="pt-n" data-k="${esc(r.k)}" data-d="-1" aria-label="Menos uma consulta"${r.n ? '' : ' disabled'}>−</button>
            <span class="num">${pl(r.n, 'consulta', 'consultas')}</span>
            <button type="button" data-act="pt-n" data-k="${esc(r.k)}" data-d="1" aria-label="Mais uma consulta">+</button>
          </span>
          ${r.n && !(r.split > 0) ? `<button type="button" class="chip pt-paid" data-act="pt-paid" data-k="${esc(r.k)}" aria-pressed="${r.paid}">${r.paid ? '✓ Pago' : 'Pago'}</button>` : ''}
          <button type="button" class="chip pt-book${r.book ? '' : ' empty'}" data-act="pt-book" data-k="${esc(r.k)}">${esc(r.book || 'Marcado?')}</button>
          ${r.n && !(r.split > 0) && r.price >= 40 ? `<button type="button" class="chip pt-inv" data-act="pt-inv" data-k="${esc(r.k)}" aria-pressed="${r.inv}">${r.inv ? '✓ Fatura' : 'Fatura-recibo'}</button>` : ''}
        </div>
      </li>`;
    };
    // Total · Já pago · A pagar, e por baixo o mesmo depois do IRS e da Segurança Social
    const totals = (t, pd) => `
      <table class="pt-tot">
        <thead><tr><th></th><th>Total</th><th>Já pago</th><th>A pagar</th></tr></thead>
        <tbody>
          <tr><th scope="row">Bruto</th><td class="num">${eur(t)}</td><td class="num">${eur(pd)}</td><td class="num">${eur(t - pd)}</td></tr>
          <tr class="net"><th scope="row">Sem impostos</th><td class="num">${eur(t * keep)}</td><td class="num">${eur(pd * keep)}</td><td class="num">${eur((t - pd) * keep)}</td></tr>
        </tbody>
      </table>`;
    const group = (title, list, isShared) => {
      if (!list.length) return '';
      const h = sum(list, r => r.her), pd = sum(list, r => (r.paid ? r.her : 0));
      if (isShared) {
        const ret = h * tx.irsPct / 100, ss = h * tx.ssBase / 100 * tx.ssPct / 100, got = h - ret;
        const payDay = new Date(y, m, 0).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' });
        return `<section class="card fin-card" aria-label="${esc(title)}">
        <h2>${esc(title)} (${list.length})</h2>
        <p class="muted pt-note">Pagas todas juntas no fim do mês, já com retenção na fonte de ${n1(tx.irsPct)}%.</p>
        <div class="clinic-box${clinicPaid ? ' done' : ''}">
          <p class="clinic-when">${clinicPaid ? 'Recebido' : 'A receber no fim do mês'} · <b>${esc(payDay)}</b></p>
          <dl>
            <div><dt>A tua parte (${pl(sum(list, r => r.n), 'consulta', 'consultas')})</dt><dd class="num">${eur(h)}</dd></div>
            <div><dt>Retenção na fonte (${n1(tx.irsPct)}%)</dt><dd class="num">− ${eur(ret)}</dd></div>
            <div class="tot"><dt>${clinicPaid ? 'Recebeste' : 'Vais receber'}</dt><dd class="num">${eur(got)}</dd></div>
            <div class="ss"><dt>Guarda para a Segurança Social</dt><dd class="num">${eur(ss)}</dd></div>
          </dl>
          <button type="button" class="btn ${clinicPaid ? 'ghost' : ''} full" data-act="clinic-paid" aria-pressed="${clinicPaid}">${clinicPaid ? '✓ Recebido (tocar para desfazer)' : 'Marcar como recebido'}</button>
        </div>
        <ul class="pt-list">${list.map(row).join('')}</ul>
        <p class="pt-split muted">Clientes pagam ${eur(sum(list, r => r.total))} · parte da colega ${eur(sum(list, r => r.colega))}</p>
      </section>`;
      }
      return `<section class="card fin-card" aria-label="${esc(title)}">
        <h2>${esc(title)} (${list.length})</h2>
        <p class="muted pt-note">Pagam por consulta. Passas tu a fatura-recibo e tratas do IRS e da Segurança Social.</p>
        <ul class="pt-list">${list.map(row).join('')}</ul>
        <p class="pt-split muted">${pl(sum(list, r => r.n), 'consulta', 'consultas')} · a tua parte:</p>
        ${totals(h, pd)}
      </section>`;
    };
    return `
      <div class="daynav">
        <button type="button" class="icon-btn" data-act="m-prev" aria-label="Mês anterior">‹</button>
        <div class="daynav-label"><b class="fin-title">${esc(label.charAt(0).toUpperCase() + label.slice(1))}</b><span class="muted">Pacientes e previsão do mês</span></div>
        <button type="button" class="icon-btn" data-act="m-next" aria-label="Mês seguinte">›</button>
      </div>
      <section class="card fin-card pt-head" aria-label="Resumo do mês">
        <div class="row-between"><h2>Todos os pacientes</h2><span class="muted">${pl(nS, 'consulta', 'consultas')}</span></div>
        ${totals(her, paid)}
        <p class="muted pt-note">"Sem impostos" tira o ${esc(pctTxt)} (os valores de Contas).</p>
        <dl class="pt-money">
          <div><dt>Dinheiro</dt><dd class="num">${eur(her * keep)}</dd></div>
          <div><dt>Gastos</dt><dd class="num">− ${eur(spent)}</dd></div>
          <div class="tot"><dt>Total</dt><dd class="num ${her * keep - spent < 0 ? 'neg' : ''}">${eur(her * keep - spent)}</dd></div>
        </dl>
        <p class="muted pt-note">Dinheiro: a tua parte do mês sem impostos. Gastos: as despesas deste mês em Contas.</p>
      </section>
      <div class="pt-actions">
        <button type="button" class="btn ghost" data-act="pt-team">Quem é da equipa?</button>
        <button type="button" class="btn ghost" data-act="pt-paste">Colar do Excel</button>
        <button type="button" class="btn ghost" data-act="clients">Editar lista</button>
      </div>
      ${withS.length ? '' : '<p class="muted">Ainda não há consultas neste mês. Usa + num paciente, marca consultas na agenda ou cola a tabela do Excel.</p>'}
      ${group('Pacientes da equipa', shared, true)}
      ${group(shared.length ? 'Pacientes autónomos' : 'Com consultas', solo, false)}
      ${none.length ? `<section class="card fin-card" aria-label="Sem consultas este mês">
        <h2>Sem consultas este mês (${none.length})</h2>
        <ul class="pt-list">${none.map(row).join('')}</ul>
      </section>` : ''}
      ${clients.length ? '' : '<button type="button" class="btn full" data-act="clients">+ Juntar pacientes</button>'}`;
  }

  /* ---------- Fatura-recibo (recibos verdes) ----------
     A app não emite faturas: isso só se faz no Portal das Finanças.
     Aqui junta-se o que é preciso (nome, NIF, valor, data, descrição),
     cada coisa com "Copiar", e abre-se o Portal. Só para pacientes dela
     (não partilhados com a colega, que lhe paga tudo junto).
     O NIF fica só no telemóvel, na ficha do paciente. */
  const PORTAL = 'https://irs.portaldasfinancas.gov.pt/recibos/portal/emitir/emitirDocumentos';
  const nifOk = v => {
    const d = String(v || '').replace(/\D/g, '');
    if (d.length !== 9) return false;
    const s = [...d.slice(0, 8)].reduce((t, x, i) => t + Number(x) * (9 - i), 0);
    const c = 11 - (s % 11);
    return (c >= 10 ? 0 : c) === Number(d[8]);
  };
  const clientOf = (a, clients) => clients.find(c => c.id === a.clientId) || clients.find(c => norm(c.name) === norm(a.client)) || null;
  const isOwn = c => !(c && c.split > 0);

  async function copyText(t, btn) {
    try { await navigator.clipboard.writeText(t); }
    catch {
      const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.append(ta); ta.select();
      try { document.execCommand('copy'); } catch { /* sem cópia: o texto fica visível para copiar à mão */ }
      ta.remove();
    }
    if (btn) { btn.textContent = 'Copiado ✓'; setTimeout(() => (btn.textContent = 'Copiar'), 1600); }
  }

  /* inv: { client (registo ou null), name, amount, date: 'AAAA-MM-DD', desc, done: async () => {} } */
  function invoiceSheet(inv) {
    const nif = inv.client && inv.client.nif ? inv.client.nif : '';
    const dTxt = DB.keyToDate(inv.date).toLocaleDateString('pt-PT');
    const field = (label, value, key) => `<div class="inv-field"><span class="muted">${label}</span>
        <b class="${key === 'amount' ? 'num' : ''}">${esc(value)}</b>
        <button type="button" class="chip" data-copy="${esc(value)}">Copiar</button></div>`;
    const sh = ui.sheet(`
      <h2 class="sheet-title">Passar fatura-recibo</h2>
      <p class="muted">A fatura passa-se no Portal das Finanças (Faturas e Recibos Verdes → Emitir). Copia cada dado daqui.</p>
      <div class="inv-box">
        ${field('Nome', inv.name, 'name')}
        ${nif ? field('Contribuinte (NIF)', nif, 'nif') : `<div class="inv-field"><span class="muted">Contribuinte (NIF)</span>
          <input class="field" id="inv-nif" inputmode="numeric" autocomplete="off" maxlength="11" placeholder="9 dígitos">
          <button type="button" class="chip" id="inv-nif-save">Guardar</button></div><p class="error" id="inv-err" hidden></p>`}
        ${field('Valor (€)', (inv.amount || 0).toFixed(2).replace('.', ','), 'amount')}
        ${field('Data', dTxt, 'date')}
        ${field('Descrição', inv.desc, 'desc')}
      </div>
      <a class="btn full" href="${PORTAL}" target="_blank" rel="noopener">Abrir Portal das Finanças</a>
      <button type="button" class="btn ghost full" id="inv-done">Já passei a fatura-recibo</button>
      <p class="muted small-note">Sem IVA (isenção do art. 9.º do CIVA para psicólogos), confirma no Portal como costumas fazer.</p>`);
    const $ = q => sh.el.querySelector(q);
    sh.el.addEventListener('click', e => { const b = e.target.closest('[data-copy]'); if (b) copyText(b.dataset.copy, b); });
    const save = $('#inv-nif-save');
    if (save) save.addEventListener('click', async () => {
      const v = $('#inv-nif').value.replace(/\D/g, '');
      if (!nifOk(v)) { $('#inv-err').textContent = 'Este NIF não parece certo. Confirma os 9 dígitos.'; $('#inv-err').hidden = false; return; }
      if (inv.client) inv.client = await store.save('clients', { ...inv.client, nif: v });
      invoiceSheet(inv);
    });
    $('#inv-done').addEventListener('click', async () => { await inv.done(); sh.close(); rerender(); });
  }

  async function invoiceForAppt(id) {
    const a = await store.get(COL, id);
    if (!a) return;
    const c = clientOf(a, await allClients());
    invoiceSheet({ client: c, name: c ? c.name : a.client, amount: a.price || 0, date: DB.todayKey(),
      desc: `Consulta de psicologia (${DB.keyToDate(a.date).toLocaleDateString('pt-PT')})`,
      done: async () => store.save(COL, { ...a, invoiced: true }) });
  }

  async function invoiceForMonth(k) {
    const { rows } = await patientRows();
    const r = rows.find(x => x.k === k);
    if (!r) return;
    const c = r.id ? await store.get('clients', r.id) : null;
    const mLabel = new Date(month + '-01T12:00').toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
    invoiceSheet({ client: c, name: r.name, amount: r.her, date: DB.todayKey(),
      desc: `${r.n} ${r.n === 1 ? 'consulta' : 'consultas'} de psicologia (${mLabel})`,
      done: async () => {
        for (const a of r.appts) if (!a.prepaid && (a.price || 0) > 0 && !a.invoiced) await store.save(COL, { ...a, invoiced: true });
        await planSet(k, { inv: true });
      } });
  }

  /* ---------- Pacientes da equipa ----------
     Os pacientes da equipa (clínica) pagam-lhe 38,50 € por consulta, todos juntos no fim do mês.
     Na primeira vez, quem tem 38,50 € e ainda não tem partilha passa a ser da equipa (70/30).
     Depois escolhe-se à mão em "Quem é da equipa?". */
  const TEAM_SPLIT = 30;
  /* "Já pagou" (remarcada): já pago noutra altura, não conta no ganho. Desfaz a versão que lhes punha valor. */
  async function prepaidMigrate() {
    if (await store.get('settings', 'prepaid-v2')) return;
    for (const a of await store.all(COL)) if (a.prepaid && (a.price || 0) > 0) await store.save(COL, { ...a, price: 0, paid: true });
    await store.save('settings', { id: 'prepaid-v2', done: true });
  }
  async function teamMigrate() {
    if (await store.get('settings', 'team-v1')) return;
    for (const c of await allClients()) if (!(c.split > 0) && Math.abs((c.price || 0) - 38.5) < 0.001) await store.save('clients', { ...c, split: TEAM_SPLIT });
    await store.save('settings', { id: 'team-v1', done: true });
  }

  async function teamSheet() {
    const list = (await allClients()).sort((a, b) => a.name.localeCompare(b.name, 'pt'));
    const sh = ui.sheet(`
      <h2 class="sheet-title">Quem é da equipa?</h2>
      <p class="muted">Marca os pacientes da equipa: são pagos todos juntos no fim do mês, com retenção na fonte. Os outros são os teus pacientes autónomos.</p>
      <ul class="team-list">${list.map(c => `<li><label class="team-row">
        <input type="checkbox" value="${esc(c.id)}"${c.split > 0 ? ' checked' : ''}>
        <span><b>${esc(c.name)}</b><span class="muted num">${eur(c.price)}</span></span></label></li>`).join('')}</ul>
      <button type="button" class="btn full" id="team-save">Guardar</button>`);
    sh.el.querySelector('#team-save').addEventListener('click', async () => {
      for (const box of sh.el.querySelectorAll('.team-list input')) {
        const c = list.find(x => x.id === box.value);
        if (!c || box.checked === (c.split > 0)) continue;
        await store.save('clients', { ...c, split: box.checked ? TEAM_SPLIT : 0 });
      }
      sh.close();
      rerender();
    });
  }

  async function planSet(k, patch) {
    const plan = await getPlan(month);
    plan.rows[k] = { ...(plan.rows[k] || {}), ...patch };
    await store.save('settings', plan);
  }

  /* Pagamento da clínica: um só "Recebido" por mês; marca também as consultas partilhadas como pagas */
  async function clinicToggle() {
    const { rows, plan } = await patientRows();
    const v = !plan.clinicPaid;
    for (const r of rows) if (r.split > 0) for (const a of r.appts) if (!a.prepaid && !!a.paid !== v) await store.save(COL, { ...a, paid: v });
    const fresh = await getPlan(month);
    fresh.clinicPaid = v;
    await store.save('settings', fresh);
  }

  async function patientAction(act, k, d) {
    const { rows } = await patientRows();
    const r = rows.find(x => x.k === k);
    if (!r) return;
    if (act === 'pt-n') return planSet(k, { n: Math.max(0, r.n + d) });
    if (act === 'pt-paid') {
      const paid = !r.paid;
      for (const a of r.appts) if (!a.prepaid && !!a.paid !== paid) await store.save(COL, { ...a, paid });
      return planSet(k, { paid });
    }
    if (act === 'pt-book') return planSet(k, { book: BOOK[(BOOK.indexOf(r.book) + 1) % BOOK.length] });
  }

  /* Colar a tabela do mês, tal como está no Excel (colunas separadas por tabs):
     Cliente · Valor total cliente · Valor Psi (parte dela) · Valor da colega · Nr consultas · Pago · Marcado */
  function parseSheet(text) {
    const out = [];
    const num = s => {
      const t = String(s || '').replace(/[€\s ]/g, '');
      if (!/\d/.test(t)) return null;
      return calc.parse(t.replace(/\.(?=\d{3}(?:\D|$))/g, ''));
    };
    text.split(/\r?\n/).forEach(line => {
      const c = line.split('\t').map(x => x.trim());
      const name = c[0];
      if (!name || /^(total|cliente)\b/i.test(name) || /\d{4}$/.test(name)) return;
      const total = num(c[1]), her = num(c[2]), col = num(c[3]), n = num(c[4]);
      if (total == null && her == null) return;
      const shared = col != null && col > 0;
      out.push({
        name, n: n == null ? 0 : Math.round(n),
        mine: (shared ? her : (total ?? her)) || 0,
        split: shared && total ? Math.round(col / total * 100) : 0,
        paid: !!c[5] && !/^(0|n[aã]o)$/i.test(c[5]),
        book: c[6] || '',
      });
    });
    return out;
  }

  function pastePlan() {
    const mLabel = new Date(month + '-01T12:00').toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
    const sh = ui.sheet(`
      <h2 class="sheet-title">Colar do Excel</h2>
      <p class="muted">Copia as linhas dos pacientes da folha do mês (Cliente, Valor total, a tua parte, parte da colega, Nr consultas, Pago, Marcado) e cola aqui. Fica só neste telemóvel.</p>
      <textarea class="field area" id="pp-text" rows="8" autocomplete="off"></textarea>
      <p class="error" id="pp-err" hidden></p>
      <button type="button" class="btn full" id="pp-go">Usar em ${esc(mLabel)}</button>`);
    const $ = q => sh.el.querySelector(q);
    $('#pp-go').addEventListener('click', async () => {
      const lines = parseSheet($('#pp-text').value);
      if (!lines.length) { $('#pp-err').textContent = 'Não encontrei linhas com nome e valores. Copia as colunas a partir do nome do paciente.'; $('#pp-err').hidden = false; return; }
      const clients = await allClients();
      const plan = await getPlan(month);
      const seen = new Set();
      for (const l of lines) {
        const per = l.n > 0 ? l.mine / l.n : null;
        const nn = norm(l.name);
        // mesmo nome; senão, um nome que começa assim (ex.: "Maria" → "Maria Silva"), com o valor mais parecido
        let cands = clients.filter(c => norm(c.name) === nn);
        if (!cands.length) cands = clients.filter(c => norm(c.name).startsWith(nn + ' '));
        if (cands.length > 1 && per != null) cands.sort((a, b) => Math.abs(a.price - per) - Math.abs(b.price - per));
        let c = cands[0];
        if (!c) {
          if (per == null) continue;
          c = await store.save('clients', { name: l.name.charAt(0).toUpperCase() + l.name.slice(1), price: r2(per), split: l.split });
          clients.push(c);
        } else if (l.split && !c.split) c = await store.save('clients', { ...c, split: l.split });
        const prev = seen.has(c.id) ? plan.rows[c.id] : {};
        plan.rows[c.id] = { n: (prev.n || 0) + l.n, paid: !!(l.paid || prev.paid), book: l.book || prev.book || '' };
        seen.add(c.id);
      }
      await store.save('settings', plan);
      sh.close();
      rerender();
    });
  }

  /* ---------- Despesas fixas (débito direto) ----------
     Cada uma tem valor, dia do mês em que sai e tipo. Ficam em settings, id "fixed".
     Não se guardam como movimentos: em cada mês (desde o mês em que foram criadas)
     contam como despesa nesse dia, por isso não é preciso apontá-las à mão. */
  const getFixed = async () => (await store.get('settings', 'fixed')) || { id: 'fixed', items: [] };
  const fixedDay = (mm, day) => { const [a, b] = mm.split('-').map(Number); return `${mm}-${String(Math.min(day, new Date(a, b, 0).getDate())).padStart(2, '0')}`; };
  const fixedFor = (mm, items) => items.filter(i => !i.start || i.start <= mm).map(i => ({
    id: 'fx:' + i.id, fx: i.id, fixed: true, kind: 'expense', amount: i.amount, cat: i.cat || 'Despesas fixas', desc: i.name, date: fixedDay(mm, i.day) }));

  function fixedHTML(items) {
    const today = DB.todayKey(), nowM = today.slice(0, 7);
    const list = [...items].sort((a, b) => a.day - b.day || a.name.localeCompare(b.name, 'pt'));
    const total = list.reduce((s, i) => s + i.amount, 0);
    const status = i => {
      const d = fixedDay(month, i.day);
      const fmt = k => DB.keyToDate(k).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' }).replace('.', '');
      if (month < nowM || (month === nowM && d <= today)) return `<span class="fx-st done">Saiu a ${esc(fmt(d))}</span>`;
      return `<span class="fx-st">Sai a ${esc(fmt(d))}</span>`;
    };
    return `<section class="card fin-card" aria-label="Despesas fixas">
        <div class="row-between"><h2>Despesas fixas</h2>${list.length ? `<span class="pill num">${eur(total)}/mês</span>` : ''}</div>
        <p class="muted pt-note">Débitos diretos que saem todos os meses. Contam sozinhas nas despesas do mês, no dia em que saem.</p>
        ${list.length ? `<ul class="tx-list">${list.map(i => `<li><button type="button" class="tx-row" data-act="fx-edit" data-id="${esc(i.id)}">
            <span class="tx-ico expense fx-day num" aria-hidden="true">${i.day}</span>
            <span class="tx-main"><b>${esc(i.name)}</b><span class="muted">${esc(i.cat || 'Despesas fixas')} · dia ${i.day}</span></span>
            <span class="tx-amt"><span class="num expense">−${eur(i.amount)}</span>${status(i)}</span></button></li>`).join('')}</ul>`
          : '<p class="muted">Ainda sem despesas fixas. Junta a renda, o telemóvel, o ginásio, as subscrições…</p>'}
        <button type="button" class="btn ghost full" data-act="fx-new">+ Despesa fixa</button>
      </section>`;
  }

  async function fixedEdit(id) {
    const all = await getFixed();
    const f = id ? all.items.find(i => i.id === id) : null;
    const opts = f && f.cat && !CATS.includes(f.cat) ? [...CATS, f.cat] : CATS;
    const sh = ui.sheet(`
      <h2 class="sheet-title">${f ? 'Editar' : 'Nova'} despesa fixa</h2>
      <form id="fx-form" novalidate>
        <label class="lbl"><span>O que é</span><input class="field" id="fx-name" autocomplete="off" placeholder="ex.: Renda" value="${f ? esc(f.name) : ''}"></label>
        <div class="grid2 tight">
          <label class="lbl"><span>Valor (€)</span><input class="field" id="fx-amount" inputmode="decimal" autocomplete="off" value="${f ? money(f.amount) : ''}"></label>
          <label class="lbl"><span>Dia do débito</span><input class="field" id="fx-day" inputmode="numeric" autocomplete="off" placeholder="1 a 31" value="${f ? f.day : ''}"></label>
        </div>
        <label class="lbl"><span>Tipo</span><select class="field" id="fx-cat">
          <option value="">Despesas fixas</option>${opts.map(c => `<option ${f && f.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <p class="error" id="fx-err" hidden></p>
        <div class="sheet-actions">
          ${f ? '<button type="button" class="btn danger-ghost" id="fx-del">Apagar</button>' : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = q => sh.el.querySelector(q);
    if (!f) setTimeout(() => $('#fx-name').focus(), 250);
    if (f) $('#fx-del').addEventListener('click', async () => { all.items = all.items.filter(i => i.id !== f.id); await store.save('settings', all); sh.close(); rerender(); });
    $('#fx-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const err = t => { $('#fx-err').textContent = t; $('#fx-err').hidden = false; };
      const name = $('#fx-name').value.trim(), amount = calc.parse($('#fx-amount').value), day = Math.round(Number($('#fx-day').value));
      if (!name) return err('Escreve o que é (ex.: Renda).');
      if (!(amount > 0)) return err('Indica o valor (ex.: 450 ou 12,90).');
      if (!(day >= 1 && day <= 31)) return err('Escreve o dia do mês em que sai (1 a 31).');
      const item = { ...(f || { id: DB.uid(), start: month }), name, amount, day, cat: $('#fx-cat').value };
      all.items = f ? all.items.map(i => (i.id === f.id ? item : i)) : [...all.items, item];
      await store.save('settings', all);
      sh.close(); rerender();
    });
  }

  async function financeHTML() {
    const [y, m] = month.split('-').map(Number);
    const mLabel = (mm, opts) => { const [a, b] = mm.split('-').map(Number); return new Date(a, b - 1, 1).toLocaleDateString('pt-PT', opts); };
    const label = mLabel(month, { month: 'long', year: 'numeric' });
    const inMonth = r => r.date && r.date.slice(0, 7) === month;
    const allAppts = (await store.all(COL)).filter(a => !a.noteOnly && a.done && (a.price || 0) > 0);
    const fxItems = (await getFixed()).items;
    // despesas fixas entram como despesas em cada mês (dos últimos 7 meses, para médias e tendência)
    const allFin = [...await store.all('finance'), ...Array.from({ length: 7 }, (_, i) => fixedFor(shiftMonth(month, -i), fxItems)).flat()];
    // equipa: pacientes partilhados ou consultas abaixo de 40 € (pagas no fim do mês, com retenção na fonte)
    const clientsF = await allClients();
    const isTeam = a => { const c = clientOf(a, clientsF); return !!(c && c.split > 0) || (a.price || 0) < 40; };
    const monthAppts = allAppts.filter(inMonth);
    const teamAppts = monthAppts.filter(isTeam), teamGross = teamAppts.reduce((s, a) => s + a.price, 0);
    const teamRet = teamGross * (await taxSettings()).irsPct / 100;
    const appts = monthAppts.filter(a => !isTeam(a));
    const fin = allFin.filter(inMonth).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
    const income = fin.filter(f => f.kind === 'income'), expenses = fin.filter(f => f.kind === 'expense'), savings = fin.filter(f => f.kind === 'saving');
    // ganhos por paciente
    const by = new Map();
    appts.forEach(a => {
      const k = a.clientId || norm(a.client);
      const g = by.get(k) || { name: a.client, n: 0, total: 0 };
      g.n++; g.total += a.price || 0; by.set(k, g);
    });
    const groups = [...by.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'pt'));
    const sum = l => l.reduce((s, x) => s + (x.amount ?? x.total ?? 0), 0);
    const gIn = sum(groups) + teamGross + sum(income), gOut = sum(expenses);
    const tx = await taxSettings(), gross = sum(groups);
    const ss = gross * tx.ssBase / 100 * tx.ssPct / 100, irs = gross * tx.irsPct / 100, net = gross - ss - irs;
    // Segurança Social paga de 3 em 3 meses: soma do trimestre deste mês (jan–mar, abr–jun, jul–set, out–dez)
    const qStart = Math.floor((m - 1) / 3) * 3 + 1, qMonths = [0, 1, 2].map(i => `${y}-${String(qStart + i).padStart(2, '0')}`);
    const qGross = allAppts.filter(a => !isTeam(a) && qMonths.includes(a.date.slice(0, 7))).reduce((s, a) => s + a.price, 0);
    const qSS = qGross * tx.ssBase / 100 * tx.ssPct / 100;
    const qLabel = `${mLabel(qMonths[0], { month: 'short' })}–${mLabel(qMonths[2], { month: 'short' })}`.replace(/\./g, '');
    const saved = sum(savings);
    const bal = gIn - ss - irs - teamRet - gOut - saved;   // o que sobra: ganhos líquidos (estimativa) − despesas − poupança
    // Por receber: tudo o que ainda não foi pago no mês, incluindo consultas previstas (agenda ou número posto à mão em Pacientes)
    const dueOf = r => (r.split > 0 || r.manual ? r.her : r.appts.filter(a => !a.paid && !a.prepaid).reduce((t, a) => t + (a.price || 0), 0));
    const dueRows = (await patientRows()).rows.filter(r => r.n > 0 && !r.paid);
    const owedOwn = dueRows.filter(r => !(r.split > 0)).reduce((s, r) => s + dueOf(r), 0);   // pacientes autónomos
    const owedTeam = dueRows.filter(r => r.split > 0).reduce((s, r) => s + dueOf(r), 0);    // equipa (clínica), pago no fim do mês
    const owed = owedOwn + owedTeam;

    // Ganhos por tipo: pagamentos de pacientes (automático, das consultas) + tipos escolhidos à mão
    const inMap = new Map([[PATIENTS, sum(groups)], [TEAM, teamGross]]);
    income.forEach(f => inMap.set(f.cat || 'Outros ganhos', (inMap.get(f.cat || 'Outros ganhos') || 0) + f.amount));
    const inCats = [...inMap.entries()].map(([name, v]) => ({ name, v })).filter(c => c.v > 0).sort((a, b) => b.v - a.v);
    // Despesas por tipo: os 5 maiores + "Outros"
    const PAL = ['#8DBF8B', '#6E9BE0', '#E59A5B', '#8E7CE0', '#E3A3B5', '#BDB7AE'];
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

    // ---- Quanto posso gastar: média líquida dos 3 meses anteriores − custos fixos − meta de poupança ----
    const keep = 1 - tx.ssBase * tx.ssPct / 1e4 - tx.irsPct / 100;   // parte que fica dos pagamentos de pacientes
    const inMM = mm => r => r.date && r.date.slice(0, 7) === mm;
    const netOf = mm => allAppts.filter(inMM(mm)).reduce((s, a) => s + a.price, 0) * keep
      + allFin.filter(f => f.kind === 'income' && inMM(mm)(f)).reduce((s, f) => s + f.amount, 0);
    const fixedSet = new Set(tx.fixedCats);
    const fixed = { has: c => fixedSet.has(c) || c === 'Despesas fixas' };
    const catOf = (mm, pred) => allFin.filter(f => f.kind === 'expense' && inMM(mm)(f) && pred(f)).reduce((s, f) => s + f.amount, 0);
    let ref = [1, 2, 3].map(i => shiftMonth(month, -i)).filter(mm => netOf(mm) > 0);
    const refNote = ref.length ? `média de ${ref.length} ${ref.length > 1 ? 'meses' : 'mês'}` : 'este mês';
    if (!ref.length) ref = [month];
    const avg = f => ref.reduce((s, mm) => s + f(mm), 0) / ref.length;
    const avgNet = avg(netOf), avgFixed = avg(mm => catOf(mm, f => f.fixed || fixed.has(f.cat)));
    const free = avgNet - avgFixed - tx.savingsGoal;
    const varSpent = expenses.filter(f => !f.fixed && !fixed.has(f.cat)).reduce((s, f) => s + f.amount, 0);
    const leftVar = free - varSpent;
    const isNow = month === DB.todayKey().slice(0, 7);
    const daysLeft = isNow ? new Date(y, m, 0).getDate() - new Date().getDate() + 1 : 0;

    // ---- Dicas, a partir dos gastos variáveis ----
    const varByCat = new Map();
    expenses.filter(f => !f.fixed && !fixed.has(f.cat)).forEach(f => varByCat.set(f.cat || 'Sem tipo', (varByCat.get(f.cat || 'Sem tipo') || 0) + f.amount));
    const prevRef = [1, 2, 3].map(i => shiftMonth(month, -i));
    const catAvg = c => prevRef.reduce((s, mm) => s + catOf(mm, f => (f.cat || 'Sem tipo') === c), 0) / 3;
    const tips = [];
    const r5 = v => Math.round(v / 5) * 5;
    [...varByCat.entries()].map(([c, v]) => ({ c, v, a: catAvg(c) })).filter(x => x.a > 0 && x.v > x.a * 1.2 && x.v - x.a >= 10)
      .sort((a, b) => (b.v - b.a) - (a.v - a.a)).slice(0, 2)
      .forEach(x => tips.push(`<b>${esc(x.c)}</b>: já vais em ${eur(x.v)} este mês, mais ${n0((x.v / x.a - 1) * 100)}% do que costumas (${eur(Math.round(x.a))}).`));
    const top = [...varByCat.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] >= 20 && !tips.some(t => t.includes(`<b>${esc(top[0])}</b>`))) tips.push(`O teu maior gasto variável é <b>${esc(top[0])}</b> (${eur(top[1])}). Gastar menos um quarto aqui poupa cerca de ${eur(r5(top[1] * .25))} por mês, ${eur(r5(top[1] * .25 * 12))} por ano.`);
    const ue = expenses.filter(f => f.cat === 'Uber Eats'), jt = expenses.filter(f => f.cat === 'Jantares');
    if (ue.length && !tips.some(t => t.includes('<b>Uber Eats</b>'))) { const each = sum(ue) / ue.length; tips.push(`Uber Eats: ${ue.length} ${ue.length > 1 ? 'pedidos' : 'pedido'} este mês, cerca de ${eur(Math.round(each))} cada. Trocar um pedido por semana por uma receita do ebook poupa perto de ${eur(r5(each * 4 * .6))} por mês.`); }
    else if (sum(jt) >= 40) tips.push(`Jantares fora: ${eur(sum(jt))} este mês. Um jantar em casa por semana com amigas também conta como programa.`);
    const subs = sum(expenses.filter(f => f.cat === 'Subscrições'));
    if (subs > 0) tips.push(`Subscrições: ${eur(subs)} este mês. Revê se usas todas; cancelar uma de ${eur(10)} são ${eur(120)} por ano.`);
    if (expenses.some(f => f.cat === 'Compras girlie' || f.cat === 'Roupa')) tips.push('Compras girlie e roupa: experimenta a regra das 48 horas. Guarda no carrinho e decide só 2 dias depois.');
    if (tx.savingsGoal > 0 && saved < tx.savingsGoal) tips.push(`Paga-te primeiro: transfere os ${eur(tx.savingsGoal - saved)} que faltam para a poupança logo que recebas, antes dos outros gastos.`);
    if (!tx.savingsGoal) tips.push('Define uma meta de poupança mensal (mesmo pequena, como 10% do que ganhas) para a app calcular quanto podes gastar.');

    const row = f => `<li><button type="button" class="tx-row" data-act="${f.fixed ? 'fx-edit' : 'fin-edit'}" data-id="${esc(f.fixed ? f.fx : f.id)}">
        <span class="tx-ico ${f.kind}" aria-hidden="true">${f.kind === 'expense' ? '−' : f.kind === 'saving' ? '↗' : '+'}</span>
        <span class="tx-main"><b>${esc(f.desc || (f.kind === 'income' ? 'Ganho' : f.kind === 'saving' ? 'Poupança' : 'Despesa'))}</b>
          <span class="muted">${esc(ui.shortDate(f.date))}${f.cat ? ' · ' + esc(f.cat) : ''}</span></span>
        <span class="tx-amt"><span class="num ${f.kind}">${f.kind === 'income' ? '+' : '−'}${eur(f.amount)}</span>
          <span class="tx-type ${f.kind}">${f.fixed ? 'Fixa' : f.kind === 'expense' ? 'Despesa' : f.kind === 'saving' ? 'Poupança' : 'Ganho'}</span></span></button></li>`;
    const ic = (p, tone) => `<span class="dash-ico tone-${tone}" aria-hidden="true"><svg viewBox="0 0 24 24">${p}</svg></span>`;
    const pMax = groups.length ? groups[0].total : 1;
    return `
      <div class="daynav">
        <button type="button" class="icon-btn" data-act="m-prev" aria-label="Mês anterior">‹</button>
        <div class="daynav-label"><b class="fin-title">${esc(label.charAt(0).toUpperCase() + label.slice(1))}</b><span class="muted">Ganhos e despesas</span></div>
        <button type="button" class="icon-btn" data-act="m-next" aria-label="Mês seguinte">›</button>
      </div>
      <section class="card money-hero" aria-label="Resta este mês">
        <div class="money-left"><span class="muted">${isNow ? 'Resta este mês' : 'Sobrou neste mês'}</span>
          <b class="num ${bal < 0 ? 'neg' : ''}">${bal < 0 ? '−' : ''}${eur(Math.abs(bal))}</b>
          <span class="muted num">Ganhos ${eur(gIn)} · gastos ${eur(gOut)}</span></div>
        <div class="money-right">
          <div class="stack-bar" role="img" aria-label="Para onde foi o dinheiro">${cats.map(c => `<span style="flex:${c.v};background:${c.color}"></span>`).join('')}${bal > 0 ? `<span class="left" style="flex:${bal}"></span>` : ''}</div>
          <p class="stack-legend">${cats.map(c => `<span><i style="background:${c.color}"></i>${esc(c.name)} <b class="num">${eur(c.v)}</b></span>`).join('')}${bal > 0 ? `<span><i class="left"></i>Resta <b class="num">${eur(bal)}</b></span>` : ''}</p>
        </div>
      </section>
      <dl class="fin-kpis">
        <div class="fin-kpi">${ic('<path d="M12 19V5M6 11l6-6 6 6"/>', 'pink')}<dt>Ganhos (bruto)</dt><dd class="num">${eur(gIn)}</dd></div>
        <div class="fin-kpi">${ic('<path d="M12 5v14M6 13l6 6 6-6"/>', 'blue')}<dt>Despesas</dt><dd class="num">${eur(gOut)}</dd></div>
        <div class="fin-kpi bal">${ic('<rect x="3.5" y="6.5" width="17" height="12" rx="2.5"/><path d="M16 12.5h1.5M3.5 10h17"/>', 'beet')}<dt>Sobra do mês</dt><dd class="num ${bal < 0 ? 'neg' : ''}">${bal < 0 ? '−' : ''}${eur(Math.abs(bal))}</dd></div>
        <div class="fin-kpi">${ic('<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>', 'green')}<dt>Por receber</dt><dd class="num">${eur(owed)}</dd>
          <dd class="owed-split"><span>Autónomos <b class="num">${eur(owedOwn)}</b></span><span>Equipa <b class="num">${eur(owedTeam)}</b></span></dd></div>
      </dl>

      <section class="card fin-card fin-budget" aria-label="Quanto posso gastar">
        <div class="row-between"><h2>Quanto posso gastar</h2><button type="button" class="link-btn" data-act="fin-budget">Ajustar</button></div>
        ${avgNet > 0 ? `<div class="budget-main">
            <div><span class="muted">Livre por mês</span><b class="num ${free < 0 ? 'neg' : ''}">${free < 0 ? '−' : ''}${eur(Math.abs(Math.round(free)))}</b></div>
            <div><span class="muted">${isNow ? 'Ainda podes gastar' : 'Sobrou'}</span><b class="num ${leftVar < 0 ? 'neg' : ''}">${leftVar < 0 ? '−' : ''}${eur(Math.abs(Math.round(leftVar)))}</b></div>
          </div>
          ${bar(varSpent, Math.max(free, 1), varSpent > free ? '#C65A46' : 'var(--terra)')}
          <p class="muted budget-note">${isNow && leftVar > 0 ? `Cerca de <b class="num">${eur(Math.floor(leftVar / daysLeft))}</b> por dia até ao fim do mês. ` : ''}${leftVar < 0 ? 'Já passaste o valor livre deste mês. ' : ''}Já gastaste ${eur(varSpent)} em gastos variáveis.</p>
          <dl class="budget-calc">
            <div><dt>Ganhos líquidos (${esc(refNote)})</dt><dd class="num">${eur(Math.round(avgNet))}</dd></div>
            <div><dt>− Custos fixos</dt><dd class="num">${eur(Math.round(avgFixed))}</dd></div>
            <div><dt>− Meta de poupança</dt><dd class="num">${eur(tx.savingsGoal)}</dd></div>
            <div class="net"><dt>= Livre para gastar</dt><dd class="num">${eur(Math.round(free))}</dd></div>
          </dl>`
          : '<p class="muted">Quando houver ganhos registados, a app calcula quanto podes gastar por mês.</p>'}
      </section>

      <section class="card fin-card fin-save" aria-label="Poupança">
        <div class="row-between"><h2>Poupança</h2><button type="button" class="link-btn" data-act="fin-budget">${tx.savingsGoal ? 'Ajustar' : 'Definir meta'}</button></div>
        <div class="save-row">
          <div class="dash-tile-ring">${ui.ring(saved, tx.savingsGoal || 1, { size: 78, stroke: 8, color: 'var(--c-green)', track: '#E8EFDD' })}
            <span class="ring-center num">${tx.savingsGoal ? n0(ui.pct(saved, tx.savingsGoal) * 100) + '%' : '–'}</span></div>
          <div class="save-side">
            <p class="num"><b>${eur(saved)}</b> <span class="muted">${tx.savingsGoal ? `de ${eur(tx.savingsGoal)} este mês` : 'este mês'}</span></p>
            <p class="muted">Total poupado: <b class="num">${eur((tx.savingsStart || 0) + sum(allFin.filter(f => f.kind === 'saving')))}</b></p>
            ${tx.savingsStart ? `<p class="muted save-start">inclui ${eur(tx.savingsStart)} que já tinhas</p>` : `<button type="button" class="link-btn" data-act="fin-budget">+ Juntar a poupança que já tens</button>`}
          </div>
        </div>
        <button type="button" class="btn full" data-act="fin-new" data-kind="saving">+ Pôr na poupança</button>
      </section>

      ${tips.length ? `<section class="card fin-card fin-tips" aria-label="Dicas para poupar">
        <h2>Dicas para poupar</h2>
        <ul class="tips">${tips.slice(0, 4).map(t => `<li>${t}</li>`).join('')}</ul>
      </section>` : ''}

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
        <div class="row-between"><h2>Pacientes individuais</h2>${groups.length ? `<span class="pill num">${eur(sum(groups))}</span>` : ''}</div>
        ${gross ? `<dl class="net-box">
          <div><dt>Bruto</dt><dd class="num">${eur(gross)}</dd></div>
          <div><dt>Segurança Social a pôr de parte <small>${n1(tx.ssPct)}% de ${n0(tx.ssBase)}% · trimestre ${esc(qLabel)}: ${eur(Math.round(qSS * 100) / 100)}</small></dt><dd class="num">−${eur(Math.round(ss * 100) / 100)}</dd></div>
          <div><dt>IRS <small>retenção ${n1(tx.irsPct)}%</small></dt><dd class="num">−${eur(Math.round(irs * 100) / 100)}</dd></div>
          <div class="net"><dt>Líquido estimado</dt><dd class="num">${eur(Math.round(net * 100) / 100)}</dd></div>
        </dl>
        <button type="button" class="link-btn net-edit" data-act="fin-tax">Estimativa. Alterar percentagens</button>` : ''}
        ${groups.length ? `<div>${groups.map(g => `<div class="pat-row"><span><b>${esc(g.name)}</b> <span class="muted">· ${g.n} consulta${g.n > 1 ? 's' : ''}</span></span>
            <span class="num"><b>${eur(g.total)}</b></span>${bar(g.total, pMax, 'var(--terra)')}</div>`).join('')}</div>`
          : '<p class="muted">Ainda sem consultas de pacientes individuais neste mês.</p>'}
      </section>
      ${teamGross ? `<section class="card fin-card" aria-label="Equipa">
        <div class="row-between"><h2>Equipa</h2><span class="pill num">${eur(teamGross)}</span></div>
        <p class="muted pt-note">Consultas de 38,50 €, pagas todas juntas no fim do mês com retenção na fonte. Não levam fatura-recibo tua.</p>
        <dl class="net-box">
          <div><dt>Bruto <small>${teamAppts.length} consulta${teamAppts.length > 1 ? 's' : ''}</small></dt><dd class="num">${eur(teamGross)}</dd></div>
          <div><dt>Retenção na fonte <small>${n1(tx.irsPct)}%</small></dt><dd class="num">−${eur(Math.round(teamRet * 100) / 100)}</dd></div>
          <div class="net"><dt>Recebes no fim do mês</dt><dd class="num">${eur(Math.round((teamGross - teamRet) * 100) / 100)}</dd></div>
        </dl>
      </section>` : ''}
      ${fixedHTML(fxItems)}

      <section class="card fin-card" aria-label="Movimentos do mês">
        <div class="row-between"><h2>Movimentos do mês</h2>${fin.length ? `<span class="pill num">${fin.length}</span>` : ''}</div>
        ${fin.length ? `<ul class="tx-list">${fin.map(row).join('')}</ul>` : '<p class="muted">Ainda sem despesas nem outros ganhos neste mês.</p>'}
        <div class="fin-actions">
          <button type="button" class="btn ghost" data-act="fin-new" data-kind="income">+ Ganho</button>
          <button type="button" class="btn" data-act="fin-new" data-kind="expense">+ Despesa</button>
          <button type="button" class="btn ghost fin-save-btn" data-act="fin-new" data-kind="saving">+ Poupança</button>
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
    $('#tx-reset').addEventListener('click', async () => { const cur = (await store.get('settings', 'finance')) || { id: 'finance' }; await store.save('settings', { ...cur, ...TAX_DEFAULT }); sh.close(); rerender(); });
    $('#tax-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const v = ['#tx-ss', '#tx-base', '#tx-irs'].map(q => calc.parse($(q).value));
      if (v.some(x => !(x >= 0 && x <= 100))) { $('#tx-err').textContent = 'Usa números entre 0 e 100.'; $('#tx-err').hidden = false; return; }
      const cur = (await store.get('settings', 'finance')) || { id: 'finance' };
      await store.save('settings', { ...cur, ssPct: v[0], ssBase: v[1], irsPct: v[2] });
      sh.close(); rerender();
    });
  }

  async function budgetEdit() {
    const tx = await taxSettings();
    let fixedSel = new Set(tx.fixedCats);
    const sh = ui.sheet(`
      <h2 class="sheet-title">Poupança e custos fixos</h2>
      <form id="bd-form" novalidate>
        <label class="lbl"><span>Meta de poupança por mês (€)</span><input class="field" id="bd-goal" inputmode="decimal" placeholder="ex.: 200" value="${tx.savingsGoal ? inputVal(tx.savingsGoal) : ''}"></label>
        <label class="lbl"><span>Poupança que já tens (€)</span><input class="field" id="bd-start" inputmode="decimal" placeholder="ex.: 3500" value="${tx.savingsStart ? inputVal(tx.savingsStart) : ''}"></label>
        <p class="muted">Custos fixos: o que pagas todos os meses. O resto conta como gasto variável.</p>
        <div class="chips" id="bd-fixed">${CATS.map(c => `<button type="button" class="chip" data-c="${esc(c)}" aria-pressed="${fixedSel.has(c)}">${esc(c)}</button>`).join('')}</div>
        <p class="error" id="bd-err" hidden></p>
        <div class="sheet-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button type="submit" class="btn">Guardar</button></div>
      </form>`);
    const $ = q => sh.el.querySelector(q);
    $('#bd-fixed').addEventListener('click', e => {
      const b = e.target.closest('[data-c]'); if (!b) return;
      const c = b.dataset.c; fixedSel.has(c) ? fixedSel.delete(c) : fixedSel.add(c);
      b.setAttribute('aria-pressed', fixedSel.has(c));
    });
    $('#bd-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const v = $('#bd-goal').value.trim(), goal = v === '' ? 0 : calc.parse(v);
      const v2 = $('#bd-start').value.trim(), start = v2 === '' ? 0 : calc.parse(v2);
      if (!(start >= 0)) { $('#bd-err').textContent = 'A poupança que já tens tem de ser um número (ex.: 3500).'; $('#bd-err').hidden = false; return; }
      if (!(goal >= 0)) { $('#bd-err').textContent = 'A meta tem de ser um número (ex.: 200).'; $('#bd-err').hidden = false; return; }
      const cur = (await store.get('settings', 'finance')) || { id: 'finance', ...TAX_DEFAULT };
      await store.save('settings', { ...cur, savingsGoal: goal, savingsStart: start, fixedCats: [...fixedSel] });
      sh.close(); rerender();
    });
  }

  function finEdit(f, kind) {
    kind = f ? f.kind : kind;
    const isExp = kind === 'expense', isSave = kind === 'saving';
    const base = isExp ? CATS : isSave ? [] : INCOME_CATS;
    const opts = f && f.cat && !base.includes(f.cat) ? [...base, f.cat] : base;   // tipo antigo fica disponível
    const today = DB.todayKey(), defDate = month === today.slice(0, 7) ? today : month + '-01';
    const sh = ui.sheet(`
      <h2 class="sheet-title">${f ? 'Editar' : 'Nova'} ${isExp ? 'despesa' : isSave ? 'poupança' : 'entrada de ganho'}</h2>
      <form id="fin-form" novalidate>
        <label class="lbl"><span>${isExp ? 'O que foi' : isSave ? 'Nota (opcional)' : 'De onde veio'}</span>
          <input class="field" id="fin-desc" autocomplete="off" placeholder="${isExp ? 'ex.: Supermercado' : isSave ? 'ex.: Fundo de emergência' : 'ex.: Salário de dezembro'}" value="${f ? esc(f.desc || '') : ''}"></label>
        <div class="grid2 tight">
          <label class="lbl"><span>Valor (€)</span><input class="field" id="fin-amount" inputmode="decimal" autocomplete="off" value="${f ? money(f.amount) : ''}"></label>
          <label class="lbl"><span>Data</span><input class="field" type="date" id="fin-date" value="${esc(f ? f.date : defDate)}"></label>
        </div>
        ${isSave ? '' : `<label class="lbl"><span>Tipo</span><select class="field" id="fin-cat">
          <option value="">—</option>${opts.map(c => `<option ${f && f.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`}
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
      await store.save('finance', { ...(f || {}), kind, desc, amount, date, cat: isSave ? '' : $('#fin-cat').value });
      month = date.slice(0, 7);
      sh.close(); rerender();
    });
  }

  return { render, todaySummary, eur };
})();
