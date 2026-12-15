// Resumen de datos para la revisión semanal. Uso: node coach/datos.mjs [--semana AAAA-MM-DD] > datos.json
import * as E from '../engine.js';
import { S, CAL } from '../plan.js';
import { LIMITS } from '../review.js';
import { connect, hoyMadrid, proximoLunes, arg, actividad, kmReferencia, revisiones } from './lib.mjs';

const c = connect();
const hoy = hoyMadrid();
const lunes = arg('--semana') || proximoLunes(hoy);

const [wellness, actsRaw, revs] = await Promise.all([
  c.wellness(E.addDays(hoy, -60), hoy),
  c.activities(E.addDays(hoy, -49), hoy),
  revisiones(c, E.addDays(hoy, -42), E.addDays(lunes, 13)),
]);
const acts = actsRaw.map(actividad).sort((a, b) => a.fecha < b.fecha ? -1 : 1);
const W = Object.fromEntries(wellness.map(r => [r.id, r]));
const ses = s => s ? `${s.name} (${s.id}, ${s.kind})` : 'nada previsto';

// Bienestar y semáforo de los últimos 14 días
const bienestar = [];
for (let k = 13; k >= 0; k--) {
  const d = E.addDays(hoy, -k), w = W[d] || {}, R = E.readiness(d, wellness);
  const cp = E.checkinPoints(w), lv = E.levelFor(R.score, cp, E.hasPain(w), E.planned(d));
  bienestar.push({
    fecha: d, fc_reposo: w.restingHR ?? null, sueno_h: w.sleepSecs ? Math.round(w.sleepSecs / 360) / 10 : null,
    fitness_ctl: w.ctl != null ? Math.round(w.ctl) : null, fatiga_atl: w.atl != null ? Math.round(w.atl) : null,
    checkin: Object.fromEntries(E.CHECKIN.map(q => [q[1], w[q[0]] ? q[2][w[q[0]] - 1] : null]).concat([['Molestias', w.injury ? ['Ninguna', 'Leve', 'Fuerte', 'Lesión'][w.injury - 1] : null]])),
    semaforo: lv.level, puntos: lv.total,
  });
}

// Resumen por semanas (lunes a domingo), las 6 últimas
const semanas = [];
const lunesHoy = E.addDays(hoy, -((E.parse(hoy).getDay() + 6) % 7));
for (let k = 5; k >= 0; k--) {
  const ini = E.addDays(lunesHoy, -7 * k), fin = E.addDays(ini, 6);
  const a = acts.filter(x => x.fecha >= ini && x.fecha <= fin), sum = (f, g) => a.filter(f).reduce((s, x) => s + g(x), 0);
  semanas.push({
    inicio: ini, carrera_km: Math.round(sum(x => x.deporte === 'Run', x => x.km) * 10) / 10, carrera_sesiones: a.filter(x => x.deporte === 'Run').length,
    bici_h: Math.round(sum(x => x.deporte === 'Ride', x => x.min) / 6) / 10, natacion_sesiones: a.filter(x => x.deporte === 'Swim').length,
    fuerza_sesiones_registradas: a.filter(x => x.deporte === 'Fuerza').length, horas: Math.round(sum(() => true, x => x.min) / 6) / 10,
    carga: Math.round(sum(() => true, x => x.carga || 0)),
  });
}

// Últimos 7 días: previsto frente a hecho
const ultimos = [];
for (let k = 6; k >= 0; k--) {
  const d = E.addDays(hoy, -k), st = E.dayState(d, revs.dayEvents);
  ultimos.push({ fecha: d, dia: E.DOW[E.parse(d).getDay()], previsto: ses(E.planned(d)), en_calendario: st.ev ? st.ev.name : null, hecho: acts.filter(a => a.fecha === d) });
}

// Plan actual de la semana a planificar y de la siguiente
const planActual = [];
for (let k = 0; k < 14; k++) {
  const d = E.addDays(lunes, k), p = E.planned(d);
  planActual.push({ fecha: d, dia: E.DOW[E.parse(d).getDay()], sesion: p ? { id: p.id, nombre: p.name, kind: p.kind, min: p.mins, km: p.km } : null, origen: p ? (p.custom || !CAL[d] || S[CAL[d]] !== p ? 'revision_aceptada' : 'plan_base') : 'sin_plan' });
}

const ref = kmReferencia(lunes, acts);
console.log(JSON.stringify({
  hoy, semana_a_planificar: { inicio: lunes, fin: E.addDays(lunes, 6) },
  km_carrera: ref,
  tope_km_carrera_semana: Math.min(LIMITS.weekRunKm, Math.floor(ref.referencia * LIMITS.runKmGrowth + 3)),
  limites: LIMITS,
  bienestar_14_dias: bienestar,
  semanas,
  ultimos_7_dias: ultimos,
  actividades_28_dias: acts.filter(a => a.fecha >= E.addDays(hoy, -27)),
  plan_actual: planActual,
  revisiones_anteriores: revs.list.map(x => ({ semana: x.r.week_start, estado: x.r.status, titulo: x.r.title })),
  biblioteca: Object.values(S).map(s => ({ id: s.id, type: s.type, kind: s.kind, nombre: s.name, min: s.mins, km: s.km, resumen: s.summary })),
  nota: 'La fuerza se registra en Hevy y normalmente NO aparece en actividades: que no haya sesiones de fuerza registradas no significa que no se hicieran.',
}, null, 1));
