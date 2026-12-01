/* =========================================================
   CALENDÁRIO: cria um ficheiro .ics no próprio telemóvel e
   abre-o, para o iPhone mostrar "Adicionar ao Calendário".
   Nada vai para nenhum servidor: o ficheiro é feito aqui.
   ========================================================= */
window.DB = window.DB || {};

DB.cal = (function () {
  const pad = n => String(n).padStart(2, '0');
  // texto seguro dentro do .ics (vírgulas, ponto e vírgula e mudanças de linha)
  const txt = s => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const dkey = k => k.replace(/-/g, '');

  /* Um evento: { uid, title, date: 'AAAA-MM-DD', time: 'HH:MM' | null, minutes, note }
     Com hora: usa a hora local do telemóvel. Sem hora: evento de dia inteiro. */
  function vevent(e) {
    const lines = ['BEGIN:VEVENT', `UID:${e.uid || DB.uid()}@daily-balance`, `DTSTAMP:${stamp()}`];
    if (e.time) {
      const [h, m] = e.time.split(':').map(Number);
      const start = DB.keyToDate(e.date); start.setHours(h, m, 0, 0);
      const end = new Date(start.getTime() + (e.minutes || 50) * 60000);
      const f = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
      lines.push(`DTSTART:${f(start)}`, `DTEND:${f(end)}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${dkey(e.date)}`, `DTEND;VALUE=DATE:${dkey(DB.shiftKey(e.date, 1))}`);
    }
    lines.push(`SUMMARY:${txt(e.title)}`);
    if (e.note) lines.push(`DESCRIPTION:${txt(e.note)}`);
    lines.push('END:VEVENT');
    return lines.join('\r\n');
  }

  const ics = events => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Daily Balance//PT', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    ...events.map(vevent), 'END:VCALENDAR'].join('\r\n') + '\r\n';

  const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  /* Abre o ficheiro: no iPhone, o Safari mostra os eventos com "Adicionar";
     no computador, descarrega o ficheiro .ics. */
  function open(events, name = 'daily-balance') {
    if (!events.length) return false;
    const body = ics(events);
    if (isIOS()) {
      location.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(body);
      return true;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([body], { type: 'text/calendar;charset=utf-8' }));
    a.download = name + '.ics';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return true;
  }

  return { ics, open };
})();
