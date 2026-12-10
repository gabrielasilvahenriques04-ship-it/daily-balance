// =========================================================
// FUNÇÃO "calendario" (Supabase Edge Function)
// Colar no Supabase: Edge Functions → Deploy a new function → Via Editor,
// nome "calendario", e desligar "Verify JWT" (Enforce JWT verification).
//
// Faz duas coisas:
// 1) ?feed=CÓDIGO  → calendário (.ics) com o plano da app, para assinar no
//    iPhone e no Google Calendar. O código secreto é criado na app
//    (Calendário → Ligar calendários). Consultas só com iniciais.
// 2) ?ics=LINK     → vai buscar um calendário privado do Google ou do iCloud
//    para a app o mostrar. Só funciona com o login da app (token do Supabase).
// =========================================================
import { createClient } from 'jsr:@supabase/supabase-js@2';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const sb = createClient(URL_, KEY, { auth: { persistSession: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };
const ALLOWED = [/\.google\.com$/, /\.icloud\.com$/, /^icloud\.com$/, /\.outlook\.com$/, /\.office365\.com$/, /\.live\.com$/];

const pad = (n: number) => String(n).padStart(2, '0');
const txt = (s: unknown) => String(s ?? '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const dk = (k: string) => k.replace(/-/g, '');
const addDays = (k: string, n: number) => { const [y, m, d] = k.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return t.toISOString().slice(0, 10); };
const initials = (name: string) => String(name || '').trim().split(/\s+/).filter(Boolean).map(p => p[0].toUpperCase() + '.').slice(0, 3).join(' ');
const fold = (l: string) => { const out = []; let s = l; while (s.length > 74) { out.push(s.slice(0, 74)); s = ' ' + s.slice(74); } out.push(s); return out.join('\r\n'); };

function vevent(uid: string, title: string, date: string, time: string | null, end: string | null, minutes: number) {
  const L = ['BEGIN:VEVENT', `UID:${uid}@daily-balance`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}`];
  if (time) {
    const [h, m] = time.split(':').map(Number);
    let eh = h, em = m + minutes;
    if (end && end > time) { [eh, em] = end.split(':').map(Number); }
    const extra = Math.floor((eh * 60 + em) / 1440); const t = (eh * 60 + em) % 1440;
    L.push(`DTSTART;TZID=Europe/Lisbon:${dk(date)}T${pad(h)}${pad(m)}00`,
      `DTEND;TZID=Europe/Lisbon:${dk(addDays(date, extra))}T${pad(Math.floor(t / 60))}${pad(t % 60)}00`);
  } else {
    L.push(`DTSTART;VALUE=DATE:${dk(date)}`, `DTEND;VALUE=DATE:${dk(addDays(date, 1))}`);
  }
  L.push(fold(`SUMMARY:${txt(title)}`), 'END:VEVENT');
  return L.join('\r\n');
}

async function feed(token: string) {
  const { data: cfg } = await sb.from('records').select('user_id,data').eq('col', 'settings').eq('id', 'cal-feed')
    .eq('deleted', false).filter('data->>token', 'eq', token).limit(1);
  if (!cfg || !cfg.length || token.length < 20) return new Response('Calendário não encontrado', { status: 404, headers: CORS });
  const uid = cfg[0].user_id, names = cfg[0].data?.names || 'initials';
  const today = new Date().toISOString().slice(0, 10), from = addDays(today, -30), to = addDays(today, 365);
  const rows: any[] = [];
  for (const col of ['agenda', 'appointments', 'todos']) {
    for (let off = 0; ; off += 1000) {
      const { data } = await sb.from('records').select('col,id,data').eq('user_id', uid).eq('col', col).eq('deleted', false).range(off, off + 999);
      if (!data) break;
      rows.push(...data);
      if (data.length < 1000) break;
    }
  }
  const ev: string[] = [];
  for (const r of rows) {
    const d = r.data || {};
    if (r.col === 'agenda' && d.date >= from && d.date <= to) ev.push(vevent('plano-' + r.id, d.title || 'Plano', d.date, d.time || null, d.endTime || null, 30));
    if (r.col === 'appointments' && !d.noteOnly && d.date >= from && d.date <= to) {
      const who = names === 'full' ? d.client : names === 'none' ? '' : initials(d.client);
      ev.push(vevent('consulta-' + r.id, who ? `Consulta · ${who}` : 'Consulta', d.date, d.time || null, null, 50));
    }
    if (r.col === 'todos' && d.due && !d.doneAt && d.due >= from && d.due <= to) ev.push(vevent('tarefa-' + r.id, d.title || 'Tarefa', d.due, d.time || null, null, 30));
  }
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Daily Balance//PT', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Daily Balance', 'X-WR-TIMEZONE:Europe/Lisbon', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H', ...ev, 'END:VCALENDAR'].join('\r\n') + '\r\n';
  return new Response(body, { headers: { ...CORS, 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-cache' } });
}

async function proxy(req: Request, link: string) {
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: { user } } = await sb.auth.getUser(jwt);
  if (!user) return new Response('Sem login', { status: 401, headers: CORS });
  let u: URL;
  try { u = new URL(link.replace(/^webcal:/i, 'https:')); } catch { return new Response('Link inválido', { status: 400, headers: CORS }); }
  if (u.protocol !== 'https:' || !ALLOWED.some(re => re.test(u.hostname))) return new Response('Só calendários do Google, iCloud ou Outlook', { status: 400, headers: CORS });
  const r = await fetch(u.toString(), { headers: { 'User-Agent': 'DailyBalance/1.0' } });
  if (!r.ok) return new Response('O calendário respondeu ' + r.status, { status: 502, headers: CORS });
  return new Response(await r.text(), { headers: { ...CORS, 'Content-Type': 'text/calendar; charset=utf-8' } });
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const q = new URL(req.url).searchParams;
  try {
    if (q.get('feed')) return await feed(q.get('feed')!.replace(/\.ics$/, ''));
    if (q.get('ics')) return await proxy(req, q.get('ics')!);
    return new Response('Daily Balance', { headers: CORS });
  } catch (e) {
    return new Response('Erro: ' + (e instanceof Error ? e.message : String(e)), { status: 500, headers: CORS });
  }
});
