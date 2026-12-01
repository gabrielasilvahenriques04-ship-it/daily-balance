/* =========================================================
   LIGAÇÃO À WHOOP
   - Ligar: abre a autorização da WHOOP através do servidor
     (servidor-whoop/worker.js na Cloudflare) e volta à app.
   - Os "tokens" de acesso ficam só neste telemóvel e não
     entram na cópia de segurança.
   - Sincronizar: lê ciclos (strain e passos), sono e treinos.
     · Sono: horas dormidas (sono leve + profundo + REM), sem sestas,
       contadas no dia em que acordas.
     · Treinos: juntam-se à sessão registada nesse dia (decisão da
       utilizadora); se não houver nenhuma, é criada uma.
   ========================================================= */
window.DB = window.DB || {};

DB.whoop = (function () {
  const { store, ui } = DB;
  const { n0, n1, esc } = ui;
  const AUTH_ID = 'whoop-auth';

  /* Endereço do servidor na Cloudflare (preenchido depois de o criar) */
  const DEFAULT_WORKER = DB.WHOOP_WORKER || '';

  const settings = () => store.get('settings', 'goals');
  const workerUrl = s => (s.whoopWorker || DEFAULT_WORKER).replace(/\/+$/, '');
  const auth = () => store.get('settings', AUTH_ID);
  const isConnected = async () => !!(await auth());

  /* ---------- Ligar / voltar da WHOOP ---------- */
  async function connect(worker) {
    const s = await settings();
    const url = (worker || workerUrl(s)).trim().replace(/\/+$/, '');
    if (!/^https:\/\/[\w.-]+/.test(url)) throw new Error('endereço');
    await store.save('settings', { ...s, whoopWorker: url });
    const state = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)).replace(/-/g, '');
    try { localStorage.setItem('whoop-state', state); } catch (e) { /* sem armazenamento local */ }
    location.href = `${url}/auth/start?state=${state}`;
  }

  /* Ao voltar da WHOOP, o servidor junta os tokens ao endereço (#whoop=…) */
  async function handleReturn() {
    const h = location.hash;
    if (h.startsWith('#whoop-erro=')) {
      history.replaceState(null, '', location.pathname + '#habitos');
      DB.whoopMessage = 'A ligação à WHOOP não foi concluída. Tenta outra vez.';
      return;
    }
    if (!h.startsWith('#whoop=')) return;
    let data = null;
    try { data = JSON.parse(decodeURIComponent(escape(atob(h.slice(7))))); } catch (e) { /* inválido */ }
    let expected = null;
    try { expected = localStorage.getItem('whoop-state'); localStorage.removeItem('whoop-state'); } catch (e) {}
    history.replaceState(null, '', location.pathname + '#habitos');
    if (!data || !data.access_token || (expected && data.state !== expected)) {
      DB.whoopMessage = 'A ligação à WHOOP não pôde ser confirmada. Tenta outra vez.';
      return;
    }
    await saveTokens(data);
    const s = await settings();
    if (!s.whoopSince) await store.save('settings', { ...s, whoopSince: DB.todayKey(), sleepGoalH: s.sleepGoalH || 7, strainGoal: s.strainGoal || 10 });
    DB.whoopMessage = 'WHOOP ligada. A sincronizar…';
    sync().then(() => { DB.whoopMessage = 'WHOOP ligada e sincronizada.'; if (location.hash === '#habitos') window.dispatchEvent(new HashChangeEvent('hashchange')); }).catch(() => {});
  }

  const saveTokens = t => store.save('settings', { id: AUTH_ID, access_token: t.access_token,
    refresh_token: t.refresh_token, expires_at: (t.obtained_at || Date.now()) + ((t.expires_in || 3600) - 60) * 1000 });

  async function disconnect() {
    await store.remove('settings', AUTH_ID);
    const s = await settings();
    // com dados importados do ficheiro, os objetivos de sono e strain continuam a contar
    await store.save('settings', { ...s, whoopSince: s.whoopImportedAt ? s.whoopSince : null, whoopLastSync: null });
  }

  /* ---------- Pedidos à WHOOP (através do servidor) ---------- */
  async function token(force) {
    const a = await auth();
    if (!a) throw new Error('desligada');
    if (!force && a.expires_at > Date.now()) return a.access_token;
    const s = await settings();
    const r = await fetch(`${workerUrl(s)}/auth/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: a.refresh_token }) });
    if (!r.ok) throw new Error('renovar');
    const t = await r.json();
    await saveTokens({ ...t, refresh_token: t.refresh_token || a.refresh_token });
    return t.access_token;
  }

  async function api(path, params) {
    const s = await settings();
    const go = async tk => fetch(`${workerUrl(s)}/api/${path}?${new URLSearchParams(params)}`, { headers: { Authorization: 'Bearer ' + tk } });
    let r = await go(await token());
    if (r.status === 401) r = await go(await token(true));
    if (!r.ok) throw new Error('api ' + r.status);
    return r.json();
  }

  async function all(path, start) {
    const out = [];
    let next = null;
    do {
      const q = { start, limit: 25 };
      if (next) q.nextToken = next;
      const r = await api(path, q);
      out.push(...(r.records || []));
      next = r.next_token || r.nextToken || null;
    } while (next && out.length < 1000);
    return out;
  }

  /* ---------- Sincronizar ---------- */
  const ACT_MAP = [[/pilates/i, 'pilates'], [/yoga/i, 'yoga'], [/swim/i, 'natacao'], [/box|kickbox/i, 'box'],
    [/hyrox/i, 'hyrox'], [/cycl|spin|bike/i, 'cycling'], [/weight|strength|functional|lift|powerlift|crossfit/i, 'musculacao']];
  const activityFor = sport => (ACT_MAP.find(([re]) => re.test(sport || '')) || [null, 'outra'])[1];
  const localDay = iso => DB.todayKey(new Date(iso));

  async function sync() {
    if (!(await isConnected())) return { skipped: true };
    const s = await settings();
    const since = s.whoopLastSync ? new Date(new Date(s.whoopLastSync).getTime() - 3 * 86400000) : new Date(Date.now() - 14 * 86400000);
    const start = since.toISOString();
    const [cycles, sleeps, workouts] = await Promise.all([all('v2/cycle', start), all('v2/activity/sleep', start), all('v2/activity/workout', start)]);

    const days = {};
    const day = k => (days[k] = days[k] || { sleepMin: 0, strain: null, kilojoule: null, steps: null });
    for (const c of cycles) {
      if (!c.score) continue;
      const d = day(localDay(c.start));
      d.strain = c.score.strain ?? d.strain;
      d.kilojoule = c.score.kilojoule ?? d.kilojoule;
      const steps = c.step_count ?? c.score.step_count ?? c.score.steps;
      if (Number.isFinite(steps)) d.steps = steps;
    }
    for (const sl of sleeps) {
      if (sl.nap || !sl.score || !sl.score.stage_summary) continue;
      const ss = sl.score.stage_summary;
      const ms = (ss.total_light_sleep_time_milli || 0) + (ss.total_slow_wave_sleep_time_milli || 0) + (ss.total_rem_sleep_time_milli || 0);
      day(localDay(sl.end)).sleepMin += Math.round(ms / 60000);
    }
    for (const [k, d] of Object.entries(days)) {
      await store.save('whoopDays', { id: 'whoop:' + k, date: k, ...d });
      if (d.steps != null) await store.save('steps', { id: 'steps:' + k, date: k, steps: d.steps, source: 'whoop' });
    }

    // Treinos: juntar à sessão desse dia (ou criar uma)
    const sorted = [...workouts].sort((a, b) => (a.start < b.start ? -1 : 1));
    for (const w of sorted) {
      if (!w.start || !w.end) continue;
      const dur = Math.round((new Date(w.end) - new Date(w.start)) / 60000);
      await mergeWorkout(localDay(w.start), { id: String(w.id), strain: w.score ? w.score.strain : null, sport: w.sport_name || '', minutes: dur });
    }
    await store.save('settings', { ...(await settings()), whoopLastSync: new Date().toISOString() });
    return { days: Object.keys(days).length, workouts: workouts.length };
  }

  /* Junta um treino da WHOOP à sessão desse dia (ou cria uma); usado também ao importar o ficheiro */
  async function mergeWorkout(k, info) {
    const dur = info.minutes || 0;
    const sessions = await store.byDate('workouts', k);
    const already = sessions.find(x => x.whoop && x.whoop.id === info.id);
    if (already) return store.save('workouts', { ...already, whoop: info, durationMin: already.durationMin || dur });
    const free = sessions.filter(x => !x.whoop).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    const act = activityFor(info.sport);
    const target = free.find(x => (x.activity || 'musculacao') === act) || free[0];
    if (target) return store.save('workouts', { ...target, whoop: info, durationMin: target.durationMin || dur });
    return store.save('workouts', { date: k, name: info.sport ? `${info.sport} (WHOOP)` : 'Treino WHOOP', activity: act,
      durationMin: dur, exercises: [], whoop: info });
  }

  /* Sincroniza ao abrir a app, no máximo de 30 em 30 minutos */
  async function autoSync() {
    try {
      const s = await settings();
      if (!(await isConnected())) return false;
      if (s.whoopLastSync && Date.now() - new Date(s.whoopLastSync).getTime() < 30 * 60000) return false;
      await sync();
      return true;
    } catch (e) { return false; }
  }

  /* ---------- Cartão na secção Hábitos ---------- */
  const fileInput = `<input type="file" id="whoop-file" accept=".zip,.csv,application/zip,text/csv" multiple hidden>`;
  const importBtn = label => `<button type="button" class="btn ${label ? 'ghost' : 'full'}" data-act="whoop-import">${label || 'Importar ficheiro da WHOOP'}</button>`;
  const howBtn = `<button type="button" class="link-btn" data-act="whoop-how">Como pedir o ficheiro à WHOOP</button>`;
  const fmtDay = k => DB.keyToDate(k).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short', year: 'numeric' });
  /* Cores da recuperação como na WHOOP: verde 67–100, amarelo 34–66, vermelho 0–33 */
  const recColor = r => (r >= 67 ? '#2E9E5B' : r >= 34 ? '#E0A100' : '#C8323C');
  const recHTML = r => (r == null ? '<b>—</b>' : `<span class="rec-dot" style="background:${recColor(r)}"></span><b>${n0(r)}%</b>`);

  async function cardHTML(date) {
    const s = await settings(), connected = await isConnected();
    const msg = DB.whoopMessage ? `<p class="${DB.whoopMessageError ? 'error' : 'ok'}">${esc(DB.whoopMessage)}</p>` : '';
    DB.whoopMessage = null; DB.whoopMessageError = false;
    const auto = `
        <details class="paste-box"><summary>Ligação automática (precisa de servidor)</summary>
          <p class="muted small-note">Só funciona depois de criar o pequeno servidor na Cloudflare.</p>
          <label class="lbl"><span>Endereço do servidor (Cloudflare)</span>
            <input class="field" id="whoop-worker" inputmode="url" autocomplete="off" placeholder="https://….workers.dev" value="${esc(workerUrl(s))}"></label>
          <p class="error" id="whoop-err" hidden></p>
          <button type="button" class="btn ghost full" data-act="whoop-connect">Ligar à WHOOP</button>
        </details>`;
    if (!connected && !s.whoopImportedAt) return `
      <section class="card whoop-card">
        <h2>WHOOP</h2>
        ${msg}
        <p class="muted">Importa o ficheiro que a WHOOP te envia por email para veres aqui o sono, a recuperação e o nível de atividade (strain).</p>
        ${importBtn()}
        ${howBtn}
        ${fileInput}
        ${auto}
      </section>`;
    const d = (await store.get('whoopDays', 'whoop:' + date)) || {};
    const sh = s.sleepGoalH || 7, sg = s.strainGoal || 10;
    const sleepH = (d.sleepMin || 0) / 60;
    const when = iso => new Date(iso).toLocaleString('pt-PT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const status = connected
      ? `Última sincronização: ${esc(s.whoopLastSync ? when(s.whoopLastSync) : 'ainda não')}`
      : `Última importação: ${esc(when(s.whoopImportedAt))}${s.whoopImportedTo ? ` · dados até ${esc(fmtDay(s.whoopImportedTo))}` : ''}`;
    const extra = [d.hrv != null ? `VFC <b class="num">${n0(d.hrv)} ms</b>` : '', d.rhr != null ? `FC em repouso <b class="num">${n0(d.rhr)} bpm</b>` : ''].filter(Boolean).join(' · ');
    return `
      <section class="card whoop-card">
        <div class="row-between"><h2>WHOOP</h2><button type="button" class="link-btn" data-act="whoop-goals">Objetivos</button></div>
        ${msg}
        <div class="whoop-row"><span>Recuperação</span><span class="num">${recHTML(d.recovery)}</span></div>
        ${extra ? `<p class="muted small-note">${extra}</p>` : ''}
        <div class="whoop-row"><span>Sono</span><span class="num"><b>${d.sleepMin == null ? '—' : hm(d.sleepMin)}</b> / ${n1(sh)} h</span></div>
        ${ui.bar(sleepH, sh, sleepH >= sh ? 'var(--brown)' : 'var(--blue)')}
        <div class="whoop-row"><span>Nível de atividade (strain)</span><span class="num"><b>${d.strain == null ? '—' : n1(d.strain)}</b> / ${n1(sg)}</span></div>
        ${ui.bar(d.strain || 0, sg, (d.strain || 0) >= sg ? 'var(--brown)' : 'var(--terra)')}
        <p class="muted small-note">${status}</p>
        <div class="sugg-actions">
          ${connected ? '<button type="button" class="btn ghost" data-act="whoop-sync">Sincronizar agora</button>' : ''}
          ${importBtn(connected ? 'Importar ficheiro' : 'Importar novo ficheiro')}
          ${connected ? '<button type="button" class="btn ghost" data-act="whoop-off">Desligar</button>' : ''}
        </div>
        ${howBtn}
        ${fileInput}
        ${connected ? '' : auto}
      </section>`;
  }

  /* Passos para pedir a exportação na app da WHOOP */
  function howSheet() {
    ui.sheet(`
      <h2 class="sheet-title">Pedir o ficheiro à WHOOP</h2>
      <ol class="how-list">
        <li>Abre a app da <b>WHOOP</b> no iPhone.</li>
        <li>Toca em <b>More</b> (Mais) → <b>App Settings</b> (Definições) → <b>Data Export</b> (Exportar dados).
          <br><span class="muted small-note">Em algumas versões está no menu em baixo à direita → Data Export.</span></li>
        <li>Confirma o teu email e toca em <b>Create Export</b> (Criar exportação).</li>
        <li>Chega um email “Your WHOOP Export is Ready”, normalmente em menos de uma hora. O link caduca, por isso descarrega logo.</li>
        <li>No iPhone, toca no link do email e escolhe <b>Descarregar</b>. O ficheiro .zip fica na app Ficheiros, em Descargas.</li>
        <li>Volta à Daily Balance → <b>Hábitos</b> → <b>Importar ficheiro da WHOOP</b> e escolhe esse .zip.
          <br><span class="muted small-note">Se o iPhone já abriu o .zip numa pasta, escolhe os ficheiros .csv lá de dentro (podes escolher vários).</span></li>
      </ol>
      <p class="muted small-note">A WHOOP só deixa pedir uma exportação a cada 24 horas. Para atualizar os dados, repete estes passos: importar outra vez não duplica nada.</p>
      <div class="sheet-actions"><button type="button" class="btn" data-close>Percebi</button></div>`);
  }

  /* Ler o ficheiro escolhido, mostrar o resumo e guardar */
  async function onFile(input, rerender) {
    const files = [...(input.files || [])];
    input.value = '';
    if (!files.length) return;
    const fail = m => { DB.whoopMessage = m; DB.whoopMessageError = true; rerender(); };
    let res;
    try { res = await DB.whoopImport.read(files); }
    catch (e) {
      return fail(e && e.message === 'zip-antigo'
        ? 'Este iPhone não consegue abrir o .zip. Abre-o na app Ficheiros e escolhe os ficheiros .csv lá de dentro.'
        : 'Não foi possível ler o ficheiro. Escolhe o .zip que a WHOOP enviou, ou os ficheiros .csv lá de dentro.');
    }
    if (!res.keys.length && !res.workouts.length) {
      const u = res.unknown[0];
      return fail(u ? `Não reconheci o ficheiro “${u.name}”. Colunas: ${u.heads.join(', ')}.`
        : 'Não encontrei dados da WHOOP neste ficheiro. Escolhe o .zip que a WHOOP enviou.');
    }
    const n = k => res.keys.filter(x => res.days[x][k] != null).length;
    const sh = ui.sheet(`
      <h2 class="sheet-title">Importar WHOOP</h2>
      <p>Encontrei <b class="num">${n0(res.keys.length)}</b> dias${res.keys.length ? `, de ${esc(fmtDay(res.keys[0]))} a ${esc(fmtDay(res.keys[res.keys.length - 1]))}` : ''}.</p>
      <ul class="muted how-list">
        <li>Sono: ${n0(n('sleepMin'))} dias</li>
        <li>Recuperação: ${n0(n('recovery'))} dias</li>
        <li>Nível de atividade (strain): ${n0(n('strain'))} dias</li>
      </ul>
      ${res.workouts.length ? `<label class="check"><input type="checkbox" id="wi-workouts" checked> Juntar também os ${n0(res.workouts.length)} treinos ao separador Treino</label>
        <p class="muted small-note">Cada treino junta-se à sessão que registaste nesse dia; se não houver, é criada uma.</p>` : ''}
      <p class="muted small-note">Os dados ficam só neste telemóvel. Se já importaste antes, os dias repetidos são atualizados, sem duplicar.</p>
      <div class="sheet-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button type="button" class="btn" id="wi-ok">Importar</button></div>`);
    sh.el.querySelector('#wi-ok').addEventListener('click', async ev => {
      ev.target.disabled = true; ev.target.textContent = 'A importar…';
      const wk = sh.el.querySelector('#wi-workouts');
      try {
        const r = await DB.whoopImport.save(res, !!(wk && wk.checked));
        DB.whoopMessage = `Importado: ${n0(r.days)} dias${r.workouts ? ` e ${n0(r.workouts)} treinos` : ''}.`;
      } catch (e) { DB.whoopMessage = 'Não foi possível guardar os dados. Tenta outra vez.'; DB.whoopMessageError = true; }
      sh.close(); rerender();
    });
  }

  let lastRerender = null;
  document.addEventListener('change', e => {
    if (e.target && e.target.id === 'whoop-file') onFile(e.target, lastRerender || (() => window.dispatchEvent(new HashChangeEvent('hashchange'))));
  });

  const hm = min => `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}`;

  async function goalsForm(rerender) {
    const s = await settings();
    const sh = ui.sheet(`
      <h2 class="sheet-title">Objetivos WHOOP</h2>
      <form id="wg2-form" novalidate>
        <div class="grid2">
          <label class="lbl"><span>Sono (horas)</span><input class="field" id="wg-sleep" inputmode="decimal" value="${ui.inputVal(s.sleepGoalH || 7)}"></label>
          <label class="lbl"><span>Strain diário</span><input class="field" id="wg-strain" inputmode="decimal" value="${ui.inputVal(s.strainGoal || 10)}"></label>
        </div>
        <p class="muted small-note">O strain da WHOOP vai de 0 a 21.</p>
        <p class="error" id="wg2-err" hidden></p>
        <div class="sheet-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button type="submit" class="btn">Guardar</button></div>
      </form>`);
    const $ = q => sh.el.querySelector(q);
    $('#wg2-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const a = DB.calc.parse($('#wg-sleep').value), b = DB.calc.parse($('#wg-strain').value);
      if (!(a > 0 && a <= 14) || !(b > 0 && b <= 21)) { $('#wg2-err').textContent = 'Sono entre 0 e 14 horas; strain entre 0 e 21.'; $('#wg2-err').hidden = false; return; }
      await store.save('settings', { ...s, sleepGoalH: a, strainGoal: b }); sh.close(); rerender();
    });
  }

  async function onAct(t, view, rerender) {
    switch (t.dataset.act) {
      case 'whoop-connect':
        try { await connect(view.querySelector('#whoop-worker').value); }
        catch (e) { const er = view.querySelector('#whoop-err'); er.textContent = 'Escreve o endereço do servidor (começa por https://).'; er.hidden = false; }
        return;
      case 'whoop-sync':
        t.disabled = true; t.textContent = 'A sincronizar…';
        try { await sync(); DB.whoopMessage = 'Sincronizado.'; } catch (e) { DB.whoopMessage = null; alertMsg(view, 'Não foi possível sincronizar. Verifica a ligação à internet.'); return; }
        return rerender();
      case 'whoop-goals': return goalsForm(rerender);
      case 'whoop-import': { lastRerender = rerender; const f = view.querySelector('#whoop-file'); if (f) f.click(); return; }
      case 'whoop-how': return howSheet();
      case 'whoop-off':
        if (await ui.confirm('Desligar a WHOOP?', 'Os dados já sincronizados ficam na app. Podes voltar a ligar quando quiseres.', 'Desligar')) { await disconnect(); rerender(); }
    }
  }
  const alertMsg = (view, m) => { const c = view.querySelector('.whoop-card'); if (c) { const p = document.createElement('p'); p.className = 'error'; p.textContent = m; c.append(p); } };

  return { connect, handleReturn, sync, autoSync, isConnected, cardHTML, onAct, activityFor, mergeWorkout, hm, recHTML, AUTH_ID };
})();
