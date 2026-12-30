import * as E from './engine.js';
import * as RV from './review.js';
import * as F from './fuerza.js';
import * as G from './guia-fuerza.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LV = {
  verde_plus: { n: 'Verde+', c: '#0b7a52', t: 'Estás mejor que tu media. Si te apetece, hoy puedes apretar un poco más.' },
  verde: { n: 'Verde', c: '#23a35f', t: 'Todo en orden: entrena según el plan.' },
  ambar: { n: 'Ámbar', c: '#e39a12', t: 'Hay señales de fatiga. Mejor una versión con menos carga.' },
  rojo: { n: 'Rojo', c: '#d8402a', t: 'Varias señales de fatiga a la vez. Hoy toca recuperar.' },
};
const TYPE = { Run: 'Carrera', Ride: 'Bici', Swim: 'Natación', WeightTraining: 'Fuerza', Workout: 'Movilidad', Rest: 'Descanso' };
const QS = [...E.CHECKIN, ['injury', 'Molestias o dolor', ['Ninguna', 'Leve', 'Fuerte', 'Lesión']]];
const ZONES = [['Z1 suave', '< 155'], ['Z2 aeróbico', '155-163'], ['Tempo', '164-170'], ['Umbral', '171-178'], ['Z5', '> 178']];
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

const store = {
  get(k, d) { try { const v = localStorage.getItem('coach.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('coach.' + k, JSON.stringify(v)); } catch { } },
  del(k) { try { localStorage.removeItem('coach.' + k); } catch { } },
};

let C = null, T = null, D = null, R = null, V = null, draft = {}, busy = false;

// ---------------------------------------------------------------- carga
async function load({ sync = true } = {}) {
  if (busy) return; busy = true;
  $('refresh').disabled = true; $('refresh').textContent = 'Actualizando…';
  try {
    T = E.todayIso();
    D = await E.loadAll(C, T);
    // si el reloj sincronizó una sesión de fuerza después de registrarla en la app, se unen en una sola
    try { if (await F.mergeDuplicates(C, D.activities)) { D.activities = await C.activities(E.addDays(T, -60), E.addDays(T, 1)); D.logs = F.logsFrom(D.activities); } } catch { }
    if (sync) {
      const r = await E.syncWeek(C, T, D.events);
      if (r.uploaded || r.deleted) D.events = (await C.events(E.addDays(T, -21), E.addDays(T, 14))).filter(E.isDayEvent);
    }
    R = E.readiness(T, D.wellness);
    V = E.weekView(T, D, store.get('hevy', []));
    store.set('lastOk', new Date().toISOString());
    render();
  } catch (e) {
    showError(e);
  } finally {
    busy = false; $('refresh').disabled = false; $('refresh').textContent = 'Actualizar';
  }
}

function showError(e) {
  const auth = /40[13]/.test(e.message);
  $('lvl').textContent = auth ? 'Clave no válida' : 'Sin conexión';
  $('lvltxt').textContent = auth ? 'Revisa tu Athlete ID y tu API key en Ajustes.' : 'No se pudo hablar con intervals.icu. Comprueba la conexión y pulsa Actualizar.';
  document.documentElement.style.setProperty('--lvl', '#6b6862');
  $('main').hidden = !D;
}

// ---------------------------------------------------------------- estado del día
function todayInfo() {
  const st = E.dayState(T, D.events);
  const session = st.current || st.planned;
  const cp = E.checkinPoints(R.today), pain = E.hasPain(R.today);
  const lv = E.levelFor(R.score, cp, pain, session);
  const done = (V.days.find(d => d.date === T) || {}).done || [];
  const doneSame = session && done.some(a => a.type === session.type);
  return { st, session, cp, pain, ...lv, variants: E.variants(T), done, doneSame };
}

function render() {
  $('setup').hidden = true; $('main').hidden = false; $('refresh').hidden = false;
  const I = todayInfo();
  const d = E.parse(T);
  document.documentElement.style.setProperty('--lvl', LV[I.level].c);
  document.querySelector('meta[name=theme-color]').setAttribute('content', LV[I.level].c);
  dateTxt = `${DIA[d.getDay()]} ${d.getDate()} ${MES[d.getMonth()]}`.replace(/^./, c => c.toUpperCase());
  $('score').textContent = (I.total > 0 ? '+' : '') + String(I.total).replace('.', ',');
  $('lvl').textContent = LV[I.level].n; $('lvltxt').textContent = LV[I.level].t;
  const chips = R.comps.map(c => ({ label: c.label, value: c.value, ref: c.ref, p: c.points }));
  chips.push({ label: 'Check-in', value: I.cp == null ? 'Pendiente' : (I.pain ? 'Con molestia' : 'Hecho'), ref: I.cp == null ? 'rellénalo abajo' : 'sensaciones de hoy', p: I.cp });
  $('chips').innerHTML = chips.map(c => `<div class="chip"><span>${esc(c.label)}</span><b>${esc(c.value)}</b><span>${esc(c.ref)}${c.p != null ? ` · <i>${c.p > 0 ? '+' : ''}${esc(String(c.p).replace('.', ','))}</i>` : ''}</span></div>`).join('');
  renderReview(); renderIA(); renderSession(I); renderFz(); renderCI(); renderWeek(); renderCharts(); renderTiles();
  if (!shown) { shown = true; const v = hashView(); history.replaceState({ v }, '', location.pathname + location.search + (v === 'home' ? '' : '#' + v)); show(v); } else setTitle();
  $('who').textContent = store.get('aid', '');
}

// ---------------------------------------------------------------- revisión semanal (la prepara Claude cada domingo)
const paras = t => String(t || '').split(/\n\s*\n|\n/).filter(s => s.trim()).map(s => `<p>${esc(s)}</p>`).join('');
function dayLabel(d) { const x = E.parse(d); return `${E.DOW[x.getDay()]} ${x.getDate()}`; }

const isRest = s => !s || s.kind === 'rest';
const sameSess = (a, b) => (isRest(a) && isRest(b)) || (!!a && !!b && a.name === b.name);
// La propuesta que se enseña: primero las pendientes; si no, la más reciente (semana y luego ajuste)
function curReview() {
  const ord = v => (v.r.status === 'pending' ? '1' : '0') + v.r.week_start + (v.r.ajuste ? '~' + v.r.ajuste : '');
  return (D.reviews || []).filter(v => E.addDays(v.r.week_start, 6) >= T).sort((a, b) => ord(a) < ord(b) ? 1 : -1)[0];
}
function renderReview() {
  const box = $('review');
  const x = curReview();
  if (!x) { box.innerHTML = `<div class="card"><h3>Sin revisión para esta semana</h3><p>Cada domingo a las 18:30 Claude revisa tu semana (estado, kilómetros, lo que has hecho y tus cargas de fuerza) y te propone la siguiente. A las 20:00 te llega un aviso y la verás aquí.</p></div>`; return; }
  const r = x.r, range = `${dayLabel(r.week_start)} – ${dayLabel(E.addDays(r.week_start, 6))}`;
  const list = (withPrev) => `<ol>${r.days.map(it => {
    const s = RV.sessionFor(it), prev = withPrev ? E.planned(it.date) : null, changed = withPrev && !sameSess(prev, s);
    return `<li class="${changed ? 'new' : ''}"><b>${esc(dayLabel(it.date))}</b>${esc(s ? s.name : '¿?')}${changed ? '<span class="new-tag">cambia</span>' : ''}
      ${changed ? `<span class="was">antes: ${esc(prev ? prev.name : 'nada')}</span>` : ''}${it.why ? `<span class="why">${esc(it.why)}</span>` : ''}</li>`;
  }).join('')}</ol>`;

  if (r.status === 'pending') {
    const v = RV.validateReview(r), nchg = r.days.filter(it => !sameSess(E.planned(it.date), RV.sessionFor(it))).length;
    box.innerHTML = `<section><div class="card rev"><p class="lab">${r.ajuste ? 'Ajuste de la IA' : 'Revisión semanal'} · ${esc(range)}</p><h3>${esc(r.title)}</h3>
      ${r.pedido ? `<p class="pedido">Pediste: «${esc(r.pedido)}»</p>` : ''}
      <div class="txt">${paras(r.summary)}</div>
      <p class="kind">${nchg ? `${nchg} ${nchg === 1 ? 'día cambia' : 'días cambian'} respecto a tu plan` : 'Mantiene tu plan tal cual'}</p>
      ${list(true)}
      ${v.errors.length ? `<p class="err">La propuesta tiene errores y no se puede aplicar: ${esc(v.errors.join(' · '))}</p>` : ''}
      ${v.warnings.length ? `<p class="warn">${esc(v.warnings.join(' · '))}</p>` : ''}
      <div class="btns">${v.errors.length ? '' : `<button class="btn pri" id="revok">${r.ajuste ? 'Aceptar el ajuste' : 'Aceptar la semana'}</button>`}<button class="btn" id="revno">Mantener mi plan</button></div>
      <div class="msg" id="revmsg" role="status"></div></div></section>`;
    $('revok')?.addEventListener('click', () => revAct('revok', 'Enviando…', () => E.acceptReview(C, T, r, D.events, D.reviews)));
    $('revno').addEventListener('click', () => revAct('revno', 'Guardando…', () => E.rejectReview(C, T, r)));
    return;
  }
  const ok = r.status === 'accepted';
  const what = r.ajuste ? 'Ajuste de la IA' : 'Revisión semanal';
  box.innerHTML = `<section><details class="card rev"><summary>${what} ${ok ? (r.ajuste ? 'aceptado' : 'aceptada') : (r.ajuste ? 'descartado' : 'descartada')} · ${esc(range)}</summary>
    <h3>${esc(r.title)}</h3><div class="txt">${paras(r.summary)}</div>${list(false)}
    <div class="btns"><button class="btn" id="revre">${ok ? 'Deshacer: volver al plan anterior' : 'Verla otra vez como propuesta'}</button></div>
    <div class="msg" id="revmsg" role="status"></div></details></section>`;
  $('revre').addEventListener('click', () => revAct('revre', 'Restaurando…', () => E.undoReview(C, T, r, D.events, D.reviews)));
}
async function revAct(id, busyTxt, fn) {
  const b = $(id), txt = b.textContent; b.disabled = true; b.textContent = busyTxt;
  try { await fn(); await load({ sync: false }); }
  catch (e) { $('revmsg').textContent = 'No se pudo guardar. Comprueba la conexión.'; b.disabled = false; b.textContent = txt; }
}

function sessHTML(s, label) {
  if (!s || s.kind === 'rest') return `<p class="kind">${esc(label)}</p><h3>${s ? esc(s.name) : 'Sin sesión'}</h3><p class="sum">${s ? esc(s.summary) : 'Día libre en el plan.'}</p>${s && s.notes ? `<p class="notes">${esc(s.notes)}</p>` : ''}`;
  const meta = [TYPE[s.type] || s.type, s.mins ? `${s.mins} min` : '', s.km ? `≈${s.km} km` : ''].filter(Boolean).join(' · ');
  return `<p class="kind">${esc(label)} · ${esc(meta)}</p><h3>${esc(s.name)}</h3><p class="sum">${esc(s.summary)}</p>
    ${s.notes ? `<p class="notes">${esc(s.notes)}</p>` : ''}
    ${s.type === 'Swim' ? '<p class="tip">⌚ Tu reloj no guía la natación: mira aquí la sesión antes de entrar al agua y graba <b>Natación en piscina</b>.</p>' : ''}
    ${s.steps && s.type !== 'Swim' ? `<details><summary>Lo que verás en el reloj</summary><pre>${esc(s.steps)}</pre></details>` : ''}`;
}

function renderSession(I) {
  const label = I.doneSame ? 'Hoy · hecho ✓' : I.st.changed ? 'Sesión ajustada' : 'Sesión de hoy';
  $('sess').innerHTML = sessHTML(I.session, label);
  let h = '';
  const alt = I.variants[I.level];
  if (I.st.changed) {
    h = `<div class="card prop"><p class="lab">Cambio aplicado</p><p>Ya está en tu calendario de intervals.icu${I.session?.type === 'Swim' ? '.' : ' y llegará al reloj al sincronizar.'}</p><button class="link" id="undo">Volver a «${esc(I.st.planned?.name)}»</button></div>`;
  } else if (!I.doneSame && I.level !== 'verde' && alt && I.session) {
    h = `<div class="card prop"><p class="lab">Propuesta · ${esc(LV[I.level].n)}</p><h3>${esc(alt.name)}</h3><p class="sum">${esc(alt.summary)}</p>
      <p>${esc(E.WHY[I.level] || '')}</p>
      ${alt.notes || alt.steps ? `<details><summary>Detalle de la propuesta</summary>${alt.notes ? `<p class="notes">${esc(alt.notes)}</p>` : ''}${alt.steps ? `<pre>${esc(alt.steps)}</pre>` : ''}</details>` : ''}
      <div class="btns"><button class="btn pri" id="acc">${alt.type === 'Swim' ? 'Aceptar el cambio' : 'Aceptar y enviar al reloj'}</button><button class="btn" id="rej">Mantener el plan</button></div>
      <div class="msg" id="propmsg" role="status"></div></div>`;
  }
  if (I.pain && I.session && I.session.type === 'Run') h += `<p class="warn">Con molestias, mejor cambia la carrera por bici o natación suave. Si dura más de 2-3 días, consulta con un fisio.</p>`;
  if (I.cp == null && !I.st.changed && !I.doneSame) h += `<p class="warn">Haz el check-in para afinar la propuesta.</p>`;
  $('prop').innerHTML = h;
  if (store.get('kept', null) === T && $('rej')) $('prop').querySelector('.prop').outerHTML = `<div class="card prop"><p class="lab">Mantienes el plan</p><p>Hoy entrenas lo previsto.</p><button class="link" id="unkeep">Ver la propuesta otra vez</button></div>`;
  $('acc')?.addEventListener('click', async () => {
    const b = $('acc'); b.disabled = true; b.textContent = 'Enviando…';
    try { const notes = await E.accept(C, T, I.level, alt, D.events); if (notes.length) $('foot').textContent = notes.join(' · '); await load({ sync: false }); }
    catch (e) { $('propmsg').textContent = 'No se pudo enviar. Comprueba la conexión.'; b.disabled = false; b.textContent = 'Aceptar y enviar al reloj'; }
  });
  $('rej')?.addEventListener('click', () => { store.set('kept', T); renderSession(I); });
  $('unkeep')?.addEventListener('click', () => { store.del('kept'); renderSession(I); });
  $('undo')?.addEventListener('click', async () => {
    const b = $('undo'); b.disabled = true; b.textContent = 'Restaurando…';
    try { await E.revert(C, T, D.events); await load({ sync: false }); } catch (e) { b.disabled = false; b.textContent = 'No se pudo. Reintentar'; }
  });
}

// ---------------------------------------------------------------- fuerza: entreno al estilo Hevy
// Cada serie con kilos y repeticiones; «anterior» es lo de la última vez. Se guarda en intervals.icu como actividad.
let fzDay = null;
const WK = { get: () => store.get('wk', null), set: w => store.set('wk', w), del: () => store.del('wk') };
const isStr = s => !!(s && s.type === 'WeightTraining');
const fzDays = () => [0, 1, 2].map(k => E.addDays(T, -k));
const logOf = d => (D.logs || []).find(l => l.date === d) || null;
const curOf = d => { const st = E.dayState(d, D.events); return st.current || st.planned; };
// Ejercicios del día: las variantes (suave, +1 serie) usan los de la sesión prevista o la más cercana
function fzSession(d) {
  const st = E.dayState(d, D.events), c = [st.current, st.planned, E.basePlanned(d)];
  for (let k = 1; k <= 3; k++) c.push(E.planned(E.addDays(d, -k)), E.planned(E.addDays(d, k)));
  return c.find(s => isStr(s) && F.exercisesFor(s).length) || null;
}
function fzDefaultDay() {
  const w = WK.get(); if (w && fzDays().includes(w.date)) return w.date;
  if (isStr(curOf(T)) || logOf(T)) return T;
  return fzDays().slice(1).find(d => isStr(curOf(d)) && !logOf(d)) || T;
}
const shortDate = d => { const x = E.parse(d); return `${x.getDate()} ${MES[x.getMonth()]}`; };
const whenTxt = d => d === T ? 'hoy' : d === E.addDays(T, -1) ? 'ayer' : `el ${DIA[E.parse(d).getDay()]} ${E.parse(d).getDate()}`;
const kgTxt = n => Math.round(n).toLocaleString('es-ES');
const clock = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const planOf = sr => { const m = String(sr || '').match(/(\d+)×(\d+)("?)/); return m ? { n: +m[1], reps: m[3] ? null : +m[2], secs: m[3] ? +m[2] : null } : { n: 3, reps: null, secs: null }; };
const str = v => v == null ? '' : String(v).replace('.', ',');
const num = s => { const n = parseFloat(String(s).replace(',', '.')); return Number.isFinite(n) ? n : null; };

// Ejercicios del día con sus series, RPE y kilos propuestos según lo último y cómo estás hoy
function fzPlan(d, sess) {
  const cur = curOf(d), last = F.lastByExercise(D.logs || [], d), I = d === T ? todayInfo() : null;
  const ctx = { date: d, level: I ? I.level : 'verde', pain: !!(I && I.pain) };
  return G.adapt(F.exercisesFor(sess), isStr(cur) ? cur.kind : '').map(e => ({ ...e, last: last[e.k] || null, tgt: G.target(e, last[e.k], ctx) }));
}
const isLight = d => (curOf(d) || {}).kind === 'strength_light';
const cleanHint = h => String(h || '').replace(/\([^)]*(kg|carga)[^)]*\)/gi, '').replace(/RPE\s*[\d.,]+(\s*-\s*[\d.,]+)?/gi, '').replace(/^[\s·,]+|[\s·,]+$/g, '').replace(/\s+·\s+(·\s+)*/g, ' · ').trim();
const rpeTxt = (e, secs) => e.rpe == null ? '' : secs ? `RPE ${str(e.rpe)}: aguanta el tiempo sin perder la postura.` : `RPE ${str(e.rpe)}: acaba cada serie pudiendo hacer ${G.spare(e.rpe)} más.`;
function guideHTML(k, kg) {
  const g = G.guideOf(k); if (!g) return '';
  const up = G.rampUp(k, kg);
  return `<details class="gd"><summary>Técnica y sensaciones</summary>
    <p><b>Para qué sirve.</b> ${esc(g.para)}</p><p><b>Colócate.</b> ${esc(g.pon)}</p>
    ${up.length ? `<p><b>Antes de empezar.</b> Aproximación: ${up.map(x => `${esc(F.fmtKg(x[0]))} kg × ${x[1]}`).join(', ')}. No se apuntan.</p>` : ''}
    <p><b>Cómo se hace</b></p><ol>${g.tec.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
    <p><b>Debes sentir.</b> ${esc(g.nota)}</p><p><b>Evita.</b> ${esc(g.mal)}</p><p><b>Para o cambia si…</b> ${esc(g.ojo)}</p>
    ${g.kg ? `<p><b>Qué peso apuntar.</b> ${esc(g.kg)}</p>` : ''}</details>`;
}
const rpeCard = () => `<details class="card gd"><summary>Qué es el RPE</summary>${G.RPE_HTML}</details>`;
function prepCard(notes, light) {
  const p = G.prepOf(notes, light); if (!p.warm && !p.plio) return '';
  return `<details class="card gd"><summary>${p.plio ? 'Calentamiento y saltos' : 'Calentamiento'}</summary>${p.warm ? `<p>${esc(p.warm)}</p>` : ''}${p.plio ? `<p>${esc(p.plio)}</p>` : ''}${p.tips.map(x => `<p><b>${esc(x.n)}.</b> ${esc(x.t)}</p>`).join('')}</details>`;
}

function newWorkout(date, sess, log) {
  const last = F.lastByExercise(D.logs || [], date);
  const mk = (e, plan) => {
    const p = planOf(plan), prev = last[e.k] ? last[e.k].sets : [], had = log && log.ex.find(x => x.k === e.k);
    const sets = had ? F.setsOf(had).map(s => ({ kg: str(s.kg), reps: str(s.reps), secs: str(s.secs), done: true, ...(s.at ? { at: s.at } : {}) }))
      : Array.from({ length: p.n || 3 }, () => ({ kg: e.tgt ? str(e.tgt.kg) : '', reps: str(p.reps), secs: str(p.secs), done: false }));
    return { k: e.k, n: e.n, hint: e.hint || '', plan: plan || '', kg: (e.kg !== false || !!e.tgt) && !p.secs, rpe: e.rpe ?? null, tkg: e.tgt ? e.tgt.kg : null, why: e.tgt ? e.tgt.why : '', rir: had ? had.rir ?? null : null, secs: !!p.secs, preps: p.reps, psecs: p.secs, prev, prevDate: last[e.k] ? last[e.k].date : null, sets };
  };
  const ex = fzPlan(date, sess).map(e => mk(e, e.sr));
  if (log) for (const x of log.ex) if (!ex.some(e => e.k === x.k)) ex.push(mk({ k: x.k, n: x.n, kg: x.kg != null }, ''));
  return { date, session: sess.id, name: isLight(date) && !log ? `${sess.name} (reducida)` : log ? log.name : sess.name, prep: sess.notes || '', light: isLight(date), started: date === T && !log ? Date.now() : null, ex,
    rpe: log ? log.rpe : null, notes: log ? log.notes : '', mins: log ? log.mins : '', editing: !!log, finishing: false, adding: false, restEnd: null, restTotal: 0 };
}

function renderFz() {
  const box = $('fz');
  const w = WK.get();
  if (w) { fzDay = w.date; box.innerHTML = workoutHTML(w); tick(); return; }
  if (!fzDay || !fzDays().includes(fzDay)) fzDay = fzDefaultDay();
  const sess = fzSession(fzDay), log = logOf(fzDay);
  const seg = `<div class="seg s3" role="group" aria-label="Día">${fzDays().map((d, i) => `<button type="button" data-a="day" data-d="${d}" aria-pressed="${d === fzDay}">${['Hoy', 'Ayer', 'Anteayer'][i]}</button>`).join('')}</div>`;
  if (log) {
    const sets = log.ex.reduce((n, e) => n + F.setsOf(e).length, 0), act = (D.activities || []).find(a => a.id === log.id);
    box.innerHTML = `${seg}<div class="card" style="margin-top:12px"><p class="kind">${log.src === 'hevy' ? 'Registrado en Hevy ✓' : 'Entreno registrado ✓'} · ${esc(whenTxt(fzDay))}</p><h3>${esc(log.name)}</h3>
      <div class="sumw"><div><b>${esc(log.mins)}</b><span>minutos</span></div><div><b>${kgTxt(log.kg ?? F.volume(log.ex))}</b><span>kg de volumen</span></div><div><b>${sets}</b><span>series</span></div></div>
      ${act && act.average_heartrate ? `<p class="hrline"><span class="pill ok">Reloj unido ✓</span> Pulso medio ${Math.round(act.average_heartrate)} · máx. ${esc(act.max_heartrate ?? '—')}</p>`
        : `<p class="kind">${log.src === 'hevy' ? 'Sin pulso del reloj. Hevy y el reloj solo se unen si empiezan con menos de 5 minutos de diferencia y duran parecido.' : 'Sin pulso del reloj. Si grabaste Cardio, se unirá solo al sincronizar.'}</p>`}
      <ul class="wlist">${log.ex.map(e => { const cy = F.cycles({ ex: [e] }).map(x => x.s); return `<li><b>${esc(e.n)}</b><span>${esc(F.setsOf(e).map(F.fmtSet).join(' · '))}${cy.length ? ` · entre series ~${esc(clock(cy.reduce((a, b) => a + b, 0) / cy.length))}` : ''}</span></li>`; }).join('')}</ul>
      ${log.rpe != null ? `<p class="kind">Esfuerzo ${esc(log.rpe)}/10${log.notes ? ' · ' + esc(log.notes) : ''}</p>` : `<div class="q"><div class="lbl">¿Qué esfuerzo te ha supuesto? (RPE)</div><div class="seg s5" role="group" aria-label="Esfuerzo">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<button type="button" data-a="hrpe" data-n="${n}">${n}</button>`).join('')}</div><p class="kind">6: te sobraban unas 4 repeticiones · 8: te sobraban 2 · 10: no podías más</p></div><div class="msg" id="hrmsg" role="status"></div>`}
      ${log.src === 'hevy' ? '<p class="kind">Para corregir una serie, hazlo en Hevy.</p>' : '<div class="btns"><button class="btn" type="button" data-a="edit">Editar</button></div>'}</div>`;
    return;
  }
  if (!sess) { box.innerHTML = `${seg}<div class="card" style="margin-top:12px"><p>No hay sesión de fuerza en tu plan cerca de esta fecha.</p></div>`; return; }
  const cur = curOf(fzDay), light = isLight(fzDay);
  const lab = isStr(cur) ? (fzDay === T ? 'Toca hoy' : `Prevista ${whenTxt(fzDay)}`) : (fzDay === T ? 'Hoy no toca fuerza en tu plan; si entrenas igualmente:' : 'Sesión de fuerza más cercana:');
  box.innerHTML = `${seg}<div class="card" style="margin-top:12px"><p class="kind">${esc(lab)}</p><h3>${esc(sess.name)}${light ? ' (reducida)' : ''}</h3>${light ? '<p class="sum">Una serie menos por ejercicio, un punto menos de RPE y sin saltos.</p>' : ''}
    <ul class="wlist">${fzPlan(fzDay, sess).map(e => { const secs = /"/.test(e.sr), h = cleanHint(e.hint); return `<li><b>${esc(e.n)}</b><p class="tk">${esc(e.sr)}${e.tgt && e.tgt.kg != null ? ` · <em>${esc(F.fmtKg(e.tgt.kg))} kg</em>` : ''}</p><span>${esc([rpeTxt(e, secs), h && h[0].toUpperCase() + h.slice(1), e.tgt ? e.tgt.why : ''].filter(Boolean).join(' · ').replace(/\. · /g, '. '))}</span>${guideHTML(e.k, e.tgt && e.tgt.kg)}</li>`; }).join('')}</ul>
    ${fzDay === T ? '<p class="tip">⌚ Pon <b>Cardio</b> en el reloj y pulsa «Empezar entreno». Marca ✓ al acabar cada serie: así se une con tu pulso y tus descansos.</p>' : ''}
    <div class="btns"><button class="btn pri" type="button" data-a="start">${fzDay === T ? 'Empezar entreno' : 'Registrar entreno'}</button></div>
</div>${prepCard(sess.notes, light)}${rpeCard()}`;
}

function workoutHTML(w) {
  const rows = w.ex.map((e, i) => {
    const cls = e.kg ? '' : ' nokg';
    const sets = e.sets.map((s, j) => {
      const pv = e.prev[j] || e.prev[e.prev.length - 1];
      const phKg = pv && pv.kg != null ? str(pv.kg) : '', phR = e.secs ? str(e.psecs ?? (pv ? pv.secs : null)) : str(e.preps ?? (pv ? pv.reps : null));
      return `<div class="st${cls}${s.done ? ' done' : ''}" data-i="${i}" data-j="${j}"><span class="n">${j + 1}</span><span class="pv">${e.prev[j] ? esc(F.fmtSet(e.prev[j])) : '—'}</span>
        ${e.kg ? `<input data-f="kg" inputmode="decimal" aria-label="Kilos serie ${j + 1}" placeholder="${esc(phKg)}" value="${esc(s.kg)}">` : ''}
        <input data-f="${e.secs ? 'secs' : 'reps'}" inputmode="numeric" aria-label="${e.secs ? 'Segundos' : 'Repeticiones'} serie ${j + 1}" placeholder="${esc(phR)}" value="${esc(e.secs ? s.secs : s.reps)}">
        <button type="button" class="ck" data-a="check" aria-label="Serie ${j + 1} hecha" aria-pressed="${s.done}">✓</button></div>`;
    }).join('');
    return `<div class="wx"><h3>${esc(e.n)}</h3>${e.plan ? `<p class="tk">${esc(e.plan)}${e.tkg != null ? ` · <em>${esc(F.fmtKg(e.tkg))} kg</em>` : ''}</p>` : ''}
      ${e.rpe != null ? `<p class="pl">${esc(rpeTxt(e, e.secs))}</p>` : ''}${e.hint && cleanHint(e.hint) ? `<p class="pl">Nota: ${esc(cleanHint(e.hint))}</p>` : ''}${e.why ? `<p class="pl">${esc(e.why)}</p>` : ''}
      ${e.prevDate ? `<p class="hist">Última vez (${esc(shortDate(e.prevDate))}): ${esc(e.prev.map(F.fmtSet).join(', '))}</p>` : ''}
      ${guideHTML(e.k, e.tkg)}<div class="st h${cls}"><span>Serie</span><span>Anterior</span>${e.kg ? '<span>Kg</span>' : ''}<span>${e.secs ? 'Seg' : 'Reps'}</span><span></span></div>${sets}
      <div class="btns" style="margin-top:8px"><button type="button" class="addset" data-a="addset" data-i="${i}">+ Añadir serie</button>${e.sets.length > 1 ? `<button type="button" class="link" data-a="delset" data-i="${i}">Quitar la última</button>` : ''}</div>
      ${e.secs ? '' : `<div class="rir"><p>En la última serie, ¿cuántas más podrías haber hecho?</p><div class="seg s5" role="group" aria-label="Repeticiones de sobra">${[0, 1, 2, 3, 4].map(n => `<button type="button" data-a="rir" data-i="${i}" data-n="${n}" aria-pressed="${e.rir === n}">${n === 4 ? '4+' : n}</button>`).join('')}</div></div>`}</div>`;
  }).join('');
  const done = w.ex.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0), total = w.ex.reduce((n, e) => n + e.sets.length, 0);
  const add = w.adding ? `<div class="card"><label class="f">Nombre del ejercicio<input id="exname" autocomplete="off"></label><div class="btns"><button class="btn pri" type="button" data-a="addexok">Añadir</button><button class="btn" type="button" data-a="addexno">Cancelar</button></div></div>`
    : `<button class="btn" type="button" data-a="addex">+ Añadir ejercicio</button>`;
  const sheet = !w.finishing ? '' : `<div class="card sheet" id="wsheet"><h3>Terminar entreno</h3><p class="kind">${done} de ${total} series marcadas. Las que no estén marcadas no se guardan.</p>
    <div class="q"><div class="lbl">Esfuerzo de la sesión (RPE)</div><div class="seg s5" role="group" aria-label="Esfuerzo">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<button type="button" data-a="rpe" data-n="${n}" aria-pressed="${w.rpe == n}">${n}</button>`).join('')}</div>
    <p class="kind">6: te sobraban unas 4 repeticiones · 8: te sobraban 2 · 10: no podías más</p></div>
    <label class="f">Minutos<input data-g="mins" inputmode="numeric" value="${esc(w.mins)}"></label>
    <label class="f">Notas (opcional)<textarea data-g="notes" rows="2">${esc(w.notes)}</textarea></label>
    <div class="btns"><button class="btn pri" type="button" data-a="save">Guardar entreno</button><button class="btn" type="button" data-a="resume">Seguir entrenando</button></div>
    <div class="msg" id="wmsg" role="status"></div></div>`;
  return `<div class="wbar"><div class="dur"><b id="wdur">${w.started ? clock((Date.now() - w.started) / 1000) : esc(whenTxt(w.date).replace(/^./, c => c.toUpperCase()))}</b><span>${w.started ? 'Duración' : (w.editing ? 'Editando' : 'Registrando')} · ${esc(w.name)}</span></div>
    <button class="btn go" type="button" data-a="finish">${w.editing ? 'Guardar' : 'Terminar'}</button></div>
    ${w.prep ? prepCard(w.prep, w.light) : ''}${rpeCard()}${rows}<div class="wfoot">${add}<button class="link" type="button" data-a="discard">${w.editing ? 'Cancelar la edición' : 'Descartar entreno'}</button></div>${sheet}`;
}

function startRest(w, secs) { w.restEnd = Date.now() + secs * 1000; w.restTotal = secs; }
function tick() {
  const w = WK.get(), bar = $('rest');
  if (w && w.started && $('wdur')) $('wdur').textContent = clock((Date.now() - w.started) / 1000);
  if (!w || !w.restEnd) { bar.hidden = true; return; }
  const left = (w.restEnd - Date.now()) / 1000;
  if (left < -4) { w.restEnd = null; WK.set(w); bar.hidden = true; return; }
  bar.hidden = false; bar.classList.toggle('end', left <= 0);
  const html = left > 0 ? `<i class="rp" style="width:${Math.max(0, Math.min(100, 100 - left / (w.restTotal || 1) * 100))}%"></i><b>${clock(left)}</b><span class="rl">Descanso</span><button type="button" data-r="-15">−15</button><button type="button" data-r="15">+15</button><button type="button" data-r="0">Saltar</button>`
    : `<b>¡Ya!</b><span class="rl">Descanso terminado: siguiente serie</span>`;
  if (bar.dataset.h !== html) { bar.innerHTML = html; bar.dataset.h = html; }
}
setInterval(tick, 1000);
$('rest').addEventListener('click', e => {
  const b = e.target.closest('[data-r]'), w = WK.get(); if (!b || !w || !w.restEnd) return;
  const d = +b.dataset.r;
  if (d === 0) w.restEnd = null; else w.restEnd += d * 1000;
  WK.set(w); tick();
});

$('fz').addEventListener('input', e => {
  const t = e.target, w = WK.get(); if (!w) return;
  if (t.dataset.f) { const r = t.closest('.st'); w.ex[+r.dataset.i].sets[+r.dataset.j][t.dataset.f] = t.value; }
  else if (t.dataset.g) w[t.dataset.g] = t.value;
  WK.set(w);
});
$('fz').addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a;
  if (a === 'day') { fzDay = b.dataset.d; renderFz(); return; }
  if (a === 'start') { WK.set(newWorkout(fzDay, fzSession(fzDay), null)); renderFz(); window.scrollTo(0, 0); renderTiles(); return; }
  if (a === 'edit') { const log = logOf(fzDay); WK.set(newWorkout(fzDay, fzSession(fzDay) || { id: log.session, name: log.name, type: 'WeightTraining', notes: '' }, log)); renderFz(); window.scrollTo(0, 0); return; }
  if (a === 'hrpe') {
    const log = logOf(fzDay), act = log && D.activities.find(x => x.id === log.id); if (!act) return;
    for (const x of $('fz').querySelectorAll('[data-a=hrpe]')) x.disabled = true;
    try { await F.saveRpe(C, act, +b.dataset.n); await load({ sync: false }); }
    catch { $('hrmsg').textContent = 'No se pudo guardar. Comprueba la conexión.'; for (const x of $('fz').querySelectorAll('[data-a=hrpe]')) x.disabled = false; }
    return;
  }
  const w = WK.get(); if (!w) return;
  if (a === 'check') {
    const r = b.closest('.st'), ex = w.ex[+r.dataset.i], s = ex.sets[+r.dataset.j];
    if (!s.done) for (const inp of r.querySelectorAll('input')) if (!inp.value && inp.placeholder) { inp.value = inp.placeholder; s[inp.dataset.f] = inp.placeholder; }
    const val = ex.secs ? s.secs : s.reps;
    if (!s.done && !val) { r.querySelector(`input[data-f=${ex.secs ? 'secs' : 'reps'}]`).focus(); return; }
    s.done = !s.done; r.classList.toggle('done', s.done); b.setAttribute('aria-pressed', s.done);
    if (s.done && w.started) s.at = Math.round(Date.now() / 1000); else if (!s.done) delete s.at;
    if (s.done) startRest(w, !ex.kg ? 60 : ex.preps && ex.preps <= 6 ? 150 : 120);
    WK.set(w); tick(); return;
  }
  if (a === 'rir') {
    const ex = w.ex[+b.dataset.i], n = +b.dataset.n; ex.rir = ex.rir === n ? null : n;
    for (const x of b.parentNode.children) x.setAttribute('aria-pressed', ex.rir === +x.dataset.n);
    WK.set(w); return;
  }
  if (a === 'addset') { const ex = w.ex[+b.dataset.i], l = ex.sets[ex.sets.length - 1]; ex.sets.push({ kg: l ? l.kg : '', reps: l ? l.reps : '', secs: l ? l.secs : '', done: false }); }
  else if (a === 'delset') w.ex[+b.dataset.i].sets.pop();
  else if (a === 'addex') w.adding = true;
  else if (a === 'addexno') w.adding = false;
  else if (a === 'addexok') {
    const n = ($('exname').value || '').trim(); if (!n) return;
    const k = F.exKey(n), last = F.lastByExercise(D.logs || [], w.date)[k];
    w.ex.push({ k, n: n.charAt(0).toUpperCase() + n.slice(1), hint: '', plan: '', kg: true, secs: false, preps: null, psecs: null, prev: last ? last.sets : [], prevDate: last ? last.date : null, sets: [0, 1, 2].map(() => ({ kg: '', reps: '', secs: '', done: false })) });
    w.adding = false;
  }
  else if (a === 'finish') { w.finishing = true; if (!w.mins) w.mins = w.started ? Math.max(1, Math.round((Date.now() - w.started) / 60000)) : (fzSession(w.date) || {}).mins || 50; }
  else if (a === 'resume') w.finishing = false;
  else if (a === 'rpe') { w.rpe = +b.dataset.n; for (const x of $('fz').querySelectorAll('[data-a=rpe]')) x.setAttribute('aria-pressed', x === b); WK.set(w); return; }
  else if (a === 'discard') {
    if (!confirm(w.editing ? '¿Cancelar la edición? Los cambios no se guardan.' : '¿Descartar el entreno? Se pierde lo apuntado.')) return;
    WK.del(); renderFz(); tick(); renderTiles(); return;
  }
  else if (a === 'save') { await saveWorkout(w, b); return; }
  WK.set(w); renderFz();
  if (a === 'finish') $('wsheet').scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (a === 'addex') $('exname').focus();
});

async function saveWorkout(w, b) {
  const msg = $('wmsg'), mins = parseInt(w.mins, 10);
  if (!w.rpe) { msg.textContent = 'Marca el esfuerzo de la sesión.'; return; }
  if (!(mins > 0)) { msg.textContent = 'Indica los minutos.'; return; }
  const ex = w.ex.map(e => {
    const sets = e.sets.filter(s => s.done).map(s => ({ ...(e.secs ? { secs: num(s.secs) } : { kg: e.kg ? num(s.kg) : null, reps: num(s.reps) }), ...(s.at ? { at: s.at } : {}) }));
    return { k: e.k, n: e.n, sets, ...F.summarize(sets), ...(e.rir != null ? { rir: e.rir } : {}) };
  }).filter(e => e.sets.length);
  if (!ex.length) { msg.textContent = 'No hay ninguna serie marcada con ✓.'; return; }
  b.disabled = true; msg.textContent = 'Guardando…';
  try {
    await F.saveLog(C, { date: w.date, name: w.name, session: w.session, ex, rpe: w.rpe, mins, notes: (w.notes || '').trim() }, D.activities);
    WK.del(); tick(); await load({ sync: false });
  } catch (err) { msg.textContent = 'No se pudo guardar. Comprueba la conexión: lo apuntado no se pierde.'; b.disabled = false; }
}

// ---------------------------------------------------------------- pedir a la IA
// La petición se guarda como nota en intervals.icu y un flujo de GitHub despierta al entrenador en la nube de Claude,
// que la lee, mira tus datos y publica un ajuste (aparece en Propuestas) o te contesta.
const GH = 'https://api.github.com/repos/fertxox/entrenador/actions/workflows/ia.yml';
const IDEAS = ['El sábado no puedo entrenar', 'Estoy muy cansado esta semana', 'Me voy de viaje', 'Tengo una molestia', 'Hoy tengo poco tiempo'];
const petTime = p => { const s = p.id; return new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(9, 11), +s.slice(11, 13)); };
const pendingPet = () => (D && D.peticiones || []).find(p => p.estado !== 'hecha' && Date.now() - petTime(p) < 6 * 3600e3);
async function fireIA() {
  const tok = store.get('gh', '');
  if (!tok) throw new Error('notoken');
  const r = await fetch(GH + '/dispatches', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main' }) });
  if (r.status !== 204) throw new Error('gh' + r.status);
}
const iaErr = e => e.message === 'notoken' ? 'Antes conecta la IA en Ajustes.' : /gh40[134]/.test(e.message) ? 'GitHub no acepta el token: revísalo en Ajustes.' : 'No se pudo enviar. Comprueba la conexión.';
function renderIA() {
  const box = $('ia'), pp = pendingPet(), tok = store.get('gh', ''), rv = curReview();
  const hist = (D.peticiones || []).filter(p => p !== pp).slice(0, 5);
  const ago = pp ? Math.round((Date.now() - petTime(pp)) / 60000) : 0;
  box.innerHTML = `
    ${!tok ? `<div class="card tip">Para usarla, conecta la IA una vez en <a href="#ajustes" data-goto="ajustes">Ajustes</a>.</div>` : ''}
    ${rv && rv.r.status === 'pending' && rv.r.ajuste ? `<div class="card"><p class="lab">Listo</p><h3>${esc(rv.r.title)}</h3><p>La IA te ha preparado un ajuste.</p><div class="btns"><button class="btn pri" type="button" data-goto="revision">Ver el ajuste</button></div></div>` : ''}
    ${pp ? `<div class="card"><div class="ia-wait"><span class="spin" aria-hidden="true"></span><div><b>La IA está con tu petición</b><p class="kind">«${esc(pp.texto)}» · hace ${ago} min. Suele tardar 3-6 minutos; esta pantalla se actualiza sola.</p></div></div>
      ${ago >= 15 ? `<p class="warn">Está tardando más de lo normal.</p><div class="btns"><button class="btn" type="button" id="iaretry">Volver a lanzarla</button></div>` : ''}<p class="msg" id="iamsg2" role="status"></p></div>` : ''}
    <form class="card ia-form" id="iaform">
      <h3>¿Qué ha cambiado?</h3>
      <p class="kind">Cuéntaselo como a tu entrenador: qué días no puedes, cómo estás, qué te preocupa. Te propondrá un ajuste de la semana y tú decides.</p>
      <div class="qchips">${IDEAS.map(s => `<button type="button" data-idea="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      <textarea id="iatxt" maxlength="500" placeholder="Ej.: el sábado lo tengo pillado y no podré hacer bici. Adapta el domingo para meter la carga de los dos días."></textarea>
      <div class="btns"><button class="btn pri" type="submit" id="iago"${pp ? ' disabled' : ''}>${pp ? 'Espera a que responda' : 'Enviar a la IA'}</button></div>
      <p class="msg" id="iamsg" role="status"></p>
    </form>
    ${hist.length ? `<div class="card"><h3>Tus últimas peticiones</h3><ul class="phist">${hist.map(p => `<li><div class="d">${esc(petTime(p).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }))}${p.estado === 'hecha' ? ' · respondida ✓' : ' · sin respuesta'}</div><div class="q">«${esc(p.texto)}»</div>${p.respuesta ? `<div class="a">${p.ajuste ? 'Ajuste: ' : ''}${esc(p.respuesta)}</div>` : ''}</li>`).join('')}</ul></div>` : ''}`;
}
$('ia').addEventListener('click', async e => {
  const g = e.target.closest('[data-goto]'); if (g) { e.preventDefault(); go(g.dataset.goto); return; }
  const i = e.target.closest('[data-idea]');
  if (i) { const ta = $('iatxt'); ta.value = (ta.value ? ta.value.replace(/\s*$/, '. ') : '') + i.dataset.idea; ta.focus(); return; }
  if (e.target.id === 'iaretry') {
    e.target.disabled = true;
    try { await fireIA(); $('iamsg2').textContent = 'Lanzada otra vez.'; } catch (err) { $('iamsg2').textContent = iaErr(err); e.target.disabled = false; }
  }
});
$('ia').addEventListener('submit', async e => {
  e.preventDefault();
  const txt = $('iatxt').value.trim(), b = $('iago');
  if (txt.length < 5) { $('iamsg').textContent = 'Escribe qué necesitas.'; return; }
  if (!store.get('gh', '')) { $('iamsg').textContent = iaErr(new Error('notoken')); return; }
  b.disabled = true; b.textContent = 'Enviando…';
  const p = { id: RV.peticionId(), texto: txt, creada: new Date().toISOString(), estado: 'pendiente' };
  try {
    await C.upsert([RV.peticionNote(p)]);
    try { await fireIA(); } catch (err) { $('iamsg').textContent = iaErr(err); }
    await load({ sync: false });
  } catch { $('iamsg').textContent = 'No se pudo guardar en intervals.icu. Comprueba la conexión.'; b.disabled = false; b.textContent = 'Enviar a la IA'; }
});
// mientras la IA trabaja, se mira cada 20 s si ya ha respondido
setInterval(() => { if (C && D && !busy && document.visibilityState === 'visible' && pendingPet()) load({ sync: false }); }, 20000);

function renderIACfg() {
  const box = $('iacfg'), tok = store.get('gh', '');
  box.innerHTML = tok ? `<h3>Pedir a la IA</h3><p>Conectada ✓. La app puede despertar al entrenador cuando le pides algo.</p><button class="btn" type="button" id="ghdel">Quitar el token</button>`
    : `<h3>Conectar «Pedir a la IA»</h3>
      <p>La app necesita un token de GitHub que solo sirve para lanzar el flujo «Pedir a la IA» de tu repositorio. Se guarda solo en este móvil.</p>
      <ol><li>En GitHub: <b>Settings → Developer settings → Fine-grained tokens → Generate new token</b>.</li>
      <li>Repository access: <b>Only select repositories → entrenador</b>. Permissions: <b>Actions → Read and write</b>. Caducidad: la que quieras (hasta un año).</li>
      <li>Copia el token y pégalo aquí.</li></ol>
      <label class="f"><span>Token</span><input id="ghtok" type="password" autocomplete="off" placeholder="github_pat_…"></label>
      <div class="btns"><button class="btn pri" type="button" id="ghsave">Guardar</button></div><p class="msg" id="ghmsg" role="status"></p>`;
}
$('iacfg').addEventListener('click', async e => {
  if (e.target.id === 'ghdel') { store.del('gh'); renderIACfg(); return; }
  if (e.target.id !== 'ghsave') return;
  const tok = $('ghtok').value.trim();
  if (!tok) return;
  e.target.disabled = true; $('ghmsg').textContent = 'Comprobando…';
  try {
    const r = await fetch(GH, { headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error(r.status);
    store.set('gh', tok); renderIACfg(); if (D) renderIA();
  } catch (err) { $('ghmsg').textContent = /40[134]/.test(err.message) ? 'GitHub no acepta ese token (o no tiene acceso al repositorio entrenador).' : 'No se pudo comprobar. Revisa la conexión.'; e.target.disabled = false; }
});
renderIACfg();

// ---------------------------------------------------------------- panel de inicio y navegación
const VIEWS = { estado: 'Estado', hoy: 'Sesión de hoy', ia: 'Pedir a la IA', fuerza: 'Fuerza', revision: 'Propuestas', semana: 'Tu semana', tendencias: 'Tendencias', guia: 'Cómo funciona', ajustes: 'Ajustes' };
let view = 'home', dateTxt = 'Entrenador', shown = false;
const hashView = () => { const h = location.hash.slice(1); return h === 'ci' ? 'estado' : (VIEWS[h] ? h : 'home'); };
function setTitle() { $('today').textContent = view === 'home' ? dateTxt : VIEWS[view]; }
function show(v) {
  if (!VIEWS[v]) v = 'home';
  view = v; document.body.dataset.view = v;
  for (const s of document.querySelectorAll('.view')) s.hidden = s.dataset.v !== v;
  $('tiles').hidden = v !== 'home'; $('back').hidden = v === 'home';
  setTitle(); window.scrollTo(0, 0);
  if (v === 'tendencias') renderCharts();
  if (v === 'fuerza' && D) renderFz();
  if (v === 'ia' && D) renderIA();
}
function go(v) {
  if (v === view) { window.scrollTo(0, 0); return; }
  history.pushState({ v, pushed: true }, '', location.pathname + location.search + (v === 'home' ? '' : '#' + v));
  show(v);
}
$('back').addEventListener('click', () => {
  if (history.state && history.state.pushed) history.back();
  else { history.replaceState({ v: 'home' }, '', location.pathname + location.search); show('home'); }
});
window.addEventListener('popstate', () => show(hashView()));
setTimeout(() => $('tiles').classList.remove('intro'), 2500);   // la entrada animada de los cuadros, solo al abrir
$('tiles').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });

const dec = n => String(Math.round(n * 10) / 10).replace('.', ',');
const ACC = { ia: '#7c5cff', hoy: '#4f8cff', estado: '#ffffff', fuerza: '#ff7a45', revision: '#a77bff', semana: '#2ec4b6', tendencias: '#ff5d8f', guia: '#f5c542', ajustes: '#9aa0a8' };
const ICO = {
  hoy: 'M13 2 4 14h7l-1 8 9-12h-7l1-8z',
  ia: 'M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 20.5l1.4-5.2A8.5 8.5 0 1 1 21 11.5zM8.5 11.5h.01M12.5 11.5h.01M16.5 11.5h.01',
  estado: 'M3 12h4l2-5 4 10 2-5h6',
  fuerza: 'M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12',
  revision: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z',
  semana: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  tendencias: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  guia: 'M12 8h.01M11 12h1v5h1M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  ajustes: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
};
// Mini gráfica de los últimos días para un cuadro
function spark(v) {
  const p = v.map((y, i) => [i, y]).filter(a => a[1] != null);
  if (p.length < 2) return '';
  const lo = Math.min(...p.map(a => a[1])) - 1, hi = Math.max(...p.map(a => a[1])) + 1, W = 100, H = 30;
  const xy = p.map(([i, y]) => [(i / (v.length - 1) * W).toFixed(1), (H - 3 - (y - lo) / (hi - lo) * (H - 6)).toFixed(1)]);
  const d = 'M' + xy.map(a => a.join(',')).join('L');
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="ar" d="${d}L${xy[xy.length - 1][0]},${H}L${xy[0][0]},${H}z"/><path d="${d}"/></svg>`;
}
function renderTiles() {
  if (!D || !R) return;
  let n = 0;
  const I = todayInfo(), t = (v, label, val, sub, o = {}) => {
    const body = `<span class="tl">${esc(label)}</span><span class="tv">${esc(val)}</span><span class="ts">${esc(sub)}</span>${o.extra || ''}`;
    return `<button type="button" class="tile${o.cls ? ' ' + o.cls : ''}" data-go="${v}" style="--acc:${ACC[v]};--i:${n++}"><span class="ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${ICO[v]}"/></svg></span>${o.cls && o.cls.includes('wide') ? `<span class="tx">${body}</span>` : body}${o.badge ? `<span class="badge${o.ok ? ' ok' : ''}">${esc(o.badge)}</span>` : ''}</button>`;
  };
  const s = I.session, alt = I.variants[I.level];
  const hoy = t('hoy', 'Hoy', s ? s.name : 'Sin sesión', s ? [TYPE[s.type] || s.type, s.mins ? s.mins + ' min' : '', s.km ? '≈' + s.km + ' km' : ''].filter(Boolean).join(' · ') : 'Día libre',
    { cls: 'wide', badge: I.doneSame ? 'Hecho ✓' : I.st.changed ? 'Ajustada' : (I.level !== 'verde' && alt && !I.doneSame) ? 'Propuesta' : '', ok: I.doneSame });
  const est = t('estado', 'Estado', LV[I.level].n, I.cp == null ? 'Check-in pendiente' : I.pain ? 'Con molestia' : 'Check-in hecho ✓', { cls: 'lvl', badge: I.cp == null ? 'Pendiente' : '' });
  const w = WK.get(), lt = logOf(T);
  let nx = null; for (let k = 1; k <= 7 && !nx; k++) { const d = E.addDays(T, k); if (isStr(curOf(d))) nx = d; }
  const fz = w ? t('fuerza', 'Fuerza', 'En curso', `${w.ex.reduce((n, e) => n + e.sets.filter(x => x.done).length, 0)} series hechas`, { badge: 'Entrenando', cls: 'alert' })
    : lt ? t('fuerza', 'Fuerza', 'Registrada', `${lt.name}`, { badge: '✓', ok: true })
    : isStr(curOf(T)) ? t('fuerza', 'Fuerza', 'Toca hoy', curOf(T).name, { badge: 'Hoy' })
    : isStr(curOf(E.addDays(T, -1))) && !logOf(E.addDays(T, -1)) ? t('fuerza', 'Fuerza', 'Sin registrar', `La de ayer: ${curOf(E.addDays(T, -1)).name}`, { badge: 'Ayer', cls: 'alert' })
    : t('fuerza', 'Fuerza', 'Entrenar', nx ? `Próxima: ${E.DOW[E.parse(nx).getDay()]} ${E.parse(nx).getDate()}` : 'Registrar una sesión');
  const rv = curReview();
  const rev = !rv ? t('revision', 'Revisión', 'Domingo', 'Claude la prepara a las 18:30')
    : rv.r.status === 'pending' ? t('revision', rv.r.ajuste ? 'Ajuste' : 'Revisión', 'Por decidir', rv.r.title, { badge: 'Nueva', cls: 'alert' })
    : t('revision', rv.r.ajuste ? 'Ajuste' : 'Revisión', rv.r.status === 'accepted' ? (rv.r.ajuste ? 'Aceptado' : 'Aceptada') : (rv.r.ajuste ? 'Descartado' : 'Descartada'), rv.r.title);
  const pp = pendingPet(), ia = pp ? t('ia', 'Pedir a la IA', 'Pensando…', `«${pp.texto.slice(0, 60)}»`, { cls: 'wide ia', badge: 'En curso' })
    : t('ia', 'Pedir a la IA', 'Adapta tu semana', '¿No puedes un día? ¿Cansado? Cuéntaselo', { cls: 'wide ia' });
  const k = V.week, tr = V.trend, last = key => tr.map(x => x[key]).filter(x => x != null).pop();
  const pc = k.run_km_plan ? Math.min(100, Math.round(k.run_km_done / k.run_km_plan * 100)) : 0;
  $('tiles').innerHTML = hoy + ia + est + fz + rev
    + t('semana', 'Semana', `${dec(k.run_km_done)}/${dec(k.run_km_plan)} km`, `Fuerza ${k.strength_done}/${k.strength_plan} · ${dec(k.hours_done)}/${dec(k.hours_plan)} h`, { extra: `<span class="mbar"><i style="width:${pc}%"></i></span>` })
    + t('tendencias', 'Tendencias', `${last('rhr') ?? '—'} ppm`, `FC en reposo · sueño ${last('sleep') != null ? dec(last('sleep')) + ' h' : '—'}`, { extra: spark(tr.slice(-14).map(x => x.rhr)) })
    + t('guia', 'Guía', 'Cómo funciona', 'Semáforo, revisión y fuerza')
    + t('ajustes', 'Ajustes', 'Avisos y clave', 'Aviso diario, intervals.icu');
}

function renderCI() {
  const w = R.today || {};
  $('qs').innerHTML = QS.map(([k, l, opts]) => `<div class="q"><div class="lbl">${esc(l)}</div><div class="seg" role="group" aria-label="${esc(l)}">${opts.map((o, i) => `<button type="button" data-k="${k}" data-v="${i + 1}" aria-pressed="${(draft[k] ?? w[k]) == i + 1}">${esc(o)}</button>`).join('')}</div></div>`).join('');
  $('cimsg').textContent = E.checkinPoints(w) != null ? 'Check-in de hoy guardado en intervals.icu. Puedes corregirlo cuando quieras.' : '';
}
$('qs').addEventListener('click', e => {
  const b = e.target.closest('button[data-k]'); if (!b) return;
  draft[b.dataset.k] = +b.dataset.v;
  for (const x of $('qs').querySelectorAll(`button[data-k="${b.dataset.k}"]`)) x.setAttribute('aria-pressed', x === b);
});
$('ci').addEventListener('submit', async e => {
  e.preventDefault(); if (!C || !R) return;
  const vals = Object.fromEntries(QS.map(q => [q[0], draft[q[0]] ?? R.today?.[q[0]]]));
  if (QS.slice(0, -1).some(q => !vals[q[0]])) { $('cimsg').textContent = 'Responde todas las preguntas.'; return; }
  vals.injury = vals.injury || 1;
  $('cisave').disabled = true; $('cimsg').textContent = 'Guardando…';
  try { await C.putWellness(T, vals); draft = {}; await load({ sync: false }); }
  catch (err) { $('cimsg').textContent = 'No se pudo guardar. Comprueba la conexión.'; }
  $('cisave').disabled = false;
});

function renderWeek() {
  $('days').innerHTML = V.days.map(d => {
    const s = d.session, isT = d.date === T;
    let tag = '';
    if (d.done.length) tag = `<span class="tag done">Hecho${d.done[0].km ? ` · ${esc(d.done[0].km)} km` : ''}</span>`;
    else if (d.date < T && s && s.kind !== 'rest') tag = '<span class="tag miss">Sin registrar</span>';
    if (d.changed) tag += ' <span class="tag chg">Ajustada</span>';
    return `<div class="day${isT ? ' today' : ''}"><div class="d">${esc(d.dow)} ${esc(d.day)}${isT ? ' · hoy' : ''}</div><div class="t">${esc(s ? s.name : 'Libre')}</div><div class="s">${esc(s ? (TYPE[s.type] || '') + (s.mins ? ' · ' + s.mins + "'" : '') : '')}</div>${tag}</div>`;
  }).join('');
  const t = $('days').querySelector('.today'); if (t) $('days').scrollLeft = t.offsetLeft - $('days').offsetLeft - 8;
  const w = V.week, row = (n, d, p, u) => { const pc = p ? Math.min(100, Math.round(d / p * 100)) : 0; return `<div class="bar"><div class="h"><span>${n}</span><b>${esc(String(d).replace('.', ','))} / ${esc(String(p).replace('.', ','))} ${u}</b></div><div class="tr"><div class="fi" style="width:${pc}%"></div></div></div>`; };
  $('wk').innerHTML = row('Carrera esta semana', w.run_km_done, w.run_km_plan, 'km') + row('Horas de entrenamiento', w.hours_done, w.hours_plan, 'h') + row('Sesiones de fuerza', w.strength_done, w.strength_plan, '');
}

function line(svg, series, bars) {
  const W = svg.clientWidth || 320, H = 120, pad = 24;
  const all = series.flatMap(s => s.v.filter(x => x != null)); if (!all.length) { svg.innerHTML = ''; return; }
  let lo = Math.min(...all), hi = Math.max(...all); if (hi - lo < 4) { lo -= 2; hi += 2; }
  const n = series[0].v.length, x = i => pad + i * (W - pad - 6) / (n - 1), y = v => 8 + (hi - v) * (H - 30) / (hi - lo);
  let g = `<text x="0" y="${y(hi) + 4}" font-size="12" fill="currentColor" opacity=".6">${Math.round(hi)}</text><text x="0" y="${y(lo) + 4}" font-size="12" fill="currentColor" opacity=".6">${Math.round(lo)}</text>`;
  if (bars) { const bw = (W - pad - 6) / n * .7; series[0].v.forEach((v, i) => { if (v != null) g += `<rect x="${x(i) - bw / 2}" y="${y(v)}" width="${bw}" height="${Math.max(0, H - 22 - y(v))}" rx="2" fill="${series[0].c}"/>`; }); }
  else series.forEach(s => {
    let d = ''; s.v.forEach((v, i) => { if (v != null) d += (d ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1); });
    g += `<path d="${d}" fill="none" stroke="${s.c}" stroke-width="2.5" stroke-linejoin="round"/>`;
    const li = s.v.map((v, i) => [v, i]).filter(a => a[0] != null).pop(); if (li) g += `<circle cx="${x(li[1])}" cy="${y(li[0])}" r="4" fill="${s.c}"/>`;
  });
  const t0 = V.trend[0].d;
  g += `<text x="${pad}" y="${H - 4}" font-size="12" fill="currentColor" opacity=".6">${esc(t0.slice(8))}/${esc(t0.slice(5, 7))}</text><text x="${W - 6}" y="${H - 4}" font-size="12" text-anchor="end" fill="currentColor" opacity=".6">hoy</text>`;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = g;
}
function renderCharts() {
  if (!V) return;
  const tr = V.trend, last = k => tr.map(t => t[k]).filter(x => x != null).pop(), m = R.metrics;
  $('c1t').textContent = m.rhr_base ? `Media 30 días: ${Math.round(m.rhr_base)} ppm · hoy: ${last('rhr') ?? '—'} ppm` : `Último: ${last('rhr') ?? '—'} ppm`;
  $('c2t').textContent = `Última noche: ${last('sleep') != null ? last('sleep').toFixed(1).replace('.', ',') : '—'} h`;
  $('c3t').textContent = `Fitness ${Math.round(last('ctl') ?? 0)} (línea oscura) · fatiga ${Math.round(last('atl') ?? 0)} (naranja)`;
  line($('c1'), [{ v: tr.map(t => t.rhr), c: '#d8402a' }]);
  line($('c2'), [{ v: tr.map(t => t.sleep), c: '#23a35f' }], true);
  line($('c3'), [{ v: tr.map(t => t.ctl), c: 'currentColor' }, { v: tr.map(t => t.atl), c: '#e39a12' }]);
  $('zones').innerHTML = '<tr><th>Zona</th><th>Pulso</th></tr>' + ZONES.map(z => `<tr><td>${esc(z[0])}</td><td>${esc(z[1])} ppm</td></tr>`).join('');
}
const chartRO = new ResizeObserver(() => renderCharts()); chartRO.observe($('c1'));

// ---------------------------------------------------------------- Hevy
$('hevy').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  const dates = E.hevyDates(await f.text());
  store.set('hevy', dates);
  $('hevymsg').textContent = dates.length ? `${dates.length} sesiones importadas (última: ${dates[dates.length - 1]}).` : 'No he encontrado sesiones en ese archivo.';
  if (D) { V = E.weekView(T, D, dates); renderWeek(); }
});

// ---------------------------------------------------------------- conexión
// ---------------------------------------------------------------- versión: si hay una nueva en el servidor, recarga una vez
const APP_VERSION = '2026-12-30c';
$('ver').textContent = 'Versión ' + APP_VERSION;
async function checkUpdate() {
  try {
    const v = (await (await fetch('version.txt?t=' + Date.now(), { cache: 'no-store' })).text()).trim();
    if (v && v !== APP_VERSION && sessionStorage.getItem('coach.reloadedFor') !== v) {
      sessionStorage.setItem('coach.reloadedFor', v);
      location.reload();
    }
  } catch { }
}
checkUpdate();

// ---------------------------------------------------------------- aviso diario (web push)
const VAPID = 'BFHPRI-usV65NQ13QPsAJ8At_wvCn92E6hfsWZ3g1KEO5b8RBVB26cjtfoj4qfCR5m5HcvkQg23X_4A2_smTnSc';
const b64uBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));
const swReg = 'serviceWorker' in navigator ? navigator.serviceWorker.register('sw.js').catch(() => null) : Promise.resolve(null);
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => {
  const m = e.data && e.data.go != null ? e.data.go : e.data === 'checkin' ? 'estado' : e.data === 'top' ? 'home' : null;
  if (m == null) return;
  if (C) load();
  go(m === 'ci' ? 'estado' : (VIEWS[m] ? m : 'home'));
});
$('pushgo').addEventListener('click', () => go('ajustes'));

async function lastPush() {
  try {
    const r = await (await caches.open('avisos')).match('ultimo-aviso');
    return r ? new Date(await r.text()).toLocaleString('es-ES', { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'ninguno todavía';
  } catch { return 'no disponible'; }
}
// Comprobación: muestra un aviso desde el propio móvil (sin Apple ni GitHub) y enseña el estado de la suscripción
$('pushtest').addEventListener('click', async () => {
  const L = [], add = (k, v) => L.push(`<li><b>${esc(k)}</b>: ${esc(v)}</li>`);
  add('Hora', new Date().toLocaleString('es-ES'));
  add('Abierta como app', matchMedia('(display-mode: standalone)').matches || navigator.standalone === true ? 'sí' : 'no');
  add('Permiso', 'Notification' in window ? Notification.permission : 'no disponible');
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const s = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
    add('Código', s ? 'termina en ' + s.endpoint.slice(-6) : 'no hay (aviso sin activar)');
    add('Último recibido', await lastPush());
    if (!reg) throw new Error('sin service worker');
    await reg.showNotification('Entrenador', { body: 'Prueba local: el iPhone sí enseña los avisos.', icon: 'icon-192.png', tag: 'local-' + Date.now() });
    add('Prueba local', 'lanzada; debería verse ahora mismo');
  } catch (e) { add('Prueba local', 'error: ' + (e.message || e.name)); }
  $('pushdiag').innerHTML = `<ul>${L.join('')}</ul>`;
});
async function renderPush() {
  const box = $('push');
  const reg = await swReg;
  const sub0 = reg && 'PushManager' in window ? await reg.pushManager.getSubscription().catch(() => null) : null;
  $('pushhint').hidden = !!sub0 && store.get('pushDone', '') === sub0.endpoint;
  if (!reg || !('PushManager' in window) || !('Notification' in window)) {
    box.innerHTML = `<p class="lab">Aviso diario</p><p>Para recibir cada mañana un aviso que te recuerde el check-in, abre Entrenador desde su icono en la pantalla de inicio (iPhone con iOS 16.4 o superior).</p>`;
    return;
  }
  await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const denied = Notification.permission === 'denied';
    box.innerHTML = `<p class="lab">Aviso diario</p><p>${denied ? 'Las notificaciones están bloqueadas. Actívalas en Ajustes del iPhone → Notificaciones → Entrenador y vuelve aquí.' : 'Cada mañana, sobre las 7:00, te llega una notificación para rellenar el estado. Al tocarla se abre aquí.'}</p>
      ${denied ? '' : '<button class="btn" id="pushon" type="button">Activar aviso diario</button>'}<p class="msg" id="pushmsg" role="status"></p>`;
    if (!denied) $('pushon').addEventListener('click', pushOn);
    return;
  }
  const code = JSON.stringify(sub.toJSON());
  if (store.get('pushDone', '') === sub.endpoint) {
    box.innerHTML = `<p class="lab">Aviso diario activado</p><p>Te llegará cada mañana sobre las 7:00.</p><p class="kind">Último aviso recibido en este iPhone: <b>${esc(await lastPush())}</b></p><button class="link" id="pushshow" type="button">Ver el código otra vez</button> · <button class="link" id="pushoff" type="button">Desactivar</button>`;
    $('pushshow').addEventListener('click', () => { store.del('pushDone'); renderPush(); });
  } else {
    box.innerHTML = `<p class="lab">Último paso</p><p>Este iPhone ya acepta avisos. Copia este código y envíaselo a tu entrenador en Claude (o guárdalo en GitHub como secreto <b>PUSH_SUB</b>). En cuanto esté, empiezan a llegar.</p>
      <textarea readonly rows="4" id="pushcode" aria-label="Código del aviso">${esc(code)}</textarea>
      <div class="btns"><button class="btn pri" id="pushcopy" type="button">Copiar código</button><button class="btn" id="pushok" type="button">Ya está enviado</button></div>
      <p class="msg" id="pushmsg" role="status"></p><button class="link" id="pushoff" type="button">Desactivar</button>`;
    $('pushcopy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(code); $('pushmsg').textContent = 'Copiado.'; }
      catch { $('pushcode').select(); $('pushmsg').textContent = 'Selecciona el texto y cópialo a mano.'; }
    });
    $('pushok').addEventListener('click', () => { store.set('pushDone', sub.endpoint); renderPush(); });
  }
  $('pushoff').addEventListener('click', async () => { await sub.unsubscribe().catch(() => { }); store.del('pushDone'); renderPush(); });
}

async function pushOn() {
  const m = $('pushmsg');
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { renderPush(); return; }
    const reg = await navigator.serviceWorker.ready;
    await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uBytes(VAPID) });
    renderPush();
  } catch (e) { m.textContent = 'No se pudo activar: ' + e.message; }
}

function start() {
  store.del('fzDraft');   // borrador del registro antiguo
  const aid = store.get('aid', ''), key = store.get('key', '');
  if (!aid || !key) {
    $('setup').hidden = false; $('main').hidden = true; $('refresh').hidden = true;
    $('lvl').textContent = 'Bienvenido'; $('lvltxt').textContent = 'Conecta tu cuenta de intervals.icu para empezar.';
    return;
  }
  C = E.client({ athleteId: aid, apiKey: key });
  load();
  renderPush().catch(() => { });
}
$('setupForm').addEventListener('submit', async e => {
  e.preventDefault();
  const aid = $('aid').value.trim(), key = $('key').value.trim();
  if (!/^i?\d+$/.test(aid) || !key) { $('setupMsg').textContent = 'Revisa el Athlete ID (tipo i123456) y la API key.'; return; }
  $('setupMsg').textContent = 'Comprobando…';
  try { await E.client({ athleteId: aid, apiKey: key }).athlete(); }
  catch (err) { $('setupMsg').textContent = /40[13]/.test(err.message) ? 'intervals.icu no acepta esos datos.' : 'No se pudo conectar. Revisa la conexión.'; return; }
  store.set('aid', aid); store.set('key', key); $('key').value = '';
  start();
});
$('logout').addEventListener('click', () => { store.del('key'); store.del('aid'); D = null; start(); });
$('refresh').addEventListener('click', () => load());
document.addEventListener('visibilitychange', () => {
  // al volver a la app tras un rato, refresca
  if (document.visibilityState === 'visible') checkUpdate();
  if (document.visibilityState === 'visible' && C && Date.now() - Date.parse(store.get('lastOk', 0)) > 15 * 60 * 1000) load();
});
start();
