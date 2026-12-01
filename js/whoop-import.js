/* =========================================================
   IMPORTAR A EXPORTAÇÃO DA WHOOP (ficheiro enviado por email)
   - Aceita o .zip tal como chega, ou os ficheiros .csv lá de dentro
     (physiological_cycles.csv, sleeps.csv, workouts.csv).
   - Reconhece os ficheiros pelos títulos das colunas, em inglês,
     espanhol ou português (a WHOOP exporta na língua da conta).
   - Por dia guarda: sono (sem sestas), recuperação (%), strain,
     variabilidade cardíaca (VFC) e frequência cardíaca em repouso.
     Os treinos, se escolhidos, juntam-se à sessão desse dia.
   - Tudo fica só no telemóvel. Importar o mesmo ficheiro outra vez
     atualiza os dias, sem duplicar (cada dia/treino tem um id fixo).
   ========================================================= */
window.DB = window.DB || {};

DB.whoopImport = (function () {
  const { store } = DB;

  /* ---------- Ler o .zip (sem bibliotecas externas) ---------- */
  async function unzip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('zip');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const out = [];
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true);
      const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), cmtLen = dv.getUint16(p + 32, true);
      const local = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nameLen));
      p += 46 + nameLen + extraLen + cmtLen;
      if (!/\.csv$/i.test(name) || /(^|\/)__MACOSX\//.test(name)) continue;
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const raw = u8.subarray(start, start + size);
      let bytes;
      if (method === 0) bytes = raw;
      else if (method === 8) {
        if (typeof DecompressionStream === 'undefined') throw new Error('zip-antigo');
        const s = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        bytes = new Uint8Array(await new Response(s).arrayBuffer());
      } else continue;
      out.push({ name, text: new TextDecoder().decode(bytes) });
    }
    return out;
  }

  /* ---------- Ler CSV ---------- */
  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const first = text.slice(0, text.indexOf('\n') >>> 0);
    const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.some(x => x !== '')) rows.push(row);
        row = [];
      } else cell += c;
    }
    row.push(cell);
    if (row.some(x => x !== '')) rows.push(row);
    return rows;
  }

  const norm = h => h.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

  /* Títulos das colunas (inglês · espanhol · português) */
  const F = {
    cycleStart: /^(cycle start time|hora de inicio del ciclo|hora de inicio do ciclo|inicio do ciclo)/,
    recovery: /^(recovery score|puntuacion de recuperacion|pontuacao de recuperacao|recuperacao)/,
    rhr: /^(resting heart rate|frecuencia cardiaca en reposo|frequencia cardiaca em repouso)/,
    hrv: /^(heart rate variability|variabilidad de la frecuencia cardiaca|variabilidade da frequencia cardiaca)/,
    dayStrain: /^(day strain|esfuerzo del dia|esforco do dia|esforco diario|strain do dia|strain diario)/,
    sleepOnset: /^(sleep onset|inicio del sueno|inicio do sono)/,
    wakeOnset: /^(wake onset|inicio de la vigilia|inicio da vigilia|despertar|hora de acordar)/,
    asleep: /^(asleep duration|duracion del sueno|duracao do sono|tempo a dormir)( \(min\))?$/,
    light: /^(light sleep duration|duracion del sueno ligero|duracao do sono leve)/,
    deep: /^(deep \(sws\) duration|duracion del sueno profundo|duracao do sono profundo)/,
    rem: /^(rem duration|duracion (del sueno )?rem|duracao (do sono )?rem)/,
    nap: /^(nap|siesta|sesta|soneca)$/,
    workoutStart: /^(workout start time|hora de inicio del entrenamiento|hora de inicio do treino|inicio do treino)/,
    workoutEnd: /^(workout end time|hora de finalizacion del entrenamiento|hora de fin del entrenamiento|hora de fim do treino|fim do treino)/,
    duration: /^(duration|duracion|duracao) \(min\)$/,
    activity: /^(activity name|nombre de la actividad|nome da atividade)/,
    actStrain: /^(activity strain|esfuerzo de (la )?actividad|esforco da atividade|strain da atividade)/,
  };

  function table(text) {
    const rows = parseCSV(text);
    if (!rows.length) return null;
    const heads = rows[0].map(norm);
    const col = {};
    for (const [k, re] of Object.entries(F)) { const i = heads.findIndex(h => re.test(h)); if (i >= 0) col[k] = i; }
    const kind = col.workoutStart != null || (col.activity != null && col.actStrain != null) ? 'workouts'
      : col.dayStrain != null || col.recovery != null ? 'cycles'
      : col.nap != null && (col.asleep != null || col.light != null) ? 'sleeps' : null;
    return { kind, col, rows: rows.slice(1), heads: rows[0] };
  }

  /* ---------- Datas e números ---------- */
  // A WHOOP escreve as horas na hora local, ex.: "2026-11-30 23:41:03"
  let dmy = true;
  function parseTime(s) {
    if (!s) return null;
    let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})/);
    if (m) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
    m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})[ ,]+(\d{1,2}):(\d{2})/);
    if (m) return dmy ? new Date(+m[3], m[2] - 1, +m[1], +m[4], +m[5]) : new Date(+m[3], m[1] - 1, +m[2], +m[4], +m[5]);
    return null;
  }
  function detectDateOrder(tables) {
    dmy = true;
    for (const t of tables) for (const r of t.rows) for (const v of r) {
      const m = String(v).match(/^(\d{1,2})\/(\d{1,2})\/\d{4}/);
      if (m && +m[1] > 12) { dmy = true; return; }
      if (m && +m[2] > 12) { dmy = false; return; }
    }
  }
  const num = v => {
    if (v == null) return null;
    let s = String(v).replace('%', '').trim();
    if (!s) return null;
    if (s.includes(',') && !s.includes('.')) s = s.replace(',', '.');
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : null;
  };
  const dayOf = d => (d ? DB.todayKey(d) : null);
  /* Um ciclo vai de adormecer a adormecer: conta no dia em que acordas
     (sem hora de acordar, no dia de início + 6 h). */
  const cycleDay = (start, wake) => dayOf(wake) || (start ? dayOf(new Date(start.getTime() + 6 * 3600000)) : null);

  /* ---------- Ler os ficheiros escolhidos ---------- */
  async function read(fileList) {
    const files = [];
    for (const f of fileList) {
      if (/\.zip$/i.test(f.name) || f.type === 'application/zip') files.push(...(await unzip(await f.arrayBuffer())));
      else files.push({ name: f.name, text: await f.text() });
    }
    const tables = files.map(f => ({ ...table(f.text), name: f.name })).filter(t => t.rows);
    detectDateOrder(tables);

    const days = {};
    const day = k => (days[k] = days[k] || {});
    const sleepFromStages = (r, c) => {
      const a = num(r[c.asleep]);
      if (a != null) return a;
      const s = [c.light, c.deep, c.rem].map(i => (i == null ? null : num(r[i])));
      return s.some(x => x != null) ? s.reduce((t, x) => t + (x || 0), 0) : null;
    };

    for (const t of tables.filter(x => x.kind === 'cycles')) {
      const c = t.col;
      for (const r of t.rows) {
        const k = cycleDay(parseTime(r[c.cycleStart]), parseTime(r[c.wakeOnset]));
        if (!k) continue;
        const d = day(k);
        const v = { strain: num(r[c.dayStrain]), recovery: num(r[c.recovery]), hrv: num(r[c.hrv]), rhr: num(r[c.rhr]) };
        for (const [f, x] of Object.entries(v)) if (x != null) d[f] = x;
        const sl = sleepFromStages(r, c);
        if (sl != null && parseTime(r[c.wakeOnset])) d.cycleSleep = (d.cycleSleep || 0) + sl;
      }
    }
    // Sono do ficheiro de sonos (mais exato: soma os sonos da noite, sem sestas)
    const hasSleeps = tables.some(x => x.kind === 'sleeps');
    for (const t of tables.filter(x => x.kind === 'sleeps')) {
      const c = t.col;
      for (const r of t.rows) {
        if (c.nap != null && /^(true|verdadeiro|verdadero|sim|si|yes|1)$/i.test(String(r[c.nap]).trim())) continue;
        const k = dayOf(parseTime(r[c.wakeOnset])) || cycleDay(parseTime(r[c.cycleStart]), null);
        const sl = sleepFromStages(r, c);
        if (!k || sl == null) continue;
        day(k).sleepMin = (day(k).sleepMin || 0) + sl;
      }
    }
    for (const d of Object.values(days)) {
      if (!hasSleeps && d.cycleSleep != null) d.sleepMin = d.cycleSleep;
      delete d.cycleSleep;
      if (d.sleepMin != null) d.sleepMin = Math.round(d.sleepMin);
    }

    const workouts = [];
    for (const t of tables.filter(x => x.kind === 'workouts')) {
      const c = t.col;
      for (const r of t.rows) {
        const s = parseTime(r[c.workoutStart]), e = parseTime(r[c.workoutEnd]);
        if (!s) continue;
        const minutes = Math.round(num(r[c.duration]) ?? (e ? (e - s) / 60000 : 0));
        const sport = String(r[c.activity] || '').trim();
        workouts.push({ date: dayOf(s), info: { id: 'csv:' + r[c.workoutStart] + ':' + sport, strain: num(r[c.actStrain]), sport, minutes } });
      }
    }
    const keys = Object.keys(days).sort();
    return { days, keys, workouts, kinds: tables.map(t => t.kind).filter(Boolean),
      unknown: tables.filter(t => !t.kind && !/journal/i.test(t.name)).map(t => ({ name: t.name, heads: t.heads.slice(0, 6) })) };
  }

  /* ---------- Guardar ---------- */
  async function save(res, withWorkouts) {
    for (const k of res.keys) {
      const old = (await store.get('whoopDays', 'whoop:' + k)) || {};
      await store.save('whoopDays', { ...old, id: 'whoop:' + k, date: k, ...res.days[k], imported: true });
    }
    let w = 0;
    if (withWorkouts) for (const x of res.workouts.sort((a, b) => (a.info.id < b.info.id ? -1 : 1))) { await DB.whoop.mergeWorkout(x.date, x.info); w++; }
    const s = await store.get('settings', 'goals');
    const first = res.keys[0];
    await store.save('settings', { ...s,
      whoopSince: s.whoopSince && s.whoopSince < first ? s.whoopSince : first,
      sleepGoalH: s.sleepGoalH || 7, strainGoal: s.strainGoal || 10,
      whoopImportedAt: new Date().toISOString(), whoopImportedTo: res.keys[res.keys.length - 1] });
    return { days: res.keys.length, workouts: w };
  }

  return { read, save, parseCSV, unzip };
})();
