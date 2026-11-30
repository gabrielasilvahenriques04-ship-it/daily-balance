/* =========================================================
   DADOS DE EXEMPLO — apenas para o protótipo visual.
   Serão removidos quando o registo real for desenvolvido.
   Valores nutricionais aproximados, por 100 g.
   ========================================================= */
window.DB = window.DB || {};

DB.seedDemo = async function () {
  const s = DB.store, today = DB.todayKey();

  await s.save('settings', {
    id: 'goals',
    nutrition: { protein: 130, carbs: 200, fat: 65 },
    waterMl: 2000,
  });

  const foods = {
    iogurte:  { name: 'Iogurte grego natural', protein: 9,    carbs: 3.6, fat: 5,   kcalLabel: 97 },
    aveia:    { name: 'Flocos de aveia',       protein: 13.5, carbs: 58.7, fat: 7,  kcalLabel: 372 },
    banana:   { name: 'Banana',                protein: 1.2,  carbs: 21.8, fat: 0.3, kcalLabel: 94 },
    frango:   { name: 'Peito de frango grelhado', protein: 31, carbs: 0, fat: 3.6, kcalLabel: 165 },
    arroz:    { name: 'Arroz basmati cozido',  protein: 2.7,  carbs: 28,  fat: 0.3, kcalLabel: 130 },
    brocolos: { name: 'Brócolos cozidos',      protein: 2.8,  carbs: 4.4, fat: 0.4, kcalLabel: 35 },
    azeite:   { name: 'Azeite virgem extra',   protein: 0,    carbs: 0,   fat: 100, kcalLabel: 884 },
    amendoas: { name: 'Amêndoas',              protein: 21,   carbs: 8,   fat: 52,  kcalLabel: 610 },
    maca:     { name: 'Maçã',                  protein: 0.3,  carbs: 11.4, fat: 0.2, kcalLabel: 52 },
  };
  for (const [key, f] of Object.entries(foods)) {
    const rec = await s.save('foods', { id: 'food-' + key, favorite: false, ...f });
    foods[key] = rec;
  }

  const log = [
    ['pequeno-almoco', 'iogurte', 170], ['pequeno-almoco', 'aveia', 40], ['pequeno-almoco', 'banana', 100],
    ['almoco', 'frango', 150], ['almoco', 'arroz', 160], ['almoco', 'brocolos', 120], ['almoco', 'azeite', 10],
    ['lanche', 'maca', 150], ['lanche', 'amendoas', 25],
  ];
  for (const [meal, key, grams] of log) {
    const f = foods[key];
    await s.save('foodEntries', {
      date: today, meal, foodId: f.id, name: f.name, grams,
      per100: { protein: f.protein, carbs: f.carbs, fat: f.fat, kcalLabel: f.kcalLabel },
    });
  }

  await s.save('workouts', {
    date: today, name: 'Treino A · Membros inferiores', durationMin: 55,
    exercises: [
      { name: 'Agachamento',         sets: [{ reps: 8, kg: 60 }, { reps: 8, kg: 60 }, { reps: 8, kg: 62.5 }, { reps: 6, kg: 62.5 }] },
      { name: 'Peso morto romeno',   sets: [{ reps: 10, kg: 50 }, { reps: 10, kg: 50 }, { reps: 10, kg: 50 }] },
      { name: 'Hip thrust',          sets: [{ reps: 12, kg: 70 }, { reps: 12, kg: 70 }, { reps: 10, kg: 75 }] },
      { name: 'Afundos com halteres', sets: [{ reps: 10, kg: 12 }, { reps: 10, kg: 12 }, { reps: 10, kg: 12 }] },
    ],
  });

  for (const ml of [250, 500, 250, 500]) await s.save('water', { date: today, ml });

  /* O objetivo diário de leitura é definido em cada livro: em páginas ou em minutos */
  const book = await s.save('books', { title: 'O Corpo Guarda as Marcas', author: 'Bessel van der Kolk',
    goal: { amount: 20, unit: 'páginas' } });
  await s.save('reading', { date: today, bookId: book.id, pages: 14, minutes: 25 });
};
