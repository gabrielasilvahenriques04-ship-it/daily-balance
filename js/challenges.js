/* =========================================================
   DESAFIOS DE 30 DIAS + JARDIM
   Regras (decididas pela utilizadora):
   - Em cada desafio escolhem-se os objetivos que contam.
   - Treino: obrigatório só nos dias da semana escolhidos.
   - Hábitos personalizados: contam nos dias em que estão marcados.
   - Cada dia é avaliado depois de terminar. Se algum objetivo
     falhar: flor murcha e o desafio recomeça do dia 1 no dia seguinte.
   - Dias 7, 14, 21 e 28: uma flor. Dia 30: flor especial.
   - O jardim junta as flores de todos os desafios.
   O jardim é calculado a partir dos registos, por isso corrigir
   um registo de um dia passado atualiza o resultado.
   ========================================================= */
window.DB = window.DB || {};

DB.challenges = (function () {
  const { store, calc, ui } = DB;
  const { n0, esc } = ui;
  const H = () => DB.habits;
  const LENGTH = 30;

  const diff = (a, b) => Math.round((DB.keyToDate(b) - DB.keyToDate(a)) / 86400000);

  /* Objetivos de um desafio que se aplicam num dia, e se foram cumpridos */
  function checkDay(ch, key, st) {
    const g = ch.goals, out = [];
    const item = k => st.items.find(i => i.key === k);
    if (g.protein) out.push({ label: 'Proteína', done: item('protein').done });
    if (g.water) out.push({ label: 'Água', done: item('water').done });
    if (g.steps) out.push({ label: 'Passos', done: item('steps').done });
    if (g.sleep) out.push({ label: 'Sono', done: !!item('sleep') && item('sleep').done });
    if (g.strain) out.push({ label: 'Atividade', done: !!item('strain') && item('strain').done });
    if (g.reading) out.push({ label: 'Leitura', done: st.reading.met });
    if (g.training && g.trainingDays.includes(H().isoDay(key))) out.push({ label: 'Treino', done: st.workouts.length > 0 });
    (g.habits || []).forEach(id => {
      const it = item('habit:' + id);
      if (it) out.push({ label: it.label, done: it.done });   // só existe nos dias em que o hábito se aplica
    });
    return out;
  }

  /* Percorre o desafio dia a dia, do início até ontem (ou até ser terminado) */
  async function run(ch, cache) {
    const status = async k => cache.get(k) || cache.set(k, await H().dayStatus(k)).get(k);
    const today = DB.todayKey();
    const stop = ch.endedOn ? DB.shiftKey(ch.endedOn, -1) : DB.shiftKey(today, -1);
    let attemptStart = ch.startDate, completedOn = null;
    const flowers = [];
    for (let k = ch.startDate; k <= stop; k = DB.shiftKey(k, 1)) {
      const day = diff(attemptStart, k) + 1;
      const ok = checkDay(ch, k, await status(k)).every(x => x.done);
      if (!ok) {
        flowers.push({ kind: 'wilted', date: k, challenge: ch.name, day });
        attemptStart = DB.shiftKey(k, 1);
        continue;
      }
      if (day % 7 === 0 && day <= 28) flowers.push({ kind: 'week', date: k, challenge: ch.name, day });
      if (day === LENGTH) { flowers.push({ kind: 'special', date: k, challenge: ch.name, day }); completedOn = k; break; }
    }
    const dayToday = completedOn || ch.endedOn ? null : today >= attemptStart ? diff(attemptStart, today) + 1 : 0;
    const todayChecks = dayToday ? checkDay(ch, today, await status(today)) : [];
    return { ch, flowers, completedOn, attemptStart, dayToday, todayChecks,
      restarts: flowers.filter(f => f.kind === 'wilted').length };
  }

  async function runAll() {
    const cache = new Map();
    const list = (await store.all('challenges')).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    const results = [];
    for (const ch of list) results.push(await run(ch, cache));
    return results;
  }

  /* ---------- Desenho das flores (SVG) ---------- */
  function flowerSVG(kind) {
    const petals = (n, r, rx, ry, fill, cx, cy, rot = 0) => Array.from({ length: n }, (_, i) =>
      `<ellipse cx="${cx}" cy="${cy - r}" rx="${rx}" ry="${ry}" fill="${fill}" transform="rotate(${rot + i * 360 / n} ${cx} ${cy})"/>`).join('');
    if (kind === 'wilted') return `
      <svg viewBox="0 0 64 84" aria-hidden="true">
        <path d="M32 82 C32 62 34 50 44 44" fill="none" stroke="#9C8B70" stroke-width="3" stroke-linecap="round"/>
        <path d="M33 66 C24 64 20 58 21 54 C28 55 32 60 33 66Z" fill="#B3A386"/>
        <g transform="rotate(115 46 50)">${petals(5, 7, 4.5, 7, '#C9B9A2', 46, 50)}<circle cx="46" cy="50" r="4" fill="#8E7A62"/></g>
        <ellipse cx="18" cy="80" rx="4" ry="2" fill="#C9B9A2" transform="rotate(-20 18 80)"/>
      </svg>`;
    if (kind === 'special') return `
      <svg viewBox="0 0 64 84" aria-hidden="true">
        <path d="M32 82 L32 36" stroke="#7F7350" stroke-width="3.5" stroke-linecap="round"/>
        <path d="M32 64 C22 62 16 54 17 48 C26 50 31 56 32 64Z" fill="#8C8158"/>
        <path d="M32 58 C42 56 48 48 47 42 C38 44 33 50 32 58Z" fill="#8C8158"/>
        ${petals(10, 13, 5.5, 11, '#68002C', 32, 26)}
        ${petals(8, 7, 4, 7, '#E098AC', 32, 26, 22)}
        <circle cx="32" cy="26" r="5" fill="#441910"/>
      </svg>`;
    return `
      <svg viewBox="0 0 64 84" aria-hidden="true">
        <path d="M32 82 L32 38" stroke="#7F7350" stroke-width="3" stroke-linecap="round"/>
        <path d="M32 66 C23 64 18 57 19 52 C27 54 31 59 32 66Z" fill="#8C8158"/>
        ${petals(6, 9, 5.5, 9, '#E098AC', 32, 30)}
        <circle cx="32" cy="30" r="5.5" fill="#68002C"/>
      </svg>`;
  }

  const flowerTitle = f => f.kind === 'wilted' ? `Flor murcha · ${f.challenge} · falhou no dia ${f.day} (${ui.shortDate(f.date)})`
    : f.kind === 'special' ? `Flor especial · ${f.challenge} · 30 dias concluídos (${ui.shortDate(f.date)})`
    : `Flor · ${f.challenge} · semana ${f.day / 7} (${ui.shortDate(f.date)})`;

  function gardenHTML(results, taskFlowers = []) {
    const all = [...results.flatMap(r => r.flowers), ...taskFlowers].sort((a, b) => (a.date < b.date ? -1 : 1));
    const c = k => all.filter(f => f.kind === k).length;
    return `
      <section class="card garden-card">
        <h2>O meu jardim</h2>
        ${all.length ? `
          <p class="muted">${[['week', 'flor', 'flores'], ['special', 'especial', 'especiais'], ['task', 'de tarefa', 'de tarefas'], ['wilted', 'murcha', 'murchas']]
            .filter(([k]) => c(k)).map(([k, one, many]) => `<b class="num">${c(k)}</b> ${c(k) === 1 ? one : many}`).join(' · ')}</p>
          <div class="garden" role="list">${all.map(f => f.kind === 'task' ? DB.todos.flowerHTML(f) : `<span class="flower ${f.kind}" role="listitem" title="${esc(flowerTitle(f))}" aria-label="${esc(flowerTitle(f))}">${flowerSVG(f.kind)}</span>`).join('')}</div>`
          : `<div class="garden empty"><span class="flower ghost">${flowerSVG('week')}</span></div>
             <p class="muted">O jardim ainda está vazio. Cada semana completa de um desafio, e cada tarefa concluída, faz nascer uma flor.</p>`}
      </section>`;
  }

  /* ---------- Ecrã dos desafios ---------- */
  function progressHTML(r) {
    const d = r.dayToday || 0, done = Math.max(0, d - 1);
    const marks = [7, 14, 21, 28, 30].map(m => `<span class="mark ${done >= m ? 'on' : ''} ${m === 30 ? 'star' : ''}" style="left:${m / LENGTH * 100}%"></span>`).join('');
    return `<div class="ch-track"><span class="ch-fill" style="width:${done / LENGTH * 100}%"></span>${marks}</div>`;
  }

  function challengeCard(r) {
    const { ch } = r;
    const status = r.completedOn ? `Concluído a ${ui.shortDate(r.completedOn)}`
      : ch.endedOn ? `Terminado a ${ui.shortDate(ch.endedOn)}`
      : r.dayToday === 0 ? `Começa ${ui.shortDate(r.attemptStart)}`
      : `Dia ${r.dayToday} de ${LENGTH}`;
    const active = !r.completedOn && !ch.endedOn;
    return `
      <section class="card ch-card ${active ? '' : 'past'}">
        <div class="row-between"><h2>${esc(ch.name)}</h2>
          <button type="button" class="link-btn" data-act="ch-open" data-id="${esc(ch.id)}">Detalhes</button></div>
        <p class="ch-status"><b>${esc(status)}</b>${r.restarts ? ` <span class="muted">· ${r.restarts} ${r.restarts === 1 ? 'recomeço' : 'recomeços'}</span>` : ''}</p>
        ${active && r.dayToday ? progressHTML(r) : ''}
        ${active && r.dayToday ? `
          <p class="muted small-note">Hoje (fica decidido à meia-noite):</p>
          ${r.todayChecks.length ? `<ul class="habit-list light">${r.todayChecks.map(x => `<li class="${x.done ? 'done' : ''}"><i></i>${esc(x.label)}</li>`).join('')}</ul>`
            : '<p class="muted small-note">Nenhum objetivo deste desafio se aplica hoje.</p>'}` : ''}
      </section>`;
  }

  async function html() {
    const results = await runAll();
    const active = results.filter(r => !r.completedOn && !r.ch.endedOn);
    const past = results.filter(r => r.completedOn || r.ch.endedOn);
    return `
      ${gardenHTML(results, DB.todos ? await DB.todos.flowers() : [])}
      ${active.map(challengeCard).join('')}
      <button type="button" class="btn full" data-act="ch-new">+ Novo desafio de 30 dias</button>
      ${past.length ? `<h2 class="section-title">Desafios anteriores</h2>${past.map(challengeCard).join('')}` : ''}
      <p class="muted lib-hint">Cada dia só fica decidido depois de terminar. Se falhar algum objetivo, nasce uma flor murcha e o desafio recomeça do dia 1. Os dias 7, 14, 21 e 28 dão uma flor; o dia 30 dá a flor especial.</p>`;
  }

  /* ---------- Criar desafio ---------- */
  async function newForm(rerender) {
    const [settings, habits, books] = await Promise.all([store.get('settings', 'goals'), store.all('habits'), store.all('books').then(l => l.filter(b => !b.archived))]);
    const active = habits.filter(h => !h.archivedFrom).sort((a, b) => a.name.localeCompare(b.name, 'pt'));
    const W = H().WEEKDAYS;
    const today = DB.todayKey(), tomorrow = DB.shiftKey(today, 1);
    const sh = ui.sheet(`
      <h2 class="sheet-title">Novo desafio de 30 dias</h2>
      <form id="c-form" novalidate>
        <label class="lbl"><span>Nome</span><input class="field" id="c-name" autocomplete="off" value="Desafio 30 dias"></label>
        <fieldset class="opts"><legend>Começa</legend>
          <div class="chips">
            <button type="button" class="chip day" data-start="${today}" aria-pressed="true">Hoje</button>
            <button type="button" class="chip day" data-start="${tomorrow}" aria-pressed="false">Amanhã</button>
          </div></fieldset>
        <fieldset class="opts"><legend>Objetivos que contam</legend>
          <label class="check"><input type="checkbox" data-g="protein"> Proteína (${n0(settings.nutrition.protein)} g)</label>
          <label class="check"><input type="checkbox" data-g="water"> Água (${n0(settings.waterMl)} ml)</label>
          <label class="check"><input type="checkbox" data-g="sleep" ${settings.whoopSince ? '' : 'disabled'}> Sono (${n0(settings.sleepGoalH || 7)} h, WHOOP)${settings.whoopSince ? '' : ' <span class="muted">· liga primeiro a WHOOP</span>'}</label>
          <label class="check"><input type="checkbox" data-g="strain" ${settings.whoopSince ? '' : 'disabled'}> Nível de atividade (strain ${n0(settings.strainGoal || 10)}, WHOOP)</label>
          <label class="check"><input type="checkbox" data-g="steps"> Passos (${n0(settings.stepsGoal || 10000)})</label>
          <label class="check"><input type="checkbox" data-g="reading" ${books.length ? '' : 'disabled'}> Leitura (objetivo do livro)${books.length ? '' : ' <span class="muted">· regista primeiro um livro</span>'}</label>
          <label class="check"><input type="checkbox" data-g="training"> Treino</label>
          <div class="chips" id="c-tdays" hidden>${W.map(([n, l]) => `<button type="button" class="chip day" data-tday="${n}" aria-pressed="false">${l}</button>`).join('')}</div>
          ${active.map(h => `<label class="check"><input type="checkbox" data-h="${esc(h.id)}"> ${esc(h.name)} <span class="muted">· ${esc(H().daysText(h.days))}</span></label>`).join('')}
        </fieldset>
        <p class="error" id="c-err" hidden></p>
        <div class="sheet-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button type="submit" class="btn">Começar</button></div>
      </form>`);
    const $ = s => sh.el.querySelector(s);
    sh.el.addEventListener('click', e => {
      const s = e.target.closest('[data-start]');
      if (s) sh.el.querySelectorAll('[data-start]').forEach(b => b.setAttribute('aria-pressed', b === s));
      const t = e.target.closest('[data-tday]');
      if (t) t.setAttribute('aria-pressed', t.getAttribute('aria-pressed') !== 'true');
    });
    $('[data-g=training]').addEventListener('change', e => { $('#c-tdays').hidden = !e.target.checked; });
    $('#c-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const fail = m => { $('#c-err').textContent = m; $('#c-err').hidden = false; };
      const g = k => $(`[data-g=${k}]`).checked;
      const goals = { protein: g('protein'), water: g('water'), steps: g('steps'), sleep: g('sleep'), strain: g('strain'), reading: g('reading'), training: g('training'),
        trainingDays: [...sh.el.querySelectorAll('[data-tday][aria-pressed=true]')].map(b => Number(b.dataset.tday)),
        habits: [...sh.el.querySelectorAll('[data-h]:checked')].map(i => i.dataset.h) };
      const name = $('#c-name').value.trim();
      if (!name) return fail('Indica o nome do desafio.');
      if (goals.training && !goals.trainingDays.length) return fail('Escolhe os dias da semana em que o treino é obrigatório.');
      if (!goals.protein && !goals.water && !goals.steps && !goals.sleep && !goals.strain && !goals.reading && !goals.training && !goals.habits.length) return fail('Escolhe pelo menos um objetivo.');
      const startDate = sh.el.querySelector('[data-start][aria-pressed=true]').dataset.start;
      await store.save('challenges', { name, startDate, goals, endedOn: null });
      sh.close(); rerender();
    });
  }

  /* ---------- Detalhes: objetivos, terminar, eliminar ---------- */
  async function details(id, rerender) {
    const ch = await store.get('challenges', id);
    if (!ch) return;
    const r = await run(ch, new Map());
    const habits = await store.all('habits');
    const g = ch.goals;
    const goals = [
      g.protein && 'Proteína', g.water && 'Água', g.steps && 'Passos', g.sleep && 'Sono', g.strain && 'Nível de atividade', g.reading && 'Leitura',
      g.training && `Treino · ${H().daysText(g.trainingDays)}`,
      ...(g.habits || []).map(hid => { const h = habits.find(x => x.id === hid); return h ? `${h.name} · ${H().daysText(h.days)}` : null; }),
    ].filter(Boolean);
    const active = !r.completedOn && !ch.endedOn;
    const sh = ui.sheet(`
      <h2 class="sheet-title">${esc(ch.name)}</h2>
      <p class="muted">Começou a ${esc(ui.shortDate(ch.startDate))}${r.restarts ? ` · ${r.restarts} ${r.restarts === 1 ? 'recomeço' : 'recomeços'}` : ''}</p>
      <h3 class="sub-title">Objetivos</h3>
      <ul class="ex-list">${goals.map(x => `<li><span>${esc(x)}</span></li>`).join('')}</ul>
      ${r.flowers.length ? `<h3 class="sub-title">Flores deste desafio</h3>
        <ul class="ex-list">${r.flowers.map(f => `<li><span>${f.kind === 'wilted' ? 'Murcha' : f.kind === 'special' ? 'Especial' : 'Flor'}</span>
          <span class="muted num">${esc(f.kind === 'wilted' ? `falhou no dia ${f.day}` : `dia ${f.day}`)} · ${esc(ui.shortDate(f.date))}</span></li>`).join('')}</ul>` : ''}
      <div class="sheet-actions">
        <button type="button" class="btn danger-ghost" id="c-del">Eliminar</button>
        ${active ? '<button type="button" class="btn ghost" id="c-end">Terminar</button>' : '<button type="button" class="btn ghost" data-close>Fechar</button>'}
      </div>`);
    const $ = s => sh.el.querySelector(s);
    if (active) $('#c-end').addEventListener('click', async () => {
      if (await ui.confirm('Terminar desafio?', 'O desafio para hoje. As flores que já ganhaste ficam no jardim.', 'Terminar')) {
        await store.save('challenges', { ...ch, endedOn: DB.todayKey() }); rerender();
      }
    });
    $('#c-del').addEventListener('click', async () => {
      if (await ui.confirm('Eliminar desafio?', 'O desafio e as flores dele saem do jardim. Para manter as flores, usa “Terminar”.')) {
        await store.remove('challenges', ch.id); rerender();
      }
    });
  }

  /* Resumo para o ecrã Hoje */
  async function activeSummary() {
    return (await runAll()).filter(r => !r.completedOn && !r.ch.endedOn);
  }

  return { html, newForm, details, runAll, activeSummary, flowerSVG };
})();
