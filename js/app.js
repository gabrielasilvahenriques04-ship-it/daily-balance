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
    alimentacao: { title: 'Alimentação', render: () => DB.food.render(view) },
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
    const [settings, entries] = await Promise.all([store.get('settings', 'goals'), store.byDate('foodEntries', today)]);
    const goals = settings.nutrition;
    const t = calc.total(entries);
    const d = ui.longDate();
    const proteinLeft = goals.protein - t.protein;

    /* Hábitos: por agora só a proteína tem registo real.
       Água, treino e leitura entram nas etapas seguintes. */
    const habits = [
      { label: 'Proteína', done: t.protein >= goals.protein, counts: true },
      { label: 'Água · em breve', counts: false },
      { label: 'Treino · em breve', counts: false },
      { label: 'Leitura · em breve', counts: false },
    ];
    const counted = habits.filter(h => h.counts);
    const doneCount = counted.filter(h => h.done).length;

    const soon = (title, stage, text) => `
      <section class="card mini soon" aria-label="${title}">
        <h2>${title}</h2>
        <p class="muted">${text}</p>
        <span class="pill">Etapa ${stage}</span>
      </section>`;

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

      <div class="grid2">
        ${soon('Água', 4, 'Objetivo diário e registo de água.')}
        ${soon('Leitura', 4, 'Livro, páginas ou minutos.')}
      </div>
      ${soon('Treino do dia', 3, 'Sessões, exercícios, séries, repetições e peso.')}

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
    const key = (location.hash || '#hoje').slice(1);
    const tab = TABS[key] || TABS.hoje;
    document.querySelectorAll('.tabbar a').forEach(a =>
      a.setAttribute('aria-current', a.getAttribute('href') === '#' + (TABS[key] ? key : 'hoje') ? 'page' : 'false'));
    (tab.render ? tab.render() : Promise.resolve(renderPlaceholder(tab))).then(() => window.scrollTo(0, 0));
  }

  window.addEventListener('hashchange', route);
  DB.init().then(route);

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {}
  }
})();
