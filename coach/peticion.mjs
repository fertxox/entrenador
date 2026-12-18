// Peticiones que el atleta hace a la IA desde la app.
// node coach/peticion.mjs                     -> JSON con las pendientes (y las 3 últimas respondidas, de contexto)
// node coach/peticion.mjs --responder ID --texto "..."   -> la marca como respondida sin ajuste (solo un mensaje)
// (si propones un ajuste de la semana, publicar.mjs ya la marca como respondida)
import { peticionNote } from '../review.js';
import { connect, hoyMadrid, arg, peticiones } from './lib.mjs';

const c = connect(), hoy = hoyMadrid();
const all = await peticiones(c, hoy);
const id = arg('--responder');
if (id) {
  const p = all.find(x => x.id === id), texto = arg('--texto');
  if (!p) { console.error(`No existe la petición ${id}.`); process.exit(1); }
  if (!texto || texto.length > 1200) { console.error('Falta --texto (≤1.200 caracteres).'); process.exit(1); }
  const { eventId, ...q } = p;
  await c.upsert([peticionNote({ ...q, estado: 'hecha', respondida: new Date().toISOString(), respuesta: texto })]);
  console.log('Petición respondida.');
} else {
  const pend = all.filter(p => p.estado !== 'hecha').map(({ eventId, ...p }) => p);
  console.log(JSON.stringify({ hoy, pendientes: pend, ultimas_respondidas: all.filter(p => p.estado === 'hecha').slice(0, 3).map(({ eventId, ...p }) => p) }, null, 1));
}
