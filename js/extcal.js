/* =========================================================
   CALENDÁRIOS: ligar a app ao iPhone e ao Google, nos dois sentidos.
   1) A app → calendário: um link secreto (assinatura .ics) que o iPhone
      e o Google Calendar leem sozinhos. Consultas só com iniciais.
   2) Calendário → a app: a utilizadora cola o link privado (iCal) do
      Google ou do iCloud; a app mostra esses eventos no Hoje e no Calendário
      (só para ver, não se alteram aqui).
   Precisa da sincronização ligada (a função "calendario" no Supabase lê
   os dados da conta dela).
   ========================================================= */
window.DB = window.DB || {};

DB.extcal = (function () {
  const { store, ui } = DB;
  const { esc } = ui;
  const CACHE = 'db-ext-cal';
  const fnUrl = () => (DB.SYNC_CONFIG && DB.SYNC_CONFIG.url ? DB.SYNC_CONFIG.url + '/functions/v1/calendario' : '');
  const load = () => { try { return JSON.parse(localStorage.getItem(CACHE) || '{}'); } catch (e) { return {}; } };
  let cache = load();
  const COLORS = ['#7FA7D9', '#8DBF8B', '#C99BD8', '#E59A5B'];

  /* ---------- Ler um ficheiro .ics ---------- */
  function unfold(t) { return t.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, ''); }
  const untxt = s => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');
  const pad = n => String(n).padStart(2, '0');
  function when(prop, val) {
    // devolve { date: 'AAAA-MM-DD', time: 'HH:MM' | null } na hora local deste aparelho
    const allDay = /VALUE=DATE(?!-)/.test(prop) || /^\d{8}$/.test(val);
    const y = +val.slice(0, 4), mo = +val.slice(4, 6), d = +val.slice(6, 8);
    if (allDay) return { date: `${y}-${pad(mo)}-${pad(d)}`, time: null };
    const h = +val.slice(9, 11), mi = +val.slice(11, 13);
    const dt = val.endsWith('Z') ? new Date(Date.UTC(y, mo - 1, d, h, mi)) : new Date(y, mo - 1, d, h, mi);
    return { date: DB.todayKey(dt), time: `${pad(dt.getHours())}:${pad(dt.getMinutes())}`, ms: dt.getTime() };
  }
  const DAYS = { MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6, SU: 0 };
  function parse(text, from, to) {
    const out = [];
    const blocks = unfold(text).split('BEGIN:VEVENT').slice(1).map(b => b.split('END:VEVENT')[0]);
    const overrides = new Set();
    const evs = blocks.map(b => {
      const e = {};
      b.split('\n').forEach(line => {
        const i = line.indexOf(':'); if (i < 0) return;
        const left = line.slice(0, i), val = line.slice(i + 1).trim(), name = left.split(';')[0].toUpperCase();
        if (name === 'EXDATE') (e.ex = e.ex || []).push(...val.split(',').map(v => when(left, v).date));
        else if (!(name in e)) e[name] = { left, val };
      });
      return e;
    }).filter(e => e.DTSTART && !(e.STATUS && /CANCELLED/i.test(e.STATUS.val)));
    evs.forEach(e => { if (e['RECURRENCE-ID']) overrides.add((e.UID && e.UID.val) + '|' + when(e['RECURRENCE-ID'].left, e['RECURRENCE-ID'].val).date); });
    for (const e of evs) {
      const uid = e.UID ? e.UID.val : '';
      if (/@daily-balance$/.test(uid)) continue;   // o próprio plano da app, assinado no Google: não repetir
      const s = when(e.DTSTART.left, e.DTSTART.val);
      const en = e.DTEND ? when(e.DTEND.left, e.DTEND.val) : null;
      const title = e.SUMMARY ? untxt(e.SUMMARY.val) : 'Evento';
      const endTime = en && en.time && en.date === s.date ? en.time : null;
      const push = date => { if (date >= from && date <= to) out.push({ title, date, time: s.time, endTime }); };
      if (!e.RRULE) { push(s.date); continue; }
      const R = Object.fromEntries(e.RRULE.val.split(';').map(p => p.split('=')));
      const freq = R.FREQ, iv = +(R.INTERVAL || 1), count = R.COUNT ? +R.COUNT : Infinity;
      const until = R.UNTIL ? when('', R.UNTIL).date : '9999';
      const byday = R.BYDAY ? R.BYDAY.split(',').map(x => DAYS[x.slice(-2)]) : null;
      const ex = new Set(e.ex || []);
      let n = 0, k = s.date, guard = 0;
      const start = DB.keyToDate(s.date);
      while (k <= until && k <= to && n < count && guard++ < 3000) {
        const d = DB.keyToDate(k);
        let hit = false;
        if (freq === 'DAILY') hit = Math.round((d - start) / 864e5) % iv === 0;
        else if (freq === 'WEEKLY') { const wk = Math.floor(Math.round((d - start) / 864e5 + ((start.getDay() + 6) % 7)) / 7); hit = wk % iv === 0 && (byday ? byday.includes(d.getDay()) : d.getDay() === start.getDay()); }
        else if (freq === 'MONTHLY') hit = d.getDate() === start.getDate() && ((d.getFullYear() - start.getFullYear()) * 12 + d.getMonth() - start.getMonth()) % iv === 0;
        else if (freq === 'YEARLY') hit = d.getDate() === start.getDate() && d.getMonth() === start.getMonth() && (d.getFullYear() - start.getFullYear()) % iv === 0;
        if (hit) { n++; if (!ex.has(k) && !overrides.has(uid + '|' + k)) push(k); }
        k = DB.shiftKey(k, 1);
      }
    }
    return out;
  }

  /* ---------- Atualizar os calendários importados ---------- */
  const settings = async () => (await store.get('settings', 'cal-import')) || { id: 'cal-import', list: [] };
  let refreshing = null;
  async function refresh(force) {
    if (!fnUrl() || !DB.sync.loggedIn()) return false;
    const s = await settings();
    if (!s.list.length) { if (cache.events && cache.events.length) { cache = {}; localStorage.removeItem(CACHE); } return false; }
    const sig = s.list.map(c => c.url).join('|');
    if (!force && cache.sig === sig && Date.now() - (cache.at || 0) < 30 * 60000) return false;
    if (refreshing) return refreshing;
    refreshing = (async () => {
      const today = DB.todayKey(), from = DB.shiftKey(today, -60), to = DB.shiftKey(today, 400);
      const events = [], errors = [];
      for (const [i, c] of s.list.entries()) {
        try {
          const r = await DB.sync.authFetch(fnUrl() + '?ics=' + encodeURIComponent(c.url));
          if (!r.ok) throw new Error(await r.text());
          parse(await r.text(), from, to).forEach(e => events.push({ ...e, cal: c.name, color: COLORS[i % COLORS.length] }));
        } catch (er) { errors.push(`${c.name}: ${er.message || er}`); }
      }
      cache = { sig, at: Date.now(), events, errors };
      try { localStorage.setItem(CACHE, JSON.stringify(cache)); } catch (e) {}
      return true;
    })().finally(() => { refreshing = null; });
    return refreshing;
  }
  const on = date => (cache.events || []).filter(e => e.date === date);

  /* ---------- Cartão "Ligar calendários" (ecrã Calendário) ---------- */
  async function cardHTML() {
    if (!fnUrl()) return '';
    if (!DB.sync.loggedIn()) return `<section class="card side-card"><h2>Ligar ao iPhone e ao Google</h2>
      <p class="muted">Primeiro liga a sincronização (nuvem lá em cima). Depois podes ver a app no calendário do iPhone e do Google, e o contrário.</p>
      <a class="mini-pill" href="#sincronizar">Ligar a sincronização</a></section>`;
    const feed = await store.get('settings', 'cal-feed');
    const s = await settings();
    const link = feed ? `${fnUrl()}?feed=${feed.token}` : '';
    return `<section class="card side-card cal-link" aria-label="Ligar calendários">
      <h2>Ligar ao iPhone e ao Google</h2>
      <div class="cl-block"><b>A app no teu calendário</b>
        ${feed ? `<p class="muted">Consultas, plano e tarefas aparecem no calendário e atualizam-se sozinhos. Consultas só com as iniciais.</p>
          <div class="cl-actions">
            <a class="btn" href="${esc(link.replace(/^https:/, 'webcal:'))}">Assinar no iPhone</a>
            <button type="button" class="btn ghost" data-act="cl-copy" data-link="${esc(link)}">Copiar link</button>
          </div>
          <details class="muted"><summary>Como pôr no Google Calendar</summary>
            No computador, abre calendar.google.com, carrega no + ao lado de "Outros calendários", escolhe "A partir do URL", cola o link e carrega em "Adicionar calendário". O Google atualiza de algumas em algumas horas.</details>
          <button type="button" class="link-btn" data-act="cl-reset">Criar link novo (o antigo deixa de funcionar)</button>`
          : `<p class="muted">Cria um link secreto que o iPhone e o Google leem sozinhos.</p>
          <button type="button" class="btn" data-act="cl-make">Criar link do calendário</button>`}
      </div>
      <div class="cl-block"><b>Os teus calendários na app</b>
        ${s.list.length ? `<ul class="ex-list">${s.list.map((c, i) => `<li><span><i class="cl-dot" style="background:${COLORS[i % COLORS.length]}"></i>${esc(c.name)}</span>
          <button type="button" class="link-btn" data-act="cl-del" data-i="${i}">Tirar</button></li>`).join('')}</ul>` : ''}
        ${cache.errors && cache.errors.length ? `<p class="muted">Não consegui ler: ${esc(cache.errors.join(' · '))}</p>` : ''}
        <button type="button" class="btn ghost" data-act="cl-add">+ Juntar calendário do Google ou iPhone</button>
      </div>
    </section>`;
  }

  async function onAct(b, rerender) {
    const a = b.dataset.act;
    if (a === 'cl-make' || a === 'cl-reset') {
      if (a === 'cl-reset' && !(await ui.confirm('Criar link novo?', 'Os calendários que já assinaram o link antigo deixam de receber atualizações. Terás de assinar o novo.', 'Criar novo'))) return;
      const t = Array.from(crypto.getRandomValues(new Uint8Array(18)), x => x.toString(16).padStart(2, '0')).join('');
      await store.save('settings', { id: 'cal-feed', token: t, names: 'initials' });
      await DB.sync.run();
      return rerender();
    }
    if (a === 'cl-copy') {
      try { await navigator.clipboard.writeText(b.dataset.link); b.textContent = 'Copiado'; } catch (e) { window.prompt('Copia o link:', b.dataset.link); }
      return;
    }
    if (a === 'cl-del') {
      const s = await settings(); s.list.splice(+b.dataset.i, 1); await store.save('settings', s);
      await refresh(true); return rerender();
    }
    if (a === 'cl-add') return addSheet(rerender);
  }

  function addSheet(rerender) {
    const sh = ui.sheet(`
      <h2 class="sheet-title">Juntar um calendário</h2>
      <form id="cl-form" class="form-grid" novalidate>
        <label class="lbl"><span>Nome</span><input class="field" id="cl-name" placeholder="ex.: Google pessoal"></label>
        <label class="lbl"><span>Link privado (iCal)</span><input class="field" id="cl-url" inputmode="url" autocomplete="off" placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"></label>
        <details class="muted" open><summary>Onde encontro o link?</summary>
          <p><b>Google:</b> no computador, em calendar.google.com, passa o rato pelo calendário (à esquerda) → ⋮ → Definições e partilha → lá em baixo, "Endereço secreto no formato iCal" → copiar.</p>
          <p><b>iPhone (iCloud):</b> na app Calendário, toca em Calendários → ⓘ ao lado do calendário → liga "Calendário público" → Partilhar ligação → Copiar.</p>
        </details>
        <p class="muted" id="cl-msg" role="status"></p>
        <div class="sheet-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button type="submit" class="btn">Juntar</button></div>
      </form>`);
    sh.el.querySelector('#cl-form').addEventListener('submit', async e => {
      e.preventDefault();
      const url = sh.el.querySelector('#cl-url').value.trim(), name = sh.el.querySelector('#cl-name').value.trim() || 'Calendário';
      const msg = sh.el.querySelector('#cl-msg');
      if (!/^(https|webcal):\/\//i.test(url)) { msg.textContent = 'Cola o link completo (começa por https:// ou webcal://).'; return; }
      msg.textContent = 'A ler o calendário…';
      const s = await settings(); s.list.push({ name, url }); await store.save('settings', s);
      await refresh(true);
      if (cache.errors && cache.errors.some(x => x.startsWith(name + ':'))) { msg.textContent = 'Não consegui ler este link. Confirma que copiaste o endereço secreto completo.'; s.list.pop(); await store.save('settings', s); return; }
      sh.close(); rerender();
    });
  }

  return { parse, refresh, on, cardHTML, onAct };
})();
