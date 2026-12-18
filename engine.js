// Motor del entrenador: habla con intervals.icu, calcula el semáforo y gestiona el calendario.
// Funciona igual en el navegador y en Node (para pruebas).
import { S, CAL, VARIANTS, WHY } from './plan.js';
import { sessionFor, fromNote, toNote, isReviewEvent, sameReview, isPeticionEvent, fromPeticion } from './review.js';
import { logsFrom } from './fuerza.js';

export { S, CAL, WHY };
export const THRESH = { verde_plus: 1.5, verde: -1, ambar: -2.5 };
export const DOW = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

// ---------- fechas (siempre locales) ----------
export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const todayIso = () => iso(new Date());

// ---------- cliente intervals.icu ----------
export function client({ athleteId, apiKey, base = 'https://intervals.icu/api/v1' }) {
  const auth = 'Basic ' + btoa('API_KEY:' + apiKey);
  async function req(method, path, { params, body } = {}) {
    const url = new URL(base + path);
    for (const [k, v] of Object.entries(params || {})) url.searchParams.set(k, v);
    const r = await fetch(url, {
      method, headers: { Authorization: auth, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) throw new Error(`intervals.icu ${r.status} en ${method} ${path}`);
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  }
  const a = `/athlete/${athleteId}`;
  return {
    athlete: () => req('GET', a),
    wellness: (oldest, newest) => req('GET', `${a}/wellness`, { params: { oldest, newest } }),
    activities: (oldest, newest) => req('GET', `${a}/activities`, { params: { oldest, newest } }),
    events: (oldest, newest) => req('GET', `${a}/events`, { params: { oldest, newest } }),
    upsert: evs => req('POST', `${a}/events/bulk`, { params: { upsert: 'true' }, body: evs }),
    remove: id => req('DELETE', `${a}/events/${id}`),
    putWellness: (date, fields) => req('PUT', `${a}/wellness/${date}`, { body: { id: date, ...fields } }),
    createActivity: body => req('POST', `${a}/activities/manual`, { body }),
    updateActivity: (id, body) => req('PUT', `/activity/${id}`, { body }),
    deleteActivity: id => req('DELETE', `/activity/${id}`),
    streams: (id, types) => req('GET', `/activity/${id}/streams.json`, { params: { types } }),
  };
}

export const isDayEvent = e => /^coach-\d{4}-\d{2}-\d{2}$/.test(e.external_id || '');

export async function loadAll(c, today) {
  const [wellness, activities, evs] = await Promise.all([
    c.wellness(addDays(today, -45), today),
    c.activities(addDays(today, -60), addDays(today, 1)),   // 60 días: historial de cargas de fuerza
    c.events(addDays(today, -21), addDays(today, 14)),
  ]);
  const reviews = evs.filter(isReviewEvent).map(ev => ({ ev, r: fromNote(ev) })).filter(x => x.r);
  setReviews(reviews.map(x => x.r));
  const peticiones = evs.filter(isPeticionEvent).map(fromPeticion).filter(Boolean).sort((a, b) => a.id < b.id ? 1 : -1);
  return { wellness, activities, events: evs.filter(isDayEvent), reviews, peticiones, logs: logsFrom(activities) };
}

// ---------- semáforo ----------
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };

export function readiness(today, wellness) {
  const W = Object.fromEntries(wellness.map(r => [r.id, r]));
  const prev = (key, days, k = 1) => {
    const out = [];
    for (let i = 1; i <= days; i++) { const v = (W[addDays(today, -i)] || {})[key]; if (v) out.push(v * k); }
    return out;
  };
  const t = W[today] || {}, comps = [], m = {};

  const rhr = t.restingHR, base = prev('restingHR', 30);
  if (rhr && base.length >= 7) {
    const mu = mean(base), s = sd(base) || 1, d = rhr - mu;
    const p = (d >= 6 || d / s >= 2) ? -2 : d >= 3 ? -1 : d <= -2 ? 0.5 : 0;
    Object.assign(m, { rhr, rhr_base: mu, rhr_delta: d });
    comps.push({ key: 'rhr', label: 'FC en reposo', value: `${rhr} ppm`, ref: `media 30 d: ${Math.round(mu)}`, points: p });
  } else comps.push({ key: 'rhr', label: 'FC en reposo', value: 'sin dato', ref: 'aún no sincronizada', points: null });

  if (t.sleepSecs) {
    const h = t.sleepSecs / 3600, l3 = [h, ...prev('sleepSecs', 2, 1 / 3600)], a3 = mean(l3);
    let p = h < 5.5 ? -2 : h < 6.5 ? -1 : h >= 7.5 ? 0.5 : 0;
    if (a3 < 6.5) p -= 0.5;
    Object.assign(m, { sleep_h: h, sleep_3d: a3 });
    comps.push({ key: 'sleep', label: 'Sueño', value: `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}'`, ref: `media 3 noches: ${a3.toFixed(1).replace('.', ',')} h`, points: p });
  } else comps.push({ key: 'sleep', label: 'Sueño', value: 'sin dato', ref: 'aún no sincronizado', points: null });

  const w = (t.ctl != null ? t : W[addDays(today, -1)]) || {};
  if (w.ctl != null && w.atl != null) {
    const tsb = w.ctl - w.atl, ratio = w.ctl ? w.atl / w.ctl : 1;
    const p = tsb < -25 ? -2 : (tsb < -15 || ratio > 1.4) ? -1 : tsb > 5 ? 0.5 : 0;
    Object.assign(m, { ctl: w.ctl, atl: w.atl, tsb });
    comps.push({ key: 'load', label: 'Carga (forma)', value: `${tsb >= 0 ? '+' : ''}${Math.round(tsb)}`, ref: `fitness ${Math.round(w.ctl)} · fatiga ${Math.round(w.atl)}`, points: p });
  } else comps.push({ key: 'load', label: 'Carga (forma)', value: 'sin dato', ref: '', points: null });

  const score = comps.reduce((s, c) => s + (c.points ?? 0), 0);
  return { metrics: m, comps, score, today: t };
}

// Check-in con los campos propios de intervals.icu: escala 1 (mejor) a 4 (peor)
export const CHECKIN = [
  ['sleepQuality', 'Sueño', ['Genial', 'Bien', 'Normal', 'Mal']],
  ['fatigue', 'Fatiga', ['Baja', 'Normal', 'Alta', 'Extrema']],
  ['soreness', 'Agujetas', ['Pocas', 'Normal', 'Muchas', 'Extremas']],
  ['stress', 'Estrés', ['Bajo', 'Normal', 'Alto', 'Extremo']],
  ['mood', 'Ánimo', ['Genial', 'Bien', 'Normal', 'Bajo']],
  ['motivation', 'Ganas', ['Muchas', 'Bastantes', 'Normal', 'Pocas']],
];
export function checkinPoints(w) {
  if (!w) return null;
  const v = CHECKIN.map(q => w[q[0]]).filter(x => x >= 1 && x <= 4);
  if (v.length < CHECKIN.length) return null;
  const a = mean(v);
  return a <= 1.75 ? 1 : a <= 2.5 ? 0 : a <= 3 ? -1 : -2;
}
export const hasPain = w => !!(w && w.injury >= 2);

export function levelFor(score, cp, pain, session) {
  const sc = score + (cp ?? 0);
  let l = sc >= THRESH.verde_plus ? 'verde_plus' : sc > THRESH.verde ? 'verde' : sc > THRESH.ambar ? 'ambar' : 'rojo';
  if (cp == null && l === 'verde_plus') l = 'verde';            // sin check-in no se aprieta
  if (pain && session && session.type === 'Run' && (l === 'verde' || l === 'verde_plus')) l = 'ambar';
  return { level: l, total: Math.round(sc * 10) / 10 };
}

// ---------- plan y calendario ----------
// Las revisiones semanales y los ajustes aceptados mandan sobre el plan fijo (el más reciente gana:
// por semana, y dentro de la misma semana un ajuste pedido después pisa a la revisión del domingo).
let OVR = {};
const order = r => r.week_start + (r.ajuste ? '~' + r.ajuste : '');
export function setReviews(list) {
  OVR = {};
  for (const r of [...list].filter(r => r.status === 'accepted').sort((a, b) => order(a) < order(b) ? -1 : 1))
    for (const it of r.days) { const s = sessionFor(it); if (s) OVR[it.date] = s; }
}
export const basePlanned = d => (CAL[d] ? S[CAL[d]] : null);
export const planned = d => OVR[d] || basePlanned(d);
export function variants(d) {
  const p = planned(d);
  if (!p) return {};
  const v = VARIANTS[p.kind] || {}, out = {};
  for (const l of ['verde_plus', 'ambar', 'rojo']) if (v[l]) out[l] = S[v[l]];
  // sin verde+ en un día suave si mañana hay calidad
  const tom = planned(addDays(d, 1));
  if (p.kind === 'easy' && tom && tom.kind === 'quality') delete out.verde_plus;
  return out;
}
const byName = name => Object.values(OVR).find(s => s.name === name) || Object.values(S).find(s => s.name === name) || null;

// Qué sesión hay realmente en el calendario para un día y si es un cambio
export function dayState(d, events) {
  const p = planned(d), ev = events.find(e => e.external_id === `coach-${d}`) || null;
  if (!ev) return { planned: p, current: p && p.kind !== 'rest' ? null : p, ev: null, changed: false, missing: !!(p && p.kind !== 'rest') };
  if (p && ev.name === p.name) return { planned: p, current: p, ev, changed: false };
  const cur = byName(ev.name);
  if (p && cur && cur.id === p.id) return { planned: p, current: p, ev, changed: false };
  const known = cur && (Object.values(variants(d)).some(v => v.id === cur.id) || cur.kind === 'quality');
  if (known) return { planned: p, current: cur, ev, changed: true };
  return { planned: p, current: p, ev, changed: false, stale: true };
}

export function toEvent(s, d) {
  let desc = s.steps;
  if (!desc) {
    desc = s.notes.replace(/(\d+)"/g, '$1 seg').replace(/(\d+)'/g, '$1 min')
      .split('\n').map(l => l.replace(/^[-\s]+/, '')).join('\n');
  }
  return { category: 'WORKOUT', start_date_local: `${d}T00:00:00`, type: s.type, name: s.name,
    description: desc, moving_time: s.mins * 60, external_id: `coach-${d}` };
}

// Sube a intervals.icu lo que falte o esté desactualizado de hoy a +6 días (respeta los cambios aceptados)
export async function syncWeek(c, today, events) {
  const up = [], del = [];
  for (let k = 0; k < 7; k++) {
    const d = addDays(today, k), st = dayState(d, events), p = st.planned;
    if (!p || p.kind === 'rest') { if (st.ev && !st.changed) del.push(st.ev.id); continue; }
    if (st.missing || st.stale) up.push(toEvent(p, d));
  }
  if (up.length) await c.upsert(up);
  for (const id of del) await c.remove(id);
  return { uploaded: up.length, deleted: del.length };
}

// Aceptar una propuesta. En rojo sobre un día de calidad, la calidad se mueve al siguiente día suave.
export async function accept(c, d, level, session, events) {
  const ops = [toEvent(session, d)], notes = [];
  const p = planned(d);
  if (level === 'rojo' && p && p.kind === 'quality') {
    for (let k = 1; k <= 3; k++) {
      const nd = addDays(d, k), st = dayState(nd, events);
      if (st.planned && st.planned.kind === 'easy' && !st.changed) {
        ops.push(toEvent(p, nd)); notes.push(`${p.name} pasa al ${DOW[parse(nd).getDay()].toLowerCase()} ${parse(nd).getDate()}`); break;
      }
    }
  }
  await c.upsert(ops);
  return notes;
}

// Volver a la sesión prevista (y deshacer una reubicación hecha desde ese día)
export async function revert(c, d, events) {
  const p = planned(d), ops = [];
  if (p) ops.push(toEvent(p, d));
  if (p && p.kind === 'quality') {
    for (let k = 1; k <= 3; k++) {
      const nd = addDays(d, k), st = dayState(nd, events);
      if (st.changed && st.current && st.current.id === p.id) ops.push(toEvent(st.planned, nd));
    }
  }
  if (ops.length) await c.upsert(ops);
}

// ---------- revisión semanal ----------
// Aceptar: la revisión pasa a ser el plan de esa semana y se sube al calendario (desde hoy).
export async function acceptReview(c, today, r, events, reviews) {
  const nr = { ...r, status: 'accepted', decided: today };
  await c.upsert([toNote(nr)]);
  setReviews([...reviews.map(x => x.r).filter(x => !sameReview(x, r)), nr]);
  const up = [], del = [];
  for (const it of r.days) {
    if (it.date < today) continue;
    const s = sessionFor(it), ev = events.find(e => e.external_id === `coach-${it.date}`);
    if (!s || s.kind === 'rest') { if (ev) del.push(ev.id); } else up.push(toEvent(s, it.date));
  }
  if (up.length) await c.upsert(up);
  for (const id of del) await c.remove(id);
  return nr;
}
export async function rejectReview(c, today, r) {
  const nr = { ...r, status: 'rejected', decided: today };
  await c.upsert([toNote(nr)]);
  return nr;
}
// Deshacer: vuelve a "pendiente" y los días recuperan el plan anterior
export async function undoReview(c, today, r, events, reviews) {
  const nr = { ...r, status: 'pending' }; delete nr.decided;
  await c.upsert([toNote(nr)]);
  setReviews([...reviews.map(x => x.r).filter(x => !sameReview(x, r)), nr]);
  const up = [], del = [];
  for (const it of r.days) {
    if (it.date < today) continue;
    const s = planned(it.date), ev = events.find(e => e.external_id === `coach-${it.date}`);
    if (!s || s.kind === 'rest') { if (ev) del.push(ev.id); } else up.push(toEvent(s, it.date));
  }
  if (up.length) await c.upsert(up);
  for (const id of del) await c.remove(id);
  return nr;
}

// ---------- semana y tendencias ----------
const cat = t => /Run/.test(t) ? 'Run' : /Ride/.test(t) ? 'Ride' : /Swim/.test(t) ? 'Swim' : (t === 'WeightTraining' || t === 'Workout') ? 'WeightTraining' : t;

export function weekView(today, data, strengthDates = []) {
  const byDay = {};
  for (const a of data.activities) (byDay[a.start_date_local.slice(0, 10)] ||= []).push({
    type: cat(a.type), name: a.name || '', mins: Math.round((a.moving_time || 0) / 60), km: Math.round((a.distance || 0) / 100) / 10 });
  for (const d of strengthDates) if (!(byDay[d] || []).some(x => x.type === 'WeightTraining')) (byDay[d] ||= []).push({ type: 'WeightTraining', name: 'Fuerza (Hevy)', mins: 50, km: 0 });
  const days = [];
  for (let k = -3; k <= 7; k++) {
    const d = addDays(today, k), st = dayState(d, data.events);
    days.push({ date: d, dow: DOW[parse(d).getDay()], day: parse(d).getDate(), session: st.current || st.planned, changed: st.changed, done: d <= today ? (byDay[d] || []) : [] });
  }
  const dow = (parse(today).getDay() + 6) % 7, mon = addDays(today, -dow);
  const wk = { run_km_plan: 0, run_km_done: 0, hours_plan: 0, hours_done: 0, strength_plan: 0, strength_done: 0 };
  for (let k = 0; k < 7; k++) {
    const d = addDays(mon, k), st = dayState(d, data.events), s = st.current || st.planned;
    if (s) { wk.hours_plan += s.mins / 60; wk.run_km_plan += s.km || 0; wk.strength_plan += s.type === 'WeightTraining' ? 1 : 0; }
    if (d <= today) for (const a of byDay[d] || []) {
      wk.hours_done += (a.mins || 0) / 60; wk.run_km_done += a.type === 'Run' ? a.km : 0; wk.strength_done += a.type === 'WeightTraining' ? 1 : 0;
    }
  }
  for (const k in wk) wk[k] = Math.round(wk[k] * 10) / 10;
  const W = Object.fromEntries(data.wellness.map(r => [r.id, r]));
  const trend = [];
  for (let k = 41; k >= 0; k--) {
    const d = addDays(today, -k), r = W[d] || {};
    trend.push({ d, rhr: r.restingHR || null, sleep: r.sleepSecs ? r.sleepSecs / 3600 : null, ctl: r.ctl ?? null, atl: r.atl ?? null });
  }
  return { days, week: wk, trend };
}

// Hevy: fechas con sesión a partir del CSV exportado ("9 dic 2026, 07:46")
const MES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, sept: 9, oct: 10, nov: 11, dic: 12 };
export function hevyDates(csvText) {
  const out = new Set();
  for (const m of csvText.matchAll(/"(\d{1,2}) (\w+) (\d{4}), \d{1,2}:\d{2}"/g)) {
    const mo = MES[m[2].toLowerCase()];
    if (mo) out.add(`${m[3]}-${String(mo).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`);
  }
  return [...out].sort();
}
