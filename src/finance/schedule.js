// Kopplar Ekonomins månadsrutin och engångsuppgifter till daterade uppgifter i Familjeskärmens schema.
// Rubrikerna är neutrala (inga belopp) eftersom schemat syns för hela familjen på surfplattan.

export const EK_PHASES = [
  { key: 'pay', day: 25, title: '💰 Ekonomi: Lön & månadens överföring', ids: ['t1', 't2', 't3', 't4'] },
  { key: 'month', day: 1, title: '💰 Ekonomi: Månadsguide (CSV & saldon)', ids: ['t5', 't6', 't7'] },
  { key: 'mid', day: 15, title: '💰 Ekonomi: Halvtidskoll', ids: ['t8'] },
];

const pad = n => String(n).padStart(2, '0');
const monthKey = (y, m) => `${y}-${pad(m)}`;

export function parseEkSource(src) {
  const s = String(src || '');
  let m = /^ek:m:(pay|month|mid):(\d{4}-\d{2})$/.exec(s);
  if (m) return { kind: 'm', key: m[1], month: m[2] };
  m = /^ek:o:([A-Za-z0-9_-]+)$/.exec(s);
  if (m) return { kind: 'o', id: m[1] };
  return null;
}

export const isEkSource = src => !!parseEkSource(src);

export function phaseDone(checks, key) {
  const ph = EK_PHASES.find(p => p.key === key);
  return !!ph && ph.ids.every(id => !!(checks || {})[id]);
}

// Månadsrutinens uppgifter för denna och nästa månad, från och med idag, som inte redan finns.
export function monthlyPlan(today, existingSources = new Set()) {
  const [y, mo] = today.split('-').map(Number);
  const months = [[y, mo], mo === 12 ? [y + 1, 1] : [y, mo + 1]];
  const out = [];
  for (const [yy, mm] of months) {
    for (const ph of EK_PHASES) {
      const due = `${yy}-${pad(mm)}-${pad(ph.day)}`;
      const source = `ek:m:${ph.key}:${monthKey(yy, mm)}`;
      if (due < today || existingSources.has(source)) continue;
      out.push({ title: ph.title, person: 'niklas', done: false, due_date: due, source });
    }
  }
  return out.sort((a, b) => a.due_date.localeCompare(b.due_date));
}

// Engångsuppgifter med datum som inte är avbockade i Ekonomi och inte redan finns i schemat.
export function oneoffPlan(tasks = [], oneoffChecks = {}, existingSources = new Set()) {
  return tasks
    .filter(t => t && t.id && /^\d{4}-\d{2}-\d{2}$/.test(t.due_date || '') && !oneoffChecks[t.id])
    .map(t => ({
      title: `💰 Ekonomi: ${t.todo_title || 'Engångsuppgift'}`,
      person: 'niklas',
      done: false,
      due_date: t.due_date,
      source: `ek:o:${t.id}`,
    }))
    .filter(t => !existingSources.has(t.source));
}
