/* =========================================================
   ALIMENTOS INICIAIS (da folha de cálculo da utilizadora, dez. 2026)
   Criados uma única vez em cada dispositivo; depois podem ser
   editados ou eliminados na Biblioteca. Um alimento com o mesmo
   nome já existente não é duplicado.
   Valores por 100 g (ou 100 ml), aproximados: confirmar no rótulo.
   A folha não tinha gordura: foi estimada a partir das kcal
   (gordura = (kcal − 4×proteína − 4×hidratos) ÷ 9, mínimo 0).
   ========================================================= */
window.DB = window.DB || {};

/* Tipos de alimento (usados nas sugestões de receitas) */
DB.FOOD_TYPES = ['Proteínas', 'Leguminosas', 'Hidratos', 'Legumes', 'Fruta', 'Laticínios', 'Gorduras', 'Outros'];

/* [nome, tipo, proteína, hidratos, gordura, kcal do rótulo, por 100 ml?] */
DB.SEED_FOODS = [
  ["Ovo L (cru)", "Proteínas", 12.5, 0.5, 10.9, 150],
  ["Azeite virgem extra Hacendado", "Gorduras", 0, 0, 91.3, 822, true],
  ["Peito de frango (cru)", "Proteínas", 22, 0, 2.0, 106],
  ["Iogurte proteico natural Hacendado", "Proteínas", 10, 3.1, 0.0, 52],
  ["Queijo fresco light de vaca Hacendado", "Proteínas", 13, 3.8, 5.5, 117],
  ["Queijo fresco batido 0% Hacendado", "Proteínas", 8, 3.5, 0.0, 46],
  ["Cerelac (em pó)", "Hidratos", 9, 84, 4.2, 410],
  ["Arroz basmati cozido", "Hidratos", 3, 25, 1.0, 121],
  ["Arroz basmati cru", "Hidratos", 8, 78, 0.7, 350],
  ["Massa cozida", "Hidratos", 6, 31, 1.1, 158],
  ["Gnocchi de batata cozidos", "Hidratos", 3.5, 27, 1.2, 133],
  ["Batata cozida", "Hidratos", 2, 17, 0.1, 77],
  ["Batata-doce cozida", "Hidratos", 2, 21, 0.0, 90],
  ["Pão integral", "Hidratos", 9, 41, 5.0, 245],
  ["Pão branco", "Hidratos", 9, 49, 3.7, 265],
  ["Flocos de aveia (crus)", "Hidratos", 13, 60, 8.7, 370],
  ["Quinoa cozida", "Hidratos", 4.4, 21, 2.0, 120],
  ["Mel", "Hidratos", 0.3, 82, 0.0, 304],
  ["Feijão cozido", "Leguminosas", 9, 23, 0.2, 130],
  ["Lentilhas cozidas", "Leguminosas", 9, 20, 0.0, 116],
  ["Grão-de-bico cozido", "Leguminosas", 9, 27, 2.2, 164],
  ["Carne picada de vaca magra (crua)", "Proteínas", 21, 0, 5.7, 135],
  ["Peito de peru fiambre magro", "Proteínas", 18, 1, 3.2, 105],
  ["Pescada cozida", "Proteínas", 19, 0, 1.6, 90],
  ["Camarão cozido", "Proteínas", 24, 0.2, 0.4, 100],
  ["Salmão grelhado", "Proteínas", 22, 0, 12.4, 200],
  ["Atum em lata escorrido", "Proteínas", 25, 0, 1.1, 110],
  ["Tofu firme", "Proteínas", 17, 3, 7.1, 144],
  ["Ovo cozido", "Proteínas", 13, 1.1, 11.0, 155],
  ["Skyr natural", "Proteínas", 11, 4, 0.3, 63],
  ["Mini mozzarella (fresca)", "Proteínas", 18, 2, 19.3, 254],
  ["Parmesão (Parmigiano Reggiano)", "Proteínas", 36, 3, 26.2, 392],
  ["Leite meio-gordo", "Laticínios", 3, 5, 1.6, 46, true],
  ["Banana", "Fruta", 1, 23, 0.0, 89],
  ["Maçã", "Fruta", 0.3, 14, 0.0, 52],
  ["Laranja", "Fruta", 0.9, 12, 0.0, 47],
  ["Kiwi", "Fruta", 1.1, 15, 0.0, 61],
  ["Morangos", "Fruta", 0.7, 7.7, 0.0, 32],
  ["Legumes cozidos (brócolos, cenoura)", "Legumes", 2.5, 5, 0.0, 30],
  ["Alface", "Legumes", 1.4, 3, 0.0, 15],
  ["Tomate", "Legumes", 0.9, 3.9, 0.0, 18],
  ["Pepino", "Legumes", 0.7, 3.6, 0.0, 15],
  ["Cenoura crua", "Legumes", 0.9, 10, 0.0, 41],
  ["Espinafres cozidos", "Legumes", 3, 3.8, 0.0, 23],
  ["Rúcula crua", "Legumes", 2.6, 3.7, 0.0, 25],
  ["Manteiga", "Gorduras", 0.9, 0.1, 79.2, 717],
  ["Azeitonas verdes em conserva", "Gorduras", 1, 4, 13.9, 145],
  ["Abacate", "Gorduras", 2, 9, 12.9, 160],
  ["Amêndoas", "Gorduras", 21, 22, 45.2, 579],
  ["Nozes", "Gorduras", 15, 14, 59.8, 654],
  ["Pasta de amendoim", "Gorduras", 25, 20, 45.3, 588],
];

DB.seedFoods = async function () {
  const s = DB.store;
  const settings = await s.get('settings', 'goals');
  if (settings.foodsSeeded) return;
  const norm = x => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const have = new Set((await s.all('foods')).map(f => norm(f.name)));
  for (const [name, tipo, protein, carbs, fat, kcalLabel, perMl] of DB.SEED_FOODS) {
    if (have.has(norm(name))) continue;
    await s.save('foods', { name, tipo, protein, carbs, fat, kcalLabel, favorite: false, ...(perMl ? { per100ml: true } : {}) });
  }
  await s.save('settings', { ...(await s.get('settings', 'goals')), foodsSeeded: true });
};
