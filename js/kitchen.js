/* =========================================================
   COZINHA: despensa, lista de compras e receitas
   - Despensa ("tenho em casa"): alimentos da biblioteca marcados.
   - Lista de compras: itens livres ou ligados à biblioteca. Ao marcar
     um item como comprado, o alimento passa para a despensa.
   - Receitas: guardadas pela utilizadora (ingredientes + gramas).
   - Receitas importadas (ficheiro .json privado, ex.: de um ebook):
     têm macros fixos por dose, ingredientes em texto e preparação.
     O ficheiro fica só com a utilizadora; não faz parte da app.
     "Quero fazer" põe os ingredientes em falta na lista de compras.
   - Sugestões: combinações dos alimentos da despensa com as gramas
     calculadas para chegar ao que falta dos objetivos do dia.
     (Calcula quantidades; não escreve modos de preparação.)
   ========================================================= */
window.DB = window.DB || {};

DB.kitchen = (function () {
  const { store, calc, ui } = DB;
  const { n0, n1, esc, inputVal } = ui;
  const F = () => DB.food;

  let suggestMeal = null;       // refeição escolhida nas sugestões
  let useAll = false;           // incluir alimentos que não tenho
  let lastSuggestions = [];
  let recipeCat = 'todas';      // filtro das receitas por categoria
  let recipeQ = '';             // pesquisa nas receitas

  const isFixed = r => !!r.perServing;   // receita importada (macros por dose)
  /* Foto da receita: imagem embutida no ficheiro ou endereço https (ex.: Cookidoo; precisa de internet) */
  const isPhoto = v => typeof v === 'string' && (/^data:image\/(jpeg|png|webp);base64,/.test(v) || /^https:\/\/[^\s"'<>]+$/.test(v));
  const unitPlural = u => (u === 'dose' ? 'doses' : /ão$/.test(u) ? u.replace(/ão$/, 'ões') : /[aeiou]$/.test(u) ? u + 's' : u + 's');
  const unitOf = (r, n) => (n === 1 ? (r.unit || 'dose') : unitPlural(r.unit || 'dose'));

  /* Um ingrediente já está na lista se lá estiver ligado ao mesmo alimento ou com o mesmo nome */
  const onList = (shopping, i) => shopping.some(s => (i.foodId && s.foodId === i.foodId) || F().norm(s.name) === F().norm(i.name));
  const findFood = async name => (await store.all('foods')).find(x => F().norm(x.name) === F().norm(name)) || null;

  const macros = (items) => calc.total(items.map(i => ({ grams: i.grams, per100: i.per100 })));
  const kcalOf = t => calc.mainKcal(t);

  /* ---------- Cálculo das sugestões ----------
     Para cada combinação (fonte de proteína + hidratos + gordura,
     mais legumes se houver), procura as gramas que mais se aproximam
     do objetivo da refeição (mínimos quadrados com limites). */
  function classify(f) {
    const k = F().macroKcal100(f) || 1;
    return { p: f.protein * 4 / k, c: f.carbs * 4 / k, f: f.fat * 9 / k, kcal: k };
  }

  function solve(foods, target, fixed) {
    const A = foods.map(f => [f.protein / 100, f.carbs / 100, f.fat / 100]);
    const t = [target.protein - fixed.protein, target.carbs - fixed.carbs, target.fat - fixed.fat];
    const w = [3 / Math.max(t[0], 5) ** 2, 1 / Math.max(t[1], 5) ** 2, 1.5 / Math.max(t[2], 3) ** 2];
    const max = foods.map(f => (classify(f).f >= 0.8 ? 30 : 400));
    const x = foods.map(() => 50);
    const resid = () => [0, 1, 2].map(i => A.reduce((s, a, j) => s + a[i] * x[j], 0) - t[i]);
    for (let it = 0; it < 300; it++) {
      for (let j = 0; j < x.length; j++) {
        const r = resid();
        const num = [0, 1, 2].reduce((s, i) => s + w[i] * A[j][i] * r[i], 0);
        const den = [0, 1, 2].reduce((s, i) => s + w[i] * A[j][i] ** 2, 0) || 1;
        x[j] = Math.min(max[j], Math.max(0, x[j] - num / den));
      }
    }
    const grams = x.map(v => Math.round(v / 5) * 5);
    const r = [0, 1, 2].map(i => A.reduce((s, a, j) => s + a[i] * grams[j], 0) - t[i]);
    return { grams, err: [0, 1, 2].reduce((s, i) => s + w[i] * r[i] ** 2, 0) };
  }

  function suggest(pool, target, n = 3) {
    const cls = pool.map(f => ({ f, k: classify(f) }));
    // Proteína: ≥ 30 % da energia e ≥ 5 g por 100 g (inclui iogurte grego e leguminosas,
    // mas não legumes como espinafres). Cada alimento entra numa só função,
    // para não aparecer duas vezes na mesma opção.
    // Quando o alimento tem "tipo", é esse que decide (fruta, laticínios e "outros" não entram).
    const isP = x => x.k.p >= 0.3 && x.f.protein >= 5;
    const role = x => x.f.tipo ? ({ 'Proteínas': 'P', 'Leguminosas': 'P', 'Hidratos': 'C', 'Gorduras': 'F', 'Legumes': 'V' }[x.f.tipo] || null)
      : isP(x) ? 'P' : x.k.c >= 0.5 && x.k.kcal > 60 ? 'C' : x.k.f >= 0.6 ? 'F' : x.k.kcal <= 60 && x.k.c < 0.9 ? 'V' : null;
    const by = r => cls.filter(x => role(x) === r).map(x => x.f);
    const P = by('P'), C = by('C'), Fa = by('F'), V = by('V');
    if (!P.length) return { error: 'protein' };
    const out = [];
    let vi = 0;
    for (const p of P) for (const c of [null, ...C]) for (const fa of [null, ...Fa]) {
      const veg = V.length ? V[vi++ % V.length] : null;
      const vegItem = veg ? { food: veg, grams: 100 } : null;
      const fixed = vegItem ? calc.entry({ grams: 100, per100: F().per100Of(veg) }) : { protein: 0, carbs: 0, fat: 0 };
      const foods = [p, c, fa].filter(Boolean);
      const { grams, err } = solve(foods, target, fixed);
      // quantidades muito pequenas de um ingrediente principal não fazem uma refeição real
      if (foods.some((f, j) => grams[j] > 0 && grams[j] < 30 && classify(f).f < 0.8)) continue;
      const items = foods.map((f, j) => ({ food: f, grams: grams[j] })).filter(i => i.grams >= 5);
      if (vegItem) items.push(vegItem);
      if (!items.some(i => i.food.id === p.id)) continue;
      out.push({ items, err, key: items.map(i => i.food.id).sort().join('|'), protein: p.id });
    }
    // as melhores, variando a fonte de proteína
    out.sort((a, b) => a.err - b.err);
    const pick = [], seenP = new Set(), seen = new Set();
    for (const o of out) if (!seenP.has(o.protein) && !seen.has(o.key)) { pick.push(o); seenP.add(o.protein); seen.add(o.key); if (pick.length === n) break; }
    for (const o of out) if (pick.length < n && !seen.has(o.key)) { pick.push(o); seen.add(o.key); }
    return { list: pick };
  }

  /* Objetivo da refeição = o que falta do dia ÷ refeições ainda sem registo */
  async function mealTarget(date, meal) {
    const [settings, entries] = await Promise.all([store.get('settings', 'goals'), store.byDate('foodEntries', date)]);
    const g = settings.nutrition, t = calc.total(entries);
    const empty = calc.MEALS.filter(m => !entries.some(e => e.meal === m.key)).map(m => m.key);
    const count = Math.max(1, empty.includes(meal) ? empty.length : empty.length + 1);
    const left = k => Math.max(0, g[k] - t[k]);
    return { protein: left('protein') / count, carbs: left('carbs') / count, fat: left('fat') / count, empty, count };
  }

  /* ---------- HTML ---------- */
  async function html(tab, date) {
    return tab === 'listas' ? listsHTML() : recipesHTML(date);
  }

  const itemsList = (items, pantry) => `<ul class="ing-list">${items.map(i => {
    const has = pantry.has(i.foodId);
    return `<li class="${has ? 'has' : 'miss'}"><span class="ing-mark" aria-label="${has ? 'Tenho' : 'Falta'}">${has ? '✓' : '✕'}</span>
      <span>${esc(i.name)}</span><span class="num muted">${n0(i.grams)} g</span></li>`;
  }).join('')}</ul>`;

  const macroLine = t => `<p class="num macro-line"><b>${n0(kcalOf(t))} kcal</b> · P ${n0(t.protein)} g · H ${n0(t.carbs)} g · G ${n0(t.fat)} g</p>`;

  async function recipesHTML(date) {
    const [foods, recipes, shopping] = await Promise.all([store.all('foods'), store.all('recipes'), store.all('shopping')]);
    const pantry = new Set(foods.filter(f => f.inPantry).map(f => f.id));
    const missing = items => items.filter(x => !pantry.has(x.foodId));
    const allOnList = items => missing(items).every(x => onList(shopping, x));
    const wantBtn = (items, act, attr) => {
      const n = missing(items).length;
      return allOnList(items)
        ? `<button type="button" class="btn ghost" data-act="k-go-list">Já na lista de compras</button>`
        : `<button type="button" class="btn" data-act="${act}" ${attr}>Quero fazer · ${n} em falta</button>`;
    };
    if (!suggestMeal || !calc.MEALS.some(m => m.key === suggestMeal)) suggestMeal = (await mealTarget(date, 'jantar')).empty[0] || 'jantar';
    const target = await mealTarget(date, suggestMeal);
    const pool = useAll ? foods : foods.filter(f => f.inPantry);
    const res = suggest(pool, target);
    lastSuggestions = (res.list || []).map(s => ({
      name: s.items.map(i => i.food.name).join(' + '),
      servings: 1,
      items: s.items.map(i => ({ foodId: i.food.id, name: i.food.name, grams: i.grams, per100: F().per100Of(i.food) })),
    }));
    const targetKcal = target.protein * 4 + target.carbs * 4 + target.fat * 9;
    const noTarget = target.protein < 3 && target.carbs < 5 && target.fat < 2;

    const sugg = noTarget ? '<p class="muted">Já atingiste os objetivos deste dia. 🎉</p>'
      : res.error === 'protein' ? `<p class="muted">${useAll ? 'A tua biblioteca' : 'A tua despensa'} ainda não tem uma fonte de proteína (por exemplo frango, ovos, atum, iogurte grego). Acrescenta-a em <b>Listas → Tenho em casa</b>.</p>`
      : lastSuggestions.map((r, i) => {
        const t = macros(r.items);
        const miss = r.items.filter(x => !pantry.has(x.foodId)).length;
        return `<div class="sugg">
          <p class="sugg-title"><b>Opção ${i + 1}</b></p>
          ${itemsList(r.items, pantry)}
          ${macroLine(t)}
          <div class="sugg-actions">
            ${miss ? wantBtn(r.items, 'k-want-s', `data-i="${i}"`)
              : `<button type="button" class="btn" data-act="k-log-s" data-i="${i}">Registar no diário</button>`}
            <button type="button" class="btn ghost" data-act="k-save-s" data-i="${i}">Guardar receita</button>
          </div>
        </div>`;
      }).join('');

    return `
      <section class="card evo">
        <h2>Sugestões para o teu objetivo</h2>
        <div class="chips">${calc.MEALS.map(m => `<button type="button" class="chip day" data-act="k-meal" data-meal="${m.key}" aria-pressed="${m.key === suggestMeal}">${m.label}</button>`).join('')}</div>
        ${noTarget ? '' : `<p class="muted">Objetivo desta refeição: <b class="num">${n0(targetKcal)} kcal</b> · P ${n0(target.protein)} g · H ${n0(target.carbs)} g · G ${n0(target.fat)} g
          <br><span class="small-note">O que falta do dia, dividido pelas refeições ainda sem registo.</span></p>`}
        <label class="check"><input type="checkbox" data-act="k-all" ${useAll ? 'checked' : ''}> Incluir alimentos que não tenho em casa</label>
        ${sugg}
      </section>

      <div class="row-between section-row"><h2 class="section-title">As minhas receitas</h2>
        <span class="head-links"><button type="button" class="link-btn" data-act="k-import">Importar</button>
        <button type="button" class="link-btn" data-act="k-new-recipe">+ Nova</button></span></div>
      <input type="file" id="k-import-file" accept=".json,application/json" hidden>
      ${recipes.length > 6 ? recipeFilters(recipes) : ''}
      ${recipes.length ? filterRecipes(recipes).map(r => (isFixed(r) ? fixedCard(r) : ownCard(r, pantry, wantBtn))).join('')
          || '<section class="card"><p class="muted">Nenhuma receita encontrada.</p></section>'
        : '<section class="card"><p class="muted">Ainda não tens receitas guardadas. Guarda uma sugestão, cria a tua ou importa um ficheiro de receitas.</p></section>'}`;
  }

  const CAT_ALL = 'todas', CAT_MINE = 'minhas';
  function recipeFilters(recipes) {
    const cats = [...new Set(recipes.filter(isFixed).map(r => r.category).filter(Boolean))];
    const has = recipes.some(r => !isFixed(r));
    const chips = [[CAT_ALL, 'Todas'], ...(has ? [[CAT_MINE, 'Criadas por mim']] : []), ...cats.map(c => [c, c])];
    if (!chips.some(c => c[0] === recipeCat)) recipeCat = CAT_ALL;
    return `<div class="recipe-filters">
      <input class="field" type="search" id="k-recipe-q" placeholder="Procurar receita ou ingrediente" autocomplete="off" aria-label="Procurar receita" value="${esc(recipeQ)}">
      <div class="chips">${chips.map(([k, l]) => `<button type="button" class="chip day" data-act="k-cat" data-cat="${esc(k)}" aria-pressed="${k === recipeCat}">${esc(l)}</button>`).join('')}</div>
    </div>`;
  }
  function filterRecipes(recipes) {
    const q = F().norm(recipeQ.trim());
    return recipes
      .filter(r => recipeCat === CAT_ALL || (recipeCat === CAT_MINE ? !isFixed(r) : r.category === recipeCat))
      .filter(r => !q || F().norm(r.name).includes(q) || (r.ingredients || r.items.map(i => i.name)).some(i => F().norm(i).includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt', { ignorePunctuation: true }));
  }

  function ownCard(r, pantry, wantBtn) {
    const t = macros(r.items), per = { protein: t.protein / r.servings, carbs: t.carbs / r.servings, fat: t.fat / r.servings,
      kcalMain: kcalOf(t) / r.servings };
    const miss = r.items.filter(x => !pantry.has(x.foodId)).length;
    return `<section class="card recipe">
      <div class="row-between"><h2>${esc(r.name)}</h2><button type="button" class="link-btn" data-act="k-edit-recipe" data-id="${esc(r.id)}">Editar</button></div>
      <p class="muted">${r.servings} ${r.servings === 1 ? 'dose' : 'doses'} · por dose:</p>
      <p class="num macro-line"><b>${n0(per.kcalMain)} kcal</b> · P ${n0(per.protein)} g · H ${n0(per.carbs)} g · G ${n0(per.fat)} g</p>
      ${itemsList(r.items, pantry)}
      ${r.steps ? `<details><summary>Preparação</summary><p class="steps">${esc(r.steps)}</p></details>` : ''}
      <div class="sugg-actions">
        ${miss ? wantBtn(r.items, 'k-want-r', `data-id="${esc(r.id)}"`) : ''}
        <button type="button" class="btn ${miss ? 'ghost' : ''}" data-act="k-log-r" data-id="${esc(r.id)}">Registar no diário</button>
      </div>
    </section>`;
  }

  /* Receita importada: macros fixos por dose, ingredientes em texto */
  function fixedCard(r) {
    const m = r.perServing;
    const ing = r.ingredients.map(l => (/:$/.test(l) ? `<li class="ing-head">${esc(l)}</li>` : `<li>${esc(l)}</li>`)).join('');
    const photo = isPhoto(r.photo) ? r.photo : '';
    return `<section class="card recipe">
      ${photo ? `<img class="recipe-photo" src="${esc(photo)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
      <h2>${esc(r.name)}</h2>
      <p class="muted">${esc(r.category || '')}${r.time ? ` · ${esc(r.time)}` : ''} · rende ${r.servings} ${esc(unitOf(r, r.servings))}</p>
      <p class="num macro-line"><b>${n0(m.kcalLabel ?? (m.protein * 4 + m.carbs * 4 + m.fat * 9))} kcal</b> · P ${n1(m.protein)} g · H ${n1(m.carbs)} g · G ${n1(m.fat)} g
        <small class="muted">por ${esc(unitOf(r, 1))}</small></p>
      <details><summary>Ingredientes e preparação</summary>
        <ul class="txt-ing">${ing}</ul>
        ${r.steps ? `<p class="steps">${esc(r.steps)}</p>` : ''}
        ${r.source ? `<p class="muted small-note">Fonte: ${esc(r.source)}</p>` : ''}
      </details>
      <div class="sugg-actions">
        <button type="button" class="btn" data-act="k-log-r" data-id="${esc(r.id)}">Registar no diário</button>
        <button type="button" class="btn ghost" data-act="k-want-r" data-id="${esc(r.id)}">Pôr na lista de compras</button>
        <button type="button" class="link-btn" data-act="k-del-r" data-id="${esc(r.id)}">Remover</button>
      </div>
    </section>`;
  }

  async function listsHTML() {
    const [foods, shopping] = await Promise.all([store.all('foods'), store.all('shopping')]);
    const pantry = F().sortFoods(foods.filter(f => f.inPantry));
    shopping.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    return `
      <section class="card evo">
        <h2>Lista de compras</h2>
        <form id="k-shop-form" class="inline-new" novalidate>
          <input class="field" id="k-shop-name" list="k-foods" placeholder="Acrescentar (ex.: ovos)" autocomplete="off" aria-label="Item a comprar">
          <button type="submit" class="btn">Adicionar</button>
        </form>
        <datalist id="k-foods">${foods.map(f => `<option value="${esc(f.name)}">`).join('')}</datalist>
        ${shopping.length ? `<ul class="shop-list">${shopping.map(i => `<li>
            <button type="button" class="tick-btn" data-act="k-bought" data-id="${esc(i.id)}" aria-label="Comprei ${esc(i.name)}"><span class="tick" aria-hidden="true"></span></button>
            <span class="shop-name">${esc(i.name)}${i.fromRecipe ? `<small class="muted"> · ${esc(i.fromRecipe)}</small>` : ''}</span>
            <button type="button" class="x-btn" data-act="k-shop-del" data-id="${esc(i.id)}" aria-label="Remover ${esc(i.name)}">✕</button></li>`).join('')}</ul>
          <p class="muted small-note">Ao marcar como comprado, o alimento passa para “Tenho em casa”.</p>`
          : '<p class="muted">A lista está vazia.</p>'}
      </section>
      <section class="card evo">
        <div class="row-between"><h2>Tenho em casa</h2><button type="button" class="link-btn" data-act="k-pantry-add">+ Adicionar</button></div>
        ${pantry.length ? `<ul class="shop-list">${pantry.map(f => `<li>
            <span class="ing-mark has" aria-hidden="true">✓</span>
            <span class="shop-name">${esc(f.name)}<small class="muted num"> · P ${n1(f.protein)} · H ${n1(f.carbs)} · G ${n1(f.fat)}</small></span>
            <button type="button" class="x-btn" data-act="k-pantry-del" data-id="${esc(f.id)}" aria-label="Já não tenho ${esc(f.name)}">✕</button></li>`).join('')}</ul>`
          : '<p class="muted">Ainda não marcaste nada. As sugestões de receitas usam estes alimentos.</p>'}
      </section>`;
  }

  /* ---------- Ligações ---------- */
  function bind(view, rerender) {
    const f = view.querySelector('#k-shop-form');
    if (f) f.addEventListener('submit', async ev => {
      ev.preventDefault();
      const name = view.querySelector('#k-shop-name').value.trim();
      if (!name) return;
      const food = await findFood(name);
      const item = { name: food ? food.name : name, foodId: food ? food.id : null };
      if (!onList(await store.all('shopping'), item)) await store.save('shopping', item);
      rerender();
    });
    const q = view.querySelector('#k-recipe-q');
    if (q) q.addEventListener('input', () => {
      recipeQ = q.value;
      clearTimeout(q._t); q._t = setTimeout(async () => { await rerender(); const n = document.querySelector('#k-recipe-q'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250);
    });
    const file = view.querySelector('#k-import-file');
    if (file) file.addEventListener('change', () => importFile(file, rerender));
    const all = view.querySelector('[data-act=k-all]');
    if (all) all.addEventListener('change', () => { useAll = all.checked; rerender(); });
  }

  /* Põe na lista de compras os ingredientes que não tenho (sem repetir) */
  async function addMissing(items, label) {
    const [foods, shopping] = await Promise.all([store.all('foods'), store.all('shopping')]);
    const pantry = new Set(foods.filter(f => f.inPantry).map(f => f.id));
    let added = 0;
    for (const i of items) {
      if (pantry.has(i.foodId) || onList(shopping, i)) continue;
      shopping.push(await store.save('shopping', { name: i.name, foodId: i.foodId, fromRecipe: label }));
      added++;
    }
    return added;
  }

  /* Receita importada → lista de compras: uma linha por ingrediente
     (sem títulos, opcionais nem temperos "a gosto"), sem repetir */
  async function addTextIngredients(r) {
    const shopping = await store.all('shopping');
    const have = new Set(shopping.map(s => F().norm(s.name)));
    let added = 0;
    for (const l of r.ingredients) {
      if (/:$/.test(l) || /^\(?opcional/i.test(l) || /a gosto$/i.test(l)) continue;
      if (have.has(F().norm(l))) continue;
      await store.save('shopping', { name: l, foodId: null, fromRecipe: r.name });
      have.add(F().norm(l)); added++;
    }
    return added;
  }

  /* Importar ficheiro de receitas (.json). Junta às existentes; uma receita
     com o mesmo id é atualizada, por isso importar duas vezes não duplica. */
  async function importFile(input, rerender) {
    const f = input.files && input.files[0];
    input.value = '';
    if (!f) return;
    let list;
    try {
      const d = JSON.parse(await f.text());
      list = Array.isArray(d) ? d : d.recipes;
      if (!Array.isArray(list)) throw new Error();
    } catch (e) { await rerender(); return flash('Este ficheiro não é um ficheiro de receitas.', true); }
    const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const existing = new Set((await store.all('recipes')).map(r => r.id));
    let added = 0, updated = 0;
    for (const r of list) {
      if (!r || !r.name || !r.perServing) continue;
      const p = r.perServing;
      const rec = {
        ...(r.id ? { id: String(r.id) } : {}), name: String(r.name), source: r.source ? String(r.source) : '',
        category: r.category ? String(r.category) : 'Outras', servings: num(r.servings) || 1, unit: r.unit ? String(r.unit) : 'dose',
        time: r.time ? String(r.time) : '', ...(isPhoto(r.photo) ? { photo: r.photo } : {}),
        ingredients: (r.ingredients || []).map(String), steps: String(r.steps || ''), items: [],
        perServing: { protein: num(p.protein), carbs: num(p.carbs), fat: num(p.fat), kcalLabel: p.kcalLabel == null ? null : num(p.kcalLabel) },
      };
      if (rec.id && existing.has(rec.id)) updated++; else added++;
      await store.save('recipes', rec);
    }
    recipeCat = CAT_ALL; recipeQ = '';
    await rerender();
    flash(added + updated ? [added && `${added} ${added === 1 ? 'receita importada' : 'receitas importadas'}`, updated && `${updated} ${updated === 1 ? 'receita atualizada' : 'receitas atualizadas'}`].filter(Boolean).join(' · ') + '.' : 'Não encontrei receitas neste ficheiro.', !(added + updated));
  }

  function logForm(recipe, date, rerender) {
    const sh = ui.sheet(`
      <h2 class="sheet-title">${esc(recipe.name)}</h2>
      <p class="muted">Registar no diário de ${esc(ui.longDate(DB.keyToDate(date)).day)}</p>
      <form id="kl-form" novalidate>
        <div class="grid2">
          <label class="lbl"><span>Refeição</span><select class="field" id="kl-meal">${calc.MEALS.map(m =>
            `<option value="${m.key}" ${m.key === suggestMeal ? 'selected' : ''}>${m.label}</option>`).join('')}</select></label>
          <label class="lbl"><span>${isFixed(recipe) ? esc(unitPlural(recipe.unit || 'dose')).replace(/^./, c => c.toUpperCase()) : 'Doses'}</span><input class="field" id="kl-n" inputmode="decimal" value="1"></label>
        </div>
        <p class="error" id="kl-err" hidden></p>
        <div class="sheet-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button type="submit" class="btn">Registar</button></div>
      </form>`);
    const $ = q => sh.el.querySelector(q);
    $('#kl-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const n = calc.parse($('#kl-n').value);
      if (!(n > 0)) { $('#kl-err').textContent = 'Indica o número de doses.'; $('#kl-err').hidden = false; return; }
      const factor = n / (recipe.servings || 1), meal = $('#kl-meal').value;
      if (isFixed(recipe)) {
        // um registo: macros por dose × número de doses (guardado como 100 g = 1 dose)
        await store.save('foodEntries', { date, meal, foodId: null, recipeId: recipe.id, name: recipe.name,
          grams: Math.round(n * 1000) / 10, per100: { ...recipe.perServing }, portions: n, unit: recipe.unit || 'dose' });
      } else for (const i of recipe.items) await store.save('foodEntries', { date, meal, foodId: i.foodId, name: i.name,
        grams: Math.round(i.grams * factor * 10) / 10, per100: i.per100 });
      suggestMeal = null;   // a próxima sugestão passa para a refeição seguinte ainda vazia
      sh.close(); F().goTo('diario'); rerender();
    });
  }

  /* Editor de receita */
  async function recipeForm(existing, rerender, draft) {
    const lib = F().sortFoods(await store.all('foods'));
    const st = existing ? structuredClone(existing) : draft ? structuredClone(draft) : { name: '', servings: 1, steps: '', items: [] };
    const sh = ui.sheet('');
    const draw = () => sh.set(`
      <h2 class="sheet-title">${existing ? 'Editar receita' : 'Nova receita'}</h2>
      <form id="kr-form" novalidate>
        <div class="grid-2-1">
          <label class="lbl"><span>Nome</span><input class="field" data-k="name" autocomplete="off" value="${esc(st.name)}"></label>
          <label class="lbl"><span>Doses</span><input class="field" data-k="servings" inputmode="numeric" value="${esc(st.servings)}"></label>
        </div>
        <h3 class="sub-title">Ingredientes</h3>
        ${st.items.map((i, j) => `<div class="ing-row">
          <span class="ing-name">${esc(i.name)}</span>
          <input class="field sm" inputmode="decimal" data-k="grams" data-j="${j}" value="${raw(i.grams)}" aria-label="Gramas de ${esc(i.name)}">
          <span class="muted">g</span>
          <button type="button" class="x-btn" data-kr="rm" data-j="${j}" aria-label="Remover ${esc(i.name)}">✕</button></div>`).join('')}
        <button type="button" class="add-btn" data-kr="add">+ Ingrediente</button>
        <label class="lbl"><span>Preparação <span class="muted">(opcional)</span></span>
          <textarea class="field area" data-k="steps" rows="4">${esc(st.steps || '')}</textarea></label>
        <p class="error" id="kr-err" hidden></p>
        <div class="sheet-actions">
          ${existing ? '<button type="button" class="btn danger-ghost" data-kr="del">Eliminar</button>' : '<button type="button" class="btn ghost" data-close>Cancelar</button>'}
          <button type="submit" class="btn">Guardar</button>
        </div>
      </form>`);
    const raw = v => (typeof v === 'string' ? esc(v) : inputVal(v));
    const pick = () => {
      sh.set(`<h2 class="sheet-title">Escolher ingrediente</h2>
        <input class="field" type="search" id="kr-q" placeholder="Procurar na biblioteca" autocomplete="off" aria-label="Procurar alimento">
        <ul class="pick-list" id="kr-list"></ul>
        <button type="button" class="btn ghost full" data-kr="back">Voltar</button>`);
      const q = sh.el.querySelector('#kr-q'), ul = sh.el.querySelector('#kr-list');
      const d = () => {
        const l = lib.filter(f => F().norm(f.name).includes(F().norm(q.value.trim())));
        ul.innerHTML = l.length ? l.map(f => `<li><button type="button" class="pick" data-kpick="${esc(f.id)}"><span class="pick-name">${esc(f.name)}</span>
          <span class="muted">${f.inPantry ? 'tenho' : ''}</span></button></li>`).join('') : '<li class="empty">Nenhum alimento encontrado. Cria-o primeiro na Biblioteca.</li>';
      };
      q.addEventListener('input', d); d();
    };
    sh.el.addEventListener('input', e => {
      const k = e.target.dataset.k;
      if (!k) return;
      if (k === 'grams') st.items[e.target.dataset.j].grams = e.target.value; else st[k] = e.target.value;
    });
    sh.el.addEventListener('click', async e => {
      const pk = e.target.closest('[data-kpick]');
      if (pk) {
        const f = lib.find(x => x.id === pk.dataset.kpick);
        st.items.push({ foodId: f.id, name: f.name, grams: '', per100: F().per100Of(f) });
        return draw();
      }
      const b = e.target.closest('[data-kr]');
      if (!b) return;
      if (b.dataset.kr === 'add') return pick();
      if (b.dataset.kr === 'back') return draw();
      if (b.dataset.kr === 'rm') { st.items.splice(Number(b.dataset.j), 1); return draw(); }
      if (b.dataset.kr === 'del' && await ui.confirm('Eliminar receita?', `“${existing.name}” será eliminada.`)) {
        await store.remove('recipes', existing.id); rerender();
      }
    });
    sh.el.addEventListener('submit', async e => {
      if (e.target.id !== 'kr-form') return;
      e.preventDefault();
      const fail = m => { const er = sh.el.querySelector('#kr-err'); er.textContent = m; er.hidden = false; };
      const name = String(st.name).trim(), servings = calc.parse(st.servings);
      if (!name) return fail('Indica o nome da receita.');
      if (!(servings > 0)) return fail('Indica o número de doses.');
      if (!st.items.length) return fail('Acrescenta pelo menos um ingrediente.');
      const items = [];
      for (const i of st.items) {
        const g = calc.parse(i.grams);
        if (!(g > 0)) return fail(`${i.name}: indica as gramas.`);
        items.push({ ...i, grams: g });
      }
      await store.save('recipes', { ...st, name, servings, items, steps: String(st.steps || '').trim() });
      sh.close(); rerender();
    });
    draw();
  }

  /* Acrescentar à despensa a partir da biblioteca (fica aberto para várias escolhas) */
  async function pantryAdd(rerender) {
    const sh = ui.sheet('');
    const draw = async (qv = '') => {
      const lib = F().sortFoods((await store.all('foods')).filter(f => !f.inPantry));
      sh.set(`<h2 class="sheet-title">Tenho em casa</h2>
        <p class="muted">Toca nos alimentos que tens. Para um alimento novo, cria-o com os valores por 100 g.</p>
        <input class="field" type="search" id="kp-q" placeholder="Procurar na biblioteca" autocomplete="off" aria-label="Procurar alimento" value="${esc(qv)}">
        <button type="button" class="btn ghost full" id="kp-new">+ Novo alimento</button>
        <ul class="pick-list" id="kp-list"></ul>
        <button type="button" class="btn full" data-close>Concluído</button>`);
      const q = sh.el.querySelector('#kp-q'), ul = sh.el.querySelector('#kp-list');
      const d = () => {
        const l = lib.filter(f => F().norm(f.name).includes(F().norm(q.value.trim())));
        ul.innerHTML = l.length ? l.map(f => `<li><button type="button" class="pick" data-kp="${esc(f.id)}"><span class="pick-name">${esc(f.name)}</span><span class="muted">+ adicionar</span></button></li>`).join('')
          : `<li class="empty">${lib.length ? 'Nenhum alimento encontrado.' : 'Todos os alimentos da biblioteca já estão em casa.'}</li>`;
      };
      q.addEventListener('input', d); d();
      ul.addEventListener('click', async e => {
        const b = e.target.closest('[data-kp]');
        if (!b) return;
        const f = await store.get('foods', b.dataset.kp);
        await store.save('foods', { ...f, inPantry: true });
        b.closest('li').remove();
        rerender();
      });
      sh.el.querySelector('#kp-new').addEventListener('click', () =>
        F().foodForm(sh, null, { name: q.value.trim(), onSaved: async nf => { await store.save('foods', { ...nf, inPantry: true }); rerender(); draw(); }, onCancel: () => draw(q.value) }));
    };
    draw();
  }

  const addedMsg = n => n ? `${n} ${n === 1 ? 'ingrediente adicionado' : 'ingredientes adicionados'} à lista de compras.`
    : 'Os ingredientes em falta já estavam na lista de compras.';
  const flash = (msg, err) => setTimeout(() => {
    const card = document.querySelector('#view .card.evo');
    if (!card) return;
    const p = document.createElement('p'); p.className = err ? 'error' : 'ok'; p.textContent = msg;
    card.append(p);
  }, 60);

  /* ---------- Ações ---------- */
  async function onAct(t, date, rerender) {
    const id = t.dataset.id, i = Number(t.dataset.i);
    switch (t.dataset.act) {
      case 'k-meal': suggestMeal = t.dataset.meal; return rerender();
      case 'k-all': return;   // tratado no "change"
      case 'k-log-s': return logForm(lastSuggestions[i], date, rerender);
      case 'k-save-s': return recipeForm(null, rerender, lastSuggestions[i]);
      case 'k-want-s': {
        const n = await addMissing(lastSuggestions[i].items, lastSuggestions[i].name);
        await rerender(); return flash(addedMsg(n));
      }
      case 'k-new-recipe': return recipeForm(null, rerender);
      case 'k-edit-recipe': { const r = await store.get('recipes', id); if (r) recipeForm(r, rerender); return; }
      case 'k-log-r': { const r = await store.get('recipes', id); if (r) logForm(r, date, rerender); return; }
      case 'k-cat': recipeCat = t.dataset.cat; return rerender();
      case 'k-import': { const inp = document.querySelector('#k-import-file'); if (inp) inp.click(); return; }
      case 'k-del-r': {
        const r = await store.get('recipes', id);
        if (r && await ui.confirm('Remover receita?', `“${r.name}” sai das tuas receitas. Os registos no diário mantêm-se.`)) { await store.remove('recipes', id); rerender(); }
        return;
      }
      case 'k-want-r': {
        const r = await store.get('recipes', id);
        const n = isFixed(r) ? await addTextIngredients(r) : await addMissing(r.items, r.name);
        await rerender(); return flash(addedMsg(n));
      }
      case 'k-bought': {
        const item = await store.get('shopping', id);
        if (!item) return;
        const f = (item.foodId && await store.get('foods', item.foodId)) || await findFood(item.name);
        if (f) await store.save('foods', { ...f, inPantry: true });
        await store.remove('shopping', id); return rerender();
      }
      case 'k-go-list': F().goTo('listas'); return rerender();
      case 'k-shop-del': await store.remove('shopping', id); return rerender();
      case 'k-pantry-add': return pantryAdd(rerender);
      case 'k-pantry-del': { const f = await store.get('foods', id); if (f) await store.save('foods', { ...f, inPantry: false }); return rerender(); }
    }
  }

  return { html, bind, onAct, suggest, mealTarget };
})();
