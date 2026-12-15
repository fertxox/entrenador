import * as E from './engine.js';
import * as RV from './review.js';
import * as F from './fuerza.js';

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
    if (sync) {
      const r = await E.syncWeek(C, T, D.events);
      if (r.uploaded || r.deleted) D.events = (await C.events(E.addDays(T, -21), E.addDays(T, 14))).filter(E.isDayEvent);
    }
    R = E.readiness(T, D.wellness);
    V = E.weekView(T, D, store.get('hevy', []));
    store.set('lastOk', new Date().toISOString());
    render();
    if (location.hash === '#ci') { history.replaceState(null, '', location.pathname + location.search); goCheckin(); }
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
  $('today').textContent = `${DIA[d.getDay()]} ${d.getDate()} ${MES[d.getMonth()]}`.replace(/^./, c => c.toUpperCase());
  $('score').textContent = (I.total > 0 ? '+' : '') + String(I.total).replace('.', ',');
  $('lvl').textContent = LV[I.level].n; $('lvltxt').textContent = LV[I.level].t;
  const chips = R.comps.map(c => ({ label: c.label, value: c.value, ref: c.ref, p: c.points }));
  chips.push({ label: 'Check-in', value: I.cp == null ? 'Pendiente' : (I.pain ? 'Con molestia' : 'Hecho'), ref: I.cp == null ? 'rellénalo abajo' : 'sensaciones de hoy', p: I.cp });
  $('chips').innerHTML = chips.map(c => `<div class="chip"><span>${esc(c.label)}</span><b>${esc(c.value)}</b><span>${esc(c.ref)}${c.p != null ? ` · <i>${c.p > 0 ? '+' : ''}${esc(String(c.p).replace('.', ','))}</i>` : ''}</span></div>`).join('');
  renderReview(); renderSession(I); renderFz(); renderCI(); renderWeek(); renderCharts();
  $('who').textContent = store.get('aid', '');
}

// ---------------------------------------------------------------- revisión semanal (la prepara Claude cada domingo)
const paras = t => String(t || '').split(/\n\s*\n|\n/).filter(s => s.trim()).map(s => `<p>${esc(s)}</p>`).join('');
function dayLabel(d) { const x = E.parse(d); return `${E.DOW[x.getDay()]} ${x.getDate()}`; }

function renderReview() {
  const box = $('review');
  // la revisión más reciente cuya semana aún no ha terminado
  const x = (D.reviews || []).filter(v => E.addDays(v.r.week_start, 6) >= T).sort((a, b) => a.r.week_start < b.r.week_start ? 1 : -1)[0];
  if (!x) { box.innerHTML = ''; return; }
  const r = x.r, range = `${dayLabel(r.week_start)} – ${dayLabel(E.addDays(r.week_start, 6))}`;
  const list = (withPrev) => `<ol>${r.days.map(it => {
    const s = RV.sessionFor(it), prev = withPrev ? E.planned(it.date) : null, changed = withPrev && (!prev || !s || prev.name !== s.name);
    return `<li class="${changed ? 'new' : ''}"><b>${esc(dayLabel(it.date))}</b>${esc(s ? s.name : '¿?')}${changed ? '<span class="new-tag">cambia</span>' : ''}
      ${changed ? `<span class="was">antes: ${esc(prev ? prev.name : 'nada')}</span>` : ''}${it.why ? `<span class="why">${esc(it.why)}</span>` : ''}</li>`;
  }).join('')}</ol>`;

  if (r.status === 'pending') {
    const v = RV.validateReview(r), nchg = r.days.filter(it => { const s = RV.sessionFor(it), p = E.planned(it.date); return !p || !s || p.name !== s.name; }).length;
    box.innerHTML = `<section><div class="card rev"><p class="lab">Revisión semanal · ${esc(range)}</p><h3>${esc(r.title)}</h3>
      <div class="txt">${paras(r.summary)}</div>
      <p class="kind">${nchg ? `${nchg} ${nchg === 1 ? 'día cambia' : 'días cambian'} respecto a tu plan` : 'Mantiene tu plan tal cual'}</p>
      ${list(true)}
      ${v.errors.length ? `<p class="err">La propuesta tiene errores y no se puede aplicar: ${esc(v.errors.join(' · '))}</p>` : ''}
      ${v.warnings.length ? `<p class="warn">${esc(v.warnings.join(' · '))}</p>` : ''}
      <div class="btns">${v.errors.length ? '' : '<button class="btn pri" id="revok">Aceptar la semana</button>'}<button class="btn" id="revno">Mantener mi plan</button></div>
      <div class="msg" id="revmsg" role="status"></div></div></section>`;
    $('revok')?.addEventListener('click', () => revAct('revok', 'Enviando…', () => E.acceptReview(C, T, r, D.events, D.reviews)));
    $('revno').addEventListener('click', () => revAct('revno', 'Guardando…', () => E.rejectReview(C, T, r)));
    return;
  }
  const ok = r.status === 'accepted';
  box.innerHTML = `<section><details class="card rev"><summary>${ok ? 'Revisión semanal aceptada' : 'Revisión semanal descartada'} · ${esc(range)}</summary>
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
    ${s.steps ? `<details><summary>Lo que verás en el reloj</summary><pre>${esc(s.steps)}</pre></details>` : ''}`;
}

function renderSession(I) {
  const label = I.doneSame ? 'Hoy · hecho ✓' : I.st.changed ? 'Sesión ajustada' : 'Sesión de hoy';
  $('sess').innerHTML = sessHTML(I.session, label);
  let h = '';
  const alt = I.variants[I.level];
  if (I.st.changed) {
    h = `<div class="card prop"><p class="lab">Cambio aplicado</p><p>Ya está en tu calendario de intervals.icu y llegará al reloj al sincronizar.</p><button class="link" id="undo">Volver a «${esc(I.st.planned?.name)}»</button></div>`;
  } else if (!I.doneSame && I.level !== 'verde' && alt && I.session) {
    h = `<div class="card prop"><p class="lab">Propuesta · ${esc(LV[I.level].n)}</p><h3>${esc(alt.name)}</h3><p class="sum">${esc(alt.summary)}</p>
      <p>${esc(E.WHY[I.level] || '')}</p>
      ${alt.notes || alt.steps ? `<details><summary>Detalle de la propuesta</summary>${alt.notes ? `<p class="notes">${esc(alt.notes)}</p>` : ''}${alt.steps ? `<pre>${esc(alt.steps)}</pre>` : ''}</details>` : ''}
      <div class="btns"><button class="btn pri" id="acc">Aceptar y enviar al reloj</button><button class="btn" id="rej">Mantener el plan</button></div>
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

// ---------------------------------------------------------------- registro de fuerza
// Se guarda en intervals.icu como actividad (cuenta en la carga) y la revisión semanal lo lee.
let fzDay = null;
const fzDraft = () => store.get('fzDraft', null);
const isStr = s => !!(s && s.type === 'WeightTraining');
const fzDays = () => [0, 1, 2].map(k => E.addDays(T, -k));
const logOf = d => (D.logs || []).find(l => l.date === d) || null;
// Ejercicios del día: las variantes (suave, +1 serie) usan los de la sesión prevista o la más cercana
function fzSession(d) {
  const st = E.dayState(d, D.events), c = [st.current, st.planned];
  for (let k = 1; k <= 3; k++) c.push(E.planned(E.addDays(d, -k)), E.planned(E.addDays(d, k)));
  return c.find(s => isStr(s) && F.exercisesFor(s).length) || null;
}
function fzDefaultDay() {
  const dr = fzDraft(); if (dr && fzDays().includes(dr.date)) return dr.date;
  const cur = d => { const st = E.dayState(d, D.events); return st.current || st.planned; };
  if (isStr(cur(T)) || logOf(T)) return T;
  return fzDays().slice(1).find(d => isStr(cur(d)) && !logOf(d)) || null;
}
const fmtSr = (sr, kg) => [sr, kg != null ? String(kg).replace('.', ',') + ' kg' : ''].filter(Boolean).join(' · ');
const shortDate = d => { const x = E.parse(d); return `${x.getDate()} ${MES[x.getMonth()]}`; };
const whenTxt = d => d === T ? 'hoy' : d === E.addDays(T, -1) ? 'ayer' : `el ${DIA[E.parse(d).getDay()]} ${E.parse(d).getDate()}`;

function renderFz() {
  const box = $('fz');
  if (!fzDay || !fzDays().includes(fzDay)) fzDay = fzDefaultDay();
  const dr = fzDraft(), sess = fzDay && fzSession(fzDay);
  if (!fzDay || !sess) { box.innerHTML = ''; return; }
  const log = logOf(fzDay), open = !!(dr && dr.date === fzDay);
  if (!open && log) {
    box.innerHTML = `<div class="card fz"><p class="lab">Fuerza registrada ✓ · ${esc(whenTxt(fzDay))}</p><h3>${esc(log.name)}</h3>
      <ul>${log.ex.filter(e => e.sr || e.kg != null).map(e => `<li><b>${esc(e.n)}</b> ${esc(fmtSr(e.sr, e.kg))}</li>`).join('')}</ul>
      <p class="kind">Esfuerzo ${esc(log.rpe)}/10 · ${esc(log.mins)} min${log.notes ? ' · ' + esc(log.notes) : ''}</p>
      <button class="link" id="fzedit" type="button">Editar</button></div>`;
    $('fzedit').addEventListener('click', () => { store.set('fzDraft', { date: fzDay, v: {} }); renderFz(); });
    return;
  }
  if (!open) {
    box.innerHTML = `<div class="card fz"><p class="lab">Registrar fuerza</p><h3>${esc(sess.name)}</h3>
      <p>${fzDay === T ? 'Cuando acabes, apunta los kilos y el esfuerzo: con eso el entrenador te sube las cargas cada semana.' : `¿Hiciste la fuerza de ${esc(whenTxt(fzDay))}? Apúntala para que cuente.`}</p>
      <div class="btns"><button class="btn pri" id="fzopen" type="button">Registrar la sesión</button></div></div>`;
    $('fzopen').addEventListener('click', () => { store.set('fzDraft', { date: fzDay, v: {} }); renderFz(); });
    return;
  }
  const v = dr.v || {}, ex = F.exercisesFor(sess), last = F.lastByExercise(D.logs || [], fzDay);
  const prev = k => (log ? log.ex.find(e => e.k === k) : null);
  const val = (name, def) => esc(v[name] ?? def ?? '');
  const rpe = v.rpe ?? log?.rpe;
  box.innerHTML = `<form class="card fz" id="fzf" autocomplete="off"><p class="lab">Registrar fuerza</p><h3>${esc(sess.name)}</h3>
    <div class="q"><div class="lbl">Día</div><div class="seg s3" role="group" aria-label="Día">${fzDays().map((d, i) => `<button type="button" data-day="${d}" aria-pressed="${d === fzDay}">${['Hoy', 'Ayer', 'Anteayer'][i]}</button>`).join('')}</div></div>
    ${ex.map((e, i) => {
      const p = prev(e.k), l = last[e.k];
      return `<div class="ex"><b>${esc(e.n)}</b><span class="pl">Plan: ${esc([e.sr, e.hint].filter(Boolean).join(' · '))}</span>
        ${l ? `<span class="last">Última vez (${esc(shortDate(l.date))}): ${esc(fmtSr(l.sr, l.kg))}</span>` : ''}
        <div class="exi"><label>Series × reps<input name="sr${i}" value="${val('sr' + i, p ? p.sr : e.sr)}"></label>
        ${e.kg ? `<label>Kg (serie más pesada)<input name="kg${i}" inputmode="decimal" placeholder="${esc(l && l.kg != null ? String(l.kg).replace('.', ',') : '')}" value="${val('kg' + i, p && p.kg != null ? String(p.kg).replace('.', ',') : '')}"></label>` : '<span></span>'}</div></div>`;
    }).join('')}
    <div class="q"><div class="lbl">Esfuerzo de la sesión (RPE)</div><div class="seg s5" role="group" aria-label="Esfuerzo">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<button type="button" data-rpe="${n}" aria-pressed="${rpe == n}">${n}</button>`).join('')}</div>
      <p class="kind">6: te sobraban unas 4 repeticiones · 8: te sobraban 2 · 10: no podías más</p></div>
    <label class="f">Minutos<input name="mins" inputmode="numeric" value="${val('mins', log ? log.mins : sess.mins)}"></label>
    <label class="f">Notas (opcional)<textarea name="notes" rows="2">${val('notes', log ? log.notes : '')}</textarea></label>
    <div class="btns"><button class="btn pri" type="submit" id="fzsave">${log ? 'Guardar cambios' : 'Guardar en intervals'}</button><button class="btn" type="button" id="fzcancel">Cancelar</button></div>
    <div class="msg" id="fzmsg" role="status"></div></form>`;
  const f = $('fzf'), keep = patch => { const d = fzDraft() || { date: fzDay, v: {} }; d.v = { ...d.v, ...patch }; store.set('fzDraft', d); };
  f.addEventListener('input', e => { if (e.target.name) keep({ [e.target.name]: e.target.value }); });
  f.addEventListener('click', e => {
    const b = e.target.closest('button[data-rpe],button[data-day]'); if (!b) return;
    if (b.dataset.rpe) { keep({ rpe: +b.dataset.rpe }); for (const x of f.querySelectorAll('[data-rpe]')) x.setAttribute('aria-pressed', x === b); }
    else if (b.dataset.day !== fzDay) { fzDay = b.dataset.day; store.set('fzDraft', { date: fzDay, v: {} }); renderFz(); }
  });
  $('fzcancel').addEventListener('click', () => { store.del('fzDraft'); renderFz(); });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const d = fzDraft() || { v: {} }, r = d.v.rpe ?? log?.rpe, mins = parseInt(f.mins.value, 10);
    if (!r) { $('fzmsg').textContent = 'Marca el esfuerzo de la sesión.'; return; }
    if (!(mins > 0)) { $('fzmsg').textContent = 'Indica los minutos.'; return; }
    const num = s => { const n = parseFloat(String(s).replace(',', '.')); return Number.isFinite(n) ? n : null; };
    const out = ex.map((x, i) => ({ k: x.k, n: x.n, sr: (f['sr' + i]?.value || '').trim().replace(/(\d)\s*[xX*]\s*(\d)/g, '$1×$2'), kg: f['kg' + i] ? num(f['kg' + i].value) : null }))
      .filter(x => x.sr || x.kg != null);
    const b = $('fzsave'); b.disabled = true; $('fzmsg').textContent = 'Guardando…';
    try {
      await F.saveLog(C, { date: fzDay, name: sess.name, session: sess.id, ex: out, rpe: r, mins, notes: f.notes.value.trim() }, D.activities);
      store.del('fzDraft'); await load({ sync: false });
    } catch (err) { $('fzmsg').textContent = 'No se pudo guardar. Comprueba la conexión; lo escrito no se pierde.'; b.disabled = false; }
  });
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
  const w = V.week, row = (n, d, p, u) => { const pc = p ? Math.min(100, Math.round(d / p * 100)) : 0; return `<div class="bar"><div class="h"><span>${n}</span><b>${esc(d)} / ${esc(p)} ${u}</b></div><div class="tr"><div class="fi" style="width:${pc}%"></div></div></div>`; };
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
const APP_VERSION = '2026-12-16a';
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
  if (e.data === 'checkin') { if (C) load(); goCheckin(); }
  if (e.data === 'top') { if (C) load(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
});

function goCheckin() { $('ci').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
$('pushgo').addEventListener('click', () => { $('ajustes').open = true; $('push').scrollIntoView({ behavior: 'smooth', block: 'center' }); });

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
    box.innerHTML = `<p class="lab">Aviso diario activado</p><p>Te llegará cada mañana sobre las 7:00.</p><button class="link" id="pushshow" type="button">Ver el código otra vez</button> · <button class="link" id="pushoff" type="button">Desactivar</button>`;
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
