/* =========================================================
   ARMAZENAMENTO DE DADOS
   Toda a app fala com os dados apenas através deste módulo.
   Assim, no futuro, basta trocar o "adaptador" (local → cloud)
   sem mexer nos ecrãs.

   Cada registo tem sempre:
     id         identificador único (permite sincronizar sem duplicar)
     date       dia a que pertence, formato AAAA-MM-DD
     createdAt  quando foi criado
     updatedAt  quando foi alterado pela última vez
   ========================================================= */
window.DB = window.DB || {};

DB.COLLECTIONS = ['foods', 'foodEntries', 'workouts', 'water', 'reading', 'books', 'settings'];

DB.uid = () => (crypto.randomUUID ? crypto.randomUUID()
  : Date.now().toString(36) + Math.random().toString(36).slice(2));

DB.todayKey = (d = new Date()) => {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/* Adaptador em memória (protótipo). Na próxima etapa será
   substituído por um adaptador IndexedDB, persistente. */
DB.MemoryAdapter = function () {
  const data = {};
  DB.COLLECTIONS.forEach(c => (data[c] = new Map()));
  return {
    async put(col, rec) { data[col].set(rec.id, rec); return rec; },
    async get(col, id) { return data[col].get(id) || null; },
    async remove(col, id) { data[col].delete(id); },
    async all(col) { return [...data[col].values()]; },
  };
};

DB.store = (function () {
  let adapter = DB.MemoryAdapter();
  const stamp = rec => {
    const now = new Date().toISOString();
    return { id: rec.id || DB.uid(), createdAt: rec.createdAt || now, ...rec, updatedAt: now };
  };
  return {
    use(a) { adapter = a; },
    save: (col, rec) => adapter.put(col, stamp(rec)),
    get: (col, id) => adapter.get(col, id),
    remove: (col, id) => adapter.remove(col, id),
    all: col => adapter.all(col),
    async byDate(col, date) { return (await adapter.all(col)).filter(r => r.date === date); },
  };
})();
