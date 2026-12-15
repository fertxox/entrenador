// Registro de fuerza: ejercicios de cada sesión, guardado como actividad manual en intervals.icu
// y lectura del historial (para «la última vez» en la app y para la revisión semanal).
const MARK = '\n\n--- datos para la app (no editar) ---\n';
export const EXT = 'coach-fz-';

const deacc = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const STOP = new Set(['con', 'barra', 'libre', 'mancuernas', 'mancuerna', 'smith', 'asistido', 'asistida', 'pesado', 'pesada', 'lento', 'lenta', 'por', 'pierna', 'lado', 'al', 'pecho']);
// Clave estable del ejercicio: «Sentadilla con barra libre» y «Sentadilla con barra» son el mismo
export const exKey = name => deacc(name.toLowerCase()).replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9 -]/g, ' ')
  .split(/\s+/).filter(w => w && !STOP.has(w)).join('-');

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const NOKG = /plancha|plank|copenhagen|pallof|pogo|salto|comba|dominada|n[oó]rdico/i;
const SXR = /(\d+)\s*[×x]\s*(\d+)\s*("|'')?/;

// Ejercicios a partir de las notas de la sesión: líneas «1. Nombre: 3×8 …» (varios unidos con « + »)
export function exercisesFor(session) {
  if (!session || session.type !== 'WeightTraining' || !session.notes) return [];
  const out = [], seen = new Set();
  for (const line of session.notes.split('\n')) {
    const m = line.match(/^\s*\d+\.\s*(.+)$/);
    if (!m) continue;
    for (const part of m[1].split(/\s+\+\s+/)) {
      const x = part.match(SXR);
      let name = (x ? part.slice(0, x.index) : part).trim().replace(/[:\s]+$/, '');
      if (name.includes(':')) name = name.slice(name.lastIndexOf(':') + 1).trim();
      if (!name) continue;
      const k = exKey(name);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      const secs = !!(x && x[3]), paren = (name.match(/\(([^)]*)\)/) || [])[1];
      const rest = x ? part.slice(x.index + x[0].length).trim().replace(/^[,·\s]+/, '') : '';
      out.push({
        k, n: cap(name.replace(/\s*\([^)]*\)/g, '').trim()),
        sr: x ? `${x[1]}×${x[2]}${secs ? '"' : ''}` : '',
        hint: [paren, rest].filter(Boolean).join(' · '),
        kg: !secs && !NOKG.test(name),
      });
    }
  }
  return out;
}

// Carga estimada a partir del esfuerzo (RPE 1-10) y los minutos, en la escala de intervals (≈TSS)
export function loadFor(rpe, mins) {
  if (!rpe || !mins) return null;
  const IF = 0.4 + 0.05 * rpe;
  return Math.round(mins / 60 * IF * IF * 100);
}

const fmtKg = kg => String(kg).replace('.', ',');
export function describe(log) {
  const lines = [`Esfuerzo (RPE): ${log.rpe}/10 · ${log.mins} min`];
  for (const e of log.ex) if (e.sr || e.kg != null) lines.push(`• ${e.n}: ${[e.sr, e.kg != null ? fmtKg(e.kg) + ' kg' : ''].filter(Boolean).join(' · ')}`);
  if (log.notes) lines.push('', 'Notas: ' + log.notes);
  return lines.join('\n') + MARK + JSON.stringify({ v: 1, session: log.session, ex: log.ex, rpe: log.rpe, notes: log.notes || '' });
}

// Lee un registro de una actividad (null si no es nuestra)
export function fromActivity(a) {
  const d = a && a.description;
  if (!d || !d.includes(MARK)) return null;
  try {
    const j = JSON.parse(d.slice(d.indexOf(MARK) + MARK.length));
    return { id: a.id, date: a.start_date_local.slice(0, 10), name: a.name, mins: Math.round((a.moving_time || 0) / 60), session: j.session, ex: j.ex || [], rpe: j.rpe, notes: j.notes || '' };
  } catch { return null; }
}
export const logsFrom = acts => acts.map(fromActivity).filter(Boolean).sort((a, b) => a.date < b.date ? 1 : -1);

// Lo último registrado de cada ejercicio antes de una fecha: { clave: { date, sr, kg } }
export function lastByExercise(logs, before) {
  const out = {};
  for (const l of logs) if (l.date < before) for (const e of l.ex) if (!out[e.k] && (e.sr || e.kg != null)) out[e.k] = { date: l.date, sr: e.sr, kg: e.kg };
  return out;
}

// Guarda (crea o actualiza) el registro del día. Si ese día hay una actividad de fuerza del reloj, la completa.
export async function saveLog(c, log, activities) {
  const same = activities.filter(a => a.start_date_local.slice(0, 10) === log.date);
  const mine = same.find(a => fromActivity(a));
  const watch = same.find(a => (a.type === 'WeightTraining' || a.type === 'Workout') && !fromActivity(a));
  const target = mine || watch;
  const fields = { name: log.name, description: describe(log), icu_rpe: log.rpe };
  if (target) {
    if (!target.icu_training_load && !target.average_heartrate) fields.icu_training_load = loadFor(log.rpe, log.mins);
    if (target === mine) Object.assign(fields, { moving_time: log.mins * 60, elapsed_time: log.mins * 60, icu_training_load: loadFor(log.rpe, log.mins) });
    return c.updateActivity(target.id, fields);
  }
  return c.createActivity({
    ...fields, type: 'WeightTraining', start_date_local: `${log.date}T${log.time || '07:30'}:00`,
    moving_time: log.mins * 60, elapsed_time: log.mins * 60, icu_training_load: loadFor(log.rpe, log.mins), external_id: EXT + log.date,
  });
}
