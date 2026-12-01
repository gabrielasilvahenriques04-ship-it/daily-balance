/* =========================================================
   CANTINHO DOS LIVROS
   - Escreve-se o nome do livro e a app procura a capa e o número
     de páginas (Open Library e Google Books, sem conta nem chave).
   - Regista-se o que se leu ("li hoje 20 páginas" ou "estou na
     página 140") e a app diz logo quantas páginas faltam.
   - A ler agora, Quero ler e a Estante dos livros terminados.
   Usa a coleção "books" (a mesma da Leitura nos Hábitos) e os
   registos de "reading": as páginas lidas de um livro são
   startPage + a soma das páginas registadas. Assim o objetivo
   diário de leitura continua a contar como antes.
   A capa é guardada no telemóvel (reduzida) sempre que possível.
   Só o título escrito é enviado para a pesquisa; mais nada.
   ========================================================= */
window.DB = window.DB || {};

DB.books = (function () {
  const { store, calc, ui } = DB;
  const { n0, esc, inputVal } = ui;

  let view = null;
  const status = b => b.status || 'reading';
  const isActive = b => !b.archived && status(b) === 'reading';
  /* livros a ler, o mais recentemente mexido primeiro (livro editado ou páginas registadas) */
  const byRecent = (list, entries) => {
    const last = {};
    entries.forEach(e => { if ((e.createdAt || '') > (last[e.bookId] || '')) last[e.bookId] = e.createdAt; });
    const t = b => [b.updatedAt || '', last[b.id] || ''].sort()[1];
    return list.sort((a, c) => (t(a) < t(c) ? 1 : -1));
  };

  /* ---------- Contas ---------- */
  function progress(b, entries) {
    const mine = entries.filter(e => e.bookId === b.id);
    const logged = mine.reduce((s, e) => s + (e.pages || 0), 0);
    const total = b.totalPages || 0;
    const read = Math.max(0, (b.startPage || 0) + logged);
    const page = total ? Math.min(read, total) : read;
    const left = total ? Math.max(0, total - read) : null;
    // ritmo: páginas por dia nos últimos 14 dias (só se houve leitura)
    const t = DB.todayKey(), from = DB.shiftKey(t, -13);
    const recent = mine.filter(e => e.date >= from && e.date <= t).reduce((s, e) => s + (e.pages || 0), 0);
    const perDay = recent / 14;
    const daysLeft = left && perDay > 0 ? Math.ceil(left / perDay) : null;
    const today = mine.filter(e => e.date === t).reduce((s, e) => s + (e.pages || 0), 0);
    return { page, total, left, pct: total ? Math.min(1, read / total) : 0, today, daysLeft };
  }

  /* ---------- Capas ---------- */
  const TINTS = ['#68002C', '#D9668A', '#6FA3C2', '#6E8A4E', '#C58A2E', '#8C5A4A'];
  const tint = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return TINTS[h % TINTS.length]; };
  /* Capa: imagem por cima de uma capa de cor com o título (aparece se a imagem não abrir) */
  function cover(b, cls = '') {
    const img = b.cover ? `<img src="${esc(b.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
    return `<span class="bk-cover ${cls}" style="--tint:${tint(b.title)}" aria-hidden="true"><span class="bk-cover-t">${esc(b.title)}</span>${img}</span>`;
  }

  /* Guardar a capa no próprio telemóvel (para aparecer sem internet) */
  function shrink(src, max = 420, q = 0.8) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          if (img.naturalWidth < 20) return rej(new Error('vazia'));   // Open Library devolve 1×1 quando não há capa
          const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
          const c = document.createElement('canvas');
          c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          res(c.toDataURL('image/jpeg', q));
        } catch (err) { rej(err); }
      };
      img.onerror = () => rej(new Error('img'));
      img.src = src;
    });
  }
  const keepCover = url => !url || url.startsWith('data:') ? Promise.resolve(url || null)
    : Promise.race([shrink(url), new Promise((_, r) => setTimeout(() => r(new Error('tempo')), 8000))]).catch(() => url);
  const fileCover = file => new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    shrink(url).then(v => { URL.revokeObjectURL(url); res(v); }, e => { URL.revokeObjectURL(url); rej(e); });
  });

  /* ---------- Pesquisa (Open Library + Google Books) ---------- */
  const withTimeout = (url, ms = 9000) => {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
    return fetch(url, { signal: ctl.signal }).then(r => r.ok ? r.json() : null).catch(() => null).finally(() => clearTimeout(t));
  };
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  async function search(q) {
    const enc = encodeURIComponent(q);
    const [g, ol] = await Promise.all([
      withTimeout(`https://www.googleapis.com/books/v1/volumes?q=${enc}&maxResults=15&printType=books&fields=items(id,volumeInfo(title,subtitle,authors,pageCount,imageLinks,language))`),
      withTimeout(`https://openlibrary.org/search.json?q=${enc}&limit=12&fields=key,title,author_name,cover_i,number_of_pages_median,language`),
    ]);
    const out = [];
    ((g && g.items) || []).forEach(it => {
      const v = it.volumeInfo || {}, im = v.imageLinks || {};
      const src = im.thumbnail || im.smallThumbnail;
      out.push({ title: v.title || '', author: (v.authors || []).join(', '), pages: v.pageCount || null, lang: v.language,
        cover: src ? src.replace(/^http:/, 'https:').replace('&edge=curl', '') : null });
    });
    ((ol && ol.docs) || []).forEach(d => out.push({ title: d.title || '', author: (d.author_name || []).slice(0, 2).join(', '),
      pages: d.number_of_pages_median || null, lang: (d.language || []).includes('por') ? 'pt' : '',
      cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : null }));
    // juntar repetidos (mesmo título e autor): fica o que tem capa e páginas
    const seen = new Map();
    out.filter(r => r.title).forEach(r => {
      const k = norm(r.title) + '|' + norm(r.author).split(' ')[0];
      const o = seen.get(k);
      if (!o) seen.set(k, r);
      else { o.cover = o.cover || r.cover; o.pages = o.pages || r.pages; }
    });
    const score = r => (r.cover ? 2 : 0) + (r.pages ? 1 : 0) + (r.lang === 'pt' ? 1 : 0);
    return { results: [...seen.values()].sort((a, b) => score(b) - score(a)).slice(0, 14), failed: !g && !ol };
  }

  function searchSheet(q, after) {
    const sh = ui.sheet(`
      <h2 class="sheet-title">Procurar livro</h2>
      <form class="bk-search in-sheet" id="bs-form" role="search">
        <input class="field" id="bs-q" type="search" enterkeyhint="search" autocomplete="off" placeholder="Nome do livro ou autor" value="${esc(q || '')}">
        <button type="submit" class="bk-search-btn" aria-label="Procurar">${SEARCH_ICO}</button>
      </form>
      <div id="bs-out" class="bk-results" aria-live="polite"></div>
      <button type="button" class="link-btn bk-manual" id="bs-manual">Não encontras? Adicionar à mão</button>`);
    const $ = s => sh.el.querySelector(s);
    const run = async () => {
      const text = $('#bs-q').value.trim();
      if (!text) return $('#bs-q').focus();
      $('#bs-out').innerHTML = '<p class="muted bk-wait">A procurar capas…</p>';
      const { results, failed } = await search(text);
      if (!sh.el.isConnected) return;
      if (!results.length) {
        $('#bs-out').innerHTML = `<p class="muted bk-wait">${failed ? 'Sem ligação à internet. Podes adicionar o livro à mão e tirar uma foto à capa.' : 'Não encontrei esse livro. Experimenta escrever também o autor, ou adiciona-o à mão.'}</p>`;
        return;
      }
      $('#bs-out').innerHTML = `<ul class="bk-res-list">${results.map((r, i) => `<li><button type="button" class="bk-res" data-i="${i}">
        ${cover(r, 'sm')}<span class="bk-res-main"><b>${esc(r.title)}</b><span class="muted">${esc(r.author || 'Autor desconhecido')}</span>
        <span class="muted num">${r.pages ? n0(r.pages) + ' páginas' : 'páginas por confirmar'}</span></span></button></li>`).join('')}</ul>`;
      $('#bs-out').onclick = e => { const b = e.target.closest('.bk-res'); if (b) addForm(results[Number(b.dataset.i)], after); };
    };
    $('#bs-form').addEventListener('submit', e => { e.preventDefault(); $('#bs-q').blur(); run(); });
    $('#bs-manual').addEventListener('click', () => addForm({ title: $('#bs-q').value.trim(), author: '', pages: null, cover: null }, after));
    if (q) run(); else setTimeout(() => $('#bs-q').focus(), 250);
    return sh;
  }

  /* ---------- Adicionar e editar ---------- */
  const STATUS = [['reading', 'A ler'], ['want', 'Quero ler'], ['done', 'Já li']];
  function bookFields(b, isNew) {
    const st = status(b);
    return `
      <div class="bk-form-top">
        <label class="bk-cover-pick" aria-label="Mudar a capa">${cover(b, 'md')}<input type="file" accept="image/*" id="bf-file" hidden><span>Mudar capa</span></label>
        <div class="bk-form-fields">
          <label class="lbl"><span>Título</span><input class="field" id="bf-title" autocomplete="off" value="${esc(b.title || '')}"></label>
          <label class="lbl"><span>Autor <span class="muted">(opcional)</span></span><input class="field" id="bf-author" autocomplete="off" value="${esc(b.author || '')}"></label>
        </div>
      </div>
      <div class="seg" role="group" aria-label="Estado">${STATUS.map(([k, l]) => `<button type="button" data-st="${k}" aria-pressed="${st === k}">${l}</button>`).join('')}</div>
      <div class="grid2">
        <label class="lbl"><span>Total de páginas</span><input class="field" id="bf-total" inputmode="numeric" value="${inputVal(b.totalPages)}" placeholder="ex.: 320"></label>
        <label class="lbl" id="bf-start-l"><span>${isNew ? 'Já vou na página' : 'Comecei na página'}</span><input class="field" id="bf-start" inputmode="numeric" value="${inputVal(b.startPage || 0)}"></label>
      </div>
      <label class="lbl"><span>Objetivo diário <span class="muted">(${esc(b.goal ? b.goal.unit : 'páginas')})</span></span><input class="field" id="bf-goal" inputmode="numeric" value="${inputVal(b.goal ? b.goal.amount : 20)}"></label>`;
  }
  function bindFields(sh, b) {
    const $ = s => sh.el.querySelector(s);
    let st = status(b), pic = b.cover || null;
    sh.el.querySelectorAll('[data-st]').forEach(x => x.addEventListener('click', () => {
      st = x.dataset.st; sh.el.querySelectorAll('[data-st]').forEach(y => y.setAttribute('aria-pressed', String(y === x)));
    }));
    $('#bf-file').addEventListener('change', async e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      try { pic = await fileCover(f); $('.bk-cover-pick .bk-cover').outerHTML = cover({ ...b, title: $('#bf-title').value, cover: pic }, 'md'); } catch (err) { /* foto que não abre */ }
    });
    return {
      read(fail) {
        const title = $('#bf-title').value.trim();
        const total = $('#bf-total').value.trim() === '' ? null : calc.parse($('#bf-total').value);
        const start = $('#bf-start').value.trim() === '' ? 0 : calc.parse($('#bf-start').value);
        const goal = calc.parse($('#bf-goal').value);
        if (!title) return fail('Indica o título do livro.');
        if (total != null && !(total > 0)) return fail('O total de páginas tem de ser um número maior que zero.');
        if (!(start >= 0)) return fail('A página tem de ser um número.');
        if (total && start > total) return fail('A página não pode passar do total do livro.');
        if (!(goal > 0)) return fail('Indica o objetivo diário (maior que zero).');
        return { title, author: $('#bf-author').value.trim(), totalPages: total ? Math.round(total) : null, startPage: Math.round(start),
          goal: { amount: goal, unit: (b.goal && b.goal.unit) || 'páginas' }, status: st, cover: pic };
      },
    };
  }

  function addForm(r, after) {
    const b = { title: r.title, author: r.author, totalPages: r.pages, cover: r.cover, status: 'reading', startPage: 0 };
    const sh = ui.sheet(`
      <h2 class="sheet-title">Adicionar livro</h2>
      <form id="bf-form" novalidate class="bk-form">
        ${bookFields(b, true)}
        <p class="error" id="bf-err" hidden></p>
        <div class="sheet-actions">
          <button type="button" class="btn ghost" data-close>Cancelar</button>
          <button type="submit" class="btn">Adicionar</button>
        </div>
      </form>`);
    const $ = s => sh.el.querySelector(s);
    const f = bindFields(sh, b);
    $('#bf-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const v = f.read(m => { $('#bf-err').textContent = m; $('#bf-err').hidden = false; });
      if (!v) return;
      const btn = $('#bf-form button[type=submit]'); btn.disabled = true; btn.textContent = 'A guardar a capa…';
      v.cover = await keepCover(v.cover);
      if (v.status === 'done') { v.finishedOn = DB.todayKey(); if (v.totalPages) v.startPage = v.totalPages; }
      await store.save('books', v);
      sh.close(); after ? after() : rerender();
    });
  }

  async function detail(id, after) {
    const b = await store.get('books', id); if (!b) return;
    const entries = (await store.all('reading')).filter(e => e.bookId === id).sort((a, c) => (a.date < c.date ? 1 : -1));
    const p = progress(b, entries);
    const sh = ui.sheet(`
      <h2 class="sheet-title">Editar livro</h2>
      <form id="bf-form" novalidate class="bk-form">
        ${bookFields(b, false)}
        <p class="muted bk-now">Vais na página <b class="num">${n0(p.page)}</b>${p.total ? ` de ${n0(p.total)}` : ''}${entries.length ? ` · ${entries.length} ${entries.length === 1 ? 'registo' : 'registos'} de leitura` : ''}.</p>
        <p class="error" id="bf-err" hidden></p>
        <div class="sheet-actions">
          <button type="button" class="btn danger-ghost" id="bf-del">Eliminar</button>
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = s => sh.el.querySelector(s);
    const f = bindFields(sh, b);
    const done = () => { sh.close(); after ? after() : rerender(); };
    $('#bf-del').addEventListener('click', async () => {
      if (await ui.confirm('Eliminar livro?', `“${b.title}” sai do cantinho. As leituras já registadas ficam no histórico.`)) {
        await store.save('books', { ...b, archived: true }); done();
      }
    });
    $('#bf-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const v = f.read(m => { $('#bf-err').textContent = m; $('#bf-err').hidden = false; });
      if (!v) return;
      if (v.status === 'done' && status(b) !== 'done') v.finishedOn = DB.todayKey();
      if (v.status !== 'done') v.finishedOn = null;
      await store.save('books', { ...b, ...v }); done();
    });
  }

  /* ---------- Registar páginas ---------- */
  async function logForm(id, after) {
    const b = await store.get('books', id); if (!b) return;
    const entries = await store.all('reading');
    const p = progress(b, entries);
    let mode = 'read';   // read: "li hoje X páginas" · page: "estou na página X"
    const sh = ui.sheet(`
      <div class="bk-log-head">${cover(b, 'sm')}<div><h2 class="sheet-title">${esc(b.title)}</h2>
        <p class="muted">Vais na página <b class="num">${n0(p.page)}</b>${p.total ? ` de ${n0(p.total)}` : ''}</p></div></div>
      <form id="bl-form" novalidate class="bk-form">
        <div class="seg two" role="group" aria-label="Como queres registar">
          <button type="button" data-m="read" aria-pressed="true">Li hoje</button>
          <button type="button" data-m="page" aria-pressed="false">Estou na página</button>
        </div>
        <label class="lbl"><span id="bl-lbl">Páginas que leste hoje</span><input class="field bk-big" id="bl-n" inputmode="numeric" autocomplete="off"></label>
        <div class="bk-chips" id="bl-chips">${[5, 10, 20, 30, 50].map(n => `<button type="button" class="bk-chip" data-add="${n}">+${n}</button>`).join('')}</div>
        <p class="bk-preview" id="bl-prev" aria-live="polite"></p>
        <p class="error" id="bl-err" hidden></p>
        <div class="sheet-actions">
          <button type="button" class="btn ghost" data-close>Cancelar</button>
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = s => sh.el.querySelector(s);
    const pagesFromInput = () => {
      const raw = $('#bl-n').value.trim(); if (raw === '') return null;
      const n = calc.parse(raw); if (!(n >= 0)) return NaN;
      return mode === 'read' ? Math.round(n) : Math.round(n) - p.page;
    };
    const preview = () => {
      const add = pagesFromInput(), el = $('#bl-prev');
      if (add == null || Number.isNaN(add) || add <= 0) { el.innerHTML = p.total ? `Faltam <b class="num">${n0(p.left)}</b> páginas.` : ''; return; }
      const nowPage = p.page + add;
      el.innerHTML = p.total
        ? (nowPage >= p.total ? `Ficas na página <b class="num">${n0(p.total)}</b>. Terminas o livro! ✿` : `Ficas na página <b class="num">${n0(nowPage)}</b> · faltam <b class="num">${n0(p.total - nowPage)}</b> páginas`)
        : `Ficas na página <b class="num">${n0(nowPage)}</b>`;
    };
    sh.el.querySelectorAll('[data-m]').forEach(x => x.addEventListener('click', () => {
      mode = x.dataset.m; sh.el.querySelectorAll('[data-m]').forEach(y => y.setAttribute('aria-pressed', String(y === x)));
      $('#bl-lbl').textContent = mode === 'read' ? 'Páginas que leste hoje' : 'Em que página vais agora?';
      $('#bl-chips').hidden = mode !== 'read';
      $('#bl-n').value = ''; $('#bl-n').placeholder = mode === 'page' ? `depois da ${n0(p.page)}` : ''; preview(); $('#bl-n').focus();
    }));
    $('#bl-chips').addEventListener('click', e => {
      const c = e.target.closest('[data-add]'); if (!c) return;
      const cur = calc.parse($('#bl-n').value) || 0; $('#bl-n').value = String(Math.round(cur + Number(c.dataset.add))); preview();
    });
    $('#bl-n').addEventListener('input', preview);
    preview();
    setTimeout(() => $('#bl-n').focus(), 250);
    $('#bl-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const fail = m => { $('#bl-err').textContent = m; $('#bl-err').hidden = false; };
      const add = pagesFromInput();
      if (add == null) return fail(mode === 'read' ? 'Escreve quantas páginas leste.' : 'Escreve a página em que vais.');
      if (Number.isNaN(add)) return fail('Tem de ser um número.');
      if (add <= 0) return fail(mode === 'read' ? 'Indica pelo menos uma página.' : `Já ias na página ${n0(p.page)}. Escreve uma página depois dessa.`);
      const pages = p.total ? Math.min(add, Math.max(1, p.total - p.page)) : add;
      await store.save('reading', { date: DB.todayKey(), bookId: b.id, pages, minutes: 0 });
      const finished = p.total && p.page + pages >= p.total;
      if (finished) await store.save('books', { ...b, status: 'done', finishedOn: DB.todayKey() });
      sh.close();
      if (finished) celebrate(b);
      after ? after() : rerender();
    });
  }

  function celebrate(b) {
    const sh = ui.sheet(`
      <div class="bk-yay">${cover(b, 'md')}
        <h2 class="sheet-title">Terminaste! ✿</h2>
        <p class="muted">“${esc(b.title)}” já está na tua estante.</p>
        <button type="button" class="btn full" data-close>Que bom</button>
      </div>`);
    return sh;
  }

  /* ---------- Ecrã ---------- */
  const SEARCH_ICO = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>';

  async function render(el) {
    view = el || view;
    const [books, entries] = await Promise.all([store.all('books'), store.all('reading')]);
    const live = books.filter(b => !b.archived);
    const reading = byRecent(live.filter(b => status(b) === 'reading'), entries);
    const want = live.filter(b => status(b) === 'want');
    const year = DB.todayKey().slice(0, 4), month = DB.todayKey().slice(0, 7);
    const done = live.filter(b => status(b) === 'done').sort((a, c) => ((a.finishedOn || '') < (c.finishedOn || '') ? 1 : -1));
    const doneYear = done.filter(b => (b.finishedOn || '').startsWith(year)).length;
    const monthPages = entries.filter(e => (e.date || '').startsWith(month)).reduce((s, e) => s + (e.pages || 0), 0);

    view.innerHTML = `
      <header class="dash-hero bk-top">
        <div>
          <p class="weekday">Os meus livros</p>
          <h1 class="dash-title">Cantinho dos livros <span aria-hidden="true">✿</span></h1>
          <p class="dash-quote">Uma página de cada vez.</p>
        </div>
      </header>

      <form class="bk-search" id="bk-search" role="search">
        <input class="field" id="bk-q" type="search" enterkeyhint="search" autocomplete="off" placeholder="Escreve o nome do livro" aria-label="Nome do livro">
        <button type="submit" class="bk-search-btn" aria-label="Procurar">${SEARCH_ICO}</button>
      </form>

      ${reading.length ? reading.map(b => readingCard(b, progress(b, entries))).join('') : `
        <section class="card bk-empty">
          <div class="bk-empty-books" aria-hidden="true"><i></i><i></i><i></i></div>
          <h2>${live.length ? 'Nenhum livro a ler agora' : 'O teu cantinho está à espera'}</h2>
          <p class="muted">Escreve o nome de um livro aqui em cima. A capa aparece sozinha e depois é só ir dizendo as páginas que leste.</p>
        </section>`}

      <dl class="bk-stats">
        <div><dt>Este mês</dt><dd class="num">${n0(monthPages)} <small>páginas</small></dd></div>
        <div><dt>Lidos em ${year}</dt><dd class="num">${doneYear} <small>${doneYear === 1 ? 'livro' : 'livros'}</small></dd></div>
      </dl>

      ${want.length ? `<section class="card bk-want">
        <h2>Quero ler</h2>
        <div class="bk-row">${want.map(b => `<button type="button" class="bk-mini" data-act="book" data-id="${esc(b.id)}">${cover(b, 'md')}<span>${esc(b.title)}</span></button>`).join('')}</div>
      </section>` : ''}

      <section class="card bk-shelf-card">
        <div class="row-between"><h2>A minha estante</h2>${done.length ? `<span class="pill num">${done.length}</span>` : ''}</div>
        ${done.length ? `<div class="bk-shelf">${done.map(b => `<button type="button" class="bk-on-shelf" data-act="book" data-id="${esc(b.id)}" aria-label="${esc(b.title)}">${cover(b, 'shelf')}</button>`).join('')}</div>
          <p class="muted bk-shelf-note">Os livros que terminas ficam aqui, do mais recente para o mais antigo.</p>`
          : '<p class="muted">Quando terminares um livro, ele vem para a estante.</p>'}
      </section>`;

    view.onclick = onClick;
    view.querySelector('#bk-search').addEventListener('submit', e => {
      e.preventDefault();
      const q = view.querySelector('#bk-q').value.trim();
      if (q) { view.querySelector('#bk-q').blur(); searchSheet(q); } else view.querySelector('#bk-q').focus();
    });
  }

  function readingCard(b, p) {
    const goal = b.goal ? b.goal.amount : 0;
    return `
      <section class="card bk-now-card">
        <button type="button" class="bk-now-cover" data-act="book" data-id="${esc(b.id)}" aria-label="Editar ${esc(b.title)}">${cover(b, 'lg')}</button>
        <div class="bk-now-main">
          <p class="bk-label">A ler agora</p>
          <h2 class="bk-title">${esc(b.title)}</h2>
          ${b.author ? `<p class="muted bk-author">${esc(b.author)}</p>` : ''}
          ${p.total ? `
            <div class="bk-bar" role="img" aria-label="${Math.round(p.pct * 100)}% lido"><span style="width:${p.pct * 100}%"></span></div>
            <p class="num bk-pages">p. ${n0(p.page)} de ${n0(p.total)} <span class="muted">· ${Math.round(p.pct * 100)}%</span></p>
            <p class="bk-left"><b class="num">${n0(p.left)}</b> ${p.left === 1 ? 'página' : 'páginas'} por ler</p>`
          : `<p class="num bk-pages">Página ${n0(p.page)}</p>
            <button type="button" class="link-btn bk-fix" data-act="book" data-id="${esc(b.id)}">Indicar o total de páginas</button>`}
          <p class="muted bk-sub num">Hoje: ${n0(p.today)}${goal ? ` / ${n0(goal)}` : ''} páginas${p.daysLeft ? ` · acabas em ~${n0(p.daysLeft)} ${p.daysLeft === 1 ? 'dia' : 'dias'}` : ''}</p>
        </div>
        <button type="button" class="btn full bk-log-btn" data-act="log" data-id="${esc(b.id)}">+ Já li mais páginas</button>
      </section>`;
  }

  function onClick(e) {
    const t = e.target.closest('[data-act]'); if (!t) return;
    if (t.dataset.act === 'book') return detail(t.dataset.id);
    if (t.dataset.act === 'log') return logForm(t.dataset.id);
  }
  const rerender = () => (location.hash === '#livros' && view ? render(view) : null);

  /* ---------- Cartão no ecrã Hoje ---------- */
  async function todayCardHTML() {
    const [books, entries] = await Promise.all([store.all('books'), store.all('reading')]);
    const reading = byRecent(books.filter(isActive), entries);
    const b = reading[0];
    const head = `<div class="dash-tile-head"><span class="dash-ico tone-pink" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 5.5c3-1 5.5-.6 8 1.2 2.5-1.8 5-2.2 8-1.2v13c-3-1-5.5-.6-8 1.2-2.5-1.8-5-2.2-8-1.2Z"/><path d="M12 6.7v13"/></svg></span><h2>Leitura</h2></div>`;
    if (!b) return `<a class="card tap bk-dash" href="#livros" aria-label="Cantinho dos livros">
        ${head}<p class="muted">Escreve o nome do livro que estás a ler e a capa aparece sozinha.</p>
        <span class="card-link">Abrir o cantinho dos livros</span></a>`;
    const p = progress(b, entries), goal = b.goal ? b.goal.amount : 0;
    return `<a class="card tap bk-dash" href="#livros" aria-label="Leitura: ${esc(b.title)}">
        ${cover(b, 'sm')}
        <div class="bk-dash-main">
          ${head}
          <p class="bk-dash-title">${esc(b.title)}</p>
          ${p.total ? `<div class="bk-bar"><span style="width:${p.pct * 100}%"></span></div>
            <p class="num bk-dash-line"><b>${n0(p.left)}</b> páginas por ler <span class="muted">· p. ${n0(p.page)}/${n0(p.total)}</span></p>`
            : `<p class="num bk-dash-line">Página <b>${n0(p.page)}</b></p>`}
          <p class="muted bk-dash-sub num">Hoje ${n0(p.today)}${goal ? `/${n0(goal)}` : ''} páginas${reading.length > 1 ? ` · +${reading.length - 1} ${reading.length === 2 ? 'livro' : 'livros'} a ler` : ''}</p>
        </div>
      </a>`;
  }

  return { render, todayCardHTML, detail, searchSheet, logForm, isActive, progress };
})();
