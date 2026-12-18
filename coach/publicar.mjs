// Valida y publica la revisión semanal (o un ajuste pedido desde la app) como nota en intervals.icu.
// Uso: node coach/publicar.mjs revision.json [--dry] [--force]
// Un ajuste lleva "ajuste": id de la petición y "pedido": lo que pidió; al publicarlo, la petición queda respondida.
import { readFileSync } from 'node:fs';
import * as E from '../engine.js';
import { validateReview, toNote, fromNote, keyOf, sameReview, peticionNote } from '../review.js';
import { connect, hoyMadrid, actividad, kmReferencia, revisiones, peticiones } from './lib.mjs';

const file = process.argv[2];
if (!file) { console.error('Uso: node coach/publicar.mjs revision.json [--dry] [--force]'); process.exit(2); }
const dry = process.argv.includes('--dry'), force = process.argv.includes('--force');

let r;
try { r = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { console.error('JSON no válido: ' + e.message); process.exit(1); }
const hoy = hoyMadrid();
r = { version: 1, ...r, status: 'pending', created: hoy };
delete r.decided;

const c = connect();
const revs = await revisiones(c, E.addDays(hoy, -42), E.addDays(hoy, 21));
const prev = revs.list.find(x => sameReview(x.r, r));
if (prev && prev.r.status === 'accepted' && !force) {
  console.error(`La revisión de la semana ${r.week_start} ya está aceptada por el atleta. No se sobrescribe (usa --force solo si te lo pide).`);
  process.exit(1);
}
let pet = null;
if (r.ajuste) {
  pet = (await peticiones(c, hoy)).find(p => p.id === r.ajuste);
  if (!pet) { console.error(`No encuentro la petición ${r.ajuste} (mírala con node coach/peticion.mjs).`); process.exit(1); }
  const lunesHoy = E.addDays(hoy, -((E.parse(hoy).getDay() + 6) % 7));
  if (r.week_start !== lunesHoy && r.week_start !== E.addDays(lunesHoy, 7)) { console.error(`Un ajuste es para esta semana (${lunesHoy}) o la siguiente (${E.addDays(lunesHoy, 7)}).`); process.exit(1); }
  if (r.days?.some(it => it.date < hoy && it.date >= r.week_start)) console.log('Nota: los días ya pasados no se tocan al aceptar; déjalos como estaban.');
} else if (r.week_start && r.week_start < hoy) console.error(`Aviso: la semana ${r.week_start} ya ha empezado.`);

const lunes = /^\d{4}-\d{2}-\d{2}$/.test(r.week_start || '') ? r.week_start : hoy;
const acts = (await c.activities(E.addDays(lunes, -35), E.addDays(lunes, -1))).map(actividad);
const k = kmReferencia(lunes, acts);
const v = validateReview(r, { prevRunKm: k.referencia });

for (const w of v.warnings) console.log('AVISO: ' + w);
if (v.errors.length) {
  for (const e of v.errors) console.log('ERROR: ' + e);
  console.log(`\n${v.errors.length} error(es). Corrige revision.json y vuelve a ejecutar.`);
  process.exit(1);
}
const runKm = r.days.reduce((s, it) => { const p = it.id ? E.S[it.id] : it.custom; return s + (p && p.type === 'Run' ? p.km || 0 : 0); }, 0);
console.log(`Válida: ${r.days.length} días, ${runKm} km de carrera (referencia reciente: ${k.referencia} km).`);
if (dry) { console.log('(--dry: no se ha publicado nada)'); process.exit(0); }

await c.upsert([toNote(r)]);
const back = (await c.events(r.week_start, r.week_start)).find(e => e.external_id === keyOf(r));
const ok = back && JSON.stringify(fromNote(back)) === JSON.stringify(r);
console.log(ok ? `Publicada en intervals.icu: «${back.name}».` : 'ERROR: la nota no se ha guardado bien.');
if (ok && pet) {
  const { eventId, ...p } = pet;
  await c.upsert([peticionNote({ ...p, estado: 'hecha', respondida: new Date().toISOString(), ajuste: keyOf(r), respuesta: r.title })]);
  console.log('Petición marcada como respondida.');
}
process.exit(ok ? 0 : 1);
