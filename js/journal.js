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

  /* ---------- Humor: cada humor tem a sua cor de tinta ---------- */
  const MOODS = [
    { v: 1, label: 'Muito difícil', color: '#3F6A87', seed: 'm1-b' },
    { v: 2, label: 'Difícil', color: '#6FA3C2', seed: 'm2-c' },
    { v: 3, label: 'Assim-assim', color: '#D9A21F', seed: 'm3-a' },
    { v: 4, label: 'Bem', color: '#D9668A', seed: 'm4-z' },
    { v: 5, label: 'Muito bem', color: '#68002C', seed: 'm5-d' },
  ];
  const NOMOOD = '#6E8A4E';   // dia escrito sem humor: flor verde
  const mood = v => MOODS.find(m => m.v === v) || null;

  /* ---------- Flores desenhadas à mão ----------
     Cada dia tem uma flor única, gerada a partir da própria data
     (o mesmo dia dá sempre a mesma flor). A cor vem do humor. */
  function rng(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const f1 = n => Math.round(n * 10) / 10;
  const flowerCache = new Map();
  function flowerSVG(seed, color, size = 24, cls = 'jr-flower') {
    const key = seed + color;
    if (!flowerCache.has(key)) flowerCache.set(key, flowerBody(seed, color));
    return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${flowerCache.get(key)}</svg>`;
  }
  function flowerBody(seed, c) {
    const r = rng(seed), R = (a, b) => a + r() * (b - a), pick = a => a[Math.floor(r() * a.length)];
    const hx = f1(R(9.5, 14.5)), hy = f1(R(7, 9.5));          // onde fica a flor
    const bx = f1(R(10.5, 13.5)), by = 23;                     // base do caule
    const cx = f1((hx + bx) / 2 + R(-3, 3)), cy = f1((hy + by) / 2);
    const stroke = `fill="none" stroke="${c}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"`;
    let out = '';
    const fixed = { m1: 'bell', m2: 'spiral', m3: 'round', m4: 'daisy', m5: 'cluster' }[seed.slice(0, 2)];
    const type = fixed || pick(['daisy', 'daisy', 'round', 'tulip', 'bell', 'star', 'sprig', 'cluster', 'spiral']);
    // caule (excepto raminhos, que desenham o seu)
    if (type !== 'sprig' && type !== 'cluster') out += `<path d="M${bx} ${by}Q${cx} ${cy} ${hx} ${type === 'bell' ? hy - 2 : hy + 2}" ${stroke}/>`;
    // folhas
    const leaves = type === 'sprig' ? 0 : Math.floor(R(0, 3));
    for (let i = 0; i < leaves; i++) {
      const t = R(.35, .7), lx = f1((1 - t) * (1 - t) * bx + 2 * (1 - t) * t * cx + t * t * hx), ly = f1((1 - t) * (1 - t) * by + 2 * (1 - t) * t * cy + t * t * hy);
      const side = i % 2 ? 1 : -1, len = R(3, 4.6);
      out += `<path d="M${lx} ${ly}q${f1(side * len * .5)} ${f1(-len * .9)} ${f1(side * len)} ${f1(-len * .6)}q${f1(-side * len * .2)} ${f1(len * .7)} ${f1(-side * len)} ${f1(len * .6)}" ${stroke} fill-opacity=".18" style="fill:${c}"/>`;
    }
    const fillSoft = `fill="${c}" fill-opacity=".22"`;
    if (type === 'daisy' || type === 'round') {
      const n = type === 'daisy' ? Math.floor(R(5, 9)) : Math.floor(R(4, 6)), pl = type === 'daisy' ? R(3.4, 4.8) : R(2.6, 3.4), rot = R(0, 6.3);
      const pw = type === 'daisy' ? R(1, 1.6) : R(1.8, 2.4);
      for (let i = 0; i < n; i++) {
        const a = rot + i * 2 * Math.PI / n, ex = f1(hx + Math.cos(a) * (pl / 2 + 1)), ey = f1(hy + Math.sin(a) * (pl / 2 + 1));
        out += `<ellipse cx="${ex}" cy="${ey}" rx="${f1(pl / 2)}" ry="${f1(pw)}" transform="rotate(${Math.round(a * 57.3)} ${ex} ${ey})" ${stroke} ${type === 'round' ? fillSoft : ''}/>`;
      }
      out += `<circle cx="${hx}" cy="${hy}" r="${f1(R(1, 1.6))}" fill="${c}"/>`;
    } else if (type === 'tulip') {
      const w = R(3, 4), h = R(4.5, 6);
      out += `<path d="M${f1(hx - w)} ${f1(hy - h / 2)}Q${f1(hx - w)} ${f1(hy + h / 2)} ${hx} ${f1(hy + h / 2)}Q${f1(hx + w)} ${f1(hy + h / 2)} ${f1(hx + w)} ${f1(hy - h / 2)}L${f1(hx + w / 2)} ${f1(hy - h / 6)}L${hx} ${f1(hy - h / 2 - .6)}L${f1(hx - w / 2)} ${f1(hy - h / 6)}Z" ${stroke} ${fillSoft}/>`;
    } else if (type === 'bell') {
      const w = R(2.6, 3.4);
      out += `<path d="M${f1(hx - w)} ${f1(hy + 3)}Q${f1(hx - w)} ${f1(hy - 2)} ${hx} ${f1(hy - 2)}Q${f1(hx + w)} ${f1(hy - 2)} ${f1(hx + w)} ${f1(hy + 3)}q-${f1(w / 2)} -1 -${f1(w / 2 * 1.0)} 0q-${f1(w / 2)} 1 -${f1(w / 2)} 0q-${f1(w / 2)} -1 -${f1(w / 2)} 0q-${f1(w / 2)} 1 -${f1(w / 2)} 0" ${stroke} ${fillSoft}/>`;
      out += `<path d="M${hx} ${f1(hy + 3)}v1.6" ${stroke}/>`;
    } else if (type === 'star') {
      const n = Math.floor(R(5, 8)), l = R(3.6, 5), rot = R(0, 6.3);
      let d = '';
      for (let i = 0; i < n; i++) { const a = rot + i * 2 * Math.PI / n; d += `M${hx} ${hy}L${f1(hx + Math.cos(a) * l)} ${f1(hy + Math.sin(a) * l)}`; }
      out += `<path d="${d}" ${stroke}/>`;
      for (let i = 0; i < n; i++) { const a = rot + i * 2 * Math.PI / n; out += `<circle cx="${f1(hx + Math.cos(a) * l)}" cy="${f1(hy + Math.sin(a) * l)}" r=".9" fill="${c}"/>`; }
    } else if (type === 'spiral') {
      let d = `M${hx} ${hy}`;
      for (let a = 0; a < 15; a += .5) { const rr = .3 + a * .3; d += `L${f1(hx + Math.cos(a) * rr)} ${f1(hy + Math.sin(a) * rr)}`; }
      out += `<path d="${d}" ${stroke}/>`;
    } else if (type === 'sprig') {
      out += `<path d="M${bx} ${by}Q${cx} ${cy} ${hx} ${f1(hy - 3)}" ${stroke}/>`;
      for (let i = 0; i < 6; i++) {
        const t = .3 + i * .12, x = f1((1 - t) * (1 - t) * bx + 2 * (1 - t) * t * cx + t * t * hx), y = f1((1 - t) * (1 - t) * by + 2 * (1 - t) * t * cy + t * t * (hy - 3));
        const s = i % 2 ? 1 : -1;
        out += `<ellipse cx="${f1(x + s * 1.4)}" cy="${y}" rx="1.4" ry=".9" transform="rotate(${s * -35} ${f1(x + s * 1.4)} ${y})" fill="${c}"/>`;
      }
    } else { // cluster: três florinhas em ramos
      const tops = [[hx - 4, hy + 1], [hx, hy - 2], [hx + 4, hy + 1.5]].map(([x, y]) => [f1(x + R(-.8, .8)), f1(y + R(-1, 1))]);
      tops.forEach(([x, y]) => {
        out += `<path d="M${bx} ${by}Q${cx} ${f1(cy + 2)} ${x} ${f1(y + 1.8)}" ${stroke}/>`;
        for (let i = 0; i < 5; i++) { const a = i * 1.2566; out += `<circle cx="${f1(x + Math.cos(a) * 1.4)}" cy="${f1(y + Math.sin(a) * 1.4)}" r="1" ${stroke} stroke-width="1"/>`; }
      });
    }
    return out;
  }
  // flor de exemplo de cada humor (escolha do humor, legendas)
  const face = (m, size = 30) => flowerSVG(m.seed, m.color, size, 'jr-face');
  const dayFlower = (e, size) => flowerSVG(e.date, (mood(e.mood) || { color: NOMOOD }).color, size);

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
  const photosOf = e => (e ? (Array.isArray(e.photos) ? e.photos : e.photo ? [e.photo] : []).filter(okPhoto) : []);
  const MAX_PHOTOS = 6;
  const isEmpty = e => !e || (!e.mood && !(e.text || '').trim() && !photosOf(e).length);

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
    if (!draft || draft.date !== t) draft = { date: t, mood: e ? e.mood || null : null, text: e ? e.text || '' : '', photos: photosOf(e), prompt: e && e.prompt ? e.prompt : promptFor(t), saved: !!e };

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
        <div class="jr-photo" id="jr-photo">${photoBlock(draft.photos)}</div>
        <button type="button" class="btn full" data-act="save">${draft.saved ? 'Guardar alterações' : 'Guardar o dia'}</button>
      </section>

      <section class="card jr-onthisday" aria-label="Neste dia">
        <h2>Neste dia</h2>
        ${past.length ? `<ul class="jr-list">${past.map(p => entryRow(p.e, p.tag)).join('')}</ul>`
          : `<p class="muted">Quando tiveres mais dias escritos, aqui aparece o que escreveste há uma semana, há um mês e, para o ano, neste mesmo dia.</p>`}
      </section>

      <section class="card jr-year" aria-label="O teu jardim">
        <div class="row-between">
          <h2>O teu jardim</h2>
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
          <li><i style="background:${NOMOOD}"></i>Sem humor</li></ul>
        <p class="muted small-note">Cada dia que escreves nasce uma flor diferente, da cor do teu humor. Toca numa flor para ler o dia.</p>
      </section>

      ${recent.length ? `<section class="card" aria-label="Últimos dias">
        <h2>Últimos dias</h2>
        <ul class="jr-list">${recent.map(x => entryRow(x, when(x.date))).join('')}</ul>
      </section>` : ''}

      <p class="muted small-note jr-private">O diário fica só neste telemóvel. Entra na cópia de segurança da app, se a fizeres.</p>
    `;
    bind(map);
  }

  function photoBlock(photos) {
    return `${photos.length ? `<div class="jr-thumbs">${photos.map((ph, i) => `<span class="jr-thumb"><img src="${ph}" alt="Foto ${i + 1}">
        <button type="button" class="jr-thumb-x" data-act="del-photo" data-i="${i}" aria-label="Tirar a foto ${i + 1}">✕</button></span>`).join('')}</div>` : ''}
      ${photos.length < MAX_PHOTOS ? `<label class="btn ghost jr-photo-btn"><input type="file" accept="image/*" multiple data-file hidden><span>${photos.length ? 'Juntar mais fotos' : 'Juntar fotos'}</span></label>` : ''}`;
  }
  async function addFiles(input, photos) {
    const files = [...(input.files || [])].slice(0, MAX_PHOTOS - photos.length);
    for (const f of files) { try { photos.push(await compress(f)); } catch (err) { /* foto que não abre: ignora */ } }
    return photos;
  }

  function entryRow(e, tag) {
    const m = mood(e.mood);
    return `<li><button type="button" class="jr-row" data-day="${esc(e.date)}">
      <span class="jr-row-face">${dayFlower(e, 34)}</span>
      <span class="jr-row-main"><b>${esc(tag)}</b>
        <span class="jr-row-text">${esc((e.text || '').trim() || (m ? m.label : 'Só fotos'))}</span></span>
      ${photosOf(e).length ? `<span class="jr-row-imgs"><img class="jr-row-img" src="${photosOf(e)[0]}" alt="">${photosOf(e).length > 1 ? `<small>+${photosOf(e).length - 1}</small>` : ''}</span>` : ''}
    </button></li>`;
  }

  /* Jardim do ano: os dias seguidos, de 1 de janeiro a 31 de dezembro.
     Dia escrito = flor; dia por escrever = pontinho. */
  function yearGrid(y, map) {
    const t = today();
    let cells = '';
    for (let dt = new Date(y, 0, 1); dt.getFullYear() === y; dt.setDate(dt.getDate() + 1)) {
      const k = DB.todayKey(dt), e = map.get(k), m = e && mood(e.mood);
      const first = dt.getDate() === 1 ? ` data-m="${dt.toLocaleDateString('pt-PT', { month: 'short' }).replace('.', '')}"` : '';
      if (k > t) { cells += `<span class="jr-cell fut"${first}></span>`; continue; }
      cells += `<button type="button" class="jr-cell${k === t ? ' today' : ''}${e ? ' has' : ''}"${first} data-day="${k}"
        aria-label="${esc(niceDate(k))}${m ? ', ' + esc(m.label) : e ? ', escrito' : ''}">${e ? dayFlower(e, 26) : ''}</button>`;
    }
    return `<div class="jr-garden">${cells}</div>`;
  }

  async function save() {
    const text = view.querySelector('#jr-text').value;
    draft.text = text;
    const old = await store.get(COL, draft.date);
    if (isEmpty(draft)) {
      if (old) await store.remove(COL, draft.date);
      draft.saved = false;
    } else {
      const rec = { ...(old || {}), id: draft.date, date: draft.date, mood: draft.mood, text: text.trim(), photos: draft.photos, prompt: draft.prompt };
      delete rec.photo;
      await store.save(COL, rec);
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
      const lbl = e.target.closest('label'); if (lbl) lbl.querySelector('span').textContent = 'A preparar…';
      await addFiles(e.target, draft.photos);
      v.querySelector('#jr-photo').innerHTML = photoBlock(draft.photos);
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
      if (a === 'del-photo') { draft.photos.splice(Number(b.dataset.i), 1); v.querySelector('#jr-photo').innerHTML = photoBlock(draft.photos); return; }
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
        <h2 class="sheet-title jr-sheet-title">${dayFlower(e, 40)}<span>${m ? esc(m.label) : 'O teu dia'}</span></h2>
        ${e.prompt ? `<p class="jr-sheet-prompt">${esc(e.prompt)}</p>` : ''}
        ${(e.text || '').trim() ? `<p class="jr-sheet-text">${esc(e.text)}</p>` : ''}
        ${photosOf(e).length ? `<div class="jr-gallery${photosOf(e).length === 1 ? ' one' : ''}">${photosOf(e).map((ph, i) => `<img src="${ph}" alt="Foto ${i + 1} do dia">`).join('')}</div>` : ''}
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
    let md = e ? e.mood || null : null; const photos = photosOf(e).slice();
    let prompt = e && e.prompt ? e.prompt : promptFor(key);
    const sh = ui.sheet(`
      <p class="weekday">${esc(when(key))}</p>
      <h2 class="sheet-title">${e ? 'Editar o dia' : 'Escrever sobre este dia'}</h2>
      <div class="jr-prompt"><p id="jd-prompt">${esc(prompt)}</p><button type="button" class="link-btn" data-act="next-prompt">Outra pergunta</button></div>
      <div class="jr-moods" role="group" aria-label="Como te sentiste?">
        ${MOODS.map(m => `<button type="button" class="jr-mood" data-mood="${m.v}" aria-pressed="${md === m.v}">${face(m, 34)}<span>${esc(m.label)}</span></button>`).join('')}
      </div>
      <textarea class="field area" id="jd-text" rows="4" placeholder="Escreve uma ou duas linhas…">${esc(e ? e.text || '' : '')}</textarea>
      <div class="jr-photo" id="jd-photo">${photoBlock(photos)}</div>
      <div class="sheet-actions">
        ${e ? '<button type="button" class="btn danger-ghost" data-act="del">Apagar</button>' : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
        <button type="button" class="btn" data-act="save">Guardar</button>
      </div>`);
    const $ = q => sh.el.querySelector(q);
    $('#jd-photo').addEventListener('change', async ev => {
      const lbl = ev.target.closest('label'); if (lbl) lbl.querySelector('span').textContent = 'A preparar…';
      await addFiles(ev.target, photos);
      $('#jd-photo').innerHTML = photoBlock(photos);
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
      if (a === 'del-photo') { photos.splice(Number(b.dataset.i), 1); $('#jd-photo').innerHTML = photoBlock(photos); }
      if (a === 'del') {
        if (!(await ui.confirm('Apagar este dia?', 'O texto, o humor e as fotos deste dia deixam de existir.'))) return;
        await store.remove(COL, key); return done();
      }
      if (a === 'save') {
        const rec = { id: key, date: key, mood: md, text: $('#jd-text').value.trim(), photos, prompt };
        if (isEmpty(rec)) { if (e) await store.remove(COL, key); }
        else { const full = { ...(e || {}), ...rec }; delete full.photo; await store.save(COL, full); }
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
        ${e ? `<div class="jr-dash-entry">${dayFlower(e, 38)}<p>${esc((e.text || '').trim() || (m ? m.label : 'Dia guardado'))}</p></div>`
          : `<p class="jr-dash-prompt">${esc(promptFor(t))}</p>`}
        <div class="jr-strip" aria-label="Flores dos últimos 14 dias">${days.map(k => {
          const x = map.get(k), mm = x && mood(x.mood);
          return `<span class="${x ? 'has' : 'none'}${k === t ? ' today' : ''}">${x ? dayFlower(x, 22) : ''}</span>`;
        }).join('')}</div>
        <span class="card-link">${e ? 'Abrir o diário' : 'Escrever o dia'}</span>
      </a>`;
  }

  return { render: el => render(el), todayCardHTML, MOODS, mood };
})();
