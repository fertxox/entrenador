// Utilidades comunes de los scripts de la revisión semanal (Node 18+).
import { spawnSync } from 'node:child_process';
import * as E from '../engine.js';

// En la nube de Claude la salida a internet va por un proxy (HTTPS_PROXY) que fetch de Node
// solo usa con NODE_USE_ENV_PROXY=1 desde el arranque: si falta, se relanza el script con ella.
if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
  const r = spawnSync(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } });
  process.exit(r.status ?? 1);
}

export function connect() {
  const athleteId = process.env.INTERVALS_ATHLETE_ID, apiKey = process.env.INTERVALS_API_KEY;
  if (!athleteId || !apiKey) {
    console.error('Faltan INTERVALS_ATHLETE_ID e INTERVALS_API_KEY en las variables de entorno.');
    process.exit(2);
  }
  return E.client({ athleteId, apiKey });
}

// Fecha de hoy en Madrid, sea cual sea la zona horaria de la máquina
export const hoyMadrid = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
// Lunes siguiente a una fecha (si es domingo, el de mañana)
export function proximoLunes(d) {
  const dow = E.parse(d).getDay();
  return E.addDays(d, ((8 - dow) % 7) || 7);
}
export const arg = (name, def = null) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : def;
};

const cat = t => /Run/.test(t) ? 'Run' : /Ride/.test(t) ? 'Ride' : /Swim/.test(t) ? 'Swim' : /Weight|Workout|Strength/.test(t) ? 'Fuerza' : t;
export function actividad(a) {
  return {
    fecha: a.start_date_local.slice(0, 10), deporte: cat(a.type), nombre: a.name || '',
    min: Math.round((a.moving_time || 0) / 60), km: Math.round((a.distance || 0) / 100) / 10,
    fc_media: a.average_heartrate ? Math.round(a.average_heartrate) : null,
    carga: a.icu_training_load ?? null, rpe: a.icu_rpe ?? null, sensaciones: a.feel ?? null,
  };
}

// Km de carrera hechos y previstos en la semana que empieza en `lunes`
export function kmSemana(lunes, acts) {
  let hechos = 0, previstos = 0;
  for (let k = 0; k < 7; k++) {
    const d = E.addDays(lunes, k), p = E.planned(d);
    if (p && p.type === 'Run') previstos += p.km || 0;
    for (const a of acts) if (a.fecha === d && a.deporte === 'Run') hechos += a.km;
  }
  return { hechos: Math.round(hechos * 10) / 10, previstos };
}

// Referencia para el tope de subida: lo mayor entre lo previsto/hecho la semana anterior
// y la mejor semana hecha de las 4 anteriores a esa.
export function kmReferencia(lunes, acts) {
  const ant = kmSemana(E.addDays(lunes, -7), acts);
  let mejor = 0;
  for (let k = 2; k <= 5; k++) mejor = Math.max(mejor, kmSemana(E.addDays(lunes, -7 * k), acts).hechos);
  return { semana_anterior: ant, mejor_de_las_4_anteriores: mejor, referencia: Math.max(ant.hechos, ant.previstos, mejor) };
}

// Carga revisiones existentes (y deja el plan del motor al día con las aceptadas)
export async function revisiones(c, desde, hasta) {
  const { fromNote, isReviewEvent } = await import('../review.js');
  const evs = await c.events(desde, hasta);
  const list = evs.filter(isReviewEvent).map(ev => ({ ev, r: fromNote(ev) })).filter(x => x.r);
  E.setReviews(list.map(x => x.r));
  return { list, dayEvents: evs.filter(E.isDayEvent) };
}

// Peticiones del atleta desde la app (las de los últimos 10 días, la más reciente primero)
export async function peticiones(c, hoy) {
  const { isPeticionEvent, fromPeticion } = await import('../review.js');
  return (await c.events(E.addDays(hoy, -10), E.addDays(hoy, 1))).filter(isPeticionEvent).map(fromPeticion).filter(Boolean).sort((a, b) => a.id < b.id ? 1 : -1);
}
