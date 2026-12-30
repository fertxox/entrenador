// Registro de fuerza: ejercicios de cada sesión, guardado como actividad manual en intervals.icu
// y lectura del historial (para «la última vez» en la app y para la revisión semanal).
const MARK = '\n\n--- datos para la app (no editar) ---\n';
export const EXT = 'coach-fz-';

const deacc = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const STOP = new Set(['con', 'barra', 'libre', 'mancuernas', 'mancuerna', 'smith', 'asistido', 'asistida', 'pesado', 'pesada', 'lento', 'lenta', 'por', 'pierna', 'lado', 'al', 'pecho']);
// Clave estable del ejercicio: «Sentadilla con barra libre» y «Sentadilla con barra» son el mismo
export const exKey = name => deacc(name.toLowerCase()).replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9 -]/g, ' ')
  .split(/\s+/).filter(w => w && !STOP.has(w)).join('-');

// Hevy → ejercicio del plan. Máquina Smith y barra libre no se mezclan en la sentadilla (los kilos no se comparan).
const FROM_HEVY = [
  [/goblet/, 'sentadilla-goblet'],
  [/bulgar/, 'sentadilla-bulgara'],
  [/hack/, 'sentadilla-hack'],
  [/(sentadilla|squat).*smith/, 'sentadilla-smith'],
  [/^(sentadilla|squat)( \((barra|barbell)\))?$/, 'sentadilla'],
  [/(rumano|romanian).*(una pierna|single)|single leg romanian/, 'peso-muerto-rumano-a-una'],
  [/(rumano|romanian).*(mancuerna|dumbbell)/, 'peso-muerto-rumano-mancuernas'],
  [/rumano|romanian/, 'peso-muerto-rumano'],
  [/(empuje de cadera|hip thrust).*(maquina(?! smith)|machine)/, 'hip-thrust-maquina'],
  [/empuje de cadera|hip thrust/, 'hip-thrust'],
  [/(gemelo|pantorrilla|calf).*(sentado|seated)|soleo/, 'soleo'],
  [/(gemelo|pantorrilla|calf).*(una pierna|single)/, 'gemelo-a-una'],
  [/(gemelo|calf).*(de pie|standing)/, 'gemelo-de-pie'],
  [/copenhag|cophenag|copenag/, 'copenhagen-plank'],
  [/^(press de banca|bench press) \((barra|barbell)\)/, 'press-banca'],
  [/^(remo sentado|seated (cable )?row)/, 'remo'],
  [/^(jalon al pecho|lat pulldown)/, 'jalon'],
  [/step.?up|subida (a|al) (cajon|banco)/, 'step-up-a-cajon-alto'],
  [/nordic/, 'curl-nordico'],
  [/pallof/, 'pallof-press'],
  [/^(plancha lateral|side plank)/, 'plancha-lateral'],
  [/^(press de hombros?|shoulder press|overhead press)/, 'press-de-hombro'],
];
export const hevyKey = name => {
  const n = deacc(String(name).toLowerCase()).trim(), m = FROM_HEVY.find(x => x[0].test(n));
  return m ? m[1] : exKey(name) || n;
};
// Cómo se llama en su Hevy cada ejercicio del plan (los que ya ha usado)
export const HEVY_NAME = {
  'sentadilla': 'Sentadilla (Barra)', 'hip-thrust': 'Empuje de Caderas (Barra)', 'gemelo-de-pie': 'Elevación de Gemelos de Pie (Máquina Smith)',
  'copenhagen-plank': 'Cophenague (Bueno)', 'press-banca': 'Press de Banca (Barra)', 'remo': 'Remo Sentado (Máquina)',
  'sentadilla-bulgara': 'Sentadilla Búlgara (Mancuerna)', 'soleo': 'Elevación de Gemelos Sentado', 'plancha-lateral': 'Plancha Lateral',
  'jalon': 'Jalón al Pecho (Cable)', 'dominadas-asistidas-o-jalon': 'Jalón al Pecho (Cable)', 'peso-muerto-rumano-a-una': 'Peso Muerto Rumano a Una Pierna (Mancuerna)',
  'gemelo-a-una': 'Elevación de Gemelos a Una Pierna (Mancuerna)', 'press-de-hombro': 'Press de Hombros Sentado (Máquina)',
};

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

export const fmtKg = kg => String(kg).replace('.', ',');
// Una serie en texto: «42,5×8», «×12» (sin peso) o «30"»
export const fmtSet = s => s.secs != null ? `${s.secs}"` : `${s.kg != null ? fmtKg(s.kg) : ''}×${s.reps ?? ''}${s.rpe ? ` @${fmtKg(s.rpe)}` : ''}`;

// Resumen de un ejercicio a partir de sus series: «3×8» y el peso máximo (lo que lee la revisión)
export function summarize(sets) {
  if (!sets.length) return { sr: '', kg: null };
  if (sets.some(s => s.secs != null)) return { sr: `${sets.length}×${Math.max(...sets.map(s => s.secs || 0))}"`, kg: null };
  const reps = sets.map(s => s.reps || 0), cnt = {};
  for (const r of reps) cnt[r] = (cnt[r] || 0) + 1;
  const mode = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a] || b - a)[0];
  const kgs = sets.map(s => s.kg).filter(k => k != null);
  return { sr: reps.every(r => r === reps[0]) ? `${sets.length}×${mode}` : `${sets.length}×${reps.join('-')}`, kg: kgs.length ? Math.max(...kgs) : null };
}
// Series de un registro antiguo (solo «3×8» y kilos)
export function setsOf(e) {
  if (Array.isArray(e.sets)) return e.sets;
  const m = String(e.sr || '').match(/(\d+)×(\d+)("?)/);
  if (!m) return [];
  return Array.from({ length: +m[1] }, () => m[3] ? { secs: +m[2] } : { kg: e.kg ?? null, reps: +m[2] });
}
export const volume = ex => ex.reduce((v, e) => v + setsOf(e).reduce((s, x) => s + (x.kg || 0) * (x.reps || 0), 0), 0);

export function describe(log) {
  const lines = [`Esfuerzo (RPE): ${log.rpe}/10 · ${log.mins} min · ${Math.round(volume(log.ex)).toLocaleString('es-ES')} kg de volumen`];
  for (const e of log.ex) { const s = setsOf(e); if (s.length) lines.push(`• ${e.n}: ${s.map(fmtSet).join(', ')}`); }
  if (log.notes) lines.push('', 'Notas: ' + log.notes);
  return lines.join('\n') + MARK + JSON.stringify({ v: 1, session: log.session, ex: log.ex, rpe: log.rpe, notes: log.notes || '' });
}

// Músculos de cada ejercicio para el mapa muscular de intervals.icu: [patrón, categoría, principales, secundarios].
// Gana el primero que encaja; un ejercicio sin patrón se manda igual, pero sin músculos.
const MUSC = [
  [/nordic|femoral|leg curl/, 'legs', ['hamstrings'], ['glutes', 'calves']],
  [/soleo|gemelo sentado/, 'calves', ['soleus'], ['calves']],
  [/gemelo|calf|talones/, 'calves', ['calves'], ['soleus']],
  [/copenhagen|aductor/, 'legs', ['adductors'], ['abs', 'obliques']],
  [/pallof|plancha lateral/, 'abs', ['obliques'], ['abs', 'glutes']],
  [/plancha|plank|dead bug|abdominal|crunch/, 'abs', ['abs'], ['obliques']],
  [/hip thrust|puente|gluteo/, 'legs', ['glutes'], ['hamstrings']],
  [/peso muerto|deadlift|buenos dias/, 'legs', ['hamstrings', 'glutes'], ['lower-back', 'forearms']],
  [/sentadilla|step-?up|zancada|prensa|bulgara|squat/, 'legs', ['quads', 'glutes'], ['hamstrings', 'adductors']],
  [/extension(es)? de cuadriceps/, 'legs', ['quads'], []],
  [/dominada|jalon|pull-?up/, 'back', ['lats'], ['biceps', 'forearms']],
  [/remo|row/, 'back', ['lats', 'traps'], ['biceps', 'shoulders']],
  [/press.*(hombro|militar)/, 'shoulders', ['shoulders'], ['triceps', 'traps']],
  [/press|flexiones|fondos/, 'chest', ['chest'], ['triceps', 'shoulders']],
  [/biceps|curl/, 'arms', ['biceps'], ['forearms']],
  [/triceps/, 'arms', ['triceps'], []],
];
const PER_SIDE = /bulgara|step-?up|una pierna|copenhagen|pallof|plancha lateral|zancada/;

// El registro en el formato de fuerza de intervals.icu (series, reps, kilos y músculos en su página).
// Los kilos van tal como se apuntan, para que el total levantado coincida con el volumen de la app.
export function strengthOf(log) {
  const exercises = [];
  for (const e of log.ex) {
    const sets = setsOf(e).filter(s => s.secs != null || s.reps != null);
    if (!sets.length) continue;
    const name = deacc(e.n.toLowerCase()), m = MUSC.find(x => x[0].test(name));
    const time = sets.some(s => s.secs != null), kg = sets.some(s => s.kg > 0);
    exercises.push({
      name: e.n, external_id: e.k, measure: time ? 'time' : kg ? 'weight_reps' : 'reps',
      ...(m ? { category: m[1], muscles: m[2], secondary: m[3] } : {}),
      ...(PER_SIDE.test(name) ? { per_side: true } : {}),
      sets: sets.map(s => ({ type: 'normal', ...(s.secs != null ? { seconds: Math.round(s.secs) } : { reps: Math.round(s.reps) }), ...(s.kg > 0 ? { kg: s.kg } : {}) })),
    });
  }
  return exercises.length ? { exercises } : null;
}
// Guarda con el detalle de fuerza; si intervals.icu no acepta ese detalle (400/422), guarda igual lo demás
async function withStrength(send, body, log) {
  const strength = strengthOf(log);
  if (!strength) return send(body);
  try { return await send({ ...body, strength }); }
  catch (e) { if (!/\b4(00|22)\b/.test(e.message)) throw e; return send(body); }
}

// Sesión que llega de Hevy a través de intervals.icu (suelta o ya unida a la actividad del reloj).
// Los calentamientos no cuentan para la progresión; los kilos totales son los que calcula intervals.icu.
const isHevy = a => !!(a && a.strength && (a.strength.source === 'HEVY' || a.source === 'HEVY') && (a.strength.exercises || []).length);
function fromHevy(a) {
  const ex = [];
  for (const e of a.strength.exercises) {
    const sets = (e.sets || []).filter(s => s.type !== 'warmup' && (s.seconds || s.reps != null))
      .map(s => s.reps == null ? { secs: s.seconds } : { kg: s.kg > 0 ? s.kg : null, reps: s.reps, ...(s.rpe ? { rpe: s.rpe } : {}) });
    if (!sets.length) continue;
    const k = hevyKey(e.name || ''), had = ex.find(x => x.k === k);
    if (had) { had.sets.push(...sets); Object.assign(had, summarize(had.sets)); } else ex.push({ k, n: e.name || 'Ejercicio', sets, ...summarize(sets) });
  }
  if (!ex.length) return null;
  return { id: a.id, date: a.start_date_local.slice(0, 10), name: a.name, mins: Math.round((a.moving_time || a.elapsed_time || 0) / 60), session: null, ex,
    rpe: a.icu_rpe ?? null, notes: '', src: 'hevy', kg: a.kg_lifted ?? null };
}
// Esfuerzo de una sesión de Hevy (Hevy no lo manda): se guarda en la actividad y ajusta la carga si se queda corta
export function saveRpe(c, a, rpe) {
  const est = loadFor(rpe, Math.round((a.moving_time || a.elapsed_time || 0) / 60)) || 0;
  return c.updateActivity(a.id, { icu_rpe: rpe, ...(est > (a.icu_training_load || 0) ? { icu_training_load: est } : {}) });
}

// Lee un registro de una actividad (null si no es nuestra)
export function fromActivity(a) {
  if (isHevy(a)) return fromHevy(a);
  const d = a && a.description;
  if (!d || !d.includes(MARK)) return null;
  try {
    const j = JSON.parse(d.slice(d.indexOf(MARK) + MARK.length));
    return { id: a.id, date: a.start_date_local.slice(0, 10), name: a.name, mins: Math.round((a.moving_time || 0) / 60), session: j.session, ex: j.ex || [], rpe: j.rpe, notes: j.notes || '' };
  } catch { return null; }
}
export const logsFrom = acts => {
  // si la copia de Hevy sigue apareciendo junto a la del reloj ya completada, vale la del reloj
  const joined = new Set(acts.filter(a => isHevy(a) && a.source !== 'HEVY').map(a => a.start_date_local.slice(0, 10)));
  return acts.filter(a => !(a.source === 'HEVY' && joined.has(a.start_date_local.slice(0, 10))))
    .map(fromActivity).filter(Boolean).sort((a, b) => a.date < b.date ? 1 : -1);
};

// Lo último registrado de cada ejercicio antes de una fecha: { clave: { date, sr, kg } }
export function lastByExercise(logs, before) {
  const out = {};
  for (const l of logs) if (l.date < before) for (const e of l.ex) if (!out[e.k] && setsOf(e).length) out[e.k] = { date: l.date, sr: e.sr, kg: e.kg, sets: setsOf(e) };
  const j = out.jalon, d = 'dominadas-asistidas-o-jalon';
  if (j && (!out[d] || out[d].date < j.date)) out[d] = j;
  return out;
}

// Actividad del reloj que puede ser la sesión de fuerza (Cardio en el Forerunner llega como «Workout»)
const WATCH_TYPES = ['WeightTraining', 'Workout', 'HighIntensityIntervalTraining'];
export const isWatchStrength = a => a.source !== 'MANUAL' && WATCH_TYPES.includes(a.type) && !fromActivity(a);
const dayOf = a => a.start_date_local.slice(0, 10);
const longest = list => list.sort((a, b) => (b.moving_time || 0) - (a.moving_time || 0))[0] || null;
// Campos para que la actividad del reloj pase a ser la sesión de fuerza (conserva su pulso y su hora)
function watchFields(a, log) {
  const est = loadFor(log.rpe, log.mins) || 0;
  return { name: log.name, description: describe(log), icu_rpe: log.rpe, type: 'WeightTraining',
    ...(est > (a.icu_training_load || 0) ? { icu_training_load: est } : {}) };
}

// Guarda (crea o actualiza) el registro del día. Si ese día hay una actividad del reloj, la completa
// y borra la copia que la app hubiera creado antes, para que no salgan dos sesiones.
export async function saveLog(c, log, activities) {
  const same = activities.filter(a => dayOf(a) === log.date);
  const mine = same.find(a => a.source === 'MANUAL' && fromActivity(a));
  const watch = longest(same.filter(isWatchStrength)) || same.find(a => a.source !== 'MANUAL' && fromActivity(a));
  if (watch) {
    const r = await withStrength(b => c.updateActivity(watch.id, b), watchFields(watch, log), log);
    if (mine) await c.deleteActivity(mine.id);
    return r;
  }
  const fields = { name: log.name, description: describe(log), icu_rpe: log.rpe,
    moving_time: log.mins * 60, elapsed_time: log.mins * 60, icu_training_load: loadFor(log.rpe, log.mins) };
  if (mine) return withStrength(b => c.updateActivity(mine.id, b), fields, log);
  return withStrength(b => c.createActivity(b), { ...fields, type: 'WeightTraining',
    start_date_local: `${log.date}T${log.time || '07:30'}:00`, external_id: EXT + log.date }, log);
}

// Une los registros hechos en la app con la actividad del reloj del mismo día (si el reloj sincronizó después).
// El registro se copia entero a la actividad del reloj y la copia manual se borra. Devuelve cuántas unió.
export async function mergeDuplicates(c, activities) {
  let n = 0;
  for (const m of activities.filter(a => a.source === 'MANUAL' && fromActivity(a))) {
    const w = longest(activities.filter(a => dayOf(a) === dayOf(m) && isWatchStrength(a)));
    if (!w) continue;
    const l = fromActivity(m);
    await withStrength(b => c.updateActivity(w.id, b), watchFields(w, { ...l, mins: Math.round((w.moving_time || 0) / 60) || l.mins }), l);
    await c.deleteActivity(m.id);
    n++;
  }
  return n;
}

// Tiempo entre series (de un ✓ al siguiente) por ejercicio, en segundos
export function cycles(log) {
  const out = [];
  for (const e of log.ex) {
    const t = setsOf(e).map(s => s.at).filter(Boolean);
    for (let i = 1; i < t.length; i++) out.push({ k: e.k, n: e.n, s: t[i] - t[i - 1] });
  }
  return out;
}

// Pulso en cada serie a partir del pulso del reloj: máximo al terminar la serie y mínimo antes de la siguiente
export function hrPerSet(log, startEpoch, time, hr) {
  const at = (from, to) => { const v = []; for (let i = 0; i < time.length; i++) { const t = startEpoch + time[i]; if (t >= from && t <= to && hr[i]) v.push(hr[i]); } return v; };
  const all = log.ex.flatMap(e => setsOf(e).map((s, j) => ({ e: e.n, j: j + 1, s }))).filter(x => x.s.at).sort((a, b) => a.s.at - b.s.at);
  return all.map((x, i) => {
    const next = all[i + 1], peak = at(x.s.at - 45, x.s.at + 10), rest = next ? at(x.s.at, next.s.at - 20) : [];
    return { ejercicio: x.e, serie: x.j, serie_txt: fmtSet(x.s), pulso_max: peak.length ? Math.max(...peak) : null,
      hasta_siguiente_s: next ? next.s.at - x.s.at : null, pulso_min_descanso: rest.length ? Math.min(...rest) : null };
  });
}
