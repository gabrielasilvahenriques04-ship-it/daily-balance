/* =========================================================
   ESTATÍSTICAS + CÓPIA DE SEGURANÇA
   Período: últimos 7 dias (semana) ou últimos 30 dias (mês),
   sempre comparados com o período anterior de igual duração.
   Médias de alimentação e água: só dias com registo.
   ========================================================= */
window.DB = window.DB || {};

DB.stats = (function () {
  const { store, calc, ui } = DB;
  const { n0, n1, esc } = ui;

  let period = 7;                                   // 7 ou 30
  let calMonth = DB.todayKey().slice(0, 7);
  let view = null;

  const days = (end, n) => Array.from({ length: n }, (_, i) => DB.shiftKey(end, i - n + 1));
  const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const groupBy = list => list.reduce((m, r) => ((m[r.date] = m[r.date] || []).push(r), m), {});

  /* Resumo de um conjunto de dias */
  async function summarize(keys, D) {
    const rows = keys.map(k => {
      const food = D.food[k] || [], t = calc.total(food);
      const w = D.workouts[k] || [], rd = DB.habits.readingDay(D.reading[k] || [], D.books);
      return {
        k, hasFood: food.length > 0, t,
        water: (D.water[k] || []).reduce((s, x) => s + x.ml, 0), hasWater: (D.water[k] || []).length > 0,
        steps: D.steps[k] ? D.steps[k][0].steps : 0, hasSteps: !!D.steps[k],
        sleepMin: D.whoop[k] ? D.whoop[k][0].sleepMin || 0 : null, strain: D.whoop[k] ? D.whoop[k][0].strain : null, recovery: D.whoop[k] ? D.whoop[k][0].recovery ?? null : null,
        sessions: w.length, minutes: w.reduce((s, x) => s + (x.durationMin || 0), 0), volume: w.reduce((s, x) => s + calc.workoutVolume(x), 0),
        workouts: w, pages: rd.byBook.reduce((s, b) => s + b.pages, 0), readMin: rd.byBook.reduce((s, b) => s + b.minutes, 0),
        read: rd.any, readMet: rd.met,
      };
    });
    const fd = rows.filter(r => r.hasFood), wd = rows.filter(r => r.hasWater);
    const g = D.settings.nutrition;
    return {
      rows,
      foodDays: fd.length, waterDays: wd.length,
      kcal: avg(fd.map(r => calc.mainKcal(r.t))), protein: avg(fd.map(r => r.t.protein)),
      carbs: avg(fd.map(r => r.t.carbs)), fat: avg(fd.map(r => r.t.fat)),
      proteinMet: fd.filter(r => r.t.protein >= g.protein).length,
      share: fd.length ? calc.energyShare({ protein: avg(fd.map(r => r.t.protein)), carbs: avg(fd.map(r => r.t.carbs)),
        fat: avg(fd.map(r => r.t.fat)), kcalMacros: avg(fd.map(r => r.t.kcalMacros)) }) : null,
      steps: avg(rows.filter(r => r.hasSteps).map(r => r.steps)),
      sleep: avg(rows.filter(r => r.sleepMin).map(r => r.sleepMin / 60)),
      strain: avg(rows.filter(r => r.strain != null).map(r => r.strain)),
      recovery: avg(rows.filter(r => r.recovery != null).map(r => r.recovery)),
      stepsMet: rows.filter(r => r.steps >= (D.settings.stepsGoal || 10000)).length,
      water: avg(wd.map(r => r.water)), waterMet: rows.filter(r => r.water >= D.settings.waterMl).length,
      sessions: rows.reduce((s, r) => s + r.sessions, 0), minutes: rows.reduce((s, r) => s + r.minutes, 0),
      volume: rows.reduce((s, r) => s + r.volume, 0),
      readDays: rows.filter(r => r.read).length, readMet: rows.filter(r => r.readMet).length,
      pages: rows.reduce((s, r) => s + r.pages, 0), readMin: rows.reduce((s, r) => s + r.readMin, 0),
    };
  }

  async function loadData() {
    const [settings, food, workouts, water, reading, books, steps, whoop] = await Promise.all([
      store.get('settings', 'goals'), store.all('foodEntries'), store.all('workouts'),
      store.all('water'), store.all('reading'), store.all('books'), store.all('steps'), store.all('whoopDays')]);
    return { settings, books, allWorkouts: workouts,
      food: groupBy(food), workouts: groupBy(workouts), water: groupBy(water), reading: groupBy(reading), steps: groupBy(steps), whoop: groupBy(whoop) };
  }

  /* Diferença face ao período anterior */
  function delta(cur, prev, unit, digits = 0) {
    if (cur == null || prev == null) return '';
    const d = cur - prev, f = digits ? n1 : n0;
    if (Math.abs(d) < (digits ? 0.05 : 0.5)) return `<span class="delta">= ao período anterior</span>`;
    return `<span class="delta ${d > 0 ? 'up' : 'down'}">${d > 0 ? '↑' : '↓'} ${f(Math.abs(d))}${unit} vs período anterior</span>`;
  }

  const label = (k, i, n) => (n <= 7 ? ui.shortDate(k).split(',')[0].slice(0, 3) : (i % 5 === 4 || i === n - 1) ? String(DB.keyToDate(k).getDate()) : '');

  /* ---------- Render ---------- */
  async function render(el) {
    view = el;
    const today = DB.todayKey();
    const D = await loadData();
    const cur = await summarize(days(today, period), D);
    const prev = await summarize(days(DB.shiftKey(today, -period), period), D);
    const g = D.settings.nutrition, kcalGoal = calc.goalKcal(g);
    const name = period === 7 ? 'semana' : 'mês';

    // Objetivos cumpridos por dia (média), via estado de cada dia
    const statuses = [];
    for (const r of cur.rows) statuses.push(await DB.habits.dayStatus(r.k));
    const goalsAvg = avg(statuses.map(s => s.done));

    const macroRow = (lbl, key, color) => `
      <div class="macro">
        <div class="macro-head"><span><i class="dot" style="background:${color}"></i>${lbl}</span>
          <span class="num">${cur[key] == null ? '—' : `<b>${n0(cur[key])}</b> / ${n0(g[key])} g`}</span></div>
        ${ui.bar(cur[key] || 0, g[key], color)}
        <div class="macro-foot">${cur[key] == null ? 'Sem registos' : `${n0(cur[key] / g[key] * 100)}% do objetivo · ${n0(cur.share[key])}% da energia`}</div>
      </div>`;

    const recent = [...D.allWorkouts].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 10);
    const lastBackup = D.settings.lastBackup;
    const backupAge = lastBackup ? Math.round((DB.keyToDate(today) - DB.keyToDate(lastBackup)) / 86400000) : null;

    view.onclick = onClick;
    view.innerHTML = `
      <header class="top"><h1>Estatísticas</h1></header>
      <div class="seg two" role="group" aria-label="Período">
        <button type="button" data-period="7" aria-pressed="${period === 7}">Semana</button>
        <button type="button" data-period="30" aria-pressed="${period === 30}">Mês</button>
      </div>
      <p class="muted lib-hint">Últimos ${period} dias, comparados com os ${period} dias anteriores.</p>

      <div class="kpis">
        <div class="kpi"><span>Energia média</span><b class="num">${cur.kcal == null ? '—' : n0(cur.kcal) + ' kcal'}</b>${delta(cur.kcal, prev.kcal, ' kcal')}</div>
        <div class="kpi"><span>Proteína média</span><b class="num">${cur.protein == null ? '—' : n0(cur.protein) + ' g'}</b>${delta(cur.protein, prev.protein, ' g')}</div>
        <div class="kpi"><span>Água média</span><b class="num">${cur.water == null ? '—' : n1(cur.water / 1000) + ' L'}</b>${delta(cur.water == null ? null : cur.water / 1000, prev.water == null ? null : prev.water / 1000, ' L', 1)}</div>
        <div class="kpi"><span>Passos médios</span><b class="num">${cur.steps == null ? '—' : n0(cur.steps)}</b>${delta(cur.steps, prev.steps, '')}</div>
        ${cur.sleep != null || prev.sleep != null ? `<div class="kpi"><span>Sono médio (WHOOP)</span><b class="num">${cur.sleep == null ? '—' : n1(cur.sleep) + ' h'}</b>${delta(cur.sleep, prev.sleep, ' h', 1)}</div>
        <div class="kpi"><span>Strain médio (WHOOP)</span><b class="num">${cur.strain == null ? '—' : n1(cur.strain)}</b>${delta(cur.strain, prev.strain, '', 1)}</div>` : ''}
        ${cur.recovery != null || prev.recovery != null ? `<div class="kpi"><span>Recuperação média (WHOOP)</span><b class="num">${cur.recovery == null ? '—' : n0(cur.recovery) + '%'}</b>${delta(cur.recovery, prev.recovery, '%')}</div>` : ''}
        <div class="kpi"><span>Treinos</span><b class="num">${cur.sessions} · ${n0(cur.minutes)} min</b>${delta(cur.sessions, prev.sessions, '')}</div>
        <div class="kpi"><span>Dias com leitura</span><b class="num">${cur.readDays} de ${period}</b>${delta(cur.readDays, prev.readDays, '')}</div>
        <div class="kpi"><span>Objetivos por dia</span><b class="num">${goalsAvg == null ? '—' : n1(goalsAvg)}</b><span class="delta">média de objetivos cumpridos</span></div>
      </div>

      <section class="card evo">
        <h2>Objetivos nutricionais</h2>
        <p class="muted">${cur.foodDays ? `Médias de ${cur.foodDays} ${cur.foodDays === 1 ? 'dia' : 'dias'} com registo. Proteína atingida em <b class="num">${cur.proteinMet}</b> de ${cur.foodDays}.` : `Sem registos de alimentação nesta ${name}.`}</p>
        ${macroRow('Proteína', 'protein', 'var(--brown)')}
        ${macroRow('Hidratos', 'carbs', 'var(--terra)')}
        ${macroRow('Gordura', 'fat', 'var(--blue)')}
        <h3 class="sub-title">Energia por dia (kcal)</h3>
        ${ui.columns(cur.rows.map((r, i) => ({ label: label(r.k, i, period), value: r.hasFood ? calc.mainKcal(r.t) : 0,
          cls: r.hasFood && Math.abs(calc.mainKcal(r.t) - kcalGoal) <= kcalGoal * 0.1 ? 'hit' : '' })), v => (period === 7 ? n0(v) : ''), { highlightLast: false })}
        <p class="muted axis-note">A castanho os dias a ±10% do objetivo de ${n0(kcalGoal)} kcal.</p>
      </section>

      <section class="card evo">
        <h2>Água</h2>
        <p class="muted">${cur.water == null ? 'Sem registos de água.' : `Média de <b class="num">${n1(cur.water / 1000)} L</b> nos dias com registo · objetivo cumprido em <b class="num">${cur.waterMet}</b> de ${period} dias.`}</p>
        ${ui.columns(cur.rows.map((r, i) => ({ label: label(r.k, i, period), value: r.water / 1000, cls: r.water >= D.settings.waterMl ? 'hit' : '' })), v => (period === 7 ? n1(v) : ''), { highlightLast: false })}
      </section>

      <section class="card evo">
        <h2>Passos</h2>
        <p class="muted">${cur.steps == null ? 'Sem registos de passos.' : `Média de <b class="num">${n0(cur.steps)}</b> passos nos dias com registo · objetivo cumprido em <b class="num">${cur.stepsMet}</b> de ${period} dias.`}</p>
        ${ui.columns(cur.rows.map((r, i) => ({ label: label(r.k, i, period), value: r.steps / 1000, cls: r.steps >= (D.settings.stepsGoal || 10000) ? 'hit' : '' })), v => (period === 7 ? n1(v) : ''), { highlightLast: false })}
        <p class="muted axis-note">Milhares de passos por dia; a cor escura nos dias com objetivo cumprido.</p>
      </section>

      <section class="card evo">
        <h2>Treino</h2>
        <dl class="stats three">
          <div><dt>Sessões</dt><dd class="num">${cur.sessions}</dd></div>
          <div><dt>Minutos</dt><dd class="num">${n0(cur.minutes)}</dd></div>
          <div><dt>Volume</dt><dd class="num">${n1(cur.volume / 1000)} t</dd></div>
        </dl>
        <h3 class="sub-title">Histórico de treinos</h3>
        ${recent.length ? `<ul class="ex-list">${recent.map(w => `<li><span>${esc(w.name)}</span>
          <span class="num muted">${esc(ui.shortDate(w.date))}${w.durationMin ? ' · ' + n0(w.durationMin) + ' min' : ''}</span></li>`).join('')}</ul>`
          : '<p class="muted">Ainda sem treinos registados.</p>'}
      </section>

      <section class="card evo">
        <h2>Leitura</h2>
        <dl class="stats three">
          <div><dt>Dias lidos</dt><dd class="num">${cur.readDays}</dd></div>
          <div><dt>Objetivo</dt><dd class="num">${cur.readMet}</dd></div>
          <div><dt>Páginas</dt><dd class="num">${n0(cur.pages)}</dd></div>
        </dl>
        <p class="muted">${n0(cur.readMin)} minutos de leitura · consistência de ${n0(cur.readDays / period * 100)}% dos dias.</p>
      </section>

      ${await DB.habits.monthCalendar(calMonth, null)}

      <section class="card evo" id="dados">
        <h2>Cópia de segurança</h2>
        <p class="muted">Os teus dados ficam só neste telemóvel. Guarda uma cópia no iCloud com regularidade para não os perderes.</p>
        <p class="backup-state ${backupAge == null || backupAge > 7 ? 'warn' : ''}">${lastBackup ? `Última cópia: ${esc(ui.shortDate(lastBackup))}${backupAge > 0 ? ` (há ${backupAge} ${backupAge === 1 ? 'dia' : 'dias'})` : ' (hoje)'}` : 'Ainda não fizeste nenhuma cópia.'}</p>
        <button type="button" class="btn full" data-act="backup">Guardar cópia de segurança</button>
        <button type="button" class="btn ghost full" data-act="restore">Restaurar a partir de uma cópia</button>
        <button type="button" class="btn ghost full" data-act="csv">Exportar resumo diário (CSV)</button>
        <input type="file" id="restore-file" accept=".json,application/json" hidden>
        <p class="ok" id="data-msg" hidden></p>
        <p class="error" id="data-err" hidden></p>
      </section>`;
    view.querySelector('#restore-file').addEventListener('change', onRestoreFile);
  }
  const rerender = () => render(view);

  /* ---------- Guardar ficheiros (partilhar → Guardar em Ficheiros → iCloud Drive) ---------- */
  async function saveFile(name, text, type) {
    const file = new File([text], name, { type });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
        return true;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return false;      // cancelado pela utilizadora
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return true;
  }

  const msg = (t, err) => {
    const ok = view.querySelector('#data-msg'), er = view.querySelector('#data-err');
    ok.hidden = !!err; er.hidden = !err; (err ? er : ok).textContent = t;
  };

  async function backup() {
    const today = DB.todayKey();
    const payload = { app: 'daily-balance', format: 1, exportedAt: new Date().toISOString(), data: await store.exportAll() };
    const saved = await saveFile(`daily-balance-copia-${today}.json`, JSON.stringify(payload), 'application/json');
    if (!saved) return;
    const s = await store.get('settings', 'goals');
    await store.save('settings', { ...s, lastBackup: today });
    await rerender();
    msg('Cópia criada. No iPhone escolhe “Guardar em Ficheiros” → iCloud Drive.');
  }

  async function onRestoreFile(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    let payload;
    try { payload = JSON.parse(await f.text()); } catch (err) { return msg('Este ficheiro não é uma cópia válida da Daily Balance.', true); }
    if (!payload || payload.app !== 'daily-balance' || typeof payload.data !== 'object') return msg('Este ficheiro não é uma cópia válida da Daily Balance.', true);
    const d = payload.data, cnt = c => (d[c] || []).length;
    const when = payload.exportedAt ? ui.shortDate(DB.todayKey(new Date(payload.exportedAt))) : 'data desconhecida';
    const ok = await ui.confirm('Restaurar cópia?',
      `Cópia de ${when}: ${cnt('foodEntries')} registos de alimentação, ${cnt('workouts')} treinos, ${cnt('water')} registos de água, ${cnt('reading')} de leitura e ${cnt('habits')} hábitos. Todos os dados atuais deste telemóvel serão substituídos.`, 'Restaurar');
    if (!ok) return;
    await store.replaceAll(d);
    if (!(await store.get('settings', 'goals'))) await store.save('settings', { ...DB.DEFAULT_SETTINGS, plansSeeded: true });
    await rerender();
    msg('Cópia restaurada.');
  }

  async function csv() {
    const D = await loadData(), today = DB.todayKey();
    const all = [...Object.keys(D.food), ...Object.keys(D.workouts), ...Object.keys(D.water), ...Object.keys(D.reading)].sort();
    if (!all.length) return msg('Ainda não há registos para exportar.', true);
    const n = Math.round((DB.keyToDate(today) - DB.keyToDate(all[0])) / 86400000) + 1;
    const sum = await summarize(days(today, n), D);
    const dec = v => String(Math.round(v * 10) / 10).replace('.', ',');
    const head = ['data', 'kcal_rotulo', 'kcal_macros', 'proteina_g', 'hidratos_g', 'gordura_g', 'agua_ml', 'passos', 'sono_h', 'strain', 'recuperacao_pct', 'treinos', 'treino_min', 'volume_kg', 'paginas', 'leitura_min', 'objetivos_cumpridos', 'objetivos_total'];
    const lines = [head.join(';')];
    for (const r of sum.rows) {
      const st = await DB.habits.dayStatus(r.k);
      lines.push([r.k, dec(calc.mainKcal(r.t)), dec(r.t.kcalMacros), dec(r.t.protein), dec(r.t.carbs), dec(r.t.fat), r.water, r.steps, r.sleepMin == null ? '' : dec(r.sleepMin / 60), r.strain == null ? '' : dec(r.strain), r.recovery == null ? '' : dec(r.recovery),
        r.sessions, r.minutes, dec(r.volume), r.pages, r.readMin, st.done, st.total].join(';'));
    }
    const saved = await saveFile(`daily-balance-resumo-${today}.csv`, '﻿' + lines.join('\n'), 'text/csv');
    if (saved) msg('Resumo diário exportado (abre no Excel ou no Numbers).');
  }

  /* ---------- Toques ---------- */
  async function onClick(e) {
    const t = e.target.closest('[data-period],[data-act]');
    if (!t) return;
    if (t.dataset.period) { period = Number(t.dataset.period); return rerender(); }
    switch (t.dataset.act) {
      case 'cal-prev': { const [y, m] = calMonth.split('-').map(Number); calMonth = DB.todayKey(new Date(y, m - 2, 1)).slice(0, 7); return rerender(); }
      case 'cal-next': { const [y, m] = calMonth.split('-').map(Number); const k = DB.todayKey(new Date(y, m, 1)).slice(0, 7); if (k <= DB.todayKey().slice(0, 7)) calMonth = k; return rerender(); }
      case 'cal-day': DB.habits.openDay(t.dataset.date); location.hash = '#habitos'; return;
      case 'backup': return backup();
      case 'restore': return view.querySelector('#restore-file').click();
      case 'csv': return csv();
    }
  }

  return { render };
})();
