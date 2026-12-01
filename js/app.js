/* =========================================================
   APP: navegação entre separadores e ecrãs.
   Nesta etapa só o ecrã "Hoje" está construído.
   ========================================================= */
(function () {
  const { store, calc, ui } = DB;
  const { n0, n1, esc, ring, bar } = ui;
  const view = document.getElementById('view');

  /* Cor do fundo (Creme ou Branco): escolha guardada só neste telemóvel */
  const theme = () => { try { return localStorage.getItem('db-fundo') || 'branco'; } catch (e) { return 'branco'; } };
  function setTheme(t) {
    try { localStorage.setItem('db-fundo', t); } catch (e) {}
    document.documentElement.classList.toggle('bg-branco', t === 'branco');
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', t === 'branco' ? '#FFFFFF' : '#FFF8D5');
  }
  setTheme(theme());

  const TABS = {
    hoje: { title: 'Hoje', render: renderToday },
    tarefas: { title: 'Tarefas', render: () => DB.todos.render(view) },
    diario: { title: 'Diário', render: () => DB.journal.render(view) },
    livros: { title: 'Livros', render: () => DB.books.render(view) },
    alimentacao: { title: 'Alimentação', render: () => DB.food.render(view) },
    treino: { title: 'Treino', render: () => DB.training.render(view) },
    habitos: { title: 'Hábitos', render: () => DB.habits.render(view) },
    estatisticas: { title: 'Estatísticas', render: () => DB.stats.render(view) },
    work: { title: 'Work', render: () => DB.work.render(view) },
  };

  /* ---------- ECRÃ HOJE (painel de cartões) ----------
     Inspirado em planners: saudação e relógio, progresso do dia,
     plano de hoje, pequenos cartões (água, passos, proteína, leitura,
     sono, treino), registo de hábitos da semana e alimentação. */
  const ICON = {
    drop: '<path d="M12 3.5c3 3.6 6 7 6 10.3a6 6 0 0 1-12 0c0-3.3 3-6.7 6-10.3Z"/>',
    steps: '<path d="M8 3.5c1.7 0 2.6 1.9 2.6 4.3S9.7 12 8 12s-2.6-1.8-2.6-4.2S6.3 3.5 8 3.5ZM5.8 14.5h4.4l-.4 2.6a2 2 0 0 1-3.6 0ZM16 7.5c1.7 0 2.6 1.9 2.6 4.3S17.7 16 16 16s-2.6-1.8-2.6-4.2.9-4.3 2.6-4.3ZM13.8 18.5h4.4"/>',
    leaf: '<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14Z"/><path d="M5 19 13 11"/>',
    book: '<path d="M4 5.5c3-1 5.5-.6 8 1.2 2.5-1.8 5-2.2 8-1.2v13c-3-1-5.5-.6-8 1.2-2.5-1.8-5-2.2-8-1.2Z"/><path d="M12 6.7v13"/>',
    moon: '<path d="M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5Z"/>',
    gym: '<path d="M7 12h10"/><rect x="3.5" y="8" width="3.5" height="8" rx="1.2"/><rect x="17" y="8" width="3.5" height="8" rx="1.2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    flower: '<circle cx="12" cy="9" r="2"/><path d="M12 7a2.5 2.5 0 1 1 2-4 2.5 2.5 0 1 1 1.5 4.5A2.5 2.5 0 1 1 13 11M12 11v9M12 16c-2-2.5-4.5-2.5-6-2 .5 2 2.8 3.2 6 2Z"/>',
  };
  const ico = (k, cls = '') => `<span class="dash-ico ${cls}" aria-hidden="true"><svg viewBox="0 0 24 24">${ICON[k]}</svg></span>`;

  /* Frase do dia: muda uma vez por dia */
  const PHRASES = [
    'Progresso, não perfeição.',
    'Um passo pequeno também é um passo.',
    'Descansar faz parte do caminho.',
    'Sê para ti a amiga que és para os outros.',
    'Os pensamentos são hipóteses, não factos.',
    'Hoje chega fazer o suficiente.',
    'Sentir muito também é uma força.',
    'Uma coisa de cada vez.',
    'Repara no que correu bem hoje.',
    'Pausas também são produtivas.',
  ];
  const phraseOfDay = () => {
    const d = new Date(), start = new Date(d.getFullYear(), 0, 0);
    return PHRASES[Math.floor((d - start) / 864e5) % PHRASES.length];
  };
  const hhmm = () => new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  const greeting = () => { const h = new Date().getHours(); return h < 6 ? 'Boa noite' : h < 13 ? 'Bom dia' : h < 20 ? 'Boa tarde' : 'Boa noite'; };
  setInterval(() => { const c = document.querySelector('.dash-clock'); if (c) c.textContent = hhmm(); }, 15000);

  /* Pequeno cartão com anel: ícone, título, valor e objetivo */
  function tile({ icon, tone, title, value, max, center, line, href, open, extra = '' }) {
    const tag = href ? 'a' : 'section';
    return `<${tag} class="card dash-tile tone-${tone}${href ? ' tap' : ''}" ${href ? `href="${href}"` : ''} ${open ? `data-open="${open}"` : ''} aria-label="${esc(title)}">
      <div class="dash-tile-head">${ico(icon, 'tone-' + tone)}<h2>${esc(title)}</h2></div>
      <div class="dash-tile-ring">
        ${ring(value, max, { size: 78, stroke: 8, color: 'var(--tone)', track: 'var(--tone-track)' })}
        <span class="ring-center num">${center}</span>
      </div>
      <p class="num dash-tile-line">${line}</p>${extra}
    </${tag}>`;
  }

  async function renderToday() {
    const today = DB.todayKey();
    /* Estado do dia: proteína, água, treino, leitura e hábitos personalizados */
    const st = await DB.habits.dayStatus(today);
    const challenges = await DB.challenges.activeSummary();
    const work = await DB.work.todaySummary();
    const todos = await DB.store.all('todos');
    const { t, settings, waterMl } = st;
    const workouts = [...st.workouts].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    const goals = settings.nutrition;
    const d = ui.longDate();

    // Semana dos hábitos: os últimos 7 dias (hoje incluído)
    const days = Array.from({ length: 7 }, (_, i) => DB.shiftKey(today, i - 6));
    const week = await Promise.all(days.slice(0, 6).map(k => DB.habits.dayStatus(k)));
    week.push(st);
    const weekDone = week.reduce((s, x) => s + x.done, 0), weekTotal = week.reduce((s, x) => s + x.total, 0);
    const wdLetter = k => DB.keyToDate(k).toLocaleDateString('pt-PT', { weekday: 'short' }).slice(0, 3).replace('.', '');

    const tasksDone = todos.filter(x => x.doneDate === today).length;
    const tasksDue = todos.filter(x => !x.doneAt && x.due && x.due <= today).length;
    const pctDay = st.total ? Math.round(st.done / st.total * 100) : 0;
    const cups = Math.min(12, Math.max(4, Math.round(settings.waterMl / 250)));
    const cupMl = settings.waterMl / cups, cupsFull = Math.min(cups, Math.floor(waterMl / cupMl + 0.001));
    const stepsGoal = settings.stepsGoal || 10000;
    const wh = st.whoop;
    const sleepGoal = settings.sleepGoalH || 7;

    view.onclick = null;
    view.innerHTML = `
      <header class="dash-hero">
        <div>
          <p class="weekday">${esc(d.weekday)}, ${esc(d.day)}</p>
          <h1 class="dash-title">${greeting()} <span aria-hidden="true">✿</span></h1>
          <p class="dash-quote">${esc(phraseOfDay())}</p>
        </div>
        <time class="dash-clock num" aria-label="Hora">${hhmm()}</time>
      </header>
      ${DB.persistent ? '' : '<p class="demo-note">Pré-visualização: os dados não ficam guardados depois de fechar.</p>'}

      <section class="card dash-progress" aria-label="Progresso de hoje">
        <div class="dash-progress-ring">
          ${ring(st.done, st.total, { size: 112, stroke: 11, color: 'var(--brown)', track: 'var(--pink-soft)' })}
          <span class="ring-center"><b class="num">${pctDay}%</b><small>do dia</small></span>
        </div>
        <div class="dash-progress-side">
          <h2>Progresso de hoje</h2>
          <ul class="dash-legend">
            <li><i style="background:var(--brown)"></i>Hábitos<b class="num">${st.done}/${st.total}</b></li>
            <li><i style="background:var(--terra)"></i>Tarefas feitas<b class="num">${tasksDone}</b></li>
            <li><i style="background:var(--blue)"></i>Por fazer<b class="num">${tasksDue}</b></li>
            ${work ? `<li><i style="background:var(--c-green)"></i>Consultas<b class="num">${work.t.done}/${work.t.n}</b></li>` : ''}
          </ul>
          <p class="muted dash-cheer">${pctDay >= 100 ? 'Dia completo. Muito bem!' : pctDay >= 50 ? 'Vais a meio caminho, continua.' : 'Um passo de cada vez.'}</p>
        </div>
      </section>

      ${await DB.agenda.cardsHTML()}

      ${await DB.todos.todayCardHTML()}

      ${await DB.journal.todayCardHTML()}

      ${await DB.books.todayCardHTML()}

      <div class="dash-grid">
        <a class="card dash-tile dash-water tone-blue tap" href="#habitos" data-open="agua" aria-label="Água">
          <div class="dash-tile-head">${ico('drop', 'tone-blue')}<h2>Água</h2></div>
          <p class="num dash-big"><b>${n1(waterMl / 1000)}</b><small> / ${n1(settings.waterMl / 1000)} L</small></p>
          <div class="cups" aria-hidden="true">${Array.from({ length: cups }, (_, i) => `<i class="${i < cupsFull ? 'on' : ''}"></i>`).join('')}</div>
          <p class="muted dash-tile-line">${waterMl >= settings.waterMl ? 'Objetivo atingido' : `${cupsFull} de ${cups} copos`}</p>
        </a>
        ${tile({ icon: 'steps', tone: 'pink', title: 'Passos', value: st.steps, max: stepsGoal, href: '#habitos', open: 'passos',
          center: n0(ui.pct(st.steps, stepsGoal) * 100) + '%', line: `<b>${n0(st.steps)}</b> / ${n0(stepsGoal)}` })}
        ${tile({ icon: 'leaf', tone: 'beet', title: 'Proteína', value: t.protein, max: goals.protein, href: '#alimentacao',
          center: n0(ui.pct(t.protein, goals.protein) * 100) + '%', line: `<b>${n0(t.protein)}</b> / ${n0(goals.protein)} g` })}
        ${wh ? tile({ icon: 'moon', tone: 'blue', title: 'Sono', value: (wh.sleepMin || 0) / 60, max: sleepGoal, href: '#habitos', open: 'passos',
          center: n0(ui.pct((wh.sleepMin || 0) / 60, sleepGoal) * 100) + '%',
          line: `<b>${DB.whoop.hm(wh.sleepMin || 0)}</b> / ${n1(sleepGoal)} h`,
          extra: `<p class="muted dash-sub">${wh.recovery != null ? `recuperação ${n0(wh.recovery)}% · ` : ''}strain ${wh.strain == null ? '—' : n1(wh.strain)}</p>` }) : ''}
        <a class="card dash-tile tone-beet tap" href="#treino" aria-label="Treino do dia">
          <div class="dash-tile-head">${ico('gym', 'tone-beet')}<h2>Treino</h2></div>
          ${workouts.length ? `<p class="dash-workout">${workouts.map(w => esc(w.name || 'Treino')).join(' + ')}</p>
            <p class="num dash-tile-line"><b>${n0(workouts.reduce((s, w) => s + (w.durationMin || 0), 0))}</b> min</p>`
            : `<p class="muted dash-tile-line">Ainda sem treino hoje</p><span class="card-link">Registar</span>`}
        </a>
      </div>

      <a class="card tap dash-week" href="#habitos" aria-label="Hábitos da semana">
        <div class="row-between"><h2>Hábitos da semana</h2><span class="pill num">${weekTotal ? Math.round(weekDone / weekTotal * 100) : 0}%</span></div>
        <div class="hgrid" style="--n:${days.length}">
          <span></span>${days.map(k => `<span class="hgrid-day${k === today ? ' today' : ''}">${esc(wdLetter(k))}</span>`).join('')}
          ${st.items.map(it => `<span class="hgrid-name">${esc(it.label.replace(' · descanso', '').replace(' · sem livro', ''))}</span>${week.map(w => {
            const x = w.items.find(i => i.key === it.key);
            return `<i class="hgrid-dot ${!x || !x.counts ? 'off' : x.done ? 'on' : ''}"></i>`;
          }).join('')}`).join('')}
        </div>
        <p class="muted dash-sub">Cheio: cumprido · vazio: por cumprir · tracinho: não conta nesse dia</p>
      </a>

      ${challenges.length ? `<a class="card tap ch-mini dash-ch" href="#habitos" data-open="desafios" aria-label="Desafios">
        <div class="dash-tile-head">${ico('flower', 'tone-pink')}<h2>Desafios</h2></div>
        <ul class="ex-list">${challenges.map(r => `<li><span>${esc(r.ch.name)}</span>
          <span class="num muted">${r.dayToday ? `dia ${r.dayToday} de 30` : 'começa amanhã'}</span></li>`).join('')}</ul>
      </a>` : ''}

      <div class="bg-switch" role="group" aria-label="Cor do fundo">
        <span class="muted">Fundo</span>
        <button type="button" data-bg="creme" aria-pressed="${theme() === 'creme'}">Creme</button>
        <button type="button" data-bg="branco" aria-pressed="${theme() !== 'creme'}">Branco</button>
      </div>
    `;
    view.querySelector('.bg-switch').addEventListener('click', e => {
      const b = e.target.closest('[data-bg]'); if (!b) return;
      setTheme(b.dataset.bg);
      view.querySelectorAll('.bg-switch [data-bg]').forEach(x => x.setAttribute('aria-pressed', x === b));
    });
    DB.todos.bindToday(view, renderToday);
    DB.agenda.bind(view, renderToday);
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
