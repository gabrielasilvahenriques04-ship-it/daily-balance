/* =========================================================
   TREINO
   Três áreas: Sessões (registo por dia), Exercícios (a tua
   biblioteca, com histórico por exercício) e Evolução
   (cargas e volume ao longo do tempo).
   Volume = soma de (repetições × peso) de todas as séries.
   ========================================================= */
window.DB = window.DB || {};

DB.training = (function () {
  const { store, calc, ui } = DB;
  const { n0, n1, esc, inputVal } = ui;

  let date = DB.todayKey();
  let tab = 'sessoes';        // sessoes | exercicios | evolucao
  let evoExercise = null;     // exercício escolhido na Evolução
  let view = null;

  const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const byName = list => [...list].sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  const fmtKg = v => `${n1(v)} kg`;
  const setsText = ex => ex.sets.map(s => `${s.reps}×${n1(s.kg)}`).join(' · ');
  const raw = v => (typeof v === 'string' ? esc(v) : inputVal(v));

  /* Todas as vezes que um exercício foi feito, da mais recente para a mais antiga */
  function historyOf(exerciseId, workouts) {
    const out = [];
    workouts.forEach(w => w.exercises.forEach(ex => {
      if (ex.exerciseId === exerciseId) out.push({ date: w.date, workout: w, ex });
    }));
    return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (a.workout.createdAt < b.workout.createdAt ? 1 : -1)));
  }

  const columns = (pts, fmt) => ui.columns(pts, fmt);

  /* Tipos de atividade. Musculação tem exercícios e séries; as outras registam a duração. */
  const ACTIVITIES = [['musculacao', 'Musculação'], ['pilates', 'Pilates'], ['hot-pilates', 'Hot pilates'], ['yoga', 'Yoga'],
    ['natacao', 'Natação'], ['box', 'Box'], ['hyrox', 'Hyrox'], ['cycling', 'Cycling'], ['outra', 'Outra atividade']];
  const actOf = w => w.activity || 'musculacao';
  const actLabel = a => (ACTIVITIES.find(x => x[0] === a) || ACTIVITIES[0])[1];
  const isStrength = w => actOf(w) === 'musculacao';

  const whoopLine = w => (w.whoop ? `<p class="whoop-tag">WHOOP · strain <b class="num">${w.whoop.strain == null ? '—' : n1(w.whoop.strain)}</b>${w.whoop.sport ? ' · ' + esc(w.whoop.sport) : ''}</p>` : '');

  /* Cartão-resumo de uma sessão (usado também no ecrã Hoje) */
  function sessionCard(w, { tappable = true } = {}) {
    const inner = !isStrength(w) ? `
      <div class="row-between"><p class="workout-name">${esc(w.name)}</p>${w.name !== actLabel(actOf(w)) ? `<span class="pill">${esc(actLabel(actOf(w)))}</span>` : ''}</div>
      <dl class="stats one"><div><dt>Duração</dt><dd class="num">${w.durationMin ? n0(w.durationMin) + ' min' : '—'}</dd></div></dl>
      ${whoopLine(w)}` : `
      <p class="workout-name">${esc(w.name)}</p>
      <dl class="stats">
        <div><dt>Duração</dt><dd class="num">${w.durationMin ? n0(w.durationMin) + ' min' : '—'}</dd></div>
        <div><dt>Exercícios</dt><dd class="num">${w.exercises.length}</dd></div>
        <div><dt>Séries</dt><dd class="num">${calc.workoutSets(w)}</dd></div>
        <div><dt>Volume</dt><dd class="num">${n0(calc.workoutVolume(w))} kg</dd></div>
      </dl>
      ${whoopLine(w)}
      ${w.exercises.length ? `<ul class="ex-list">${w.exercises.map(ex =>
        `<li><span>${esc(ex.name)}</span><span class="num muted">${setsText(ex)}</span></li>`).join('')}</ul>` : ''}`;
    return tappable
      ? `<button type="button" class="card workout session-btn" data-act="edit-session" data-id="${esc(w.id)}">${inner}</button>`
      : inner;
  }

  /* ---------- Render principal ---------- */
  async function render(el) {
    view = el;
    const seg = [['sessoes', 'Sessões'], ['planos', 'Planos'], ['exercicios', 'Exercícios'], ['evolucao', 'Evolução']]
      .map(([k, l]) => `<button type="button" data-tab="${k}" aria-pressed="${tab === k}">${l}</button>`).join('');
    const head = `
      <header class="top"><h1>Fitness</h1></header>
      <div class="seg seg4" role="group" aria-label="Secções">${seg}</div>
      ${DB.persistent ? '' : '<p class="demo-note">Pré-visualização: os dados não ficam guardados depois de fechar.</p>'}`;
    const body = tab === 'sessoes' ? await sessionsHTML() : tab === 'planos' ? await plansHTML()
      : tab === 'exercicios' ? libraryHTML() : await evolutionHTML();
    view.innerHTML = head + body;
    view.onclick = onClick;
    if (tab === 'exercicios') await bindLibrary();
    if (tab === 'evolucao') bindEvolution();
  }
  const rerender = () => render(view);

  /* ---------- SESSÕES ---------- */
  async function sessionsHTML() {
    const sessions = (await store.byDate('workouts', date)).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    const today = DB.todayKey();
    const d = ui.longDate(DB.keyToDate(date));
    const title = date === today ? 'Hoje' : date === DB.shiftKey(today, -1) ? 'Ontem' : d.weekday;
    return `
      ${await weekHTML()}
      <div class="daynav">
        <button type="button" class="icon-btn" data-act="prev" aria-label="Dia anterior">‹</button>
        <div class="daynav-label"><b>${esc(title)}</b><span class="muted">${esc(d.day)}</span></div>
        <button type="button" class="icon-btn" data-act="next" aria-label="Dia seguinte" ${date >= today ? 'disabled' : ''}>›</button>
      </div>
      ${date !== today ? '<button type="button" class="link-btn" data-act="today">Voltar a hoje</button>' : ''}
      ${sessions.length ? sessions.map(w => sessionCard(w)).join('')
        : '<section class="card"><p class="muted">Sem treino registado neste dia.</p></section>'}
      <button type="button" class="btn full" data-act="new-session">+ Nova sessão</button>`;
  }

  /* ---------- TREINOS PROGRAMADOS ----------
     Ficam no plano do dia (coleção "agenda", tipo treino), por isso aparecem
     sozinhos nas caixas do ecrã Hoje (Hoje, Amanhã, quarta…), a bordô. */
  const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const next7 = () => Array.from({ length: 7 }, (_, i) => DB.shiftKey(DB.todayKey(), i));
  const dayName = (k, i) => i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : ui.longDate(DB.keyToDate(k)).weekday.replace(/-feira/i, '');

  async function weekHTML() {
    const days = next7();
    const all = (await store.all('agenda')).filter(a => a.kind === 'treino' && days.includes(a.date))
      .sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
    const rows = days.map((d, i) => {
      const list = all.filter(a => a.date === d);
      if (!list.length) return '';
      return `<li class="tw-day"><span class="tw-dname">${esc(dayName(d, i))}</span><div>${list.map(a => `
        <button type="button" class="tw-item ${a.done ? 'done' : ''}" data-act="edit-sched" data-id="${esc(a.id)}">
          <b>${esc(a.title)}</b><span class="muted num">${esc(a.time || 'sem hora')}${a.endTime ? ' – ' + esc(a.endTime) : ''}</span></button>`).join('')}</div></li>`;
    }).join('');
    return `<section class="card tw-card">
      <div class="row-between"><h2>Treinos da semana</h2></div>
      ${rows ? `<ul class="tw-list">${rows}</ul>` : '<p class="muted">Ainda não tens treinos programados para os próximos 7 dias.</p>'}
      <button type="button" class="btn full" data-act="schedule">+ Programar treinos</button>
      <p class="muted tw-note">Aparecem também no ecrã Hoje, na caixa de cada dia.</p>
    </section>`;
  }

  async function openSchedule() {
    const plans = (await store.all('plans')).sort((a, b) => a.name.localeCompare(b.name, 'pt'));
    const days = next7();
    let act = 'pilates', planId = null;
    const picked = new Set();
    const sh = ui.sheet(`
      <h2 class="sheet-title">Programar treinos</h2>
      <form id="ts-form" novalidate>
        <p class="muted">Que treino?</p>
        <div class="chips" id="ts-acts">${ACTIVITIES.map(([k, l]) => `<button type="button" class="chip" data-a="${k}" aria-pressed="${k === act}">${esc(l)}</button>`).join('')}
          ${plans.map(p => `<button type="button" class="chip" data-p="${esc(p.id)}" aria-pressed="false">Plano: ${esc(p.name)}</button>`).join('')}</div>
        <label class="lbl"><span>Nome</span><input class="field" id="ts-name" autocomplete="off" value="${esc(actLabel(act))}"></label>
        <p class="muted">Em que dias?</p>
        <div class="ts-days" id="ts-days">${days.map((d, i) => { const dt = DB.keyToDate(d);
          return `<button type="button" class="ts-day" data-d="${d}" aria-pressed="false"><span>${i === 0 ? 'hoje' : WD[dt.getDay()]}</span><b class="num">${dt.getDate()}</b></button>`; }).join('')}</div>
        <div class="grid2 tight">
          <label class="lbl"><span>Hora</span><input class="field" type="time" id="ts-time"></label>
          <label class="lbl"><span>Até (opcional)</span><input class="field" type="time" id="ts-end"></label>
        </div>
        <label class="lbl"><span>Repetir</span><select class="field" id="ts-rep">
          <option value="1">Só esta semana</option><option value="4">Nas próximas 4 semanas</option>
          <option value="8">Nas próximas 8 semanas</option><option value="12">Nas próximas 12 semanas</option></select></label>
        <p class="error" id="ts-err" hidden></p>
        <div class="sheet-actions">
          <button type="button" class="btn ghost" data-close>Cancelar</button>
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = q => sh.el.querySelector(q);
    $('#ts-acts').addEventListener('click', e => {
      const b = e.target.closest('[data-a],[data-p]'); if (!b) return;
      const old = act === 'musculacao' && planId ? (plans.find(p => p.id === planId) || {}).name : actLabel(act);
      if (b.dataset.p) { planId = b.dataset.p; act = 'musculacao'; } else { planId = null; act = b.dataset.a; }
      sh.el.querySelectorAll('#ts-acts .chip').forEach(x => x.setAttribute('aria-pressed', x === b));
      const nm = $('#ts-name').value.trim();
      if (!nm || nm === old) $('#ts-name').value = planId ? plans.find(p => p.id === planId).name : actLabel(act);
    });
    $('#ts-days').addEventListener('click', e => {
      const b = e.target.closest('[data-d]'); if (!b) return;
      picked.has(b.dataset.d) ? picked.delete(b.dataset.d) : picked.add(b.dataset.d);
      b.setAttribute('aria-pressed', picked.has(b.dataset.d));
    });
    $('#ts-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const err = m => { $('#ts-err').textContent = m; $('#ts-err').hidden = false; };
      if (!picked.size) return err('Escolhe pelo menos um dia.');
      const time = $('#ts-time').value;
      if (!time) return err('Escolhe a hora.');
      const weeks = +$('#ts-rep').value || 1, title = $('#ts-name').value.trim() || actLabel(act);
      for (const d of picked) for (let w = 0; w < weeks; w++)
        await store.save('agenda', { date: DB.shiftKey(d, 7 * w), time, endTime: $('#ts-end').value, title, kind: 'treino',
          activity: act, planId, done: false, photo: null, recipeId: null });
      sh.close(); rerender();
    });
  }

  /* Escolher exercício da biblioteca (ou criar um novo). Usado nas sessões e nos planos. */
  function exercisePicker(sh, lib, onPick, onBack) {
    sh.set(`
      <h2 class="sheet-title">Escolher exercício</h2>
      <input class="field" type="search" id="ex-q" placeholder="Procurar exercício" autocomplete="off" aria-label="Procurar exercício">
      <form id="ex-new" class="inline-new" novalidate>
        <input class="field" id="ex-new-name" placeholder="Novo exercício (nome)" autocomplete="off" aria-label="Nome do novo exercício">
        <button type="submit" class="btn">Criar</button>
      </form>
      <ul class="pick-list" id="ex-list"></ul>
      <button type="button" class="btn ghost full" id="ex-back">Voltar</button>`);
    const q = sh.el.querySelector('#ex-q'), ul = sh.el.querySelector('#ex-list');
    const draw = () => {
      const list = byName(lib).filter(e => norm(e.name).includes(norm(q.value.trim())));
      ul.innerHTML = list.length ? list.map(e => `<li><button type="button" class="pick" data-pick="${esc(e.id)}">
          <span class="pick-name">${esc(e.name)}</span></button></li>`).join('')
        : `<li class="empty">${lib.length ? 'Nenhum exercício encontrado. Podes criá-lo acima.' : 'Ainda não tens exercícios. Escreve o nome acima e carrega em “Criar”.'}</li>`;
    };
    q.addEventListener('input', () => { sh.el.querySelector('#ex-new-name').value = q.value; draw(); });
    ul.addEventListener('click', e => {
      const b = e.target.closest('[data-pick]');
      if (b) onPick(lib.find(x => x.id === b.dataset.pick));
    });
    sh.el.querySelector('#ex-back').addEventListener('click', onBack);
    sh.el.querySelector('#ex-new').addEventListener('submit', async ev => {
      ev.preventDefault();
      const name = sh.el.querySelector('#ex-new-name').value.trim();
      if (!name) return;
      const dup = lib.find(x => norm(x.name) === norm(name));
      const ex = dup || await store.save('exercises', { name });
      if (!dup) lib.push(ex);
      onPick(ex);
    });
    draw();
  }

  const repsText = t => t.repsMin === t.repsMax ? `${t.repsMin}` : `${t.repsMin}–${t.repsMax}`;

  /* Editor de sessão: nome, duração, exercícios e séries.
     Se vier de um plano, os exercícios e as séries já vêm preenchidos. */
  async function openSession(existing, plan, activity) {
    const [lib, all] = await Promise.all([store.all('exercises'), store.all('workouts')]);
    const st = existing ? structuredClone(existing)
      : plan ? { date, planId: plan.id, name: plan.name, durationMin: null, exercises: plan.items.map(it => ({
          exerciseId: it.exerciseId, name: it.name, target: { sets: it.sets, repsMin: it.repsMin, repsMax: it.repsMax },
          sets: Array.from({ length: it.sets }, () => ({ reps: '', kg: '' })) })) }
      : { date, name: activity && activity !== 'musculacao' ? actLabel(activity) : '', durationMin: null, exercises: [], activity: activity || 'musculacao' };
    if (!st.activity) st.activity = 'musculacao';
    const sh = ui.sheet('');

    const exBlock = (ex, i) => {
      const last = historyOf(ex.exerciseId, all).find(h => !existing || h.workout.id !== existing.id);
      return `
      <div class="ex-block">
        <div class="row-between"><b>${esc(ex.name)}</b>
          <button type="button" class="x-btn" data-w="rm-ex" data-i="${i}" aria-label="Remover ${esc(ex.name)}">✕</button></div>
        ${ex.target ? `<p class="target">Objetivo: <span class="num">${ex.target.sets} × ${repsText(ex.target)} reps</span></p>` : ''}
        ${last ? `<p class="muted last-time">Última vez (${esc(ui.shortDate(last.date))}): <span class="num">${setsText(last.ex)}</span></p>` : ''}
        <div class="set-grid set-head"><span>Série</span><span>Reps</span><span>kg</span><span></span></div>
        ${ex.sets.map((s, j) => `
          <div class="set-grid">
            <span class="num set-n">${j + 1}</span>
            <input class="field sm" inputmode="numeric" aria-label="Repetições, série ${j + 1}" data-f="reps" data-i="${i}" data-j="${j}" value="${raw(s.reps)}" ${ex.target ? `placeholder="${repsText(ex.target)}"` : ''}>
            <input class="field sm" inputmode="decimal" aria-label="Peso em kg, série ${j + 1}" data-f="kg" data-i="${i}" data-j="${j}" value="${raw(s.kg)}">
            <button type="button" class="x-btn" data-w="rm-set" data-i="${i}" data-j="${j}" aria-label="Remover série ${j + 1}">✕</button>
          </div>`).join('')}
        <button type="button" class="link-btn" data-w="add-set" data-i="${i}">+ Série</button>
      </div>`;
    };

    const drawEditor = () => sh.set(`
      <h2 class="sheet-title">${existing ? 'Editar sessão' : 'Nova sessão'}</h2>
      <p class="muted">${esc(ui.longDate(DB.keyToDate(st.date)).day)}</p>
      <form id="w-form" novalidate>
        ${st.planId ? '' : `<fieldset class="opts"><legend>Tipo de atividade</legend>
          <div class="chips">${ACTIVITIES.map(([k, l]) =>
            `<button type="button" class="chip day" data-w="act" data-a="${k}" aria-pressed="${st.activity === k}">${l}</button>`).join('')}</div></fieldset>`}
        <div class="grid-2-1">
          <label class="lbl"><span>Nome da sessão</span>
            <input class="field" data-f="name" autocomplete="off" placeholder="ex.: Treino A" value="${esc(st.name)}"></label>
          <label class="lbl"><span>Duração (min)</span>
            <input class="field" data-f="dur" inputmode="numeric" value="${raw(st.durationMin)}"></label>
        </div>
        ${st.activity === 'musculacao' ? `
        ${st.exercises.map(exBlock).join('')}
        <button type="button" class="add-btn" data-w="add-ex">+ Adicionar exercício</button>
        <p class="muted small-note">Peso vazio conta como 0 kg (peso corporal).${st.planId ? ' Exercícios do plano sem séries preenchidas ficam de fora.' : ''}</p>`
        : '<p class="muted small-note">Para esta atividade basta indicar a duração.</p>'}
        <p class="error" id="w-err" hidden></p>
        <div class="sheet-actions">
          ${existing ? '<button type="button" class="btn danger-ghost" data-w="del">Eliminar</button>'
            : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);

    const addEx = ex => { st.exercises.push({ exerciseId: ex.id, name: ex.name, sets: [{ reps: '', kg: '' }] }); drawEditor(); };
    const drawPicker = () => exercisePicker(sh, lib, addEx, drawEditor);

    /* Guardar o que é escrito, sem redesenhar (para não perder o teclado) */
    sh.el.addEventListener('input', e => {
      const f = e.target.dataset.f;
      if (!f) return;
      if (f === 'name') st.name = e.target.value;
      else if (f === 'dur') st.durationMin = e.target.value;
      else st.exercises[e.target.dataset.i].sets[e.target.dataset.j][f] = e.target.value;
    });

    sh.el.addEventListener('click', async e => {
      const b = e.target.closest('[data-w]');
      if (!b) return;
      const i = Number(b.dataset.i), j = Number(b.dataset.j);
      switch (b.dataset.w) {
        case 'add-ex': return drawPicker();
        case 'act': {
          const prev = st.activity;
          st.activity = b.dataset.a;
          if (!st.name.trim() || st.name.trim() === actLabel(prev)) st.name = st.activity === 'musculacao' ? '' : actLabel(st.activity);
          return drawEditor();
        }
        case 'rm-ex': st.exercises.splice(i, 1); return drawEditor();
        case 'add-set': {
          const sets = st.exercises[i].sets, prev = sets[sets.length - 1];
          sets.push(prev ? { reps: prev.reps, kg: prev.kg } : { reps: '', kg: '' });
          return drawEditor();
        }
        case 'rm-set': st.exercises[i].sets.splice(j, 1); return drawEditor();
        case 'del':
          if (await ui.confirm('Eliminar sessão?', `“${existing.name}” será removida deste dia.`)) {
            await store.remove('workouts', existing.id); rerender();
          }
      }
    });

    sh.el.addEventListener('submit', async e => {
      if (e.target.id !== 'w-form') return;
      e.preventDefault();
      const er = sh.el.querySelector('#w-err');
      const fail = m => { er.textContent = m; er.hidden = false; er.scrollIntoView({ block: 'nearest' }); };
      const durRaw = String(st.durationMin ?? '').trim();
      const dur = durRaw === '' ? null : calc.parse(durRaw);
      if (dur !== null && !(dur > 0)) return fail('A duração tem de ser um número de minutos maior que zero.');
      const exercises = [];
      for (const ex of (st.activity === 'musculacao' ? st.exercises : [])) {
        const sets = [];
        for (const s of ex.sets) {
          const repsRaw = String(s.reps ?? '').trim(), kgRaw = String(s.kg ?? '').trim();
          if (repsRaw === '' && kgRaw === '') continue;            // série vazia: ignorada
          const reps = calc.parse(repsRaw), kg = kgRaw === '' ? 0 : calc.parse(kgRaw);
          if (!(reps > 0) || !Number.isInteger(reps)) return fail(`${ex.name}: as repetições têm de ser um número inteiro maior que zero.`);
          if (!(kg >= 0)) return fail(`${ex.name}: o peso tem de ser um número (0 para peso corporal).`);
          sets.push({ reps, kg: Math.round(kg * 100) / 100 });
        }
        if (!sets.length) {
          if (ex.target) continue;   // exercício do plano não feito hoje: fica de fora
          return fail(`${ex.name}: regista pelo menos uma série, ou remove o exercício.`);
        }
        exercises.push({ exerciseId: ex.exerciseId, name: ex.name, sets, ...(ex.target ? { target: ex.target } : {}) });
      }
      if (st.activity !== 'musculacao') {
        if (dur === null) return fail('Indica a duração da atividade em minutos.');
        await store.save('workouts', { ...st, name: st.name.trim() || actLabel(st.activity), durationMin: dur, exercises: [] });
        sh.close(); return rerender();
      }
      if (!exercises.length && dur === null) return fail('Adiciona pelo menos um exercício ou a duração do treino.');
      await store.save('workouts', { ...st, name: st.name.trim() || 'Treino', durationMin: dur, exercises });
      sh.close(); rerender();
    });

    drawEditor();
  }


  /* ---------- PLANOS (treinos-modelo) ---------- */
  async function plansHTML() {
    const plans = (await store.all('plans')).sort((a, b) => a.name.localeCompare(b.name, 'pt'));
    return `
      ${plans.length ? plans.map(p => `
        <section class="card plan">
          <div class="row-between"><h2>${esc(p.name)}</h2>
            <button type="button" class="link-btn" data-act="edit-plan" data-id="${esc(p.id)}">Editar</button></div>
          <ul class="ex-list">${p.items.map(it => `<li><span>${esc(it.name)}</span>
            <span class="num muted">${it.sets} × ${repsText(it)}</span></li>`).join('')}</ul>
          <button type="button" class="btn full" data-act="start-plan" data-id="${esc(p.id)}">Começar sessão de hoje</button>
        </section>`).join('')
        : '<section class="card"><p class="muted">Ainda não tens planos de treino.</p></section>'}
      <button type="button" class="btn ghost full" data-act="new-plan">+ Novo plano</button>`;
  }

  /* Escolher como começar uma sessão: a partir de um plano ou livre */
  async function chooseSession() {
    const plans = (await store.all('plans')).sort((a, b) => a.name.localeCompare(b.name, 'pt'));
    const sh = ui.sheet(`
      <h2 class="sheet-title">Nova sessão</h2>
      ${plans.length ? `<p class="muted">Musculação a partir de um plano (exercícios e séries já preenchidos):</p>
      <ul class="pick-list">${plans.map(p => `<li><button type="button" class="pick" data-plan="${esc(p.id)}">
        <span class="pick-name">${esc(p.name)}</span><span class="muted num">${p.items.length} exercícios</span></button></li>`).join('')}</ul>` : ''}
      <p class="muted">Ou escolhe o tipo de atividade:</p>
      <div class="chips">${ACTIVITIES.map(([k, l]) => `<button type="button" class="chip" data-activity="${k}">${k === 'musculacao' ? 'Musculação livre' : l}</button>`).join('')}</div>`);
    sh.el.addEventListener('click', e => {
      const b = e.target.closest('[data-plan]');
      if (b) return openSession(null, plans.find(p => p.id === b.dataset.plan));
      const a = e.target.closest('[data-activity]');
      if (a) openSession(null, null, a.dataset.activity);
    });
  }

  async function openPlan(existing) {
    const lib = await store.all('exercises');
    const st = existing ? structuredClone(existing) : { name: '', items: [] };
    const sh = ui.sheet('');
    const drawEditor = () => sh.set(`
      <h2 class="sheet-title">${existing ? 'Editar plano' : 'Novo plano'}</h2>
      <form id="p-form" novalidate>
        <label class="lbl"><span>Nome do plano</span>
          <input class="field" data-pf="name" autocomplete="off" placeholder="ex.: Pierna A" value="${esc(st.name)}"></label>
        ${st.items.map((it, i) => `
          <div class="ex-block">
            <div class="row-between"><b>${esc(it.name)}</b>
              <span class="order">
                <button type="button" class="x-btn" data-p="up" data-i="${i}" aria-label="Subir ${esc(it.name)}" ${i === 0 ? 'disabled' : ''}>↑</button>
                <button type="button" class="x-btn" data-p="rm" data-i="${i}" aria-label="Remover ${esc(it.name)}">✕</button>
              </span></div>
            <div class="grid3">
              <label class="lbl"><span>Séries</span><input class="field sm" inputmode="numeric" data-pf="sets" data-i="${i}" value="${raw(it.sets)}"></label>
              <label class="lbl"><span>Reps mín.</span><input class="field sm" inputmode="numeric" data-pf="repsMin" data-i="${i}" value="${raw(it.repsMin)}"></label>
              <label class="lbl"><span>Reps máx.</span><input class="field sm" inputmode="numeric" data-pf="repsMax" data-i="${i}" value="${raw(it.repsMax)}"></label>
            </div>
          </div>`).join('')}
        <button type="button" class="add-btn" data-p="add">+ Adicionar exercício</button>
        <p class="error" id="p-err" hidden></p>
        <div class="sheet-actions">
          ${existing ? '<button type="button" class="btn danger-ghost" data-p="del">Eliminar</button>' : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    sh.el.addEventListener('input', e => {
      const f = e.target.dataset.pf;
      if (!f) return;
      if (f === 'name') st.name = e.target.value; else st.items[e.target.dataset.i][f] = e.target.value;
    });
    sh.el.addEventListener('click', async e => {
      const b = e.target.closest('[data-p]');
      if (!b) return;
      const i = Number(b.dataset.i);
      switch (b.dataset.p) {
        case 'add': return exercisePicker(sh, lib, ex => {
          st.items.push({ exerciseId: ex.id, name: ex.name, sets: 3, repsMin: '', repsMax: '' }); drawEditor(); }, drawEditor);
        case 'rm': st.items.splice(i, 1); return drawEditor();
        case 'up': if (i > 0) [st.items[i - 1], st.items[i]] = [st.items[i], st.items[i - 1]]; return drawEditor();
        case 'del':
          if (await ui.confirm('Eliminar plano?', `“${existing.name}” será eliminado. As sessões já feitas mantêm-se.`)) {
            await store.remove('plans', existing.id); rerender();
          }
      }
    });
    sh.el.addEventListener('submit', async e => {
      if (e.target.id !== 'p-form') return;
      e.preventDefault();
      const fail = m => { const er = sh.el.querySelector('#p-err'); er.textContent = m; er.hidden = false; };
      const name = st.name.trim();
      if (!name) return fail('Indica o nome do plano.');
      if (!st.items.length) return fail('Adiciona pelo menos um exercício.');
      const items = [];
      for (const it of st.items) {
        const sets = calc.parse(it.sets), mn = calc.parse(it.repsMin);
        const mx = String(it.repsMax ?? '').trim() === '' ? mn : calc.parse(it.repsMax);
        if (!(Number.isInteger(sets) && sets > 0)) return fail(`${it.name}: indica o número de séries.`);
        if (!(Number.isInteger(mn) && mn > 0 && Number.isInteger(mx) && mx >= mn)) return fail(`${it.name}: indica as repetições (mínimo e máximo).`);
        items.push({ exerciseId: it.exerciseId, name: it.name, sets, repsMin: mn, repsMax: mx });
      }
      await store.save('plans', { ...st, name, items });
      sh.close(); rerender();
    });
    drawEditor();
  }

  /* ---------- EXERCÍCIOS (biblioteca + histórico) ---------- */
  function libraryHTML() {
    return `
      <div class="lib-tools">
        <input class="field" type="search" id="lib-q" placeholder="Procurar exercício" autocomplete="off" aria-label="Procurar exercício">
        <button type="button" class="btn" data-act="new-exercise">+ Novo</button>
      </div>
      <p class="muted lib-hint">Toca num exercício para ver o histórico, mudar o nome ou eliminar.</p>
      <ul class="lib-list card" id="lib-list"></ul>`;
  }

  async function bindLibrary() {
    const [lib, all] = await Promise.all([store.all('exercises'), store.all('workouts')]);
    const q = view.querySelector('#lib-q'), ul = view.querySelector('#lib-list');
    const draw = () => {
      const list = byName(lib).filter(e => norm(e.name).includes(norm(q.value.trim())));
      ul.innerHTML = list.length ? list.map(e => {
        const h = historyOf(e.id, all);
        const info = h.length ? `${h.length} ${h.length === 1 ? 'sessão' : 'sessões'} · última ${ui.shortDate(h[0].date)} · máx. ${fmtKg(Math.max(...h.map(x => calc.exerciseMaxKg(x.ex))))}` : 'Ainda sem registos';
        return `<li class="lib-item no-star"><button type="button" class="lib-main" data-act="open-exercise" data-id="${esc(e.id)}">
          <b>${esc(e.name)}</b><span class="muted num">${esc(info)}</span></button></li>`;
      }).join('')
        : `<li class="empty">${lib.length ? 'Nenhum exercício encontrado.' : 'Ainda não tens exercícios. Carrega em “+ Novo” ou cria-os ao registar uma sessão.'}</li>`;
    };
    q.addEventListener('input', draw);
    draw();
  }

  async function openExercise(ex) {
    const all = ex ? await store.all('workouts') : [];
    const h = ex ? historyOf(ex.id, all) : [];
    const sh = ui.sheet(`
      <h2 class="sheet-title">${ex ? esc(ex.name) : 'Novo exercício'}</h2>
      <form id="e-form" novalidate>
        <label class="lbl"><span>Nome</span><input class="field" id="e-name" autocomplete="off" value="${ex ? esc(ex.name) : ''}"></label>
        <p class="error" id="e-err" hidden></p>
        <div class="sheet-actions">
          ${ex ? '<button type="button" class="btn danger-ghost" id="e-del">Eliminar</button>' : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>
      ${ex ? `
        <h3 class="sub-title">Evolução da carga máxima</h3>
        ${columns(h.slice(0, 10).reverse().map(x => ({ label: ui.shortDate(x.date).replace(/^\S+\s/, ''), value: calc.exerciseMaxKg(x.ex) })), v => n1(v))}
        <h3 class="sub-title">Histórico</h3>
        ${h.length ? `<ul class="hist-list">${h.map(x => `<li>
            <div class="row-between"><b>${esc(ui.shortDate(x.date))}</b><span class="muted num">volume ${n0(calc.exerciseVolume(x.ex))} kg</span></div>
            <span class="num">${setsText(x.ex)}</span></li>`).join('')}</ul>`
          : '<p class="muted">Ainda não registaste este exercício.</p>'}` : ''}`);
    const $ = s => sh.el.querySelector(s);
    if (!ex) setTimeout(() => $('#e-name').focus(), 250);
    $('#e-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const name = $('#e-name').value.trim();
      if (!name) { $('#e-err').textContent = 'Indica o nome do exercício.'; $('#e-err').hidden = false; return; }
      const lib = await store.all('exercises');
      if (lib.some(x => x.id !== (ex && ex.id) && norm(x.name) === norm(name))) {
        $('#e-err').textContent = 'Já existe um exercício com esse nome.'; $('#e-err').hidden = false; return;
      }
      await store.save('exercises', { ...(ex || {}), name });
      sh.close(); rerender();
    });
    if (ex) $('#e-del').addEventListener('click', async () => {
      if (await ui.confirm('Eliminar exercício?', `“${ex.name}” sai da biblioteca. As sessões já registadas mantêm-se no histórico.`)) {
        await store.remove('exercises', ex.id); rerender();
      }
    });
  }

  /* ---------- EVOLUÇÃO ---------- */
  async function evolutionHTML() {
    const [lib, all] = await Promise.all([store.all('exercises'), store.all('workouts')]);
    // Volume e sessões das últimas 8 semanas
    const thisWeek = calc.weekStart(DB.todayKey());
    const weeks = Array.from({ length: 8 }, (_, i) => DB.shiftKey(thisWeek, -7 * (7 - i)));
    const wk = weeks.map(start => {
      const end = DB.shiftKey(start, 6);
      const ws = all.filter(w => w.date >= start && w.date <= end);
      return { start, sessions: ws.length, volume: ws.reduce((s, w) => s + calc.workoutVolume(w), 0),
        minutes: ws.reduce((s, w) => s + (w.durationMin || 0), 0) };
    });
    const label = k => { const d = DB.keyToDate(k); return `${d.getDate()}/${d.getMonth() + 1}`; };
    const cur = wk[wk.length - 1];

    const used = byName(lib).filter(e => historyOf(e.id, all).length);
    if (!used.find(e => e.id === evoExercise)) evoExercise = used.length ? used[0].id : null;
    const h = evoExercise ? historyOf(evoExercise, all).slice(0, 12).reverse() : [];
    const pts = f => h.map(x => ({ label: label(x.date), value: f(x.ex) }));

    // Atividades dos últimos 30 dias: sessões e minutos por tipo
    const from30 = DB.shiftKey(DB.todayKey(), -29);
    const recent = all.filter(w => w.date >= from30);
    const acts = ACTIVITIES.map(([k, l]) => {
      const ws = recent.filter(w => actOf(w) === k);
      return { label: l, n: ws.length, min: ws.reduce((t, w) => t + (w.durationMin || 0), 0) };
    }).filter(a => a.n);
    const maxMin = Math.max(1, ...acts.map(a => a.min));

    return `
      <section class="card evo">
        <h2>Atividades · últimos 30 dias</h2>
        ${acts.length ? `<ul class="act-rows">${acts.map(a => `<li>
          <span class="act-name">${esc(a.label)}</span>
          <span class="act-bar">${ui.bar(a.min, maxMin)}</span>
          <span class="num muted">${a.n} × · ${n0(a.min)} min</span></li>`).join('')}</ul>`
          : '<p class="muted">Ainda sem sessões nos últimos 30 dias.</p>'}
      </section>
      <section class="card evo">
        <h2>Volume semanal (musculação)</h2>
        <p class="muted">Esta semana: <b class="num">${n0(cur.volume)} kg</b> · ${cur.sessions} ${cur.sessions === 1 ? 'sessão' : 'sessões'} · ${n0(cur.minutes)} min</p>
        ${all.length ? columns(wk.map(w => ({ label: label(w.start), value: w.volume / 1000 })), v => n1(v)) : '<p class="muted">Ainda sem treinos registados.</p>'}
        ${all.length ? '<p class="muted axis-note">Toneladas (t) por semana, começando à segunda-feira.</p>' : ''}
      </section>
      <section class="card evo">
        <h2>Por exercício</h2>
        ${used.length ? `
          <select class="field" id="evo-ex" aria-label="Escolher exercício">${used.map(e =>
            `<option value="${esc(e.id)}" ${e.id === evoExercise ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>
          <h3 class="sub-title">Carga máxima por sessão (kg)</h3>
          ${columns(pts(calc.exerciseMaxKg), v => n1(v))}
          <h3 class="sub-title">Volume por sessão (kg)</h3>
          ${columns(pts(calc.exerciseVolume), v => n0(v))}`
          : '<p class="muted">Regista sessões para veres a evolução de cada exercício.</p>'}
      </section>`;
  }

  function bindEvolution() {
    const sel = view.querySelector('#evo-ex');
    if (sel) sel.addEventListener('change', () => { evoExercise = sel.value; rerender(); });
  }

  /* ---------- Toques ---------- */
  async function onClick(e) {
    const t = e.target.closest('[data-tab],[data-act]');
    if (!t) return;
    if (t.dataset.tab) { tab = t.dataset.tab; return rerender(); }
    switch (t.dataset.act) {
      case 'prev': date = DB.shiftKey(date, -1); return rerender();
      case 'next': if (date < DB.todayKey()) date = DB.shiftKey(date, 1); return rerender();
      case 'today': date = DB.todayKey(); return rerender();
      case 'new-session': return chooseSession();
      case 'schedule': return openSchedule();
      case 'edit-sched': { const a = await store.get('agenda', t.dataset.id); if (a) DB.agenda.edit(a, a.date, rerender); return; }
      case 'start-plan': { const pl = await store.get('plans', t.dataset.id); if (pl) openSession(null, pl); return; }
      case 'new-plan': return openPlan(null);
      case 'edit-plan': { const pl = await store.get('plans', t.dataset.id); if (pl) openPlan(pl); return; }
      case 'edit-session': { const w = await store.get('workouts', t.dataset.id); if (w) openSession(w); return; }
      case 'new-exercise': return openExercise(null);
      case 'open-exercise': { const x = await store.get('exercises', t.dataset.id); if (x) openExercise(x); return; }
    }
  }

  return { render, sessionCard };
})();
