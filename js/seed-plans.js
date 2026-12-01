/* =========================================================
   PLANOS DE TREINO INICIAIS (fornecidos pela utilizadora)
   São criados uma única vez em cada dispositivo. Depois
   podem ser editados ou eliminados livremente na app.
   ========================================================= */
window.DB = window.DB || {};

DB.SEED_PLANS = [
  { name: 'Pierna A - Glúteo + femoral', items: [
    ['Abducción en máquina', 3, 12, 15],
    ['Peso muerto rumano', 3, 8, 10],
    ['Hip thrust', 3, 8, 10],
    ['Femoral tumbado en máquina', 3, 10, 12],
    ['Patada de glúteo en polea', 2, 10, 12],
  ] },
  { name: 'Torso A - Espalda + brazo', items: [
    ['Jalón al pecho', 3, 10, 12],
    ['Remo con barra', 3, 8, 10],
    ['Remo Gironda', 3, 8, 10],
    ['Face pull', 2, 10, 12],
    ['Bíceps con mancuernas', 3, 10, 12],
    ['Tríceps con barra recta en polea', 3, 10, 12],
  ] },
  { name: 'Pierna B - Cuádriceps', items: [
    ['Aductor en máquina', 3, 10, 12],
    ['Hack squat', 2, 8, 10],
    ['Step up en multipower', 2, 10, 12],
    ['Prensa', 2, 8, 10],
    ['Extensión de cuádriceps', 3, 10, 12],
  ] },
  { name: 'Torso A - Hombro + pecho + brazo', items: [
    ['Press militar con mancuernas', 3, 8, 10],
    ['Elevaciones laterales con mancuernas', 2, 10, 12],
    ['Press inclinado en multipower', 3, 8, 10],
    ['Deltoides posterior en máquina', 3, 10, 12],
    ['Bíceps en polea con barra recta', 2, 12, 15],
    ['Tríceps en polea unilateral', 2, 12, 15],
  ] },
  { name: 'Pierna C - Pierna completa', items: [
    ['Abducción en polea', 3, 8, 10],
    ['Hip thrust', 3, 10, 12],
    ['Sentadilla búlgara en multipower (con step)', 2, 8, 10],
    ['Femoral tumbado en máquina', 3, 10, 12],
    ['Extensión de cuádriceps', 3, 10, 12],
  ] },
];

DB.seedPlans = async function () {
  const s = DB.store;
  const settings = await s.get('settings', 'goals');
  if (settings.plansSeeded) return;
  const norm = x => String(x).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const lib = await s.all('exercises');
  const exerciseFor = async name => {
    let ex = lib.find(e => norm(e.name) === norm(name));
    if (!ex) { ex = await s.save('exercises', { name }); lib.push(ex); }
    return ex;
  };
  for (const plan of DB.SEED_PLANS) {
    const items = [];
    for (const [name, sets, repsMin, repsMax] of plan.items) {
      const ex = await exerciseFor(name);
      items.push({ exerciseId: ex.id, name: ex.name, sets, repsMin, repsMax });
    }
    await s.save('plans', { name: plan.name, items });
  }
  await s.save('settings', { ...settings, plansSeeded: true });
};

/* Ajuste único (dez. 2026): "Femoral tumbado" e "Femoral tumbado en máquina" são o
   mesmo exercício. Junta-os em telemóveis onde os planos já tinham sido criados,
   incluindo planos e sessões já registadas, para o histórico ficar num só sítio. */
DB.mergeFemoral = async function () {
  const s = DB.store;
  const settings = await s.get('settings', 'goals');
  if (settings.femoralMerged) return;
  const lib = await s.all('exercises');
  const from = lib.find(e => e.name === 'Femoral tumbado');
  const to = lib.find(e => e.name === 'Femoral tumbado en máquina');
  if (from && to) {
    const fix = list => list.map(x => (x.exerciseId === from.id ? { ...x, exerciseId: to.id, name: to.name } : x));
    for (const p of await s.all('plans')) if (p.items.some(i => i.exerciseId === from.id)) await s.save('plans', { ...p, items: fix(p.items) });
    for (const w of await s.all('workouts')) if (w.exercises.some(e => e.exerciseId === from.id)) await s.save('workouts', { ...w, exercises: fix(w.exercises) });
    await s.remove('exercises', from.id);
  }
  await s.save('settings', { ...(await s.get('settings', 'goals')), femoralMerged: true });
};
