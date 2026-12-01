/* =========================================================
   APP: navegação entre separadores e ecrãs.
   Nesta etapa só o ecrã "Hoje" está construído.
   ========================================================= */
(function () {
  const { store, calc, ui } = DB;
  const { n0, n1, esc, ring, bar } = ui;
  const view = document.getElementById('view');

  const TABS = {
    hoje: { title: 'Hoje', render: renderToday },
    tarefas: { title: 'Tarefas', render: () => DB.todos.render(view) },
    alimentacao: { title: 'Alimentação', render: () => DB.food.render(view) },
    treino: { title: 'Treino', render: () => DB.training.render(view) },
    habitos: { title: 'Hábitos', render: () => DB.habits.render(view) },
    estatisticas: { title: 'Estatísticas', render: () => DB.stats.render(view) },
    work: { title: 'Work', render: () => DB.work.render(view) },
  };

  /* ---------- ECRÃ HOJE (dashboard) ---------- */
  async function renderToday() {
    const today = DB.todayKey();
    /* Estado do dia: proteína, água, treino, leitura e hábitos personalizados */
    const st = await DB.habits.dayStatus(today);
    const challenges = await DB.challenges.activeSummary();
    const work = await DB.work.todaySummary();
    const { t, settings, waterMl } = st;
    const workouts = [...st.workouts].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    const goals = settings.nutrition;
    const d = ui.longDate();
    const proteinLeft = goals.protein - t.protein;

    // Leitura: o livro lido mais recentemente hoje
    const rb = st.reading.byBook.sort((a, b) =>
      (a.entries[a.entries.length - 1].createdAt < b.entries[b.entries.length - 1].createdAt ? 1 : -1))[0];

    view.onclick = null;
    view.innerHTML = `
      <header class="top">
        <p class="weekday">${esc(d.weekday)}</p>
        <h1>${esc(d.day)}</h1>
      </header>
      ${DB.persistent ? '' : '<p class="demo-note">Pré-visualização: os dados não ficam guardados depois de fechar.</p>'}

      ${DB.food.energyCard(t, goals, { link: true })}

      <section class="card protein" aria-label="Progresso da proteína">
        <div class="row-between">
          <h2>Proteína</h2>
          <span class="pill num">${n0(ui.pct(t.protein, goals.protein) * 100)}%</span>
        </div>
        <p class="protein-figure"><span class="num">${n1(t.protein)}</span><small> / ${n0(goals.protein)} g</small></p>
        ${bar(t.protein, goals.protein)}
        <p class="muted">${proteinLeft > 0 ? `Faltam <b class="num">${n0(proteinLeft)} g</b> para o objetivo` : 'Objetivo atingido'}</p>
      </section>

      ${await DB.todos.todayCardHTML()}

      ${st.whoop ? `<a class="card tap whoop-mini" href="#habitos" data-open="passos" aria-label="Sono e atividade (WHOOP)">
        ${st.whoop.recovery != null ? `<div class="row-between"><h2>Recuperação</h2><span class="num muted">${DB.whoop.recHTML(st.whoop.recovery)}</span></div>` : ''}
        <div class="row-between"><h2>Sono</h2><span class="num muted"><b>${DB.whoop.hm(st.whoop.sleepMin || 0)}</b> / ${n1(settings.sleepGoalH || 7)} h</span></div>
        ${bar((st.whoop.sleepMin || 0) / 60, settings.sleepGoalH || 7, (st.whoop.sleepMin || 0) / 60 >= (settings.sleepGoalH || 7) ? 'var(--brown)' : 'var(--blue)')}
        <div class="row-between"><h2>Atividade</h2><span class="num muted"><b>${st.whoop.strain == null ? '—' : n1(st.whoop.strain)}</b> / ${n1(settings.strainGoal || 10)} strain</span></div>
        ${bar(st.whoop.strain || 0, settings.strainGoal || 10, (st.whoop.strain || 0) >= (settings.strainGoal || 10) ? 'var(--brown)' : 'var(--terra)')}
      </a>` : ''}

      <a class="card tap steps-mini" href="#habitos" data-open="passos" aria-label="Passos">
        <div class="row-between"><h2>Passos</h2>
          <span class="num muted"><b class="steps-n">${n0(st.steps)}</b> / ${n0(settings.stepsGoal || 10000)}</span></div>
        ${bar(st.steps, settings.stepsGoal || 10000, st.steps >= (settings.stepsGoal || 10000) ? 'var(--brown)' : 'var(--blue)')}
      </a>

      <div class="grid2">
        <a class="card mini tap" href="#habitos" data-open="agua" aria-label="Água">
          <h2>Água</h2>
          <div class="mini-ring">
            ${ring(waterMl, settings.waterMl, { size: 96, stroke: 9, color: 'var(--blue)' })}
            <span class="ring-center num">${n0(ui.pct(waterMl, settings.waterMl) * 100)}%</span>
          </div>
          <p class="num mini-value"><b>${n1(waterMl / 1000)}</b> / ${n1(settings.waterMl / 1000)} L</p>
        </a>
        <a class="card mini tap" href="#habitos" data-open="leitura" aria-label="Leitura">
          <h2>Leitura</h2>
          <div class="mini-ring">
            ${ring(rb ? rb.amount : 0, rb ? rb.book.goal.amount : 1, { size: 96, stroke: 9, color: 'var(--brown)' })}
            <span class="ring-center num">${rb ? n0(ui.pct(rb.amount, rb.book.goal.amount) * 100) + '%' : '–'}</span>
          </div>
          ${rb ? `<p class="num mini-value"><b>${n0(rb.amount)}</b> / ${n0(rb.book.goal.amount)} ${esc(rb.book.goal.unit)}</p>
            <p class="book">${esc(rb.book.title)}</p>`
            : `<p class="muted">${st.books.length ? 'Sem leitura hoje' : 'Sem livro registado'}</p>`}
        </a>
      </div>
      <section class="card workout" aria-label="Treino do dia">
        <h2>Treino do dia</h2>
        ${workouts.length ? workouts.map(w => DB.training.sessionCard(w, { tappable: false })).join('<hr class="sep">')
          : '<p class="muted">Ainda sem treino registado hoje.</p>'}
        <a class="card-link" href="#treino">${workouts.length ? 'Abrir treino' : 'Registar treino'}</a>
      </section>

      ${work ? `<a class="card tap work-mini" href="#work" aria-label="Consultas de hoje">
        <div class="row-between"><h2>Consultas</h2><span class="num muted"><b>${work.t.done}</b> / ${work.t.n} · ${DB.work.eur(work.t.earned)}</span></div>
        <ul class="ex-list">${work.list.map(a => `<li class="${a.done ? 'w-done' : ''}"><span>${esc(a.time || '')} ${esc(a.client)}</span>
          <span class="num muted">${a.done ? (a.noteSent ? 'nota enviada' : 'nota a enviar') : ''}</span></li>`).join('')}</ul>
      </a>` : ''}

      ${challenges.length ? `<a class="card tap ch-mini" href="#habitos" data-open="desafios" aria-label="Desafios">
        <h2>Desafios</h2>
        <ul class="ex-list">${challenges.map(r => `<li><span>${esc(r.ch.name)}</span>
          <span class="num muted">${r.dayToday ? `dia ${r.dayToday} de 30` : 'começa amanhã'}</span></li>`).join('')}</ul>
      </a>` : ''}

      <section class="card habits" aria-label="Indicador geral dos hábitos">
        <div class="habits-ring">
          ${ring(st.done, st.total, { size: 84, stroke: 8, color: 'var(--terra)', track: 'rgba(255,248,213,.15)' })}
          <span class="ring-center num">${st.done}/${st.total}</span>
        </div>
        <div>
          <h2>Hábitos de hoje</h2>
          <ul class="habit-list">${st.items.map(h => `<li class="${h.done ? 'done' : ''}${h.counts ? '' : ' rest'}"><i></i>${h.label}</li>`).join('')}</ul>
        </div>
      </section>
    `;
    DB.todos.bindToday(view, renderToday);
  }

  /* ---------- ECRÃS AINDA POR DESENVOLVER ---------- */
  function renderPlaceholder(tab) {
    view.onclick = null;
    view.innerHTML = `
      <header class="top"><p class="weekday">Daily Balance</p><h1>${esc(tab.title)}</h1></header>
      <section class="card placeholder">
        <p class="pill">Etapa ${tab.stage}</p>
        <h2>Em desenvolvimento</h2>
        <p class="muted">${esc(tab.text)}</p>
      </section>`;
  }

  /* ---------- NAVEGAÇÃO ---------- */
  function route() {
    // ao mudar de ecrã, fecha qualquer painel que tenha ficado aberto
    document.querySelectorAll('.sheet-wrap').forEach(w => w.remove());
    document.body.classList.remove('locked');
    const key = (location.hash || '#hoje').slice(1);
    const tab = TABS[key] || TABS.hoje;
    document.querySelectorAll('.tabbar a').forEach(a =>
      a.setAttribute('aria-current', a.getAttribute('href') === '#' + (TABS[key] ? key : 'hoje') ? 'page' : 'false'));
    (tab.render ? tab.render() : Promise.resolve(renderPlaceholder(tab))).then(() => window.scrollTo(0, 0));
  }

  document.addEventListener('click', e => {
    const a = e.target.closest('[data-open]');
    if (a) DB.habits.open(a.dataset.open);
  }, true);
  window.addEventListener('hashchange', route);
  DB.init()
    .then(() => DB.whoop.handleReturn())
    .then(route)
    .then(() => DB.whoop.autoSync())
    .then(changed => { if (changed && ['', '#hoje', '#habitos', '#treino'].includes(location.hash)) route(); });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    try { navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {}); } catch (e) {}
  }
})();
