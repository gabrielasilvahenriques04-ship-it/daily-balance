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
    alimentacao: { title: 'Alimentação', stage: 2,
      text: 'Diário alimentar por refeição, biblioteca de alimentos com favoritos, totais e objetivos de macronutrientes.' },
    treino: { title: 'Treino', stage: 3,
      text: 'Registo de sessões, exercícios, séries, repetições e peso, duração, histórico por exercício e evolução de cargas e volume.' },
    habitos: { title: 'Hábitos', stage: 4,
      text: 'Hidratação (objetivo diário, atalhos de 250, 500 e 750 ml, histórico) e leitura (livro, páginas ou minutos, objetivo e consistência).' },
    estatisticas: { title: 'Estatísticas', stage: 5,
      text: 'Evolução semanal e mensal, cumprimento dos objetivos nutricionais, histórico de treinos, água média, consistência da leitura e calendário de hábitos.' },
  };

  /* ---------- ECRÃ HOJE (dashboard) ---------- */
  async function renderToday() {
    const today = DB.todayKey();
    const [settings, entries, workouts, water, reading, books] = await Promise.all([
      store.get('settings', 'goals'), store.byDate('foodEntries', today), store.byDate('workouts', today),
      store.byDate('water', today), store.byDate('reading', today), store.all('books'),
    ]);
    const goals = settings.nutrition;
    const kcalGoal = calc.goalKcal(goals);
    const t = calc.total(entries);
    const share = calc.energyShare(t);
    const waterMl = water.reduce((s, w) => s + w.ml, 0);
    const read = reading.reduce((a, r) => ({ pages: a.pages + (r.pages || 0), minutes: a.minutes + (r.minutes || 0) }), { pages: 0, minutes: 0 });
    /* Livro atual: o da última leitura de hoje ou, se não houver, o último livro registado */
    const lastBook = [...books].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0] || null;
    const book = reading.length ? books.find(b => b.id === reading[reading.length - 1].bookId) : lastBook;
    const readGoal = book && book.goal ? book.goal : null;
    const readDone = readGoal ? (readGoal.unit === 'minutos' ? read.minutes : read.pages) : 0;
    const w = workouts[0];
    const d = ui.longDate();

    /* Hábitos: um dia sem treino não conta como falha — o treino só entra
       na contagem quando há um treino registado nesse dia. */
    const habits = [
      { label: 'Proteína', done: t.protein >= goals.protein, counts: true },
      { label: 'Água', done: waterMl >= settings.waterMl, counts: true },
      { label: w ? 'Treino' : 'Treino · descanso', done: !!w, counts: !!w },
      { label: 'Leitura', done: !!readGoal && readDone >= readGoal.amount, counts: true },
    ];
    const counted = habits.filter(h => h.counts);
    const doneCount = counted.filter(h => h.done).length;

    const macro = (label, key, color) => `
      <div class="macro">
        <div class="macro-head">
          <span><i class="dot" style="background:${color}"></i>${label}</span>
          <span class="num"><b>${n0(t[key])}</b> / ${n0(goals[key])} g</span>
        </div>
        ${bar(t[key], goals[key], color)}
        <div class="macro-foot">${n0(share[key])}% da energia</div>
      </div>`;

    const proteinLeft = goals.protein - t.protein;

    view.innerHTML = `
      <header class="top">
        <p class="weekday">${esc(d.weekday)}</p>
        <h1>${esc(d.day)}</h1>
      </header>
      <p class="demo-note">Protótipo · dados de exemplo</p>

      <section class="card energy" aria-label="Calorias e macronutrientes">
        <div class="energy-ring">
          ${ring(t.kcalLabel, kcalGoal, { size: 148, stroke: 12 })}
          <div class="ring-label">
            <span class="big num">${n0(t.kcalLabel)}</span>
            <span class="small">de ${n0(kcalGoal)} kcal</span>
          </div>
        </div>
        <div class="energy-side">
          <h2>Energia</h2>
          <p class="muted">Segundo os rótulos${t.labelMissing ? ` (${t.labelMissing} alimento${t.labelMissing > 1 ? 's' : ''} sem rótulo)` : ''}</p>
          <p class="label-kcal"><span class="num">${n0(t.kcalMacros)} kcal</span> calculadas pelos macros</p>
          <p class="muted">Faltam <b class="num">${n0(Math.max(0, kcalGoal - t.kcalLabel))} kcal</b></p>
        </div>
        <div class="macros">
          ${macro('Proteína', 'protein', 'var(--brown)')}
          ${macro('Hidratos', 'carbs', 'var(--terra)')}
          ${macro('Gordura', 'fat', 'var(--ink)')}
        </div>
      </section>

      <section class="card protein" aria-label="Progresso da proteína">
        <div class="row-between">
          <h2>Proteína</h2>
          <span class="pill num">${n0(ui.pct(t.protein, goals.protein) * 100)}%</span>
        </div>
        <p class="protein-figure"><span class="num">${n1(t.protein)}</span><small> / ${n0(goals.protein)} g</small></p>
        ${bar(t.protein, goals.protein)}
        <p class="muted">${proteinLeft > 0 ? `Faltam <b class="num">${n0(proteinLeft)} g</b> para o objetivo` : 'Objetivo atingido'}</p>
      </section>

      <div class="grid2">
        <section class="card mini" aria-label="Água">
          <h2>Água</h2>
          <div class="mini-ring">
            ${ring(waterMl, settings.waterMl, { size: 96, stroke: 9, color: 'var(--terra)' })}
            <span class="ring-center num">${n0(ui.pct(waterMl, settings.waterMl) * 100)}%</span>
          </div>
          <p class="num mini-value"><b>${n1(waterMl / 1000)}</b> / ${n1(settings.waterMl / 1000)} L</p>
        </section>

        <section class="card mini" aria-label="Leitura">
          <h2>Leitura</h2>
          <div class="mini-ring">
            ${ring(readDone, readGoal ? readGoal.amount : 0, { size: 96, stroke: 9, color: 'var(--brown)' })}
            <span class="ring-center num">${readGoal ? n0(ui.pct(readDone, readGoal.amount) * 100) + '%' : '–'}</span>
          </div>
          ${readGoal ? `<p class="num mini-value"><b>${n0(readDone)}</b> / ${n0(readGoal.amount)} ${esc(readGoal.unit)}</p>` : ''}
          ${book ? `<p class="book">${esc(book.title)}<br><span class="muted">${reading.length ? `${n0(read.pages)} pág. · ${n0(read.minutes)} min` : 'Sem leitura hoje'}</span></p>` : '<p class="muted">Sem livro registado</p>'}
        </section>
      </div>

      <section class="card workout" aria-label="Treino do dia">
        <h2>Treino do dia</h2>
        ${w ? `
          <p class="workout-name">${esc(w.name)}</p>
          <dl class="stats">
            <div><dt>Duração</dt><dd class="num">${n0(w.durationMin)} min</dd></div>
            <div><dt>Exercícios</dt><dd class="num">${w.exercises.length}</dd></div>
            <div><dt>Séries</dt><dd class="num">${calc.workoutSets(w)}</dd></div>
            <div><dt>Volume</dt><dd class="num">${n0(calc.workoutVolume(w))} kg</dd></div>
          </dl>
          <ul class="ex-list">${w.exercises.map(ex => `<li><span>${esc(ex.name)}</span><span class="num muted">${ex.sets.length} séries · máx. ${n1(Math.max(...ex.sets.map(s => s.kg)))} kg</span></li>`).join('')}</ul>
        ` : '<p class="muted">Ainda sem treino registado hoje.</p>'}
      </section>

      <section class="card habits" aria-label="Indicador geral dos hábitos">
        <div class="habits-ring">
          ${ring(doneCount, counted.length, { size: 84, stroke: 8, color: 'var(--terra)', track: 'rgba(248,244,235,.15)' })}
          <span class="ring-center num">${doneCount}/${counted.length}</span>
        </div>
        <div>
          <h2>Hábitos de hoje</h2>
          <ul class="habit-list">${habits.map(h => `<li class="${h.done ? 'done' : ''}${h.counts ? '' : ' rest'}"><i></i>${h.label}</li>`).join('')}</ul>
        </div>
      </section>
    `;
  }

  /* ---------- ECRÃS AINDA POR DESENVOLVER ---------- */
  function renderPlaceholder(tab) {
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
    const key = (location.hash || '#hoje').slice(1);
    const tab = TABS[key] || TABS.hoje;
    document.querySelectorAll('.tabbar a').forEach(a =>
      a.setAttribute('aria-current', a.getAttribute('href') === '#' + (TABS[key] ? key : 'hoje') ? 'page' : 'false'));
    (tab.render ? tab.render() : Promise.resolve(renderPlaceholder(tab))).then(() => window.scrollTo(0, 0));
  }

  window.addEventListener('hashchange', route);
  DB.seedDemo().then(route);

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {}
  }
})();
