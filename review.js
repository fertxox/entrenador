// Revisión semanal: formato, validación y conversión a nota de intervals.icu.
// La usan la app (para mostrar y aplicar la propuesta) y los scripts de coach/ (para publicarla).
import { S } from './plan.js';

export const TYPES = ['Run', 'Ride', 'Swim', 'WeightTraining', 'Workout', 'Rest'];
// tipo de día del plan base -> deporte. Las variantes por color existen para estos tipos.
export const KIND_TYPE = { easy: 'Run', quality: 'Run', long: 'Run', ride: 'Ride', swim: 'Swim', strength: 'WeightTraining', recovery: 'Workout', rest: 'Rest' };
export const LIMITS = { weekRunKm: 60, longRunMins: 120, rideMins: 300, qualityPerWeek: 2, runKmGrowth: 1.15 };
const MARK = '\n\n--- datos para la app (no editar) ---\n';
export const REVIEW_PREFIX = 'coach-review-';
export const AJUSTE_PREFIX = 'coach-ajuste-';     // ajuste que pide el atleta desde la app (uno por petición)
export const PETICION_PREFIX = 'coach-peticion-';
// Identificador de una propuesta: la revisión del domingo es una por semana; los ajustes, uno por petición
export const keyOf = r => r.ajuste ? `${AJUSTE_PREFIX}${r.week_start}-${r.ajuste}` : REVIEW_PREFIX + r.week_start;
export const sameReview = (a, b) => keyOf(a) === keyOf(b);

const isoRe = /^\d{4}-\d{2}-\d{2}$/;
const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const add = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return iso(d); };

// Sesión completa para un día de la revisión (de la biblioteca o personalizada)
export function sessionFor(item) {
  if (item.id) return S[item.id] || null;
  const c = item.custom;
  if (!c) return null;
  return { id: 'ai-' + item.date, type: c.type, kind: c.kind, name: c.name, mins: c.mins | 0, km: c.km || 0, summary: c.summary || '', steps: c.steps || '', notes: c.notes || '', custom: true };
}

// Pasos para el reloj: líneas vacías, cabeceras ("Series 4x") o pasos ("- 6m 4:00-4:08/km Pace", "- 15s rest")
const STEP = /^- (\d+h)?(\d+m)?(\d+s)?(\d+mtr|\d+(\.\d+)?km)? ?(rest|\d+-\d+% LTHR|\d+% LTHR|\d+:\d\d-\d+:\d\d\/km Pace|Z[1-5] HR)?$/;
function checkSteps(steps) {
  const bad = [];
  for (const l of steps.split('\n')) {
    const t = l.trim();
    if (!t) continue;
    if (t.startsWith('-')) {
      if (/^- \d+x/.test(t)) { bad.push(`«${t}»: las repeticiones van en una cabecera aparte («Series 4x»)`); continue; }
      const m = t.match(STEP);
      if (!m || !(m[1] || m[2] || m[3] || m[4])) bad.push(`«${t}»: paso no reconocido`);
    } else if (/["']/.test(t)) bad.push(`«${t}»: sin comillas en las cabeceras`);
  }
  return bad;
}

// Devuelve { errors, warnings }. Con errores la app no deja aplicarla.
export function validateReview(r, { prevRunKm = null } = {}) {
  const E = [], W = [];
  if (!r || typeof r !== 'object') return { errors: ['La revisión no es un objeto JSON.'], warnings: [] };
  if (!isoRe.test(r.week_start || '') || pd(r.week_start).getDay() !== 1) E.push('week_start debe ser un lunes (AAAA-MM-DD).');
  if (!r.title || r.title.length > 90) E.push('Falta el título o pasa de 90 caracteres.');
  if (!r.summary || r.summary.length > 2500) E.push('Falta el resumen o pasa de 2.500 caracteres.');
  if (r.ajuste != null && !/^\d{8}-\d{6}$/.test(r.ajuste)) E.push('ajuste debe ser el id de la petición (AAAAMMDD-HHMMSS).');
  if (r.ajuste != null && (!r.pedido || r.pedido.length > 600)) E.push('Un ajuste lleva en "pedido" lo que pidió el atleta (≤600 caracteres).');
  if (!Array.isArray(r.days) || r.days.length !== 7) { E.push('days debe tener exactamente 7 días (de lunes a domingo).'); return { errors: E, warnings: W }; }
  if (E.length) return { errors: E, warnings: W };

  const sess = [];
  r.days.forEach((it, i) => {
    const d = add(r.week_start, i), tag = `Día ${d}`;
    if (it.date !== d) E.push(`${tag}: la fecha debe ser ${d} (en orden de lunes a domingo).`);
    if (!!it.id === !!it.custom) { E.push(`${tag}: usa "id" de la biblioteca o "custom", no ambos ni ninguno.`); sess.push(null); return; }
    if (it.id && !S[it.id]) { E.push(`${tag}: la sesión "${it.id}" no existe en la biblioteca.`); sess.push(null); return; }
    if (it.custom) {
      const c = it.custom;
      if (!KIND_TYPE[c.kind]) E.push(`${tag}: kind "${c.kind}" no válido (${Object.keys(KIND_TYPE).join(', ')}).`);
      else if (KIND_TYPE[c.kind] !== c.type) E.push(`${tag}: kind "${c.kind}" exige type "${KIND_TYPE[c.kind]}".`);
      if (!c.name || c.name.length < 3 || c.name.length > 60) E.push(`${tag}: el nombre debe tener entre 3 y 60 caracteres.`);
      if (!(Number.isInteger(c.mins) && c.mins >= 0 && c.mins <= 330)) E.push(`${tag}: mins debe ser un entero entre 0 y 330.`);
      if (c.km != null && !(c.km >= 0 && c.km <= 40)) E.push(`${tag}: km fuera de rango.`);
      if ((c.summary || '').length > 200) E.push(`${tag}: summary pasa de 200 caracteres.`);
      if ((c.notes || '').length > 1500) E.push(`${tag}: notes pasa de 1.500 caracteres.`);
      if (['Run', 'Ride', 'Swim'].includes(c.type)) {
        if (!c.steps) E.push(`${tag}: una sesión de ${c.type} necesita steps para el reloj.`);
        else for (const b of checkSteps(c.steps)) E.push(`${tag}: ${b}`);
      } else if (c.steps) E.push(`${tag}: fuerza, movilidad y descanso van sin steps (el detalle en notes).`);
      if (!c.notes && c.type !== 'Rest') W.push(`${tag}: sin notas para el atleta.`);
    }
    if (it.why && it.why.length > 240) E.push(`${tag}: why pasa de 240 caracteres.`);
    sess.push(sessionFor(it));
  });
  if (E.length) return { errors: E, warnings: W };

  // reglas de carga
  const hard = s => s && (s.kind === 'quality' || s.kind === 'long');
  for (let i = 1; i < 7; i++) if (hard(sess[i]) && hard(sess[i - 1])) E.push(`Dos días duros de carrera seguidos (${r.days[i - 1].date} y ${r.days[i].date}).`);
  const q = sess.filter(s => s.kind === 'quality').length;
  if (q > LIMITS.qualityPerWeek) E.push(`Más de ${LIMITS.qualityPerWeek} sesiones de calidad en la semana.`);
  const km = sess.filter(s => s.type === 'Run').reduce((a, s) => a + (s.km || 0), 0);
  if (km > LIMITS.weekRunKm) E.push(`${km} km de carrera: el tope de seguridad es ${LIMITS.weekRunKm}.`);
  if (prevRunKm != null && prevRunKm > 0 && km > prevRunKm * LIMITS.runKmGrowth + 3) E.push(`${km} km de carrera frente a ${prevRunKm} de referencia reciente: sube más de un 15 % (+3 km).`);
  for (const s of sess) {
    if (s.kind === 'long' && s.mins > LIMITS.longRunMins) E.push(`«${s.name}»: la tirada larga no puede pasar de ${LIMITS.longRunMins}'.`);
    if (s.type === 'Ride' && s.mins > LIMITS.rideMins) E.push(`«${s.name}»: la bici no puede pasar de ${LIMITS.rideMins}'.`);
  }
  if (!sess.some(s => ['rest', 'recovery', 'swim'].includes(s.kind) || s.id === 'swim_easy')) W.push('Ningún día de descanso, movilidad o natación suave en la semana.');
  return { errors: E, warnings: W };
}

// ---------- nota de intervals.icu <-> revisión ----------
export function toNote(r) {
  return {
    category: 'NOTE', start_date_local: `${r.week_start}T00:00:00`, external_id: keyOf(r),
    name: `${r.ajuste ? 'Ajuste de la IA' : 'Revisión semanal'}${r.status === 'accepted' ? ' ✓' : r.status === 'rejected' ? ' (descartado)' : ''} · ${r.title}`,
    description: r.summary + MARK + JSON.stringify(r),
  };
}
export function fromNote(ev) {
  const t = ev && ev.description || '', i = t.lastIndexOf(MARK);
  if (i < 0) return null;
  try { const r = JSON.parse(t.slice(i + MARK.length)); return r && r.week_start ? r : null; } catch { return null; }
}
export const isReviewEvent = e => /^coach-(review|ajuste)-/.test(e.external_id || '');

// ---------- peticiones a la IA (nota en intervals; la IA la lee, responde y la marca como hecha) ----------
export const isPeticionEvent = e => (e.external_id || '').startsWith(PETICION_PREFIX);
export function peticionNote(p) {
  const st = p.estado === 'hecha' ? ' ✓' : '';
  return { category: 'NOTE', start_date_local: `${p.id.slice(0, 4)}-${p.id.slice(4, 6)}-${p.id.slice(6, 8)}T00:00:00`, external_id: PETICION_PREFIX + p.id,
    name: `Petición a la IA${st} · ${p.texto.slice(0, 50)}`,
    description: p.texto + (p.respuesta ? '\n\nRespuesta: ' + p.respuesta : '') + MARK + JSON.stringify({ v: 1, ...p }) };
}
export function fromPeticion(ev) {
  const t = ev && ev.description || '', i = t.lastIndexOf(MARK);
  if (i < 0) return null;
  try { const p = JSON.parse(t.slice(i + MARK.length)); return p && p.id && p.texto ? { ...p, eventId: ev.id } : null; } catch { return null; }
}
// id de petición a partir de una fecha local: AAAAMMDD-HHMMSS
export const peticionId = (d = new Date()) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('')
  + '-' + [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join('');
