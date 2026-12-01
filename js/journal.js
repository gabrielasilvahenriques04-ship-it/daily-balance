/* =========================================================
   DIÁRIO: uma pequena entrada por dia
   - Uma pergunta por dia (reflexão suave, estilo TCC), que se
     pode trocar por outra.
   - Humor do dia em 5 níveis, uma ou duas linhas e uma foto.
   - "O teu ano": cada dia é um pontinho colorido pelo humor.
   - "Neste dia": o que escreveste na mesma data noutros anos,
     há um mês e há uma semana.
   Privado: as entradas ficam só neste telemóvel (IndexedDB),
   tal como o resto da app. Nada é enviado para fora.
   Cada entrada usa o próprio dia como id (AAAA-MM-DD).
   ========================================================= */
window.DB = window.DB || {};

DB.journal = (function () {
  const { store, ui } = DB;
  const { esc } = ui;
  const COL = 'journal';

  /* ---------- Humor ---------- */
  const MOODS = [
    { v: 1, label: 'Muito difícil', color: '#4F7590', mouth: 'M9 16.2c1.8-1.6 4.2-1.6 6 0' },
    { v: 2, label: 'Difícil', color: '#A6C9DD', mouth: 'M9.2 15.6c1.7-.8 3.9-.8 5.6 0' },
    { v: 3, label: 'Assim-assim', color: '#EFC86A', mouth: 'M9.3 15.2h5.4' },
    { v: 4, label: 'Bem', color: '#E098AC', mouth: 'M9.2 14.6c1.7 1 3.9 1 5.6 0' },
    { v: 5, label: 'Muito bem', color: '#68002C', mouth: 'M8.8 14c1.8 2.4 4.6 2.4 6.4 0' },
  ];
  const mood = v => MOODS.find(m => m.v === v) || null;
  const face = (m, size = 30) => {
    const ink = m.v === 5 || m.v === 1 ? '#FFF8D5' : '#441910';
    return `<svg class="jr-face" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10.5" fill="${m.color}"/>
      <circle cx="9" cy="10.2" r="1.1" fill="${ink}"/><circle cx="15" cy="10.2" r="1.1" fill="${ink}"/>
      <path d="${m.mouth}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round"/></svg>`;
  };

  /* ---------- Perguntas do dia ---------- */
  const PROMPTS = [
    'O que te fez sorrir hoje?',
    'Uma coisa pequena que correu bem hoje.',
    'Que pensamento se repetiu hoje? Que outra forma havia de o ver?',
    'O que sentiste no corpo hoje, e o que te estava a dizer?',
    'Que momento te deixou mais sensível hoje? Do que precisavas?',
    'Pelo que estás grata hoje?',
    'O que fizeste hoje só por ti?',
    'Se uma amiga tivesse tido o teu dia, o que lhe dirias?',
    'Que limite respeitaste hoje, ou gostavas de ter respeitado?',
    'O que te deu energia hoje? E o que te tirou energia?',
    'Qual foi o momento mais calmo do dia?',
    'Que emoção esteve mais presente hoje? De 0 a 10, com que força?',
    'O que aprendeste sobre ti hoje?',
    'O que queres levar contigo para amanhã?',
    'O que estava fora do teu controlo hoje? E o que estava nas tuas mãos?',
    'Que pormenor bonito reparaste hoje (uma luz, um som, um cheiro)?',
    'O que precisas de ouvir neste momento?',
    'Uma frase para resumir o dia.',
    'O que te preocupou hoje? Que provas tens a favor e contra?',
    'Com quem te sentiste bem hoje?',
    'Que pausa fizeste hoje, ou podias ter feito?',
    'De que te orgulhas hoje, mesmo que seja pequeno?',
  ];
  const dayIndex = key => { const d = DB.keyToDate(key); return Math.round((d - new Date(d.getFullYear(), 0, 0)) / 864e5); };
  const promptFor = key => PROMPTS[(dayIndex(key) + d0(key)) % PROMPTS.length];
  const d0 = key => Number(key.slice(0, 4)) * 7;   // muda a ordem de ano para ano

  /* ---------- Fotos ---------- */
  function compress(file, max = 900, q = 0.74) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res(c.toDataURL('image/jpeg', q));
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); };
      img.src = url;
    });
  }
  const okPhoto = p => typeof p === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(p);

  /* ---------- Dados ---------- */
  const today = () => DB.todayKey();
  const all = async () => (await store.all(COL)).filter(e => e && e.date);
  const isEmpty = e => !e || (!e.mood && !(e.text || '').trim() && !e.photo);

  function streak(map) {
    let k = today();
    if (!map.has(k)) k = DB.shiftKey(k, -1);
    let n = 0;
    while (map.has(k)) { n++; k = DB.shiftKey(k, -1); }
    return n;
  }
  const niceDate = key => {
    const d = DB.keyToDate(key);
    const s = d.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const when = key => {
    const t = today();
    if (key === t) return 'Hoje';
    if (key === DB.shiftKey(t, -1)) return 'Ontem';
    return niceDate(key) + (key.slice(0, 4) !== t.slice(0, 4) ? ' de ' + key.slice(0, 4) : '');
  };

  /* ---------- Ecrã Diário ---------- */
  let year = null;
  let view = null;
  let draft = null;          // o que está a ser escrito hoje (para não se perder ao redesenhar)

  async function render(el) {
    view = el || view;
    const list = await all();
    const map = new Map(list.map(e => [e.date, e]));
    const t = today();
    year = year || Number(t.slice(0, 4));
    const e = map.get(t);
    if (!draft || draft.date !== t) draft = { date: t, mood: e ? e.mood || null : null, text: e ? e.text || '' : '', photo: e ? e.photo || null : null, prompt: e && e.prompt ? e.prompt : promptFor(t), saved: !!e };

    // Neste dia: mesma data noutros anos, há um mês, há uma semana
    const md = t.slice(5);
    const past = list.filter(x => x.date.slice(5) === md && x.date < t).sort((a, b) => (a.date < b.date ? 1 : -1))
      .map(x => ({ e: x, tag: `Há ${Number(t.slice(0, 4)) - Number(x.date.slice(0, 4))} ${Number(t.slice(0, 4)) - Number(x.date.slice(0, 4)) === 1 ? 'ano' : 'anos'}` }));
    const month = (() => { const d = DB.keyToDate(t); d.setMonth(d.getMonth() - 1); return DB.todayKey(d); })();
    if (map.has(month)) past.push({ e: map.get(month), tag: 'Há um mês' });
    if (map.has(DB.shiftKey(t, -7))) past.push({ e: map.get(DB.shiftKey(t, -7)), tag: 'Há uma semana' });

    const inYear = list.filter(x => x.date.startsWith(year + '-'));
    const moodsYear = inYear.filter(x => x.mood);
    const top = MOODS.map(m => ({ m, n: moodsYear.filter(x => x.mood === m.v).length })).sort((a, b) => b.n - a.n)[0];
    const recent = [...list].sort((a, b) => (a.date < b.date ? 1 : -1)).filter(x => x.date !== t).slice(0, 8);
    const d = ui.longDate();

    view.onclick = null;
    view.innerHTML = `
      <header class="top jr-top">
        <p class="weekday">${esc(d.weekday)}, ${esc(d.day)}</p>
        <h1 class="dash-title">Diário <span aria-hidden="true">✿</span></h1>
        <p class="dash-quote">Uma linha por dia chega. Daqui a um ano vais gostar de a ler.</p>
      </header>
      ${DB.persistent ? '' : '<p class="demo-note">Pré-visualização: os dados não ficam guardados depois de fechar.</p>'}

      <section class="card jr-today" aria-label="Entrada de hoje">
        <div class="row-between"><h2>Hoje</h2><span class="muted jr-saved" id="jr-saved">${draft.saved ? 'Guardado' : ''}</span></div>
        <div class="jr-prompt">
          <p id="jr-prompt">${esc(draft.prompt)}</p>
          <button type="button" class="link-btn" data-act="next-prompt">Outra pergunta</button>
        </div>
        <div class="jr-moods" role="group" aria-label="Como te sentes hoje?">
          ${MOODS.map(m => `<button type="button" class="jr-mood" data-mood="${m.v}" aria-pressed="${draft.mood === m.v}">${face(m, 34)}<span>${esc(m.label)}</span></button>`).join('')}
        </div>
        <label class="lbl jr-lbl"><span class="sr-only">O teu dia</span>
          <textarea class="field area jr-text" id="jr-text" rows="3" placeholder="Escreve uma ou duas linhas…">${esc(draft.text)}</textarea></label>
        <div class="jr-photo" id="jr-photo">${photoBlock(draft.photo)}</div>
        <button type="button" class="btn full" data-act="save">${draft.saved ? 'Guardar alterações' : 'Guardar o dia'}</button>
      </section>

      <section class="card jr-onthisday" aria-label="Neste dia">
        <h2>Neste dia</h2>
        ${past.length ? `<ul class="jr-list">${past.map(p => entryRow(p.e, p.tag)).join('')}</ul>`
          : `<p class="muted">Quando tiveres mais dias escritos, aqui aparece o que escreveste há uma semana, há um mês e, para o ano, neste mesmo dia.</p>`}
      </section>

      <section class="card jr-year" aria-label="O teu ano">
        <div class="row-between">
          <h2>O teu ano</h2>
          <div class="jr-yearnav">
            <button type="button" class="icon-btn" data-act="year-prev" aria-label="Ano anterior">‹</button>
            <b class="num">${year}</b>
            <button type="button" class="icon-btn" data-act="year-next" aria-label="Ano seguinte" ${year >= Number(t.slice(0, 4)) ? 'disabled' : ''}>›</button>
          </div>
        </div>
        <div class="jr-kpis">
          <div><b class="num">${inYear.length}</b><span>dias escritos</span></div>
          <div><b class="num">${streak(map)}</b><span>${streak(map) === 1 ? 'dia seguido' : 'dias seguidos'}</span></div>
          <div>${top && top.n ? face(top.m, 26) : '<b>–</b>'}<span>${top && top.n ? esc(top.m.label) : 'humor mais comum'}</span></div>
        </div>
        ${yearGrid(year, map)}
        <ul class="jr-legend" aria-label="Legenda">${MOODS.map(m => `<li><i style="background:${m.color}"></i>${esc(m.label)}</li>`).join('')}
          <li><i class="jr-nomood"></i>Sem humor</li></ul>
        <p class="muted small-note">Toca num dia para ler ou escrever.</p>
      </section>

      ${recent.length ? `<section class="card" aria-label="Últimos dias">
        <h2>Últimos dias</h2>
        <ul class="jr-list">${recent.map(x => entryRow(x, when(x.date))).join('')}</ul>
      </section>` : ''}

      <p class="muted small-note jr-private">O diário fica só neste telemóvel. Entra na cópia de segurança da app, se a fizeres.</p>
    `;
    bind(map);
  }

  function photoBlock(photo) {
    return `${okPhoto(photo) ? `<img src="${photo}" alt="Foto do dia">` : ''}
      <div class="jr-photo-btns">
        <label class="btn ghost jr-photo-btn"><input type="file" accept="image/*" data-file hidden><span>${okPhoto(photo) ? 'Trocar foto' : 'Juntar foto'}</span></label>
        ${okPhoto(photo) ? '<button type="button" class="link-btn" data-act="no-photo">Tirar a foto</button>' : ''}
      </div>`;
  }

  function entryRow(e, tag) {
    const m = mood(e.mood);
    return `<li><button type="button" class="jr-row" data-day="${esc(e.date)}">
      <span class="jr-row-face">${m ? face(m, 30) : '<i class="jr-nomood big"></i>'}</span>
      <span class="jr-row-main"><b>${esc(tag)}</b>
        <span class="jr-row-text">${esc((e.text || '').trim() || (m ? m.label : 'Só foto'))}</span></span>
      ${okPhoto(e.photo) ? `<img class="jr-row-img" src="${e.photo}" alt="">` : ''}
    </button></li>`;
  }

  /* Grelha do ano: 12 colunas (meses) × 31 linhas (dias) */
  function yearGrid(y, map) {
    const t = today();
    const M = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
    let cells = '<span></span>' + M.map(l => `<span class="jr-gh">${l}</span>`).join('');
    for (let day = 1; day <= 31; day++) {
      cells += `<span class="jr-gd num">${day % 5 === 0 || day === 1 ? day : ''}</span>`;
      for (let mo = 0; mo < 12; mo++) {
        const dt = new Date(y, mo, day);
        if (dt.getMonth() !== mo) { cells += '<span></span>'; continue; }
        const k = DB.todayKey(dt), e = map.get(k), m = e && mood(e.mood);
        const cls = k > t ? 'fut' : k === t ? 'today' : '';
        cells += k > t ? `<span class="jr-cell fut"></span>`
          : `<button type="button" class="jr-cell ${cls}${e && !m ? ' nomood' : ''}${e ? ' has' : ''}" data-day="${k}"
              ${m ? `style="background:${m.color}"` : ''} aria-label="${esc(niceDate(k))}${m ? ', ' + esc(m.label) : e ? ', escrito' : ''}"></button>`;
      }
    }
    return `<div class="jr-grid">${cells}</div>`;
  }

  async function save() {
    const text = view.querySelector('#jr-text').value;
    draft.text = text;
    const old = await store.get(COL, draft.date);
    if (isEmpty(draft)) {
      if (old) await store.remove(COL, draft.date);
      draft.saved = false;
    } else {
      await store.save(COL, { ...(old || {}), id: draft.date, date: draft.date, mood: draft.mood, text: text.trim(), photo: draft.photo, prompt: draft.prompt });
      draft.saved = true;
    }
    await render();
    const s = view.querySelector('#jr-saved');
    if (s) { s.textContent = draft.saved ? 'Guardado ✓' : 'Apagado'; s.classList.add('flash'); }
  }

  function bind(map) {
    const v = view;
    v.querySelector('#jr-text').addEventListener('input', e => { draft.text = e.target.value; });
    v.querySelector('#jr-photo').addEventListener('change', async e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      try { draft.photo = await compress(f); } catch (err) { return; }
      v.querySelector('#jr-photo').innerHTML = photoBlock(draft.photo);
    });
    v.onclick = async e => {
      const b = e.target.closest('[data-act],[data-mood],[data-day]');
      if (!b) return;
      if (b.dataset.mood) {
        const m = Number(b.dataset.mood);
        draft.mood = draft.mood === m ? null : m;
        v.querySelectorAll('.jr-mood').forEach(x => x.setAttribute('aria-pressed', String(Number(x.dataset.mood) === draft.mood)));
        return;
      }
      if (b.dataset.day) return b.dataset.day === today() ? v.querySelector('#jr-text').focus() : openDay(b.dataset.day);
      const a = b.dataset.act;
      if (a === 'save') return save();
      if (a === 'next-prompt') {
        const i = PROMPTS.indexOf(draft.prompt);
        draft.prompt = PROMPTS[(i + 1) % PROMPTS.length];
        v.querySelector('#jr-prompt').textContent = draft.prompt;
        return;
      }
      if (a === 'no-photo') { draft.photo = null; v.querySelector('#jr-photo').innerHTML = photoBlock(null); return; }
      if (a === 'year-prev') { year--; return render(); }
      if (a === 'year-next') { year++; return render(); }
    };
  }

  /* ---------- Ler / escrever outro dia ---------- */
  async function openDay(key, after) {
    const e = await store.get(COL, key);
    const m = e && mood(e.mood);
    if (e) {
      const sh = ui.sheet(`
        <p class="weekday">${esc(when(key))}</p>
        <h2 class="sheet-title jr-sheet-title">${m ? face(m, 30) : ''}<span>${m ? esc(m.label) : 'O teu dia'}</span></h2>
        ${e.prompt ? `<p class="jr-sheet-prompt">${esc(e.prompt)}</p>` : ''}
        ${(e.text || '').trim() ? `<p class="jr-sheet-text">${esc(e.text)}</p>` : ''}
        ${okPhoto(e.photo) ? `<img class="jr-sheet-img" src="${e.photo}" alt="Foto do dia">` : ''}
        <div class="sheet-actions">
          <button type="button" class="btn ghost" data-close>Fechar</button>
          <button type="button" class="btn" data-edit>Editar</button>
        </div>`);
      sh.el.querySelector('[data-edit]').addEventListener('click', () => editDay(key, e, after));
      return;
    }
    return editDay(key, null, after);
  }

  function editDay(key, e, after) {
    let md = e ? e.mood || null : null, photo = e ? e.photo || null : null;
    let prompt = e && e.prompt ? e.prompt : promptFor(key);
    const sh = ui.sheet(`
      <p class="weekday">${esc(when(key))}</p>
      <h2 class="sheet-title">${e ? 'Editar o dia' : 'Escrever sobre este dia'}</h2>
      <div class="jr-prompt"><p id="jd-prompt">${esc(prompt)}</p><button type="button" class="link-btn" data-act="next-prompt">Outra pergunta</button></div>
      <div class="jr-moods" role="group" aria-label="Como te sentiste?">
        ${MOODS.map(m => `<button type="button" class="jr-mood" data-mood="${m.v}" aria-pressed="${md === m.v}">${face(m, 34)}<span>${esc(m.label)}</span></button>`).join('')}
      </div>
      <textarea class="field area" id="jd-text" rows="4" placeholder="Escreve uma ou duas linhas…">${esc(e ? e.text || '' : '')}</textarea>
      <div class="jr-photo" id="jd-photo">${photoBlock(photo)}</div>
      <div class="sheet-actions">
        ${e ? '<button type="button" class="btn danger-ghost" data-act="del">Apagar</button>' : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
        <button type="button" class="btn" data-act="save">Guardar</button>
      </div>`);
    const $ = q => sh.el.querySelector(q);
    $('#jd-photo').addEventListener('change', async ev => {
      const f = ev.target.files && ev.target.files[0]; if (!f) return;
      try { photo = await compress(f); } catch (err) { return; }
      $('#jd-photo').innerHTML = photoBlock(photo);
    });
    const done = () => { sh.close(); if (key === today()) draft = null; return after ? after() : render(); };
    sh.el.addEventListener('click', async ev => {
      const b = ev.target.closest('[data-act],[data-mood]'); if (!b) return;
      if (b.dataset.mood) {
        const v = Number(b.dataset.mood); md = md === v ? null : v;
        sh.el.querySelectorAll('.jr-mood').forEach(x => x.setAttribute('aria-pressed', String(Number(x.dataset.mood) === md)));
        return;
      }
      const a = b.dataset.act;
      if (a === 'next-prompt') { prompt = PROMPTS[(PROMPTS.indexOf(prompt) + 1) % PROMPTS.length]; $('#jd-prompt').textContent = prompt; }
      if (a === 'no-photo') { photo = null; $('#jd-photo').innerHTML = photoBlock(null); }
      if (a === 'del') {
        if (!(await ui.confirm('Apagar este dia?', 'O texto, o humor e a foto deste dia deixam de existir.'))) return;
        await store.remove(COL, key); return done();
      }
      if (a === 'save') {
        const rec = { id: key, date: key, mood: md, text: $('#jd-text').value.trim(), photo, prompt };
        if (isEmpty(rec)) { if (e) await store.remove(COL, key); }
        else await store.save(COL, { ...(e || {}), ...rec });
        return done();
      }
    });
  }

  /* ---------- Cartão no ecrã Hoje ---------- */
  async function todayCardHTML() {
    const t = today();
    const list = await all();
    const map = new Map(list.map(e => [e.date, e]));
    const e = map.get(t), m = e && mood(e.mood);
    const days = Array.from({ length: 14 }, (_, i) => DB.shiftKey(t, i - 13));
    return `
      <a class="card tap jr-dash" href="#diario" aria-label="Diário">
        <div class="row-between"><div class="dash-tile-head"><span class="dash-ico tone-pink" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 3.5h10.5a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H6Z"/><path d="M6 3.5v17M9.5 8h5M9.5 11.5h5"/></svg></span><h2>Diário</h2></div>
          ${streak(map) > 1 ? `<span class="pill num">${streak(map)} dias seguidos</span>` : ''}</div>
        ${e ? `<div class="jr-dash-entry">${m ? face(m, 34) : ''}<p>${esc((e.text || '').trim() || (m ? m.label : 'Dia guardado'))}</p></div>`
          : `<p class="jr-dash-prompt">${esc(promptFor(t))}</p>`}
        <div class="jr-strip" aria-label="Humor dos últimos 14 dias">${days.map(k => {
          const x = map.get(k), mm = x && mood(x.mood);
          return `<i class="${x ? (mm ? '' : 'nomood') : 'none'}${k === t ? ' today' : ''}" ${mm ? `style="background:${mm.color}"` : ''}></i>`;
        }).join('')}</div>
        <span class="card-link">${e ? 'Abrir o diário' : 'Escrever o dia'}</span>
      </a>`;
  }

  return { render: el => render(el), todayCardHTML, MOODS, mood };
})();
