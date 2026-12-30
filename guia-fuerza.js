// Entrenador de fuerza: kilos propuestos para hoy y ficha de cada ejercicio (técnica, sensaciones, errores).
import { setsOf, fmtKg } from './fuerza.js';

// ---------------------------------------------------------------- fichas
// para: qué trabaja · pon: colocación · tec: cómo se hace · nota: qué debes sentir · mal: errores típicos · ojo: cuándo parar
// paso: salto de peso disponible · barra: lleva series de aproximación · kg: qué peso se apunta
const G = {
  'sentadilla': { paso: 2.5, barra: true, kg: 'Apunta el total con la barra (20 kg).',
    para: 'Fuerza general de piernas: más empuje en cada zancada y piernas que aguantan mejor el final de una media.',
    pon: 'Barra sobre los trapecios, no sobre el cuello. Pies a la anchura de los hombros y puntas algo abiertas.',
    tec: ['Coge aire y aprieta el abdomen antes de bajar.', 'Baja en 2-3 segundos, cadera y rodillas a la vez, con la rodilla siguiendo la punta del pie.', 'Llega a muslo paralelo al suelo, o hasta donde mantengas la espalda firme.', 'Sube empujando el suelo con todo el pie y suelta el aire al pasar lo más duro.'],
    nota: 'Cuádriceps y glúteo, con el tronco como un bloque. El peso repartido en todo el pie.',
    mal: 'Rodillas hacia dentro, talones que se levantan o cadera que sube antes que el pecho.',
    ojo: 'Dolor en la rodilla o pinchazo en la zona lumbar. Usa siempre los topes de seguridad.' },
  'peso-muerto-rumano': { paso: 2.5, barra: true, kg: 'Apunta el total con la barra (20 kg).',
    para: 'Isquios y glúteo en estiramiento: es lo que más protege de los tirones al correr rápido.',
    pon: 'De pie con la barra pegada a los muslos, pies a la anchura de la cadera y rodillas un poco flexionadas.',
    tec: ['Lleva la cadera hacia atrás, como si cerraras una puerta con el culo.', 'Baja en 3 segundos con la barra rozando las piernas; la rodilla casi no se mueve.', 'Para cuando notes tirantez en los isquios, normalmente a media espinilla.', 'Sube apretando el glúteo y termina recto, sin echarte hacia atrás.'],
    nota: 'Estiramiento fuerte detrás del muslo al bajar y glúteo al subir. Muy poco en la zona lumbar.',
    mal: 'Redondear la espalda, separar la barra del cuerpo o convertirlo en una sentadilla.',
    ojo: 'Si lo notas sobre todo en la zona lumbar, baja el peso y recorta el recorrido.' },
  'hip-thrust': { paso: 2.5, barra: true, kg: 'Apunta el total con la barra (20 kg).',
    para: 'Glúteo, el motor principal de la zancada.',
    pon: 'Borde del banco justo bajo los omóplatos, barra acolchada sobre la cadera y pies de forma que la espinilla quede vertical arriba.',
    tec: ['Barbilla recogida y mirada al frente.', 'Sube la cadera hasta que rodillas, cadera y hombros queden en línea.', 'Aguanta arriba 1 segundo apretando el glúteo.', 'Baja controlando en 2 segundos.'],
    nota: 'Glúteo a tope arriba. Si lo notas en el cuádriceps, aleja los pies; si lo notas en los isquios, acércalos.',
    mal: 'Arquear la zona lumbar para subir más o empujar con la punta del pie.',
    ojo: 'Molestia lumbar: mete costillas y sube un poco menos.' },
  'gemelo-de-pie': { paso: 2.5, kg: 'Apunta los discos que pones, siempre igual.',
    para: 'Gemelo y tendón de Aquiles más fuertes: más rebote y menos lesiones.',
    pon: 'En la Smith, con la parte delantera del pie sobre un escalón o disco y las rodillas estiradas.',
    tec: ['Baja el talón en 2-3 segundos hasta notar estiramiento.', 'Pausa de 2 segundos abajo, sin rebote.', 'Sube todo lo que puedas y aguanta 1 segundo.'],
    nota: 'Quemazón en la parte alta del gemelo, sobre todo en las últimas 3 repeticiones.',
    mal: 'Medio recorrido, rebotar abajo o doblar las rodillas.',
    ojo: 'Dolor en el tendón de Aquiles que aumenta serie a serie.' },
  'gemelo-a-una': { paso: 2, kg: 'Apunta el peso de la mancuerna.',
    para: 'Lo mismo que el gemelo de pie, igualando una pierna con la otra.',
    pon: 'Un pie en un escalón, la mancuerna en la mano de ese lado y la otra mano apoyada solo para el equilibrio.',
    tec: ['Baja el talón en 3 segundos.', 'Pausa de 1 segundo abajo.', 'Sube del todo por el dedo gordo, sin abrir el tobillo hacia fuera.'],
    nota: 'Gemelo de la pierna de apoyo. Es normal que una pierna vaya peor: empieza por esa.',
    mal: 'Ayudarte tirando con la mano o ir deprisa.',
    ojo: 'Dolor en el tendón de Aquiles o en el talón.' },
  'soleo': { paso: 5, kg: 'Apunta los discos que pones, siempre igual.',
    para: 'El sóleo sostiene el ritmo de carrera: es el músculo que más carga soporta en cada paso.',
    pon: 'Sentado en la máquina, rodilla a 90° y la parte delantera del pie sobre el apoyo.',
    tec: ['Baja el talón en 2-3 segundos hasta estirar.', 'Pausa de 1 segundo.', 'Sube alto y aguanta 1 segundo.'],
    nota: 'Quemazón profunda y baja, más cerca del tobillo que del gemelo.',
    mal: 'Rebotar o recortar el recorrido para mover más peso.',
    ojo: 'Dolor en el tendón de Aquiles.' },
  'copenhagen-plank': {
    para: 'Aductores: estabilizan la pelvis al correr y descargan la cara interna de la rodilla, tu zona de la pata de ganso.',
    pon: 'De lado, antebrazo en el suelo y la pierna de arriba apoyada en un banco. Más fácil: apoya la rodilla. Más difícil: el tobillo.',
    tec: ['Sube la cadera hasta quedar en línea recta.', 'Aprieta el banco hacia abajo con la pierna de arriba.', 'Respira normal durante todo el tiempo.'],
    nota: 'Cara interna del muslo de arriba y costado de abajo.',
    mal: 'Dejar caer la cadera o girar el tronco.',
    ojo: 'Dolor en la ingle o en la cara interna de la rodilla: pasa a la versión con la rodilla apoyada.' },
  'press-banca': { paso: 2.5, barra: true, kg: 'Apunta el total con la barra (20 kg).',
    para: 'Mantener el tren superior sin gastar energía de las piernas.',
    pon: 'Ojos bajo la barra, omóplatos juntos y hacia abajo, pies firmes en el suelo.',
    tec: ['Baja en 2 segundos a la mitad del pecho.', 'Codos a unos 45° del cuerpo, no en cruz.', 'Toca sin rebotar y empuja hacia arriba y un poco hacia atrás.'],
    nota: 'Pecho y tríceps, con los hombros estables.',
    mal: 'Rebotar en el pecho, abrir los codos o levantar el culo.',
    ojo: 'Dolor en la parte delantera del hombro. Pide ayuda o usa topes si vas justo.' },
  'remo': { paso: 2.5, kg: 'Apunta lo que marca la máquina.',
    para: 'Espalda fuerte para mantener la postura cuando te cansas corriendo.',
    pon: 'Pecho contra el apoyo o tronco recto, hombros lejos de las orejas.',
    tec: ['Empieza juntando los omóplatos.', 'Lleva los codos hacia atrás, pegados al cuerpo.', 'Aguanta 1 segundo y vuelve en 2 segundos, dejando que se estire la espalda.'],
    nota: 'Entre los omóplatos y en los dorsales, antes que en el bíceps.',
    mal: 'Tirar con impulso del tronco o encoger los hombros.',
    ojo: 'Molestia lumbar por balancearte: baja el peso.' },
  'sentadilla-bulgara': { paso: 2, kg: 'Con dos mancuernas, apunta el peso de una.',
    para: 'Fuerza a una pierna, lo más parecido a correr. Corrige diferencias entre lados.',
    pon: 'Empeine de atrás en un banco bajo y el pie de delante lo bastante lejos para bajar recto.',
    tec: ['Inclina un poco el tronco hacia delante.', 'Baja en 2-3 segundos hasta que el muslo quede casi paralelo.', 'Sube empujando con el pie de delante; la pierna de atrás solo equilibra.', 'Termina un lado, descansa 30-60 segundos y haz el otro.'],
    nota: 'Glúteo y cuádriceps de la pierna de delante. Que tiemble un poco es normal.',
    mal: 'Que la rodilla se vaya hacia dentro o empujar con la pierna de atrás.',
    ojo: 'Dolor en la cara interna de la rodilla: recorta la bajada y no subas peso.' },
  'step-up-a-cajon-alto': { paso: 2, kg: 'Con dos mancuernas, apunta el peso de una.',
    para: 'Empuje de cadera a una pierna, muy útil en cuestas.',
    pon: 'Cajón a la altura de la rodilla o algo más y todo el pie encima.',
    tec: ['Inclina el tronco y carga el peso en la pierna de arriba.', 'Sube sin impulsarte con el pie del suelo.', 'Termina con la cadera estirada.', 'Baja en 3 segundos: la bajada cuenta tanto como la subida.'],
    nota: 'Glúteo de la pierna que está en el cajón.',
    mal: 'Saltar con la pierna de abajo o dejarte caer al bajar.',
    ojo: 'Dolor de rodilla: usa un cajón más bajo.' },
  'curl-nordico': {
    para: 'Isquios fuertes al frenar la pierna: de lo que mejor funciona para prevenir roturas.',
    pon: 'De rodillas sobre algo blando, tobillos bien sujetos y manos preparadas delante. Ayúdate con una goma si la tienes.',
    tec: ['Cuerpo recto de rodillas a hombros, con el glúteo apretado.', 'Déjate caer hacia delante lo más lento que puedas, unos 4 segundos.', 'Cuando no aguantes, para con las manos.', 'Empújate con los brazos para volver arriba.'],
    nota: 'Mucha tensión detrás del muslo. Tendrás agujetas los primeros días: es normal.',
    mal: 'Doblar la cadera o caer de golpe.',
    ojo: 'Pinchazo repentino en el isquio: termina ahí el ejercicio.' },
  'plancha-lateral': {
    para: 'Oblicuos y glúteo medio: la pelvis no se hunde a cada paso.',
    pon: 'Codo justo debajo del hombro y pies uno encima del otro, o uno delante del otro si te cuesta.',
    tec: ['Sube la cadera hasta quedar recto.', 'Empuja el suelo con el antebrazo.', 'Respira sin aguantar el aire.'],
    nota: 'Costado de abajo y lateral de la cadera.',
    mal: 'Cadera caída o hombro hundido.',
    ojo: 'Dolor en el hombro de apoyo.' },
  'jalon': { paso: 2.5, kg: 'Apunta lo que marca la máquina.',
    para: 'Dorsal y agarre: mantiene tu base de nadador.',
    pon: 'Muslos sujetos, agarre algo más ancho que los hombros y tronco un poco inclinado hacia atrás.',
    tec: ['Baja primero los hombros y luego los codos hacia las costillas.', 'Lleva la barra a la parte alta del pecho.', 'Vuelve en 2-3 segundos hasta estirar los brazos.'],
    nota: 'Los laterales de la espalda, debajo de las axilas.',
    mal: 'Balancearte o llevar la barra detrás del cuello.',
    ojo: 'Pinzamiento en el hombro: cierra un poco el agarre.' },
  'dominadas-asistidas-o-jalon': { paso: 2.5, kg: 'En jalón, apunta lo que marca la máquina. En dominadas asistidas, déjalo vacío.',
    para: 'Dorsal y agarre: mantiene tu base de nadador.',
    pon: 'Cuelga con los brazos estirados y los hombros activos, o usa la polea de jalón.',
    tec: ['Baja primero los hombros, luego tira con los codos hacia las costillas.', 'Sube hasta pasar la barbilla, o lleva la barra al pecho.', 'Baja en 2-3 segundos hasta estirar.'],
    nota: 'Los laterales de la espalda antes que los brazos.',
    mal: 'Balancearte o quedarte a medio recorrido.',
    ojo: 'Dolor en el hombro o en el codo.' },
  'sentadilla-goblet': { paso: 2, kg: 'Apunta el peso de la mancuerna.',
    para: 'Piernas con poca carga para la espalda: ideal en días ligeros y para afinar la técnica.',
    pon: 'Mancuerna vertical pegada al pecho y pies a la anchura de los hombros.',
    tec: ['Baja en 3 segundos con el pecho alto.', 'Los codos pasan por dentro de las rodillas.', 'Pausa breve abajo y sube empujando con todo el pie.'],
    nota: 'Cuádriceps, glúteo y abdomen trabajando para no irte hacia delante.',
    mal: 'Separar la mancuerna del pecho o levantar los talones.',
    ojo: 'Dolor de rodilla: baja menos.' },
  'peso-muerto-rumano-a-una': { paso: 2, kg: 'Apunta el peso de la mancuerna.',
    para: 'Isquio, glúteo y equilibrio de tobillo a la vez, como en el apoyo de carrera.',
    pon: 'Sobre una pierna con la rodilla algo flexionada y la mancuerna en la mano contraria.',
    tec: ['Lleva la pierna libre hacia atrás mientras inclinas el tronco: se mueven juntos.', 'Cadera cuadrada, sin abrirse hacia fuera.', 'Baja en 3 segundos hasta notar el isquio y sube apretando el glúteo.'],
    nota: 'Estiramiento detrás del muslo de apoyo y el pie trabajando para no perder el equilibrio.',
    mal: 'Girar la cadera o redondear la espalda. Apoya una mano en la pared si te tambaleas.',
    ojo: 'Molestia lumbar.' },
  'pallof-press': {
    para: 'Abdomen que evita girar: menos energía perdida al correr.',
    pon: 'De lado a la polea, agarre a la altura del pecho y rodillas algo flexionadas.',
    tec: ['Estira los brazos al frente sin que el tronco gire.', 'Aguanta 2 segundos estirado.', 'Vuelve despacio al pecho.'],
    nota: 'Todo el abdomen resistiendo el tirón de la polea. Poco peso ya se nota.',
    mal: 'Girar los hombros o echar la cadera a un lado.',
    ojo: 'Molestia lumbar: acércate a la polea o baja el peso.' },
  'press-de-hombro': { paso: 2.5, kg: 'Apunta lo que marca la máquina.',
    para: 'Hombro fuerte para nadar y mantener el braceo.',
    pon: 'Espalda pegada al respaldo y agarre a la altura de las orejas.',
    tec: ['Aprieta el abdomen y empuja hacia arriba.', 'No bloquees los codos de golpe.', 'Baja en 2 segundos hasta la altura de las orejas.'],
    nota: 'Hombros y tríceps, sin tensión en el cuello.',
    mal: 'Arquear la espalda o encoger los hombros.',
    ojo: 'Pinzamiento al subir: recorta el recorrido.' },
};
export const guideOf = k => G[k] || null;

const PLIO = [
  [/pogo/i, 'Pogos', 'Saltitos con las rodillas casi rectas, usando solo el tobillo. Contacto muy corto, como si el suelo quemara. Debes sentir rebote, no esfuerzo.'],
  [/comba/i, 'Comba', 'Saltos bajos y rápidos, cayendo en la parte delantera del pie. Hombros relajados.'],
  [/caj[oó]n/i, 'Salto a cajón', 'Salta explosivo y cae suave, con las rodillas flexionadas. Baja andando. Elige una altura cómoda: importa saltar rápido, no el cajón.'],
  [/lateral/i, 'Saltos laterales', 'De un pie al otro hacia los lados. Aguanta 1 segundo cada caída sin que la rodilla se meta hacia dentro.'],
  [/horizontal/i, 'Saltos horizontales', 'Salta hacia delante con los dos pies y clava la caída 2 segundos. Descansa entre saltos.'],
];
// Líneas de calentamiento y pliometría de la sesión, con su explicación
export function prepOf(notes, light) {
  const lines = String(notes || '').split('\n'), warm = lines.find(l => /^calentamiento/i.test(l)) || '';
  const plio = light ? '' : lines.find(l => /^pliometr/i.test(l)) || '';
  return { warm, plio, tips: PLIO.filter(p => p[0].test(plio)).map(p => ({ n: p[1], t: p[2] })) };
}

// ---------------------------------------------------------------- RPE
export const RPE_HTML = `<p><b>RPE</b> es cuánto te cuesta una serie, del 1 al 10. Se mide con una pregunta: al terminar, <b>¿cuántas repeticiones más habrías podido hacer bien?</b></p>
<table class="rpe"><tbody><tr><th>6</th><td>Te sobran 4. Cómoda, sales fresco.</td></tr><tr><th>7</th><td>Te sobran 3. Cuesta, pero la barra va rápida.</td></tr><tr><th>8</th><td>Te sobran 2. Dura: la última ya va más lenta.</td></tr><tr><th>9</th><td>Te sobra 1. Muy dura.</td></tr><tr><th>10</th><td>No podrías hacer ni una más. Aquí no lo buscamos.</td></tr></tbody></table>
<p>Si una serie te sale más dura de lo previsto, baja un salto de peso en la siguiente. Si se te rompe la técnica, la serie se ha acabado.</p>`;
export const spare = rpe => Math.max(0, Math.round(10 - rpe));
// RPE objetivo de un ejercicio según el texto de la sesión («RPE 7-8»); sin indicación, 7 (8 si pone «pesado»)
export function rpeOf(hint) {
  const m = String(hint || '').match(/RPE\s*(\d+(?:[.,]\d)?)(?:\s*-\s*(\d+(?:[.,]\d)?))?/i);
  if (m) { const a = parseFloat(m[1].replace(',', '.')), b = m[2] ? parseFloat(m[2].replace(',', '.')) : a; return (a + b) / 2; }
  return /pesad/i.test(hint || '') ? 8 : 7;
}

// ---------------------------------------------------------------- sesión del día
// Aplica las variantes: reducida (una serie menos y RPE −1) y +1 serie (en el primer ejercicio, a RPE 8)
export function adapt(list, kind) {
  return list.map((e, i) => {
    let sr = e.sr || (e.k === 'plancha-lateral' ? '2×30"' : '3×8'), rpe = rpeOf(e.hint);
    const n = parseInt(sr, 10);
    if (kind === 'strength_light') { sr = sr.replace(/^\d+/, Math.max(1, n - 1)); rpe -= 1; }
    if (kind === 'strength_plus' && i === 0) { sr = sr.replace(/^\d+/, n + 1); rpe = 8; }
    return { ...e, sr, rpe };
  });
}

// ---------------------------------------------------------------- kilos de hoy
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
// Repeticiones máximas estimadas (Epley) a partir de lo último: kilos, repeticiones y las que sobraban.
// last: {date, sets, rir, rpe}. ctx: {date, level, pain}. Devuelve {kg, why} o null si el ejercicio va sin peso.
export function target(e, last, ctx) {
  const g = G[e.k] || {}, m = String(e.sr).match(/×(\d+)("?)/), reps = m && !m[2] ? +m[1] : null;
  if (!e.kg && !g.paso) return null;
  if (!reps) return null;
  const step = g.paso || 2.5, rpe = e.rpe ?? rpeOf(e.hint), sets = last ? setsOf(last).filter(s => s.kg > 0 && s.reps) : [];
  if (!sets.length) {
    const h = String(e.hint || '').match(/(\d+(?:[.,]\d)?)(?:\s*-\s*\d+)?\s*kg/);
    return { kg: h ? parseFloat(h[1].replace(',', '.')) : null, why: `Primera vez con peso apuntado: ${h ? 'empieza con esto y ajusta' : 'prueba con poco peso y sube'} hasta que te sobren ${spare(rpe)} repeticiones.` };
  }
  const top = Math.max(...sets.map(s => s.kg)), done = Math.min(...sets.filter(s => s.kg === top).map(s => s.reps));
  // lo que sobraba en ese ejercicio; si no se apuntó, se estima con el esfuerzo de la sesión, sin pasar de 4
  const rir = last.rir != null ? last.rir : last.rpe ? Math.min(4, Math.max(0, 10 - last.rpe)) : 2;
  const max = top * (1 + (done + rir) / 30);
  let kg = max / (1 + (reps + 10 - rpe) / 30), cut = '';
  kg = Math.min(kg, Math.max(top * 1.1, top + step));                       // nunca más de un 10 % (o un salto) de golpe
  const gap = days(last.date, ctx.date);
  if (gap > 21) { kg = Math.min(kg, top * 0.9); cut = `hace ${gap} días que no lo haces`; }
  if (ctx.pain && kg > top) { kg = top; cut = 'has marcado una molestia'; }
  if (ctx.level === 'ambar' && kg > top) { kg = top; cut = 'hoy estás en ámbar'; }
  if (ctx.level === 'rojo') { kg = Math.min(kg, top * 0.9); cut = 'hoy estás en rojo'; }
  kg = Math.max(step, Math.floor(kg / step + 0.25) * step);
  if (Math.abs(kg - top) < step * 0.6) kg = top;                            // respeta pesos que no caen en el salto exacto
  const d = Math.round((kg - top) * 10) / 10;
  const why = cut ? `${d < 0 ? 'Bajo' : 'Mantengo'} el peso: ${cut}.`
    : d > 0 ? `Subes ${fmtKg(d)} kg: la última vez te sobraban unas ${rir}.`
    : d < 0 ? `Bajas ${fmtKg(-d)} kg: ${kind(reps, done, rir, rpe)}.`
    : 'Mismo peso que la última vez: busca mejor técnica.';
  return { kg, why, top };
}
const kind = (reps, done, rir, rpe) => reps > done ? 'hoy tocan más repeticiones' : rir < 10 - rpe ? 'la última vez fue más duro de lo previsto' : 'hoy toca ir más cómodo';

// Series de aproximación para los ejercicios con barra: [kilos, repeticiones]
export function rampUp(k, kg) {
  if (!(G[k] || {}).barra || !(kg >= 30)) return [];
  const r = p => Math.max(20, Math.round(kg * p / 2.5) * 2.5), out = [[20, 8], [r(0.6), 5], [r(0.8), 3]];
  return out.filter((x, i) => x[0] < kg && (i === 0 || x[0] > out[i - 1][0]));
}
