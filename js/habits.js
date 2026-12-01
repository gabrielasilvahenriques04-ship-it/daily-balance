/* =========================================================
   HÁBITOS
   Três áreas: Hábitos personalizados (com dias da semana,
   "fiz / não fiz" ou com tempo), Água e Leitura.
   Também calcula o estado de cada dia (dayStatus), usado no
   ecrã Hoje e, mais tarde, nos desafios e estatísticas.
   ========================================================= */
window.DB = window.DB || {};

DB.habits = (function () {
  const { store, calc, ui } = DB;
  const { n0, n1, esc, inputVal } = ui;

  const WEEKDAYS = [[1, 'Seg'], [2, 'Ter'], [3, 'Qua'], [4, 'Qui'], [5, 'Sex'], [6, 'Sáb'], [7, 'Dom']];
  const isoDay = key => ((DB.keyToDate(key).getDay() + 6) % 7) + 1;   // segunda = 1 … domingo = 7
  const daysText = days => days.length === 7 ? 'Todos os dias'
    : WEEKDAYS.filter(([n]) => days.includes(n)).map(([, l]) => l).join(', ');
  const nowTime = () => new Date().toTimeString().slice(0, 5);
  const logId = (habitId, date) => `${habitId}:${date}`;

  let date = DB.todayKey();
  let tab = 'habitos';   // habitos | agua | leitura | desafios
  let calMonth = DB.todayKey().slice(0, 7);   // mês aberto no calendário (AAAA-MM)
  let view = null;

  /* ---------- Regras de cada dia ---------- */

  /* Um hábito personalizado aplica-se a um dia se: estiver marcado para esse
     dia da semana, já existir nesse dia e não tiver sido eliminado antes. */
  const appliesOn = (h, key) => h.days.includes(isoDay(key)) && key >= h.startDate && (!h.archivedFrom || key < h.archivedFrom);
  const habitDone = (h, log) => !!log && (h.type === 'time' ? (log.minutes || 0) >= h.targetMin : !!log.done);

  /* Leitura de um dia: progresso em cada livro; cumprida se o objetivo
     de pelo menos um livro for atingido */
  function readingDay(entries, books) {
    const byBook = books.map(b => {
      const es = entries.filter(e => e.bookId === b.id);
      const pages = es.reduce((s, e) => s + (e.pages || 0), 0);
      const minutes = es.reduce((s, e) => s + (e.minutes || 0), 0);
      const amount = b.goal.unit === 'minutos' ? minutes : pages;
      return { book: b, entries: es, pages, minutes, amount, met: amount >= b.goal.amount };
    }).filter(x => x.entries.length);
    return { byBook, met: byBook.some(x => x.met), any: byBook.length > 0 };
  }

  async function dayStatus(key) {
    const [settings, food, workouts, water, reading, books, habits, logs, stepsRec] = await Promise.all([
      store.get('settings', 'goals'), store.byDate('foodEntries', key), store.byDate('workouts', key),
      store.byDate('water', key), store.byDate('reading', key), store.all('books'),
      store.all('habits'), store.byDate('habitLogs', key), store.get('steps', 'steps:' + key)]);
    const wd = (await store.get('whoopDays', 'whoop:' + key)) || {};
    const whoopOn = !!settings.whoopSince && key >= settings.whoopSince;
    const steps = stepsRec ? stepsRec.steps : 0;
    const t = calc.total(food);
    const waterMl = water.reduce((s, w) => s + w.ml, 0);
    const rd = readingDay(reading, books);
    // A leitura conta se houver livros na lista (ou se houve leitura nesse dia, mesmo de um livro já eliminado)
    const hasBooks = books.some(b => !b.archived) || rd.any;
    const items = [
      { key: 'protein', label: 'Proteína', done: t.protein >= settings.nutrition.protein, counts: true },
      { key: 'water', label: 'Água', done: waterMl >= settings.waterMl, counts: true },
      // os passos só contam a partir do dia em que a funcionalidade foi acrescentada
      { key: 'steps', label: 'Passos', done: steps >= (settings.stepsGoal || 10000), counts: !settings.stepsSince || key >= settings.stepsSince },
      // WHOOP: sono e nível de atividade (só a partir do dia em que foi ligada)
      ...(whoopOn ? [
        { key: 'sleep', label: 'Sono', done: (wd.sleepMin || 0) >= (settings.sleepGoalH || 7) * 60, counts: true },
        { key: 'strain', label: 'Atividade', done: (wd.strain || 0) >= (settings.strainGoal || 10), counts: true },
      ] : []),
      { key: 'training', label: workouts.length ? 'Treino' : 'Treino · descanso', done: workouts.length > 0, counts: workouts.length > 0 },
      { key: 'reading', label: hasBooks ? 'Leitura' : 'Leitura · sem livro', done: rd.met, counts: hasBooks },
      ...habits.filter(h => appliesOn(h, key)).sort((a, b) => a.name.localeCompare(b.name, 'pt')).map(h => ({
        key: 'habit:' + h.id, label: h.name, done: habitDone(h, logs.find(l => l.habitId === h.id)), counts: true })),
    ];
    const counted = items.filter(i => i.counts);
    return { items, done: counted.filter(i => i.done).length, total: counted.length,
      t, settings, workouts, waterMl, steps, whoop: whoopOn ? wd : null, reading: rd, books: books.filter(b => !b.archived) };
  }

  /* ---------- Render principal ---------- */
  async function render(el) {
    view = el;
    const seg = [['habitos', 'Hábitos'], ['agua', 'Água'], ['leitura', 'Leitura'], ['desafios', 'Desafios']]
      .map(([k, l]) => `<button type="button" data-tab="${k}" aria-pressed="${tab === k}">${l}</button>`).join('');
    const head = `
      <header class="top"><h1>Hábitos</h1></header>
      <div class="seg seg4" role="group" aria-label="Secções">${seg}</div>
      ${DB.persistent ? '' : '<p class="demo-note">Pré-visualização: os dados não ficam guardados depois de fechar.</p>'}
      ${tab === 'desafios' ? '' : ui.dayNav(date)}`;
    const body = tab === 'habitos' ? await habitsHTML() : tab === 'agua' ? await waterHTML()
      : tab === 'leitura' ? await readingHTML() : await DB.challenges.html();
    view.innerHTML = head + body;
    view.onclick = onClick;
    if (tab === 'agua') bindWater();
  }
  const rerender = () => render(view);

  /* ---------- HÁBITOS PERSONALIZADOS ---------- */
  async function habitsHTML() {
    const [habits, logs] = await Promise.all([store.all('habits'), store.byDate('habitLogs', date)]);
    const active = habits.filter(h => !h.archivedFrom).sort((a, b) => a.name.localeCompare(b.name, 'pt'));
    const today = habits.filter(h => appliesOn(h, date)).sort((a, b) => a.name.localeCompare(b.name, 'pt'));
    const row = h => {
      const log = logs.find(l => l.habitId === h.id), done = habitDone(h, log);
      if (h.type === 'time') {
        const m = log ? log.minutes || 0 : 0;
        return `<li><button type="button" class="habit-row" data-act="habit-time" data-id="${esc(h.id)}">
          <span class="tick ${done ? 'on' : ''}" aria-hidden="true"></span>
          <span class="habit-main"><b>${esc(h.name)}</b>
            <span class="muted num">${n0(m)} / ${n0(h.targetMin)} min</span>
            ${ui.bar(m, h.targetMin, done ? 'var(--brown)' : 'var(--terra)')}</span>
          <span class="sr">${done ? 'Cumprido' : 'Por cumprir'}</span></button></li>`;
      }
      return `<li><button type="button" class="habit-row" data-act="habit-toggle" data-id="${esc(h.id)}" aria-pressed="${done}">
        <span class="tick ${done ? 'on' : ''}" aria-hidden="true"></span>
        <span class="habit-main"><b>${esc(h.name)}</b><span class="muted">${done ? 'Feito' : 'Toca para marcar como feito'}</span></span></button></li>`;
    };
    const [settings, stepsRec] = await Promise.all([store.get('settings', 'goals'), store.get('steps', 'steps:' + date)]);
    const steps = stepsRec ? stepsRec.steps : 0, sGoal = settings.stepsGoal || 10000;
    return `
      <section class="card steps-card">
        <div class="row-between"><h2>Passos</h2>
          <button type="button" class="link-btn" data-act="steps-goal">Objetivo: ${n0(sGoal)} · alterar</button></div>
        <p class="protein-figure"><span class="num">${n0(steps)}</span><small> / ${n0(sGoal)}</small></p>
        ${ui.bar(steps, sGoal, steps >= sGoal ? 'var(--brown)' : 'var(--blue)')}
        <button type="button" class="btn ghost full" data-act="steps-edit">${stepsRec ? 'Atualizar passos' : 'Registar passos'}</button>
        ${stepsRec && stepsRec.source === 'whoop' ? '<p class="muted small-note">Valor vindo da WHOOP.</p>' : ''}
      </section>
      ${await DB.whoop.cardHTML(date)}
      <section class="card">
        <h2>Hábitos do dia</h2>
        ${today.length ? `<ul class="habit-rows">${today.map(row).join('')}</ul>`
          : `<p class="muted">${active.length ? 'Nenhum hábito marcado para este dia da semana.' : 'Ainda não tens hábitos personalizados.'}</p>`}
      </section>
      <button type="button" class="btn full" data-act="new-habit">+ Novo hábito</button>
      ${active.length ? `
      <section class="card">
        <h2>Os meus hábitos</h2>
        <ul class="lib-list plain">${active.map(h => `<li class="lib-item no-star">
          <button type="button" class="lib-main" data-act="edit-habit" data-id="${esc(h.id)}">
            <b>${esc(h.name)}</b>
            <span class="muted">${h.type === 'time' ? `${n0(h.targetMin)} min · ` : 'Fiz / não fiz · '}${esc(daysText(h.days))}</span>
          </button></li>`).join('')}</ul>
      </section>` : ''}
      ${await monthCalendarHTML(calMonth, date)}
      <p class="muted lib-hint">Proteína, água, passos, treino e leitura contam sempre no indicador do ecrã Hoje; os hábitos acima juntam-se a eles nos dias escolhidos.</p>`;
  }


  /* ---------- CALENDÁRIO MENSAL ----------
     Cor de cada dia pelo número de objetivos cumpridos
     (proteína, água, treino, leitura e hábitos personalizados):
     0–1 vermelho · 2–3 laranja · 4 amarelo · 5 ou mais verde */
  const calClass = n => n <= 1 ? 'c-red' : n <= 3 ? 'c-orange' : n === 4 ? 'c-yellow' : 'c-green';

  async function firstRecordDate() {
    const cols = ['foodEntries', 'workouts', 'water', 'reading', 'habitLogs'];
    let min = null;
    for (const c of cols) for (const r of await store.all(c)) if (r.date && (!min || r.date < min)) min = r.date;
    return min;
  }

  async function monthCalendarHTML(calMonth, sel) {
    const [y, m] = calMonth.split('-').map(Number);
    const daysIn = new Date(y, m, 0).getDate();
    const first = `${calMonth}-01`, today = DB.todayKey(), since = await firstRecordDate();
    const cells = [];
    for (let i = 1; i <= daysIn; i++) {
      const k = `${calMonth}-${String(i).padStart(2, '0')}`;
      if (k > today || !since || k < since) { cells.push({ k, i, cls: k > today ? 'c-future' : 'c-none' }); continue; }
      const st = await dayStatus(k);
      cells.push({ k, i, cls: calClass(st.done), n: st.done, t: st.total });
    }
    const label = new Date(y, m - 1, 1).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
    const isCurrent = calMonth >= today.slice(0, 7);
    return `
      <section class="card evo">
        <div class="month-nav">
          <button type="button" class="icon-btn sm" data-act="cal-prev" aria-label="Mês anterior">‹</button>
          <h2>${esc(label.charAt(0).toUpperCase() + label.slice(1))}</h2>
          <button type="button" class="icon-btn sm" data-act="cal-next" aria-label="Mês seguinte" ${isCurrent ? 'disabled' : ''}>›</button>
        </div>
        <div class="cal month">
          ${WEEKDAYS.map(([, l]) => `<span class="cal-h">${l[0]}</span>`).join('')}
          ${'<span></span>'.repeat(isoDay(first) - 1)}
          ${cells.map(c => c.n === undefined
            ? `<span class="cal-d ${c.cls}">${c.i}</span>`
            : `<button type="button" class="cal-d ${c.cls}${c.k === today ? ' today' : ''}${c.k === sel ? ' sel' : ''}" data-act="cal-day" data-date="${c.k}"
                aria-label="${c.i}: ${c.n} de ${c.t} objetivos cumpridos">${c.i}</button>`).join('')}
        </div>
        <p class="cal-legend"><i class="lg c-red"></i>0–1 <i class="lg c-orange"></i>2–3 <i class="lg c-yellow"></i>4 <i class="lg c-green"></i>5+ objetivos cumpridos</p>
        <p class="muted axis-note">Toca num dia para o abrir. O dia de hoje ainda está a decorrer.</p>
      </section>`;
  }

  /* ---------- PASSOS ---------- */
  async function stepsEdit() {
    const rec = await store.get('steps', 'steps:' + date);
    const sh = ui.sheet(`
      <h2 class="sheet-title">Passos</h2>
      <p class="muted">Vê o total do dia na app Saúde (iPhone) ou no Google Fit e escreve-o aqui.</p>
      <form id="st-form" novalidate>
        <label class="lbl"><span>Passos neste dia</span>
          <input class="field" id="st-n" inputmode="numeric" autocomplete="off" value="${rec ? rec.steps : ''}"></label>
        <p class="error" id="st-err" hidden></p>
        <div class="sheet-actions">
          ${rec ? '<button type="button" class="btn danger-ghost" id="st-del">Apagar</button>' : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = q => sh.el.querySelector(q);
    setTimeout(() => $('#st-n').focus(), 250);
    if (rec) $('#st-del').addEventListener('click', async () => { await store.remove('steps', rec.id); sh.close(); rerender(); });
    $('#st-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const v = calc.parse($('#st-n').value.replace(/\s/g, '').replace(/\./g, ''));
      if (!(v >= 0) || !Number.isInteger(v)) { $('#st-err').textContent = 'Indica o número de passos (número inteiro).'; $('#st-err').hidden = false; return; }
      await store.save('steps', { ...(rec || {}), id: 'steps:' + date, date, steps: v });
      sh.close(); rerender();
    });
  }

  async function stepsGoal() {
    const s = await store.get('settings', 'goals');
    const sh = ui.sheet(`
      <h2 class="sheet-title">Objetivo diário de passos</h2>
      <form id="sg-form" novalidate>
        <label class="lbl"><span>Passos por dia</span><input class="field" id="sg-n" inputmode="numeric" value="${s.stepsGoal || 10000}"></label>
        <p class="error" id="sg-err" hidden></p>
        <div class="sheet-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button type="submit" class="btn">Guardar</button></div>
      </form>`);
    const $ = q => sh.el.querySelector(q);
    $('#sg-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const v = calc.parse($('#sg-n').value.replace(/\s/g, '').replace(/\./g, ''));
      if (!(v > 0)) { $('#sg-err').textContent = 'Indica um objetivo maior que zero.'; $('#sg-err').hidden = false; return; }
      await store.save('settings', { ...s, stepsGoal: Math.round(v) }); sh.close(); rerender();
    });
  }

  async function toggleHabit(id) {
    const existing = await store.get('habitLogs', logId(id, date));
    if (existing && existing.done) await store.remove('habitLogs', existing.id);
    else await store.save('habitLogs', { id: logId(id, date), date, habitId: id, done: true });
    rerender();
  }

  async function habitTime(id) {
    const h = await store.get('habits', id);
    const log = await store.get('habitLogs', logId(id, date));
    const sh = ui.sheet(`
      <h2 class="sheet-title">${esc(h.name)}</h2>
      <p class="muted">Objetivo: ${n0(h.targetMin)} min</p>
      <form id="ht-form" novalidate>
        <label class="lbl"><span>Minutos feitos neste dia</span>
          <input class="field" id="ht-min" inputmode="numeric" autocomplete="off" value="${log ? inputVal(log.minutes) : ''}"></label>
        <div class="chips">${[5, 10, 15, 30].map(m => `<button type="button" class="chip" data-add="${m}">+${m} min</button>`).join('')}</div>
        <p class="error" id="ht-err" hidden></p>
        <div class="sheet-actions">
          ${log ? '<button type="button" class="btn danger-ghost" id="ht-clear">Limpar</button>' : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = s => sh.el.querySelector(s);
    sh.el.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => {
      const cur = calc.parse($('#ht-min').value);
      $('#ht-min').value = (Number.isFinite(cur) ? cur : 0) + Number(b.dataset.add);
    }));
    if (log) $('#ht-clear').addEventListener('click', async () => { await store.remove('habitLogs', log.id); sh.close(); rerender(); });
    $('#ht-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const m = calc.parse($('#ht-min').value);
      if (!(m >= 0)) { $('#ht-err').textContent = 'Indica os minutos com um número.'; $('#ht-err').hidden = false; return; }
      await store.save('habitLogs', { id: logId(id, date), date, habitId: id, minutes: m });
      sh.close(); rerender();
    });
  }

  function habitForm(h) {
    const st = h ? { ...h, days: [...h.days] } : { name: '', type: 'check', targetMin: null, days: [1, 2, 3, 4, 5, 6, 7] };
    const sh = ui.sheet(`
      <h2 class="sheet-title">${h ? 'Editar hábito' : 'Novo hábito'}</h2>
      <form id="h-form" novalidate>
        <label class="lbl"><span>Nome</span><input class="field" id="h-name" autocomplete="off" placeholder="ex.: Meditar" value="${esc(st.name)}"></label>
        <fieldset class="opts"><legend>Tipo</legend>
          <label class="check"><input type="radio" name="h-type" value="check" ${st.type === 'check' ? 'checked' : ''}> Fiz / não fiz</label>
          <label class="check"><input type="radio" name="h-type" value="time" ${st.type === 'time' ? 'checked' : ''}> Com tempo</label>
        </fieldset>
        <label class="lbl" id="h-target-wrap" ${st.type === 'time' ? '' : 'hidden'}><span>Objetivo (minutos)</span>
          <input class="field" id="h-target" inputmode="numeric" value="${inputVal(st.targetMin)}"></label>
        <fieldset class="opts"><legend>Dias da semana</legend>
          <div class="chips" id="h-days">${WEEKDAYS.map(([n, l]) =>
            `<button type="button" class="chip day" data-day="${n}" aria-pressed="${st.days.includes(n)}">${l}</button>`).join('')}</div>
        </fieldset>
        <p class="error" id="h-err" hidden></p>
        <div class="sheet-actions">
          ${h ? '<button type="button" class="btn danger-ghost" id="h-del">Eliminar</button>' : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = s => sh.el.querySelector(s);
    if (!h) setTimeout(() => $('#h-name').focus(), 250);
    sh.el.querySelectorAll('input[name=h-type]').forEach(r => r.addEventListener('change', () => {
      $('#h-target-wrap').hidden = sh.el.querySelector('input[name=h-type]:checked').value !== 'time';
    }));
    $('#h-days').addEventListener('click', e => {
      const b = e.target.closest('[data-day]');
      if (b) b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
    });
    if (h) $('#h-del').addEventListener('click', async () => {
      if (await ui.confirm('Eliminar hábito?', `“${h.name}” deixa de aparecer a partir de hoje. Os dias anteriores mantêm-se no histórico.`)) {
        await store.save('habits', { ...h, archivedFrom: DB.todayKey() }); rerender();
      }
    });
    $('#h-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const fail = m => { $('#h-err').textContent = m; $('#h-err').hidden = false; };
      const name = $('#h-name').value.trim();
      const type = sh.el.querySelector('input[name=h-type]:checked').value;
      const target = calc.parse($('#h-target').value);
      const days = [...sh.el.querySelectorAll('[data-day][aria-pressed=true]')].map(b => Number(b.dataset.day));
      if (!name) return fail('Indica o nome do hábito.');
      if (type === 'time' && !(target > 0)) return fail('Indica o objetivo em minutos (maior que zero).');
      if (!days.length) return fail('Escolhe pelo menos um dia da semana.');
      await store.save('habits', { ...(h || { startDate: DB.todayKey(), archivedFrom: null }), name, type,
        targetMin: type === 'time' ? target : null, days });
      sh.close(); rerender();
    });
  }

  /* ---------- ÁGUA ---------- */
  async function waterHTML() {
    const [settings, records] = await Promise.all([store.get('settings', 'goals'), store.byDate('water', date)]);
    records.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    const ml = records.reduce((s, w) => s + w.ml, 0), goal = settings.waterMl;
    // histórico dos últimos 14 dias (até ao dia aberto)
    const all = await store.all('water');
    const days = Array.from({ length: 14 }, (_, i) => DB.shiftKey(date, i - 13));
    const per = days.map(k => all.filter(w => w.date === k).reduce((s, w) => s + w.ml, 0));
    const last7 = per.slice(-7), avg7 = last7.reduce((a, b) => a + b, 0) / 7;
    const hits = last7.filter(v => v >= goal).length;
    return `
      <section class="card water-main">
        <div class="water-ring">
          ${ui.ring(ml, goal, { size: 148, stroke: 12, color: 'var(--blue)' })}
          <div class="ring-label"><span class="big num">${n1(ml / 1000)} L</span><span class="small">de ${n1(goal / 1000)} L</span></div>
        </div>
        <div class="water-side">
          <p class="muted">${ml >= goal ? '<b>Objetivo atingido</b>' : `Faltam <b class="num">${n0(goal - ml)} ml</b>`}</p>
          <button type="button" class="link-btn" data-act="water-goal">Objetivo: ${n0(goal)} ml · alterar</button>
        </div>
        <div class="quick">
          ${[250, 500, 750].map(v => `<button type="button" class="btn ghost" data-act="water-add" data-ml="${v}">+${v} ml</button>`).join('')}
        </div>
        <form id="water-form" class="inline-new" novalidate>
          <input class="field" id="water-ml" inputmode="numeric" placeholder="Outra quantidade (ml)" autocomplete="off" aria-label="Quantidade em ml">
          <button type="submit" class="btn">Adicionar</button>
        </form>
        <p class="error" id="water-err" hidden></p>
      </section>
      <section class="card">
        <h2>Registos</h2>
        ${records.length ? `<ul class="entries">${records.map(w => `<li><button type="button" class="entry" data-act="water-edit" data-id="${esc(w.id)}">
          <span class="entry-main"><b class="num">${n0(w.ml)} ml</b><span class="muted num">${esc(w.time || '')}</span></span>
          <span class="muted">Editar</span></button></li>`).join('')}</ul>` : '<p class="muted">Sem registos neste dia.</p>'}
      </section>
      <section class="card evo">
        <h2>Histórico</h2>
        <p class="muted">Média dos últimos 7 dias: <b class="num">${n1(avg7 / 1000)} L</b> · objetivo cumprido em ${hits} de 7 dias</p>
        ${ui.columns(days.map((k, i) => ({ label: String(DB.keyToDate(k).getDate()), value: per[i] / 1000, cls: per[i] >= goal ? 'hit' : '' })), v => n1(v), { highlightLast: false })}
        <p class="muted axis-note">Litros por dia (dia do mês); a castanho os dias com objetivo cumprido.</p>
      </section>`;
  }

  function bindWater() {
    const f = view.querySelector('#water-form');
    f.addEventListener('submit', async ev => {
      ev.preventDefault();
      const v = calc.parse(view.querySelector('#water-ml').value);
      if (!(v > 0)) { const er = view.querySelector('#water-err'); er.textContent = 'Indica uma quantidade em ml maior que zero.'; er.hidden = false; return; }
      await store.save('water', { date, ml: Math.round(v), time: nowTime() }); rerender();
    });
  }

  async function waterEdit(id) {
    const w = await store.get('water', id);
    const sh = ui.sheet(`
      <h2 class="sheet-title">Editar registo de água</h2>
      <form id="we-form" novalidate>
        <label class="lbl"><span>Quantidade (ml)</span><input class="field" id="we-ml" inputmode="numeric" value="${inputVal(w.ml)}"></label>
        <p class="error" id="we-err" hidden></p>
        <div class="sheet-actions"><button type="button" class="btn danger-ghost" id="we-del">Eliminar</button><button type="submit" class="btn">Guardar</button></div>
      </form>`);
    const $ = s => sh.el.querySelector(s);
    $('#we-del').addEventListener('click', async () => {
      if (await ui.confirm('Eliminar registo?', `${n0(w.ml)} ml serão removidos deste dia.`)) { await store.remove('water', w.id); rerender(); }
    });
    $('#we-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const v = calc.parse($('#we-ml').value);
      if (!(v > 0)) { $('#we-err').textContent = 'Indica uma quantidade em ml maior que zero.'; $('#we-err').hidden = false; return; }
      await store.save('water', { ...w, ml: Math.round(v) }); sh.close(); rerender();
    });
  }

  async function waterGoal() {
    const s = await store.get('settings', 'goals');
    const sh = ui.sheet(`
      <h2 class="sheet-title">Objetivo diário de água</h2>
      <form id="wg-form" novalidate>
        <label class="lbl"><span>Objetivo (ml)</span><input class="field" id="wg-ml" inputmode="numeric" value="${inputVal(s.waterMl)}"></label>
        <p class="error" id="wg-err" hidden></p>
        <div class="sheet-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button type="submit" class="btn">Guardar</button></div>
      </form>`);
    const $ = q => sh.el.querySelector(q);
    $('#wg-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const v = calc.parse($('#wg-ml').value);
      if (!(v > 0)) { $('#wg-err').textContent = 'Indica um objetivo em ml maior que zero.'; $('#wg-err').hidden = false; return; }
      await store.save('settings', { ...s, waterMl: Math.round(v) }); sh.close(); rerender();
    });
  }

  /* ---------- LEITURA ---------- */
  async function readingHTML() {
    const [books, entries, all] = await Promise.all([store.all('books'), store.byDate('reading', date), store.all('reading')]);
    const rd = readingDay(entries, books);
    const sortedBooks = books.filter(b => !b.archived).sort((a, b) => a.title.localeCompare(b.title, 'pt'));

    // Consistência: dias com leitura e dias com objetivo cumprido
    const byDate = {};
    all.forEach(e => { if ((e.pages || 0) > 0 || (e.minutes || 0) > 0) (byDate[e.date] = byDate[e.date] || []).push(e); });
    const state = k => !byDate[k] ? 0 : readingDay(byDate[k], books).met ? 2 : 1;
    const today = DB.todayKey();
    let streak = 0, k = byDate[today] ? today : DB.shiftKey(today, -1);
    while (byDate[k]) { streak++; k = DB.shiftKey(k, -1); }
    const last30 = Array.from({ length: 30 }, (_, i) => DB.shiftKey(today, -i));
    const read30 = last30.filter(x => byDate[x]).length, met30 = last30.filter(x => state(x) === 2).length;
    const start = DB.shiftKey(calc.weekStart(today), -28);
    const cal = Array.from({ length: 35 }, (_, i) => DB.shiftKey(start, i));

    return `
      <section class="card">
        <h2>Leitura do dia</h2>
        ${rd.any ? rd.byBook.map(x => `
          <div class="read-book">
            <div class="row-between"><b>${esc(x.book.title)}</b><span class="num muted">${n0(x.amount)} / ${n0(x.book.goal.amount)} ${esc(x.book.goal.unit)}</span></div>
            ${ui.bar(x.amount, x.book.goal.amount, x.met ? 'var(--brown)' : 'var(--terra)')}
            <ul class="entries">${x.entries.map(e => `<li><button type="button" class="entry" data-act="read-edit" data-id="${esc(e.id)}">
              <span class="entry-main"><span class="num">${n0(e.pages || 0)} páginas · ${n0(e.minutes || 0)} min</span></span>
              <span class="muted">Editar</span></button></li>`).join('')}</ul>
          </div>`).join('') : '<p class="muted">Sem leitura registada neste dia.</p>'}
        <button type="button" class="btn full" data-act="read-add">+ Registar leitura</button>
      </section>
      <section class="card evo">
        <h2>Consistência</h2>
        <dl class="stats three">
          <div><dt>Sequência</dt><dd class="num">${streak} ${streak === 1 ? 'dia' : 'dias'}</dd></div>
          <div><dt>Dias lidos</dt><dd class="num">${read30}</dd></div>
          <div><dt>Objetivo</dt><dd class="num">${met30}</dd></div>
        </dl>
        <p class="muted axis-note">Dias lidos e dias com objetivo cumprido nos últimos 30 dias.</p>
        <div class="cal" role="img" aria-label="Calendário das últimas 5 semanas">
          ${WEEKDAYS.map(([, l]) => `<span class="cal-h">${l[0]}</span>`).join('')}
          ${cal.map(c => `<span class="cal-d s${c > today ? 'f' : state(c)}${c === today ? ' today' : ''}">${DB.keyToDate(c).getDate()}</span>`).join('')}
        </div>
        <p class="muted axis-note"><i class="lg s2"></i> objetivo cumprido <i class="lg s1"></i> leu, sem atingir o objetivo</p>
      </section>
      <section class="card">
        <div class="row-between"><h2>Livros</h2><button type="button" class="link-btn" data-act="book-new">+ Livro</button></div>
        ${sortedBooks.length ? `<ul class="lib-list plain">${sortedBooks.map(b => `<li class="lib-item no-star">
          <button type="button" class="lib-main" data-act="book-edit" data-id="${esc(b.id)}"><b>${esc(b.title)}</b>
          <span class="muted">${b.author ? esc(b.author) + ' · ' : ''}objetivo ${n0(b.goal.amount)} ${esc(b.goal.unit)} por dia</span></button></li>`).join('')}</ul>`
          : '<p class="muted">Ainda não tens livros. Adiciona o primeiro para começares a registar.</p>'}
      </section>`;
  }

  function bookForm(b, onSaved) {
    const sh = ui.sheet(`
      <h2 class="sheet-title">${b ? 'Editar livro' : 'Novo livro'}</h2>
      <form id="b-form" novalidate>
        <label class="lbl"><span>Título</span><input class="field" id="b-title" autocomplete="off" value="${b ? esc(b.title) : ''}"></label>
        <label class="lbl"><span>Autor <span class="muted">(opcional)</span></span><input class="field" id="b-author" autocomplete="off" value="${b && b.author ? esc(b.author) : ''}"></label>
        <div class="grid2">
          <label class="lbl"><span>Objetivo diário</span><input class="field" id="b-goal" inputmode="numeric" value="${b ? inputVal(b.goal.amount) : ''}"></label>
          <label class="lbl"><span>Unidade</span><select class="field" id="b-unit">
            <option value="páginas" ${!b || b.goal.unit === 'páginas' ? 'selected' : ''}>páginas</option>
            <option value="minutos" ${b && b.goal.unit === 'minutos' ? 'selected' : ''}>minutos</option></select></label>
        </div>
        <p class="error" id="b-err" hidden></p>
        <div class="sheet-actions">
          ${b ? '<button type="button" class="btn danger-ghost" id="b-del">Eliminar</button>' : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = s => sh.el.querySelector(s);
    if (!b) setTimeout(() => $('#b-title').focus(), 250);
    if (b) $('#b-del').addEventListener('click', async () => {
      if (await ui.confirm('Eliminar livro?', `“${b.title}” sai da lista. As leituras já registadas ficam no histórico.`)) {
        await store.save('books', { ...b, archived: true }); rerender();
      }
    });
    $('#b-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const fail = m => { $('#b-err').textContent = m; $('#b-err').hidden = false; };
      const title = $('#b-title').value.trim(), goal = calc.parse($('#b-goal').value);
      if (!title) return fail('Indica o título do livro.');
      if (!(goal > 0)) return fail('Indica o objetivo diário (maior que zero).');
      const saved = await store.save('books', { ...(b || {}), title, author: $('#b-author').value.trim(), goal: { amount: goal, unit: $('#b-unit').value } });
      if (onSaved) onSaved(saved); else { sh.close(); rerender(); }
    });
    return sh;
  }

  async function readForm(entry) {
    const books = (await store.all('books')).filter(b => !b.archived || (entry && b.id === entry.bookId))
      .sort((a, b) => a.title.localeCompare(b.title, 'pt'));
    if (!books.length) return bookForm(null, () => readForm(null));
    const recent = (await store.all('reading')).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
    const sel = entry ? entry.bookId : recent && books.find(b => b.id === recent.bookId) ? recent.bookId : books[0].id;
    const sh = ui.sheet(`
      <h2 class="sheet-title">${entry ? 'Editar leitura' : 'Registar leitura'}</h2>
      <form id="r-form" novalidate>
        <label class="lbl"><span>Livro</span><select class="field" id="r-book">${books.map(b =>
          `<option value="${esc(b.id)}" ${b.id === sel ? 'selected' : ''}>${esc(b.title)}</option>`).join('')}</select></label>
        <div class="grid2">
          <label class="lbl"><span>Páginas</span><input class="field" id="r-pages" inputmode="numeric" value="${entry ? inputVal(entry.pages) : ''}"></label>
          <label class="lbl"><span>Minutos</span><input class="field" id="r-min" inputmode="numeric" value="${entry ? inputVal(entry.minutes) : ''}"></label>
        </div>
        <p class="error" id="r-err" hidden></p>
        <div class="sheet-actions">
          ${entry ? '<button type="button" class="btn danger-ghost" id="r-del">Eliminar</button>' : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = s => sh.el.querySelector(s);
    if (entry) $('#r-del').addEventListener('click', async () => {
      if (await ui.confirm('Eliminar registo?', 'Este registo de leitura será removido deste dia.')) { await store.remove('reading', entry.id); rerender(); }
    });
    $('#r-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const fail = m => { $('#r-err').textContent = m; $('#r-err').hidden = false; };
      const pRaw = $('#r-pages').value.trim(), mRaw = $('#r-min').value.trim();
      const pages = pRaw === '' ? 0 : calc.parse(pRaw), minutes = mRaw === '' ? 0 : calc.parse(mRaw);
      if (!(pages >= 0) || !(minutes >= 0)) return fail('Páginas e minutos têm de ser números.');
      if (!(pages > 0 || minutes > 0)) return fail('Indica as páginas ou os minutos lidos.');
      await store.save('reading', { ...(entry || { date }), bookId: $('#r-book').value, pages, minutes });
      sh.close(); rerender();
    });
  }

  /* ---------- Toques ---------- */
  async function onClick(e) {
    const t = e.target.closest('[data-tab],[data-act]');
    if (!t) return;
    if (t.dataset.tab) { tab = t.dataset.tab; return rerender(); }
    const id = t.dataset.id;
    if (t.dataset.act && t.dataset.act.startsWith('whoop-')) return DB.whoop.onAct(t, view, rerender);
    switch (t.dataset.act) {
      case 'prev': date = DB.shiftKey(date, -1); return rerender();
      case 'next': if (date < DB.todayKey()) date = DB.shiftKey(date, 1); return rerender();
      case 'today': date = DB.todayKey(); return rerender();
      case 'habit-toggle': return toggleHabit(id);
      case 'steps-edit': return stepsEdit();
      case 'steps-goal': return stepsGoal();
      case 'cal-prev': { const [y, m] = calMonth.split('-').map(Number); const d = new Date(y, m - 2, 1); calMonth = DB.todayKey(d).slice(0, 7); return rerender(); }
      case 'cal-next': { const [y, m] = calMonth.split('-').map(Number); const d = new Date(y, m, 1); if (DB.todayKey(d).slice(0, 7) <= DB.todayKey().slice(0, 7)) calMonth = DB.todayKey(d).slice(0, 7); return rerender(); }
      case 'cal-day': date = t.dataset.date; await rerender(); return window.scrollTo({ top: 0, behavior: 'smooth' });
      case 'habit-time': return habitTime(id);
      case 'new-habit': return habitForm(null);
      case 'edit-habit': { const h = await store.get('habits', id); if (h) habitForm(h); return; }
      case 'water-add': await store.save('water', { date, ml: Number(t.dataset.ml), time: nowTime() }); return rerender();
      case 'water-edit': return waterEdit(id);
      case 'water-goal': return waterGoal();
      case 'read-add': return readForm(null);
      case 'read-edit': { const r = await store.get('reading', id); if (r) readForm(r); return; }
      case 'book-new': return bookForm(null);
      case 'book-edit': { const b = await store.get('books', id); if (b) bookForm(b); return; }
      case 'ch-new': return DB.challenges.newForm(rerender);
      case 'ch-open': return DB.challenges.details(id, rerender);
    }
  }

  /* Abrir diretamente uma secção (usado pelos atalhos do ecrã Hoje) */
  const open = which => { tab = which === 'passos' ? 'habitos' : which; date = DB.todayKey(); };
  /* Abrir um dia concreto na secção Hábitos (usado pelo calendário das Estatísticas) */
  const openDay = key => { tab = 'habitos'; date = key; calMonth = key.slice(0, 7); };

  return { render, dayStatus, readingDay, open, openDay, monthCalendar: monthCalendarHTML, appliesOn, isoDay, daysText, WEEKDAYS };
})();
