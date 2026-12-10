/* =========================================================
   SINCRONIZAÇÃO ENTRE APARELHOS (iPhone, iPad, computador)
   Os dados continuam guardados em cada aparelho (funciona sem
   internet) e são copiados para a conta da utilizadora no Supabase
   (servidor na UE). Só ela vê os seus dados (login + Row Level Security).

   Como funciona:
   - Cada registo tem "updatedAt". Ao alterar algo, envia-se o que mudou
     desde o último envio. Ao abrir a app (e de minuto a minuto) recebe-se
     o que mudou nos outros aparelhos.
   - Se o mesmo registo mudar em dois aparelhos, fica a alteração mais recente.
   - Eliminações viajam como "apagado" (coleção deleted).
   - O acesso à WHOOP não é sincronizado (liga-se em cada aparelho).
   ========================================================= */
window.DB = window.DB || {};

DB.sync = (function () {
  const LS = 'db-sync', SEEN = 'db-sync-seen';
  const cfg = () => DB.SYNC_CONFIG || {};
  const configured = () => !!(cfg().url && cfg().anonKey);
  const load = k => { try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch (e) { return {}; } };
  let st = load(LS);
  const saveSt = () => { try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e) {} };
  const loggedIn = () => configured() && !!st.rt;
  const SKIP_COLS = new Set(['deleted']);
  const skipRec = (col, r) => col === 'settings' && r.id === 'whoop-auth';
  let busy = null, timer = null, onChange = () => {};
  let lastError = '';

  /* ---------- Pedidos ao Supabase ---------- */
  async function authCall(path, body) {
    const r = await fetch(`${cfg().url}/auth/v1/${path}`, {
      method: 'POST', headers: { apikey: cfg().anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_description || j.msg || j.message || 'Erro ' + r.status);
    return j;
  }
  function keep(j) {
    st.at = j.access_token; st.rt = j.refresh_token; st.exp = Date.now() + (j.expires_in || 3600) * 1000;
    if (j.user) { st.uid = j.user.id; st.email = j.user.email; }
    saveSt();
  }
  async function token() {
    if (st.at && st.exp - 60000 > Date.now()) return st.at;
    try { keep(await authCall('token?grant_type=refresh_token', { refresh_token: st.rt })); }
    catch (e) { if (/invalid|not found|expired|revoked/i.test(e.message)) { st.rt = null; saveSt(); } throw e; }
    return st.at;
  }
  async function rest(method, path, body, prefer) {
    const r = await fetch(`${cfg().url}/rest/v1/${path}`, {
      method, headers: { apikey: cfg().anonKey, Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
      body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) { const t = await r.text(); throw new Error(`Servidor ${r.status}: ${t.slice(0, 160)}`); }
    return r.status === 204 || prefer && prefer.includes('return=minimal') ? null : r.json();
  }

  /* ---------- Receber ---------- */
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  async function pull({ all = false } = {}) {
    const A = DB.store.raw();
    const seen = load(SEEN);
    // margem de 5 minutos para não perder envios que terminaram ao mesmo tempo
    const since = all || !st.lastPull ? '1970-01-01T00:00:00Z' : new Date(Date.parse(st.lastPull) - 300000).toISOString();
    let changed = 0, max = st.lastPull || '', offset = 0;
    for (;;) {
      const rows = await rest('GET', `records?select=col,id,data,deleted,updated_at&updated_at=gt.${encodeURIComponent(since)}&order=updated_at.asc&limit=500&offset=${offset}`);
      for (const r of rows) {
        if (r.updated_at > max) max = r.updated_at;
        if (!DB.COLLECTIONS.includes(r.col) || SKIP_COLS.has(r.col)) continue;
        const local = await A.get(r.col, r.id);
        if (r.deleted) {
          if (local && (local.updatedAt || '') <= ((r.data && r.data.deletedAt) || '9')) { await A.remove(r.col, r.id); changed++; }
          continue;
        }
        if (!r.data || skipRec(r.col, r.data)) continue;
        if (local && ((local.updatedAt || '') > (r.data.updatedAt || '') || same(local, r.data))) continue;
        await A.put(r.col, r.data); changed++;
        seen[r.col + ':' + r.id] = r.data.updatedAt || '';
      }
      if (rows.length < 500) break;
      offset += rows.length;
    }
    st.lastPull = max; saveSt();
    try { localStorage.setItem(SEEN, JSON.stringify(seen)); } catch (e) {}
    return changed;
  }

  /* ---------- Enviar ---------- */
  async function push({ all = false } = {}) {
    const A = DB.store.raw();
    const started = new Date().toISOString();
    const since = all ? '' : st.lastPush || '';
    const seen = load(SEEN);
    const rows = [];
    for (const col of DB.COLLECTIONS) {
      if (SKIP_COLS.has(col)) continue;
      for (const r of await A.all(col)) {
        if (skipRec(col, r) || (since && (r.updatedAt || '') <= since)) continue;
        if (!all && seen[col + ':' + r.id] === (r.updatedAt || '')) continue;   // veio de outro aparelho: não devolver
        rows.push({ user_id: st.uid, col, id: String(r.id), data: r, deleted: false });
      }
    }
    for (const t of await A.all('deleted')) {
      if (since && (t.deletedAt || '') <= since) continue;
      rows.push({ user_id: st.uid, col: t.collection, id: String(t.recordId), data: { deletedAt: t.deletedAt }, deleted: true });
    }
    // envia aos bocados (cerca de 700 KB de cada vez, por causa das fotos)
    let batch = [], size = 0;
    const flush = async () => { if (!batch.length) return; await rest('POST', 'records?on_conflict=user_id,col,id', batch, 'resolution=merge-duplicates,return=minimal'); batch = []; size = 0; };
    for (const row of rows) {
      const n = JSON.stringify(row).length;
      if (batch.length && (size + n > 700000 || batch.length >= 200)) await flush();
      batch.push(row); size += n;
    }
    await flush();
    st.lastPush = started; saveSt();
    try { localStorage.removeItem(SEEN); } catch (e) {}
    return rows.length;
  }

  /* ---------- Ciclo ---------- */
  async function run() {
    if (!loggedIn() || !navigator.onLine) return 0;
    if (busy) return busy;
    busy = (async () => {
      try {
        const got = await pull();
        await push();
        st.lastSync = new Date().toISOString(); lastError = ''; saveSt();
        paintBadge();
        if (got) onChange(got);
        return got;
      } catch (e) { lastError = e.message || String(e); paintBadge(); return 0; }
      finally { busy = null; }
    })();
    return busy;
  }
  const schedule = (ms = 2500) => { if (!loggedIn()) return; clearTimeout(timer); timer = setTimeout(run, ms); };

  /* Primeira ligação deste aparelho */
  async function remoteCount() {
    const r = await rest('GET', 'records?select=id&deleted=eq.false&limit=1');
    return r.length;
  }
  async function localCount() {
    const A = DB.store.raw(); let n = 0;
    for (const c of DB.COLLECTIONS) if (!['deleted', 'settings', 'foods', 'exercises', 'plans'].includes(c)) n += (await A.all(c)).length;
    return n;
  }
  async function firstSync(modo) {   // 'enviar' | 'juntar' | 'substituir'
    const A = DB.store.raw();
    if (modo === 'substituir') {
      const keepWhoop = await A.get('settings', 'whoop-auth');
      for (const c of DB.COLLECTIONS) await A.clear(c);
      if (keepWhoop) await A.put('settings', keepWhoop);
      st.lastPull = ''; await pull({ all: true });
      st.lastPush = new Date().toISOString();
    } else {
      if (modo === 'juntar') { st.lastPull = ''; await pull({ all: true }); }
      await push({ all: true });
    }
    st.lastSync = new Date().toISOString(); st.ready = true; saveSt();
  }

  /* ---------- Ecrã Sincronizar ---------- */
  const esc = s => DB.ui.esc(s);
  const when = iso => iso ? new Date(iso).toLocaleString('pt-PT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'nunca';
  async function render(view, rerender) {
    const re = () => render(view, rerender);
    let body;
    if (!configured()) {
      body = `<section class="card"><h2>Ainda por ligar</h2>
        <p class="muted">A sincronização precisa de uma conta tua no Supabase. Quando estiver criada, este ecrã passa a pedir o teu email e palavra-passe.</p></section>`;
    } else if (!st.rt) {
      body = `<section class="card form-grid"><h2>Entrar</h2>
        <p class="muted">Usa o mesmo email e palavra-passe em todos os aparelhos (iPhone, iPad e computador).</p>
        <form id="sy-form" class="form-grid" novalidate>
          <label class="lbl"><span>Email</span><input class="field" id="sy-email" type="email" autocomplete="username" value="${esc(st.email || '')}"></label>
          <label class="lbl"><span>Palavra-passe</span><input class="field" id="sy-pw" type="password" autocomplete="current-password"></label>
          <p class="muted" id="sy-msg" role="status"></p>
          <button type="submit" class="btn full">Entrar e sincronizar</button>
        </form></section>`;
    } else if (!st.ready) {
      const [rc, lc] = await Promise.all([remoteCount().catch(() => -1), localCount()]);
      body = rc < 0 ? `<section class="card"><h2>Sem ligação</h2><p class="muted">Não consegui falar com o servidor. Tenta de novo com internet.</p>
          <button type="button" class="btn" data-act="sy-retry">Tentar de novo</button></section>`
        : rc === 0 ? `<section class="card form-grid"><h2>Primeiro aparelho</h2>
          <p class="muted">A tua conta ainda está vazia. Vou enviar os dados deste aparelho (${lc} registos) para os outros aparelhos os receberem.</p>
          <button type="button" class="btn full" data-act="sy-first" data-modo="enviar">Enviar os dados deste aparelho</button></section>`
        : `<section class="card form-grid"><h2>Juntar este aparelho</h2>
          <p class="muted">A tua conta já tem dados de outro aparelho. ${lc ? `Este aparelho também tem ${lc} registos.` : 'Este aparelho está vazio.'}</p>
          <button type="button" class="btn full" data-act="sy-first" data-modo="substituir">Usar os dados da conta${lc ? ' (os deste aparelho são substituídos)' : ''}</button>
          ${lc ? '<button type="button" class="btn ghost full" data-act="sy-first" data-modo="juntar">Juntar os dois (pode repetir planos e alimentos iniciais)</button>' : ''}
        </section>`;
    } else {
      body = `<section class="card form-grid"><div class="row-between"><h2>Sincronização ligada</h2><span class="sync-dot ${lastError ? 'err' : 'ok'}"></span></div>
        <p class="muted">Conta: <b>${esc(st.email || '')}</b><br>Última sincronização: ${esc(when(st.lastSync))}</p>
        ${lastError ? `<p class="muted">Último erro: ${esc(lastError)}</p>` : ''}
        <button type="button" class="btn full" data-act="sy-now">Sincronizar agora</button>
        <button type="button" class="btn ghost full" data-act="sy-out">Sair neste aparelho</button>
        <p class="muted">As alterações seguem sozinhas para os teus outros aparelhos em poucos segundos quando há internet. Sem internet, a app continua a funcionar e envia tudo depois.</p></section>`;
    }
    view.innerHTML = `<header class="top"><p class="weekday">iPhone, iPad e computador</p><h1>Sincronizar</h1></header>${body}
      <p class="muted lib-hint">Os dados ficam na tua conta privada (servidor na União Europeia), protegidos pelo teu login. Inclui consultas e pacientes.</p>`;
    view.onclick = async e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'sy-retry') return re();
      if (b.dataset.act === 'sy-first') { b.disabled = true; b.textContent = 'A sincronizar…'; try { await firstSync(b.dataset.modo); } catch (er) { lastError = er.message; alertMsg(view, er.message); b.disabled = false; return; } paintBadge(); return re(); }
      if (b.dataset.act === 'sy-now') { b.disabled = true; b.textContent = 'A sincronizar…'; await run(); return re(); }
      if (b.dataset.act === 'sy-out') {
        if (!(await DB.ui.confirm('Sair neste aparelho?', 'Os dados ficam neste aparelho, mas deixam de sincronizar até voltares a entrar.', 'Sair'))) return;
        st = { email: st.email }; saveSt(); paintBadge(); return re();
      }
    };
    const f = view.querySelector('#sy-form');
    if (f) f.addEventListener('submit', async e => {
      e.preventDefault();
      const msg = view.querySelector('#sy-msg'); msg.textContent = 'A entrar…';
      try {
        keep(await authCall('token?grant_type=password', { email: view.querySelector('#sy-email').value.trim(), password: view.querySelector('#sy-pw').value }));
        st.ready = false; st.lastPull = ''; st.lastPush = ''; saveSt(); paintBadge(); re();
      } catch (er) { msg.textContent = /invalid/i.test(er.message) ? 'Email ou palavra-passe errados.' : er.message; }
    });
  }
  const alertMsg = (view, m) => { const p = document.createElement('p'); p.className = 'muted'; p.textContent = 'Erro: ' + m; view.append(p); };

  /* Pontinho no topo: verde sincronizado, cinzento desligado, vermelho com erro */
  function paintBadge() {
    const a = document.querySelector('.sync-link'); if (!a) return;
    a.dataset.state = !loggedIn() ? 'off' : lastError ? 'err' : st.ready ? 'ok' : 'off';
    a.title = !loggedIn() ? 'Sincronização desligada' : lastError ? 'Erro na sincronização' : 'Sincronizado ' + when(st.lastSync);
  }

  function start(changed) {
    onChange = changed;
    // cada alteração guardada agenda um envio
    const S = DB.store, save = S.save, remove = S.remove;
    S.save = (...a) => save(...a).then(r => { if (st.ready) schedule(); return r; });
    S.remove = (...a) => remove(...a).then(r => { if (st.ready) schedule(); return r; });
    paintBadge();
    if (loggedIn() && st.ready) run();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && st.ready) run(); });
    window.addEventListener('online', () => st.ready && run());
    setInterval(() => { if (document.visibilityState === 'visible' && st.ready) run(); }, 60000);
  }

  /* Pedido à função do Supabase com o login da app (usado pelos calendários) */
  const authFetch = async url => fetch(url, { headers: { apikey: cfg().anonKey, Authorization: 'Bearer ' + await token() } });

  return { start, render, run, loggedIn, authFetch };
})();
