/* =========================================================
   ARMAZENAMENTO DE DADOS
   Toda a app fala com os dados apenas através deste módulo.
   No futuro, para sincronizar na cloud, basta acrescentar um
   novo "adaptador" sem mexer nos ecrãs.

   Cada registo tem sempre:
     id         identificador único (permite sincronizar sem duplicar)
     date       dia a que pertence, AAAA-MM-DD (quando aplicável)
     createdAt  quando foi criado
     updatedAt  quando foi alterado pela última vez
   As eliminações ficam anotadas em "deleted", para que uma futura
   sincronização saiba o que apagar nos outros dispositivos.
   ========================================================= */
window.DB = window.DB || {};

DB.COLLECTIONS = ['foods', 'foodEntries', 'exercises', 'plans', 'workouts', 'water', 'steps', 'reading', 'books', 'habits', 'habitLogs', 'challenges', 'shopping', 'recipes', 'whoopDays', 'appointments', 'clients', 'todos', 'finance', 'agenda', 'journal', 'selfcare', 'notes', 'reminders', 'settings', 'deleted'];

DB.uid = () => (crypto.randomUUID ? crypto.randomUUID()
  : Date.now().toString(36) + Math.random().toString(36).slice(2));

DB.todayKey = (d = new Date()) => {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
DB.keyToDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
DB.shiftKey = (k, days) => { const d = DB.keyToDate(k); d.setDate(d.getDate() + days); return DB.todayKey(d); };

/* Adaptador IndexedDB: base de dados do próprio navegador, persistente */
DB.IDBAdapter = function (name = 'daily-balance', version = 14) {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open(name, version);
    r.onupgradeneeded = () => {
      const d = r.result;
      DB.COLLECTIONS.forEach(c => {
        if (!d.objectStoreNames.contains(c)) d.createObjectStore(c, { keyPath: 'id' }).createIndex('date', 'date');
      });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('blocked'));
  }));
  const tx = (col, mode, fn) => open().then(d => new Promise((res, rej) => {
    const t = d.transaction(col, mode), req = fn(t.objectStore(col));
    t.oncomplete = () => res(req ? req.result : undefined);
    t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }));
  return {
    ready: open,
    put: (c, rec) => tx(c, 'readwrite', s => s.put(rec)).then(() => rec),
    get: (c, id) => tx(c, 'readonly', s => s.get(id)).then(v => v || null),
    remove: (c, id) => tx(c, 'readwrite', s => s.delete(id)),
    all: c => tx(c, 'readonly', s => s.getAll()),
    byDate: (c, date) => tx(c, 'readonly', s => s.index('date').getAll(date)),
    clear: c => tx(c, 'readwrite', s => s.clear()),
  };
};

/* Adaptador em memória: só é usado se o navegador não permitir IndexedDB
   (por exemplo, na pré-visualização). Os dados perdem-se ao fechar. */
DB.MemoryAdapter = function () {
  const data = {};
  DB.COLLECTIONS.forEach(c => (data[c] = new Map()));
  return {
    ready: async () => {},
    async put(c, rec) { data[c].set(rec.id, structuredClone(rec)); return rec; },
    async get(c, id) { const v = data[c].get(id); return v ? structuredClone(v) : null; },
    async remove(c, id) { data[c].delete(id); },
    async all(c) { return [...data[c].values()].map(v => structuredClone(v)); },
    async byDate(c, date) { return (await this.all(c)).filter(r => r.date === date); },
    async clear(c) { data[c].clear(); },
  };
};

DB.store = (function () {
  let adapter = DB.MemoryAdapter();
  const stamp = rec => {
    const now = new Date().toISOString();
    return { ...rec, id: rec.id || DB.uid(), createdAt: rec.createdAt || now, updatedAt: now };
  };
  return {
    use(a) { adapter = a; },
    /* acesso direto (sem mexer nas datas), usado pela sincronização */
    raw: () => adapter,
    save: (col, rec) => adapter.put(col, stamp(rec)),
    get: (col, id) => adapter.get(col, id),
    async remove(col, id) {
      await adapter.remove(col, id);
      await adapter.put('deleted', { id: col + ':' + id, collection: col, recordId: id, deletedAt: new Date().toISOString() });
    },
    all: col => adapter.all(col),
    byDate: (col, date) => adapter.byDate(col, date),

    /* Cópia de segurança: todos os dados, tal como estão guardados */
    async exportAll() {
      const data = {};
      for (const c of DB.COLLECTIONS) data[c] = await adapter.all(c);
      // o acesso à WHOOP não entra na cópia (volta-se a ligar no telemóvel novo)
      data.settings = data.settings.filter(r => r.id !== 'whoop-auth');
      return data;
    },
    /* Restaurar: substitui todos os dados pelos da cópia (mantém ids e datas originais) */
    async replaceAll(data) {
      for (const c of DB.COLLECTIONS) {
        await adapter.clear(c);
        for (const rec of (data[c] || [])) if (rec && rec.id) await adapter.put(c, rec);
      }
    },
  };
})();

/* Valores iniciais dos objetivos (alteráveis em Alimentação → Objetivos) */
DB.DEFAULT_SETTINGS = { id: 'goals', nutrition: { protein: 130, carbs: 200, fat: 65 }, waterMl: 2000 };

DB.init = async function () {
  DB.persistent = false;
  try {
    if (!('indexedDB' in window)) throw new Error('no idb');
    const a = DB.IDBAdapter();
    await a.ready();
    DB.store.use(a);
    DB.persistent = true;
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  } catch (e) { /* fica o adaptador em memória */ }
  if (!(await DB.store.get('settings', 'goals'))) await DB.store.save('settings', DB.DEFAULT_SETTINGS);
  // Passos (acrescentados em dez. 2026): objetivo inicial e dia a partir do qual contam
  const st = await DB.store.get('settings', 'goals');
  if (st.stepsGoal == null) await DB.store.save('settings', { ...st, stepsGoal: 10000, stepsSince: DB.todayKey() });
  if (DB.seedPlans) await DB.seedPlans();
  if (DB.mergeFemoral) await DB.mergeFemoral();
  if (DB.seedFoods) await DB.seedFoods();
};
