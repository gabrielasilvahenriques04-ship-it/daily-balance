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
    ['Femoral tumbado', 3, 10, 12],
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
