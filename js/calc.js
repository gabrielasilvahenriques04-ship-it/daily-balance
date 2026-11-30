/* =========================================================
   CÁLCULOS (funções puras, sem ecrã)
   Fatores energéticos: proteína 4 kcal/g, hidratos 4 kcal/g,
   gordura 9 kcal/g. As kcal do rótulo guardam-se à parte e
   nunca se assume que coincidem com as kcal calculadas.
   ========================================================= */
window.DB = window.DB || {};

DB.calc = (function () {
  const FACTOR = { protein: 4, carbs: 4, fat: 9 };
  const MEALS = [
    { key: 'pequeno-almoco', label: 'Pequeno-almoço' },
    { key: 'almoco', label: 'Almoço' },
    { key: 'lanche', label: 'Lanche' },
    { key: 'jantar', label: 'Jantar' },
  ];

  /* Valores de um registo, proporcionais aos gramas.
     O registo guarda uma "fotografia" dos valores por 100 g do
     alimento no momento em que foi registado: se o alimento for
     editado mais tarde, o histórico antigo não muda. */
  function entry(e) {
    const f = (Number(e.grams) || 0) / 100;
    const protein = e.per100.protein * f;
    const carbs = e.per100.carbs * f;
    const fat = e.per100.fat * f;
    return {
      protein, carbs, fat,
      kcalMacros: protein * FACTOR.protein + carbs * FACTOR.carbs + fat * FACTOR.fat,
      kcalLabel: e.per100.kcalLabel == null ? null : e.per100.kcalLabel * f,
    };
  }

  function total(entries) {
    const t = { protein: 0, carbs: 0, fat: 0, kcalMacros: 0, kcalLabel: 0, kcalMain: 0, labelMissing: 0, count: entries.length };
    entries.forEach(e => {
      const v = entry(e);
      t.protein += v.protein; t.carbs += v.carbs; t.fat += v.fat; t.kcalMacros += v.kcalMacros;
      if (v.kcalLabel == null) { t.labelMissing++; t.kcalMain += v.kcalMacros; } else { t.kcalLabel += v.kcalLabel; t.kcalMain += v.kcalLabel; }
    });
    return t;
  }

  /* Percentagem da energia (calculada) que vem de cada macronutriente */
  function energyShare(t) {
    const k = t.kcalMacros || 1;
    return {
      protein: (t.protein * FACTOR.protein) / k * 100,
      carbs: (t.carbs * FACTOR.carbs) / k * 100,
      fat: (t.fat * FACTOR.fat) / k * 100,
    };
  }

  /* Objetivo energético derivado dos objetivos de macros (proposta, a confirmar) */
  const goalKcal = g => g.protein * FACTOR.protein + g.carbs * FACTOR.carbs + g.fat * FACTOR.fat;

  /* Volume de treino = soma de (repetições × peso) de todas as séries */
  const workoutVolume = w => w.exercises.reduce((s, ex) =>
    s + ex.sets.reduce((a, set) => a + set.reps * set.kg, 0), 0);
  const workoutSets = w => w.exercises.reduce((s, ex) => s + ex.sets.length, 0);
  const exerciseVolume = ex => ex.sets.reduce((a, set) => a + set.reps * set.kg, 0);
  const exerciseMaxKg = ex => ex.sets.reduce((a, set) => Math.max(a, set.kg), 0);
  /* Segunda-feira da semana de uma data (AAAA-MM-DD) */
  const weekStart = key => { const d = DB.keyToDate(key); return DB.shiftKey(key, -((d.getDay() + 6) % 7)); };

  /* Converte texto em número aceitando vírgula decimal (12,5) */
  const parse = v => { const n = parseFloat(String(v ?? '').trim().replace(',', '.')); return Number.isFinite(n) ? n : NaN; };

  /* kcal "principal": as do rótulo (decisão da utilizadora); para alimentos
     sem kcal no rótulo usam-se as calculadas pelos macros, com indicação */
  const mainKcal = t => t.kcalMain;

  return { FACTOR, MEALS, parse, mainKcal, entry, total, energyShare, goalKcal, workoutVolume, workoutSets, exerciseVolume, exerciseMaxKg, weekStart };
})();
