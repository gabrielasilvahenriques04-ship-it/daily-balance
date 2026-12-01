/* =========================================================
   ALIMENTAÇÃO
   Três áreas: Diário (registos por refeição e por dia),
   Biblioteca (alimentos por 100 g, favoritos) e Objetivos.
   ========================================================= */
window.DB = window.DB || {};

DB.food = (function () {
  const { store, calc, ui } = DB;
  const { n0, n1, esc, bar, ring, inputVal } = ui;

  let date = DB.todayKey();   // dia aberto no diário
  let tab = 'diario';         // diario | receitas | listas | biblioteca | objetivos
  let view = null;

  const mealLabel = key => (calc.MEALS.find(m => m.key === key) || {}).label || '';
  const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const sortFoods = list => [...list].sort((a, b) =>
    (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || a.name.localeCompare(b.name, 'pt'));
  const macroKcal100 = f => f.protein * 4 + f.carbs * 4 + f.fat * 9;
  /* Registos de receitas importadas guardam doses (1 dose = "100 g" de macros por dose) */
  const qtyLabel = e => (e.portions != null ? `${ui.n1(e.portions).replace(/[,.]0$/, '')} ${e.portions === 1 ? (e.unit || 'dose') : (e.unit === 'dose' || !e.unit ? 'doses' : e.unit + 's')}` : `${n0(e.grams)} g`);
  const per100Of = f => ({ protein: f.protein, carbs: f.carbs, fat: f.fat, kcalLabel: f.kcalLabel ?? null });

  /* ---------- Cartão de energia (também usado no ecrã Hoje) ---------- */
  function energyCard(t, goals, { link = false } = {}) {
    const kcalGoal = calc.goalKcal(goals);
    const share = calc.energyShare(t);
    const main = calc.mainKcal(t);
    const macro = (label, key, color) => `
      <div class="macro">
        <div class="macro-head">
          <span><i class="dot" style="background:${color}"></i>${label}</span>
          <span class="num"><b>${n0(t[key])}</b> / ${n0(goals[key])} g</span>
        </div>
        ${bar(t[key], goals[key], color)}
        <div class="macro-foot">${t.kcalMacros ? n0(share[key]) + '% da energia' : '—'}</div>
      </div>`;
    const missing = t.labelMissing
      ? ` · ${t.labelMissing} alimento${t.labelMissing > 1 ? 's' : ''} sem rótulo (usadas as kcal calculadas)` : '';
    return `
      <section class="card energy" aria-label="Calorias e macronutrientes">
        <div class="energy-ring">
          ${ring(main, kcalGoal, { size: 148, stroke: 12 })}
          <div class="ring-label">
            <span class="big num">${n0(main)}</span>
            <span class="small">de ${n0(kcalGoal)} kcal</span>
          </div>
        </div>
        <div class="energy-side">
          <h2>Energia</h2>
          <p class="muted">Segundo os rótulos${missing}</p>
          <p class="label-kcal"><span class="num">${n0(t.kcalMacros)} kcal</span> calculadas pelos macros</p>
          <p class="muted">${main < kcalGoal ? `Faltam <b class="num">${n0(kcalGoal - main)} kcal</b>` : `<b class="num">${n0(main - kcalGoal)} kcal</b> acima do objetivo`}</p>
        </div>
        <div class="macros">
          ${macro('Proteína', 'protein', 'var(--brown)')}
          ${macro('Hidratos', 'carbs', 'var(--terra)')}
          ${macro('Gordura', 'fat', 'var(--blue)')}
        </div>
        ${link ? '<a class="card-link" href="#alimentacao">Abrir diário alimentar</a>' : ''}
      </section>`;
  }

  /* ---------- Render principal ---------- */
  async function render(el) {
    view = el;
    const seg = [['diario', 'Diário'], ['receitas', 'Receitas'], ['listas', 'Listas'], ['biblioteca', 'Biblioteca'], ['objetivos', 'Objetivos']]
      .map(([k, l]) => `<button type="button" data-tab="${k}" aria-pressed="${tab === k}">${l}</button>`).join('');
    const head = `
      <header class="top"><h1>Alimentação</h1></header>
      <div class="seg seg-scroll" role="group" aria-label="Secções">${seg}</div>
      ${DB.persistent ? '' : '<p class="demo-note">Pré-visualização: os dados não ficam guardados depois de fechar.</p>'}`;
    const body = tab === 'diario' ? await diaryHTML() : tab === 'biblioteca' ? libraryHTML()
      : tab === 'receitas' || tab === 'listas' ? await DB.kitchen.html(tab, date) : await goalsHTML();
    view.innerHTML = head + body;
    view.onclick = onClick;
    if (tab === 'biblioteca') await bindLibrary();
    if (tab === 'objetivos') bindGoals();
    if (tab === 'receitas' || tab === 'listas') DB.kitchen.bind(view, rerender);
    const active = view.querySelector('.seg-scroll [aria-pressed=true]');
    if (active) active.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  const rerender = () => render(view);

  /* ---------- DIÁRIO ---------- */
  async function diaryHTML() {
    const [settings, entries] = await Promise.all([store.get('settings', 'goals'), store.byDate('foodEntries', date)]);
    entries.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    const t = calc.total(entries);
    const today = DB.todayKey();
    const d = ui.longDate(DB.keyToDate(date));
    const title = date === today ? 'Hoje' : date === DB.shiftKey(today, -1) ? 'Ontem' : d.weekday;

    const row = e => {
      const v = calc.entry(e);
      const kcal = v.kcalLabel == null
        ? `${n0(v.kcalMacros)} kcal <small>calc.</small>` : `${n0(v.kcalLabel)} kcal`;
      return `<li><button type="button" class="entry" data-act="edit-entry" data-id="${esc(e.id)}">
        <span class="entry-main"><b>${esc(e.name)}</b>
          <span class="muted num">${qtyLabel(e)} · P ${n1(v.protein)} · H ${n1(v.carbs)} · G ${n1(v.fat)}</span></span>
        <span class="num entry-kcal">${kcal}</span></button></li>`;
    };

    const meals = calc.MEALS.map(m => {
      const list = entries.filter(e => e.meal === m.key);
      const mt = calc.total(list);
      return `<section class="card meal" aria-label="${m.label}">
        <div class="row-between"><h2>${m.label}</h2>
          ${list.length ? `<span class="num meal-kcal">${n0(calc.mainKcal(mt))} kcal</span>` : ''}</div>
        ${list.length ? `<ul class="entries">${list.map(row).join('')}</ul>
          <p class="meal-total num">Proteína ${n1(mt.protein)} g · Hidratos ${n1(mt.carbs)} g · Gordura ${n1(mt.fat)} g</p>` : ''}
        <button type="button" class="add-btn" data-act="add" data-meal="${m.key}">+ Adicionar alimento</button>
      </section>`;
    }).join('');

    return `
      <div class="daynav">
        <button type="button" class="icon-btn" data-act="prev" aria-label="Dia anterior">‹</button>
        <div class="daynav-label"><b>${esc(title)}</b><span class="muted">${esc(d.day)}</span></div>
        <button type="button" class="icon-btn" data-act="next" aria-label="Dia seguinte" ${date >= today ? 'disabled' : ''}>›</button>
      </div>
      ${date !== today ? '<button type="button" class="link-btn" data-act="today">Voltar a hoje</button>' : ''}
      ${energyCard(t, settings.nutrition)}
      ${meals}`;
  }

  /* Escolher alimento → indicar gramas → guardar registo */
  async function openAdd(meal) {
    const foods = await store.all('foods');
    const sh = ui.sheet('');
    const showList = () => {
      sh.set(`
        <h2 class="sheet-title">Adicionar ao ${esc(mealLabel(meal).toLowerCase())}</h2>
        <input class="field" type="search" id="pick-q" placeholder="Procurar alimento" autocomplete="off" aria-label="Procurar alimento">
        <button type="button" class="btn ghost full" id="pick-new">+ Novo alimento</button>
        <ul class="pick-list" id="pick-list"></ul>`);
      const q = sh.el.querySelector('#pick-q'), ul = sh.el.querySelector('#pick-list');
      const draw = () => {
        const list = sortFoods(foods).filter(f => norm(f.name).includes(norm(q.value.trim())));
        ul.innerHTML = list.length ? list.map(f => `<li><button type="button" class="pick" data-pick="${esc(f.id)}">
            <span class="pick-name">${f.favorite ? '<span class="star-mark" aria-label="Favorito">★</span>' : ''}${esc(f.name)}</span>
            <span class="muted num">${n0(f.kcalLabel ?? macroKcal100(f))} kcal / 100 g</span></button></li>`).join('')
          : `<li class="empty">${foods.length ? 'Nenhum alimento encontrado.' : 'A biblioteca ainda está vazia. Cria o primeiro alimento.'}</li>`;
      };
      q.addEventListener('input', draw);
      ul.addEventListener('click', e => {
        const b = e.target.closest('[data-pick]');
        if (b) gramsFor(foods.find(f => f.id === b.dataset.pick));
      });
      sh.el.querySelector('#pick-new').addEventListener('click', () =>
        foodForm(sh, null, { name: q.value.trim(), onSaved: f => { foods.push(f); gramsFor(f); }, onCancel: showList }));
      draw();
    };
    const gramsFor = food => gramsStep(sh, {
      name: food.name, subtitle: mealLabel(meal), per100: per100Of(food), grams: '', onBack: showList,
      onSave: async grams => {
        await store.save('foodEntries', { date, meal, foodId: food.id, name: food.name, grams, per100: per100Of(food) });
        sh.close(); rerender();
      },
    });
    showList();
  }

  /* Editar um registo: gramas, refeição, eliminar */
  async function openEditEntry(id) {
    const e = await store.get('foodEntries', id);
    if (!e) return;
    const sh = ui.sheet('');
    const doses = e.portions != null;
    gramsStep(sh, {
      name: e.name, subtitle: 'Editar registo', per100: e.per100, grams: doses ? e.portions : e.grams, meal: e.meal, doses,
      onSave: async (q, meal) => {
        await store.save('foodEntries', doses ? { ...e, portions: q, grams: Math.round(q * 1000) / 10, meal } : { ...e, grams: q, meal });
        sh.close(); rerender();
      },
      onDelete: async () => {
        if (await ui.confirm('Eliminar registo?', `${e.name}, ${qtyLabel(e)}, será removido deste dia.`)) {
          await store.remove('foodEntries', e.id); rerender();
        }
      },
    });
  }

  function gramsStep(sh, { name, subtitle, per100, grams, meal, onSave, onDelete, onBack, doses }) {
    const mult = doses ? 100 : 1;   // em doses, 1 dose = 100 "g" de macros por dose
    const mealSel = meal ? `<label class="lbl">Refeição
        <select class="field" id="g-meal">${calc.MEALS.map(m =>
          `<option value="${m.key}" ${m.key === meal ? 'selected' : ''}>${m.label}</option>`).join('')}</select></label>` : '';
    sh.set(`
      <h2 class="sheet-title">${esc(name)}</h2>
      <p class="muted">${esc(subtitle)}</p>
      <form id="g-form" novalidate>
        <label class="lbl">${doses ? 'Doses' : 'Quantidade (g)'}
          <input class="field" id="g-grams" inputmode="decimal" autocomplete="off" value="${inputVal(grams === '' ? null : grams)}" placeholder="ex.: 150"></label>
        ${mealSel}
        <div class="preview" id="g-prev" aria-live="polite"></div>
        <p class="error" id="g-err" hidden></p>
        <div class="sheet-actions">
          ${onDelete ? '<button type="button" class="btn danger-ghost" id="g-del">Eliminar</button>'
            : onBack ? '<button type="button" class="btn ghost" id="g-back">Voltar</button>'
            : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = s => sh.el.querySelector(s);
    const input = $('#g-grams');
    const draw = () => {
      const g = calc.parse(input.value);
      const v = calc.entry({ grams: g > 0 ? g * mult : 0, per100 });
      $('#g-prev').innerHTML = `
        <div><span>Proteína</span><b class="num">${n1(v.protein)} g</b></div>
        <div><span>Hidratos</span><b class="num">${n1(v.carbs)} g</b></div>
        <div><span>Gordura</span><b class="num">${n1(v.fat)} g</b></div>
        <div><span>kcal rótulo</span><b class="num">${v.kcalLabel == null ? '—' : n0(v.kcalLabel)}</b></div>
        <div><span>kcal macros</span><b class="num">${n0(v.kcalMacros)}</b></div>`;
    };
    input.addEventListener('input', draw); draw();
    setTimeout(() => input.focus(), 250);
    if (onBack) $('#g-back').addEventListener('click', onBack);
    if (onDelete) $('#g-del').addEventListener('click', onDelete);
    $('#g-form').addEventListener('submit', ev => {
      ev.preventDefault();
      const g = calc.parse(input.value);
      if (!(g > 0)) { const er = $('#g-err'); er.textContent = doses ? 'Indica um número de doses maior que zero.' : 'Indica uma quantidade em gramas maior que zero.'; er.hidden = false; return; }
      onSave(Math.round(g * 10) / 10, meal ? $('#g-meal').value : undefined);
    });
  }

  /* ---------- BIBLIOTECA ---------- */
  function libraryHTML() {
    return `
      <div class="lib-tools">
        <input class="field" type="search" id="lib-q" placeholder="Procurar alimento" autocomplete="off" aria-label="Procurar alimento">
        <button type="button" class="btn" data-act="new-food">+ Novo</button>
      </div>
      <p class="muted lib-hint">Valores por 100 g. Toca num alimento para editar; na estrela para o marcar como favorito.</p>
      <ul class="lib-list card" id="lib-list"></ul>`;
  }

  async function bindLibrary() {
    const foods = await store.all('foods');
    const q = view.querySelector('#lib-q'), ul = view.querySelector('#lib-list');
    const draw = () => {
      const list = sortFoods(foods).filter(f => norm(f.name).includes(norm(q.value.trim())));
      ul.innerHTML = list.length ? list.map(f => `<li class="lib-item">
          <button type="button" class="star ${f.favorite ? 'on' : ''}" data-act="fav" data-id="${esc(f.id)}"
            aria-pressed="${!!f.favorite}" aria-label="${f.favorite ? 'Remover dos favoritos' : 'Marcar como favorito'}">★</button>
          <button type="button" class="lib-main" data-act="edit-food" data-id="${esc(f.id)}">
            <b>${esc(f.name)}</b>
            <span class="muted num">P ${n1(f.protein)} · H ${n1(f.carbs)} · G ${n1(f.fat)} · ${f.kcalLabel == null ? n0(macroKcal100(f)) + ' kcal calc.' : n0(f.kcalLabel) + ' kcal'}</span>
          </button></li>`).join('')
        : `<li class="empty">${foods.length ? 'Nenhum alimento encontrado.' : 'Ainda não tens alimentos. Carrega em “+ Novo” para criar o primeiro.'}</li>`;
    };
    q.addEventListener('input', draw);
    draw();
  }

  /* Formulário de alimento (criar ou editar) */
  function foodForm(sh, food, { name = '', onSaved, onCancel } = {}) {
    const f = food || { name, protein: null, carbs: null, fat: null, kcalLabel: null, favorite: false };
    const num = (id, label, val, hint = '') => `<label class="lbl"><span>${label}${hint}</span>
        <input class="field" id="${id}" inputmode="decimal" autocomplete="off" value="${inputVal(val)}"></label>`;
    sh.set(`
      <h2 class="sheet-title">${food ? 'Editar alimento' : 'Novo alimento'}</h2>
      <form id="f-form" novalidate>
        <label class="lbl">Nome<input class="field" id="f-name" autocomplete="off" value="${esc(f.name)}"></label>
        <p class="muted">Valores por 100 g</p>
        <div class="grid3">
          ${num('f-p', 'Proteína (g)', f.protein)}
          ${num('f-c', 'Hidratos (g)', f.carbs)}
          ${num('f-f', 'Gordura (g)', f.fat)}
        </div>
        ${num('f-k', 'kcal no rótulo', f.kcalLabel, ' <span class="muted">(opcional)</span>')}
        <label class="lbl"><span>Tipo <span class="muted">(ajuda nas sugestões de receitas)</span></span>
          <select class="field" id="f-tipo"><option value="">Sem tipo</option>${(DB.FOOD_TYPES || []).map(t =>
            `<option value="${esc(t)}" ${f.tipo === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        <p class="calc-note" id="f-calc"></p>
        <label class="check"><input type="checkbox" id="f-fav" ${f.favorite ? 'checked' : ''}> Favorito</label>
        <p class="error" id="f-err" hidden></p>
        <div class="sheet-actions">
          ${food ? '<button type="button" class="btn danger-ghost" id="f-del">Eliminar</button>'
            : `<button type="button" class="btn ghost" ${onCancel ? 'id="f-cancel"' : 'data-close'}>Cancelar</button>`}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const $ = s => sh.el.querySelector(s);
    const read = () => ({
      name: $('#f-name').value.trim(),
      protein: calc.parse($('#f-p').value), carbs: calc.parse($('#f-c').value), fat: calc.parse($('#f-f').value),
      kcalLabel: $('#f-k').value.trim() === '' ? null : calc.parse($('#f-k').value),
      favorite: $('#f-fav').checked,
      tipo: $('#f-tipo').value || null,
    });
    const drawCalc = () => {
      const v = read();
      const k = [v.protein, v.carbs, v.fat].every(Number.isFinite) ? macroKcal100(v) : null;
      $('#f-calc').innerHTML = k == null ? 'Preenche os macronutrientes para ver a energia calculada.'
        : `Energia calculada pelos macros: <b class="num">${n0(k)} kcal</b> / 100 g`
          + (Number.isFinite(v.kcalLabel) ? ` · diferença face ao rótulo: <b class="num">${n0(v.kcalLabel - k)} kcal</b>` : '');
    };
    sh.el.querySelectorAll('#f-p,#f-c,#f-f,#f-k').forEach(i => i.addEventListener('input', drawCalc));
    drawCalc();
    if (!food) setTimeout(() => $('#f-name').focus(), 250);
    if ($('#f-cancel')) $('#f-cancel').addEventListener('click', onCancel);
    if (food) $('#f-del').addEventListener('click', async () => {
      if (await ui.confirm('Eliminar alimento?', `“${food.name}” sai da biblioteca. Os registos já feitos com este alimento mantêm-se no histórico.`)) {
        await store.remove('foods', food.id); rerender();
      }
    });
    $('#f-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const v = read(), er = $('#f-err');
      const fail = msg => { er.textContent = msg; er.hidden = false; };
      if (!v.name) return fail('Indica o nome do alimento.');
      if (![v.protein, v.carbs, v.fat].every(x => Number.isFinite(x) && x >= 0))
        return fail('Preenche proteína, hidratos e gordura com números (pode ser 0).');
      if (v.protein + v.carbs + v.fat > 100) return fail('A soma dos macronutrientes não pode ultrapassar 100 g por 100 g.');
      if (v.kcalLabel !== null && !(Number.isFinite(v.kcalLabel) && v.kcalLabel >= 0)) return fail('As kcal do rótulo têm de ser um número.');
      const saved = await store.save('foods', { ...(food || {}), ...v });
      if (onSaved) onSaved(saved); else { sh.close(); rerender(); }
    });
  }

  /* ---------- OBJETIVOS ---------- */
  async function goalsHTML() {
    const s = await store.get('settings', 'goals');
    const g = s.nutrition;
    return `
      <form class="card goals" id="goals-form" novalidate>
        <h2>Objetivos diários</h2>
        <div class="grid3">
          <label class="lbl">Proteína (g)<input class="field" id="o-p" inputmode="decimal" value="${inputVal(g.protein)}"></label>
          <label class="lbl">Hidratos (g)<input class="field" id="o-c" inputmode="decimal" value="${inputVal(g.carbs)}"></label>
          <label class="lbl">Gordura (g)<input class="field" id="o-f" inputmode="decimal" value="${inputVal(g.fat)}"></label>
        </div>
        <div class="goal-summary" id="o-sum" aria-live="polite"></div>
        <p class="error" id="o-err" hidden></p>
        <p class="ok" id="o-ok" hidden>Objetivos guardados.</p>
        <button type="submit" class="btn full">Guardar objetivos</button>
      </form>`;
  }

  function bindGoals() {
    const $ = s => view.querySelector(s);
    const read = () => ({ protein: calc.parse($('#o-p').value), carbs: calc.parse($('#o-c').value), fat: calc.parse($('#o-f').value) });
    const draw = () => {
      $('#o-ok').hidden = true;
      const g = read();
      if (![g.protein, g.carbs, g.fat].every(Number.isFinite)) { $('#o-sum').innerHTML = ''; return; }
      const k = calc.goalKcal(g) || 1;
      $('#o-sum').innerHTML = `
        <p>Energia correspondente: <b class="num">${n0(calc.goalKcal(g))} kcal</b></p>
        <div class="split" aria-hidden="true">
          <span style="flex:${g.protein * 4};background:var(--brown)"></span>
          <span style="flex:${g.carbs * 4};background:var(--terra)"></span>
          <span style="flex:${g.fat * 9};background:var(--blue)"></span>
        </div>
        <p class="muted num">Proteína ${n0(g.protein * 4 / k * 100)}% · Hidratos ${n0(g.carbs * 4 / k * 100)}% · Gordura ${n0(g.fat * 9 / k * 100)}%</p>`;
    };
    view.querySelectorAll('#o-p,#o-c,#o-f').forEach(i => i.addEventListener('input', draw));
    draw();
    $('#goals-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const g = read();
      if (![g.protein, g.carbs, g.fat].every(x => Number.isFinite(x) && x >= 0)) {
        $('#o-err').textContent = 'Preenche os três objetivos com números.'; $('#o-err').hidden = false; return;
      }
      $('#o-err').hidden = true;
      const s = await store.get('settings', 'goals');
      await store.save('settings', { ...s, nutrition: g });
      $('#o-ok').hidden = false;
    });
  }

  /* ---------- Toques ---------- */
  async function onClick(e) {
    const t = e.target.closest('[data-tab],[data-act]');
    if (!t) return;
    if (t.dataset.tab) { tab = t.dataset.tab; return rerender(); }
    const id = t.dataset.id;
    if (t.dataset.act.startsWith('k-')) return DB.kitchen.onAct(t, date, rerender);
    switch (t.dataset.act) {
      case 'prev': date = DB.shiftKey(date, -1); return rerender();
      case 'next': if (date < DB.todayKey()) date = DB.shiftKey(date, 1); return rerender();
      case 'today': date = DB.todayKey(); return rerender();
      case 'add': return openAdd(t.dataset.meal);
      case 'edit-entry': return openEditEntry(id);
      case 'new-food': return foodForm(ui.sheet(''), null);
      case 'edit-food': { const f = await store.get('foods', id); if (f) foodForm(ui.sheet(''), f); return; }
      case 'fav': {
        const f = await store.get('foods', id);
        if (!f) return;
        await store.save('foods', { ...f, favorite: !f.favorite });
        const q = view.querySelector('#lib-q').value;
        await rerender();
        const nq = view.querySelector('#lib-q'); nq.value = q; nq.dispatchEvent(new Event('input'));
        return;
      }
    }
  }

  const goTo = which => { tab = which; };
  return { render, energyCard, foodForm, sortFoods, macroKcal100, per100Of, norm, goTo };
})();
