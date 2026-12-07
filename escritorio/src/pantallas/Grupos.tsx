// Grupos: los módulos de cada grupo a lo largo del curso. Se arrastran para cambiar sus fechas.
import { Fragment } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { NavSemana } from '../app.tsx';
import { Icono, Ventana, useArrastre } from '../componentes/comun.tsx';
import { addDays, dow, fCorta, hoyISO, MESES, rango } from '../lib/curso.ts';
import { cambiar, deshacer, useEstado } from '../lib/datos.ts';
import { sePisan } from '../lib/calculo.ts';
import { DIAS, DIAS_C, hm } from '../lib/horario.ts';
import { FRANJAS_NOCHE, NOMBRE_TURNO, corto, diasModulo, nuevoId, turnoGrupo, type Franja, type Grupo, type Modulo } from '../lib/modelo.ts';
import { aulasLibres } from './Aulas.tsx';
import { decir, setUI, useUI } from '../ui.ts';

let editarAlAbrir = '';
export function nuevoGrupo() {
  const id = nuevoId();
  cambiar({ grupos: [{ id, nombre: 'Grupo nuevo', nombreParte: '', dias: [0, 1, 2, 3], franjas: FRANJAS_NOCHE.map((f) => ({ ...f })), modulos: [] }] }, 'Grupo nuevo');
  editarAlAbrir = id;
  setUI({ pantalla: 'grupos', grupo: id, msg: '' });
}

interface Dato { mid: string; fid: string; grab: number }

export function Grupos({ w }: { w: number }) {
  const E = useEstado();
  const U = useUI();
  const ctx = E.ctx!;
  const cal = ctx.cal;
  const g = E.datos!.grupos.find((x) => x.id === U.grupo) || E.datos!.grupos.find((x) => !x.delCentro) || E.datos!.grupos[0];
  const [sel, setSel] = useState<{ mid: string; fid: string; nuevo?: Modulo } | null>(null);
  const [editando, setEditando] = useState(editarAlAbrir);
  const { arr, empezar } = useArrastre<Dato>();
  const pistas = useRef<Record<string, HTMLDivElement | null>>({});
  useEffect(() => { setSel(null); }, [g?.id]);
  if (editarAlAbrir && editando !== editarAlAbrir) setEditando(editarAlAbrir);
  editarAlAbrir = '';

  if (!g) return (
    <div class="panel vacio"><p>Todavía no hay grupos.</p><button class="btn pri" onClick={nuevoGrupo}>Añadir el primero</button></div>
  );

  const N = cal.semanas.length * 5;
  const di = (f: string) => cal.idx(f) * 5 + Math.min(4, dow(f));
  const fecha = (i: number) => addDays(cal.semanas[0].lunes, Math.floor(i / 5) * 7 + (i % 5));
  const pct = (i: number) => (i / N) * 100 + '%';
  const s = ctx.semana(w);
  const hoy = hoyISO();
  const meses: { i: number; t: string }[] = [];
  cal.semanas.forEach((sm, k) => { if (k === 0 || +sm.lunes.slice(8) <= 7) meses.push({ i: k * 5, t: MESES[+sm.lunes.slice(5, 7) - 1] }); });
  const sinClase: [number, number][] = [];
  for (let i = 0; i < N; i++) {
    const f = fecha(i);
    if (cal.enCurso(f) && !cal.lectivo(f)) { const u = sinClase[sinClase.length - 1]; if (u && u[1] === i - 1) u[1] = i; else sinClase.push([i, i]); }
  }

  const donde = (x: number, dato: Dato) => {
    const el = pistas.current[dato.fid];
    const m = g.modulos.find((z) => z.id === dato.mid)!;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const dia = ((x - r.left) / r.width) * N;
    const sem = Math.round((dia - dato.grab - di(m.desde)) / 5);
    let desde = addDays(m.desde, sem * 7), hasta = addDays(m.hasta, sem * 7);
    const ini = E.datos!.config.curso.inicio, fin = E.datos!.config.curso.fin;
    if (desde < ini) { const d = Math.ceil((+new Date(ini) - +new Date(desde)) / 6048e5); desde = addDays(desde, 7 * d); hasta = addDays(hasta, 7 * d); }
    if (hasta > fin) hasta = fin;
    if (desde > hasta) return null;
    const otro = g.modulos.find((z) => sePisan(g, { ...m, desde, hasta }, z));
    return { desde, hasta, ok: !otro, txt: otro ? 'Se pisa con ' + otro.codigo : m.codigo + ' · ' + fCorta(desde) + ' – ' + fCorta(hasta), m };
  };
  const soltar = (dato: Dato, x: number) => {
    const p = donde(x, dato);
    if (!p) return;
    if (!p.ok) return decir(p.txt + ': no se ha cambiado nada.', true);
    if (p.desde === p.m.desde) return;
    guardarModulo({ ...p.m, desde: p.desde, hasta: p.hasta }, p.m.codigo + ' ahora va del ' + fCorta(p.desde) + ' al ' + fCorta(p.hasta) + '. El horario de sus docentes se actualiza solo.');
  };
  const guardarModulo = (m: Modulo, msg: string) => {
    const existe = g.modulos.some((z) => z.id === m.id);
    cambiar({ grupos: [{ ...g, modulos: existe ? g.modulos.map((z) => (z.id === m.id ? m : z)) : [...g.modulos, m] }] }, msg);
    decir(msg);
  };
  const quitarModulo = (m: Modulo) => {
    cambiar({ grupos: [{ ...g, modulos: g.modulos.filter((z) => z.id !== m.id) }] }, m.codigo + ' quitado');
    decir(m.codigo + ' quitado de ' + g.nombre + '. Puedes deshacerlo.');
    setSel(null);
  };

  const prev = arr ? donde(arr.x, arr.dato) : null;
  const modSel = sel ? sel.nuevo || g.modulos.find((m) => m.id === sel.mid) : null;
  const nombres = (m: Modulo) => m.docentes.map((id) => corto(ctx.docente(id)?.nombre || '?')).join(' y ') || 'sin docente';
  // Los módulos que no van todos los días del grupo dicen cuáles
  const diasTxt = (m: Modulo) => (m.dias?.length && m.dias.join() !== g.dias.join() ? m.dias.map((d) => DIAS_C[d]).join(', ') + ' · ' : '');
  // En una franja, los módulos de días distintos que coinciden en fechas van en carriles
  const carriles = (mods: Modulo[]) => {
    const l = new Map<string, number>();
    mods.forEach((m, i) => {
      const usados = new Set(mods.slice(0, i).filter((z) => z.desde <= m.hasta && m.desde <= z.hasta).map((z) => l.get(z.id)));
      let k = 0;
      while (usados.has(k)) k++;
      l.set(m.id, k);
    });
    return l;
  };
  const semanaGrupo = <SemanaGrupo g={g} w={w} elegir={(m, fid) => setSel({ mid: m.id, fid })} />;
  const detalle = modSel ? <DetalleModulo key={modSel.id} g={g} m={modSel} w={w} nuevo={!!sel?.nuevo} guardar={(m, msg) => { guardarModulo(m, msg); setSel({ mid: m.id, fid: sel!.fid }); }} quitar={quitarModulo} cerrar={() => setSel(null)} />
    : <><h2 class="sub" style={{ marginBottom: '6px' }}>Módulo</h2><p class="mut sm" style={{ margin: 0 }}>Pulsa un módulo para ver sus datos, cambiar el docente o el aula, o quitarlo.</p></>;
  const cabecera = (
    <div class="hdr">
      <div>
        <span class="mut sm">{g.delCentro ? NOMBRE_TURNO[turnoGrupo(g)] + ' · del centro: sale de los partes y se actualiza al subirlos' : 'Se carga una vez al empezar el curso. Si algo cambia, arrástralo aquí y lo demás se recalcula.'}</span>
        <h1 class="ttl">{g.nombre}</h1>
        <div class="fila mut sm" style={{ marginTop: '6px' }}>
          <span>{g.dias.map((d) => DIAS_C[d]).join(', ')}{g.delCentro ? '' : ' · ' + g.franjas.map((f) => hm(f.ini) + '–' + hm(f.fin)).join(' y ')}</span>
          <button class="btn link sm" onClick={() => setEditando(g.id)}><Icono n="lapiz" t={13} /> Editar grupo</button>
        </div>
      </div>
      <div class="bar-h">
        <button class="btn" disabled={!E.nDeshacer} onClick={() => { const m = deshacer(); decir(m ? 'Deshecho: ' + m : ''); }}><Icono n="deshacer" t={15} /> Deshacer</button>
      </div>
    </div>
  );
  if (g.delCentro) return (
    <>
      {cabecera}
      {semanaGrupo}
      <section class="panel" style={{ padding: '16px 18px' }} aria-label="Módulo elegido">{detalle}</section>
      <p class={'msg' + (U.msgMal ? ' mal' : '')} aria-live="polite" style={{ margin: 0 }}>{U.msg}</p>
      {editando && editando === g.id && <EditarGrupo g={g} cerrar={() => setEditando('')} />}
    </>
  );

  return (
    <>
      {cabecera}

      <section class="panel" style={{ padding: '16px 18px' }} aria-label="Módulos del curso">
        <div class="fila" style={{ justifyContent: 'space-between', marginBottom: '8px' }}>
          <h2 class="sub">El curso entero</h2>
          <div class="fila" style={{ gap: '14px' }}>
            <span class="lg"><span class="swt" style={{ background: 'var(--mod)' }} />Ahora</span>
            <span class="lg"><span class="swt" style={{ background: 'var(--accbg)', border: '1.5px solid var(--mod)' }} />Más adelante</span>
            <span class="lg"><span class="swt" style={{ background: 'var(--line2)' }} />Ya acabado</span>
            <span class="lg"><span class="swt" style={{ border: '1.5px dashed var(--warn)' }} />Sin aula</span>
          </div>
        </div>
        <div class="fr" style={{ marginTop: 0 }}>
          <span />
          <div class="ax">{meses.map((m) => <span key={m.i} class="m" style={{ left: pct(m.i) }}>{m.t}</span>)}</div>
        </div>
        {g.franjas.map((f) => {
          const mods = g.modulos.filter((m) => m.franjas.includes(f.id)).sort((a, b) => a.desde.localeCompare(b.desde));
          const lanes = carriles(mods);
          const n = Math.max(1, ...[...lanes.values()].map((x) => x + 1));
          return (
            <div key={f.id} class="fr">
              <div class="frl"><b>{hm(f.ini)}–{hm(f.fin)}</b>{f.horas} h · {g.dias.length} {g.dias.length === 1 ? 'día' : 'días'}
                <button class="btn link sm" style={{ display: 'block', padding: '2px 0' }} onClick={() => setSel({ mid: '', fid: f.id, nuevo: { id: nuevoId(), codigo: '', docentes: [], aula: '', desde: s.lunes < E.datos!.config.curso.inicio ? E.datos!.config.curso.inicio : s.lunes, hasta: E.datos!.config.curso.fin, franjas: [f.id] } })}>+ Módulo</button>
              </div>
              <div class="trk" ref={(el) => { pistas.current[f.id] = el; }} style={n > 1 ? { height: 10 + n * 46 + 'px' } : undefined}>
                {sinClase.map(([a, b]) => <div key={a} class="hol" style={{ left: pct(a), width: pct(b - a + 1) }} />)}
                {hoy >= cal.semanas[0].lunes && hoy <= E.datos!.config.curso.fin && <div class="now" style={{ left: pct(di(hoy)) }} title="Hoy" />}
                {mods.map((m) => {
                  const estado = m.hasta < hoy ? 'past' : m.desde > addDays(hoy, 13) ? 'fut' : 'cur';
                  const selec = sel && sel.mid === m.id;
                  return (
                    <div key={m.id} class={'bar ' + estado + (m.aula ? '' : ' warn') + (selec ? ' sel' : '') + (arr?.dato.mid === m.id ? ' moving' : '')}
                      style={{ left: pct(di(m.desde)), width: pct(di(m.hasta) - di(m.desde) + 1), ...(n > 1 ? { top: 5 + lanes.get(m.id)! * 46 + 'px', bottom: 'auto', height: '42px' } : {}) }}
                      title={diasTxt(m) + m.codigo + ' · ' + nombres(m) + ' · ' + fCorta(m.desde) + ' – ' + fCorta(m.hasta) + (m.aula ? ' · ' + m.aula : ' · sin aula')}
                      role="button" tabIndex={0}
                      onClick={() => setSel({ mid: m.id, fid: f.id })}
                      onKeyDown={(e) => { if (e.key === 'Enter') setSel({ mid: m.id, fid: f.id }); }}
                      onPointerDown={(e) => {
                        const r = pistas.current[f.id]!.getBoundingClientRect();
                        empezar(e, { mid: m.id, fid: f.id, grab: ((e.clientX - r.left) / r.width) * N - di(m.desde) }, (d, x) => soltar(d, x));
                      }}>
                      <span class="bc">{m.codigo}</span>{diasTxt(m)}{nombres(m)}
                    </div>
                  );
                })}
                {prev && arr?.dato.fid === f.id && (
                  <div class={'gbar' + (prev.ok ? '' : ' bad')} style={{ left: pct(di(prev.desde)), width: pct(di(prev.hasta) - di(prev.desde) + 1) }}>{prev.txt}</div>
                )}
              </div>
            </div>
          );
        })}
        <p class={'msg' + (U.msgMal ? ' mal' : '')} aria-live="polite" style={{ margin: '14px 0 0' }}>
          {U.msg || 'Arrastra un módulo para cambiar sus fechas (va por semanas). Pulsa en él para ver y cambiar sus datos.'}
        </p>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: '18px', alignItems: 'start' }}>
        <section class="panel" style={{ padding: '16px 18px' }} aria-label="Módulo elegido">{detalle}</section>
        {semanaGrupo}
      </div>
      {editando && editando === g.id && <EditarGrupo g={g} cerrar={() => setEditando('')} />}
    </>
  );
}

/** La semana del grupo: qué módulo hay cada día en cada franja. */
function SemanaGrupo({ g, w, elegir }: { g: Grupo; w: number; elegir: (m: Modulo, fid: string) => void }) {
  const E = useEstado();
  const ctx = E.ctx!;
  const s = ctx.semana(w);
  const en = (fid: string, d: number) => { const dia = s.dias[d]; return g.modulos.find((z) => z.franjas.includes(fid) && z.desde <= dia && dia <= z.hasta && diasModulo(g, z).includes(d)); };
  // En los grupos del centro solo las franjas que tienen algo esta semana
  const franjas = g.franjas.filter((f) => !g.delCentro || g.dias.some((d) => en(f.id, d)));
  return (
    <section class="panel" style={{ padding: '16px 18px' }} aria-label="Esta semana">
      <div class="fila" style={{ justifyContent: 'space-between', marginBottom: '10px' }}>
        <h2 class="sub">{rango(s.lunes, s.viernes)}</h2>
        <NavSemana w={w} />
      </div>
      <div class="wk" style={{ gridTemplateColumns: '96px repeat(' + g.dias.length + ',minmax(0,1fr))' }}>
        <span />
        {g.dias.map((d) => <span key={d} class="mut" style={{ fontWeight: 600 }}>{DIAS_C[d]} {+s.dias[d].slice(8)}</span>)}
        {franjas.map((f) => (
          <Fragment key={'l' + f.id}>
            <span class="mut">{hm(f.ini)}–{hm(f.fin)}</span>
            {g.dias.map((d) => {
              const dia = s.dias[d];
              const m = en(f.id, d);
              const lect = s.lectivos[d];
              return (
                <div key={f.id + d} class={'c' + (m && m.desde === dia ? ' new' : '') + (m ? ' clic' : '')} onClick={m ? () => elegir(m, f.id) : undefined}
                  title={m ? m.codigo + ' · ' + (m.docentes.map((id) => ctx.docente(id)?.nombre || '?').join(' y ') || 'sin docente') : undefined}>
                  {!lect ? <span class="mut">{ctx.cal.motivo(dia) || 'Sin clase'}</span>
                    : m ? <><b>{m.codigo}</b>{m.desde === dia && <span class="tag">empieza</span>}<br />
                      {g.delCentro && <span class="sm">{m.docentes.map((id) => corto(ctx.docente(id)?.nombre || '?')).join(' y ')}<br /></span>}
                      <span class={m.aula ? 'mut' : ''} style={m.aula ? undefined : { color: 'var(--warn)' }}>{m.aula || 'sin aula'}</span></>
                    : <span class="mut">—</span>}
                </div>
              );
            })}
          </Fragment>
        ))}
      </div>
      {!franjas.length && <p class="mut sm">Esta semana no tiene clases.</p>}
    </section>
  );
}

function DetalleModulo({ g, m, w, nuevo, guardar, quitar, cerrar }: { g: Grupo; m: Modulo; w: number; nuevo: boolean; guardar: (m: Modulo, msg: string) => void; quitar: (m: Modulo) => void; cerrar: () => void }) {
  const E = useEstado();
  const [x, setX] = useState<Modulo>(m);
  const dias = diasModulo(g, x);
  const [err, setErr] = useState('');
  const docs = E.datos!.docentes;
  // Primero los del mismo turno que el grupo (los de la noche, o los del centro)
  const opciones = (fuera = '') => {
    const lista = (centro: boolean) => docs.filter((d) => !!d.delCentro === centro && d.id !== fuera).map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>);
    const orden = g.delCentro ? [true, false] : [false, true];
    return orden.map((c) => { const l = lista(c); return l.length ? <optgroup key={String(c)} label={c ? 'Del centro' : 'De la noche'}>{l}</optgroup> : null; });
  };
  const set = (p: Partial<Modulo>) => setX({ ...x, ...p });
  const ok = (e: Event) => {
    e.preventDefault();
    if (!x.codigo.trim()) return setErr('Ponle el código del módulo.');
    if (!x.desde || !x.hasta || x.desde > x.hasta) return setErr('Revisa las fechas: la de inicio va antes que la de fin.');
    if (!x.franjas.length) return setErr('Elige al menos una franja.');
    if (!dias.length) return setErr('Elige al menos un día.');
    const otro = g.modulos.find((z) => sePisan(g, x, z));
    if (otro) return setErr('Se pisa con ' + otro.codigo + ' (' + fCorta(otro.desde) + ' – ' + fCorta(otro.hasta) + ').');
    setErr('');
    const y: Modulo = { ...x, codigo: x.codigo.trim().toUpperCase(), aula: x.aula.trim() };
    if (y.dias && y.dias.join() === g.dias.join()) delete y.dias;
    guardar(y, (nuevo ? 'Añadido ' : 'Guardado ') + y.codigo + '.');
  };
  return (
    <form class="det" onSubmit={ok}>
      <div class="fila" style={{ justifyContent: 'space-between' }}>
        <h2 class="sub">{nuevo ? 'Módulo nuevo' : m.codigo}</h2>
        <button type="button" class="btn sm" onClick={cerrar} aria-label="Cerrar"><Icono n="x" t={13} /></button>
      </div>
      <div class="form">
        <label class="campo">Código<input class="inp" value={x.codigo} onInput={(e) => set({ codigo: e.currentTarget.value })} placeholder="Ej. PVS" /></label>
        <label class="campo">Aula<input class="inp" value={x.aula} onInput={(e) => set({ aula: e.currentTarget.value })} placeholder="Como sale en el parte" /></label>
        <label class="campo">Docente
          <select class="inp" value={x.docentes[0] || ''} onChange={(e) => set({ docentes: [e.currentTarget.value, ...x.docentes.slice(1)].filter(Boolean) })}>
            <option value="">— Sin docente —</option>
            {opciones()}
          </select>
        </label>
        <label class="campo">Segundo docente (desdoble)
          <select class="inp" value={x.docentes[1] || ''} onChange={(e) => set({ docentes: [x.docentes[0], e.currentTarget.value].filter(Boolean) })}>
            <option value="">— Ninguno —</option>
            {opciones(x.docentes[0])}
          </select>
        </label>
        <label class="campo">Desde<input class="inp" type="date" value={x.desde} onInput={(e) => set({ desde: e.currentTarget.value })} /></label>
        <label class="campo">Hasta<input class="inp" type="date" value={x.hasta} onInput={(e) => set({ hasta: e.currentTarget.value })} /></label>
      </div>
      <div class="fila">
        <span class="mut sm">Días:</span>
        {DIAS.map((d, i) => (
          <label key={i} class="ck"><input type="checkbox" checked={dias.includes(i)} onChange={(e) => set({ dias: (e.currentTarget.checked ? [...dias, i] : dias.filter((z) => z !== i)).sort() })} />{DIAS_C[i]}</label>
        ))}
      </div>
      {!x.aula.trim() && <Libres g={g} x={x} w={w} poner={(a) => set({ aula: a })} />}
      <div class="fila">
        <span class="mut sm">Franjas:</span>
        {g.franjas.map((f) => (
          <label key={f.id} class="ck"><input type="checkbox" checked={x.franjas.includes(f.id)} onChange={(e) => set({ franjas: e.currentTarget.checked ? [...x.franjas, f.id] : x.franjas.filter((z) => z !== f.id) })} />{hm(f.ini)}–{hm(f.fin)}</label>
        ))}
      </div>
      {err && <div class="msg mal" role="alert">{err}</div>}
      <div class="fila" style={{ justifyContent: 'space-between' }}>
        {!nuevo ? <button type="button" class="btn sm peligro" onClick={() => quitar(m)}><Icono n="papelera" t={14} /> Quitar módulo</button> : <span />}
        <button class="btn pri" type="submit">{nuevo ? 'Añadir' : 'Guardar'}</button>
      </div>
    </form>
  );
}

/** Aulas libres a la hora del módulo (en todos sus días de esa semana), para elegir una. */
function Libres({ g, x, w, poner }: { g: Grupo; x: Modulo; w: number; poner: (a: string) => void }) {
  const E = useEstado();
  const fs = x.franjas.map((id) => g.franjas.find((f) => f.id === id)).filter(Boolean) as Franja[];
  if (!fs.length) return null;
  const dias = diasModulo(g, x);
  const libres = fs.flatMap((f) => dias.map((d) => aulasLibres(E.ctx!, w, d, f.ini, f.fin, x.id)));
  const todas = libres.length ? libres.reduce((a, b) => a.filter((z) => b.includes(z))) : [];
  if (!todas.length) return null;
  return (
    <div class="fila sm"><span class="mut">Libres a esa hora:</span>
      {todas.slice(0, 12).map((a) => <button key={a} type="button" class="btn sm" onClick={() => poner(a)}>{a}</button>)}
    </div>
  );
}

function EditarGrupo({ g, cerrar }: { g: Grupo; cerrar: () => void }) {
  const [x, setX] = useState<Grupo>(g);
  const [borrar, setBorrar] = useState(false);
  const setF = (i: number, p: Partial<Franja>) => setX({ ...x, franjas: x.franjas.map((f, k) => (k === i ? { ...f, ...p } : f)) });
  const guardar = (e: Event) => {
    e.preventDefault();
    const n = x.nombre.trim() || 'Grupo';
    cambiar({ grupos: [{ ...x, nombre: n, nombreParte: x.nombreParte.trim().toUpperCase(), dias: [...x.dias].sort() }] }, 'Datos de ' + n);
    decir('Guardados los datos de ' + n + '.');
    cerrar();
  };
  return (
    <Ventana titulo="Datos del grupo" cerrar={cerrar}>
      <form class="det" onSubmit={guardar}>
        <div class="form">
          <label class="campo">Nombre<input class="inp" value={x.nombre} onInput={(e) => setX({ ...x, nombre: e.currentTarget.value })} autoFocus /></label>
          <label class="campo">Cómo aparece en el parte<input class="inp" value={x.nombreParte} placeholder={x.nombre.toUpperCase()} onInput={(e) => setX({ ...x, nombreParte: e.currentTarget.value })} /></label>
        </div>
        <div class="fila"><span class="mut sm">Días de clase:</span>
          {DIAS.map((d, i) => <label key={i} class="ck"><input type="checkbox" checked={x.dias.includes(i)} onChange={(e) => setX({ ...x, dias: e.currentTarget.checked ? [...x.dias, i] : x.dias.filter((z) => z !== i) })} />{d}</label>)}
        </div>
        <div class="sm mut">Franjas (cada una tiene sus módulos)</div>
        {x.franjas.map((f, i) => (
          <div key={f.id} class="fila">
            <input class="inp sm" style={{ width: '90px' }} type="time" value={f.ini} onInput={(e) => setF(i, { ini: e.currentTarget.value })} aria-label="Empieza" />
            <span>–</span>
            <input class="inp sm" style={{ width: '90px' }} type="time" value={f.fin} onInput={(e) => setF(i, { fin: e.currentTarget.value })} aria-label="Acaba" />
            <input class="inp sm" style={{ width: '64px' }} type="number" min="0" max="12" value={f.horas} onInput={(e) => setF(i, { horas: +e.currentTarget.value || 0 })} aria-label="Horas" /><span class="mut sm">h</span>
            {x.franjas.length > 1 && !g.modulos.some((m) => m.franjas.includes(f.id)) && <button type="button" class="btn sm" onClick={() => setX({ ...x, franjas: x.franjas.filter((_, k) => k !== i) })} aria-label="Quitar franja"><Icono n="x" t={12} /></button>}
          </div>
        ))}
        <button type="button" class="btn link sm" style={{ alignSelf: 'flex-start' }} onClick={() => setX({ ...x, franjas: [...x.franjas, { id: 'f' + nuevoId(), ini: '18:10', fin: '20:00', horas: 2 }] })}>+ Franja</button>
        <div class="fila" style={{ justifyContent: 'space-between', marginTop: '6px' }}>
          {borrar
            ? <span class="fila"><span class="sm">¿Borrar el grupo y sus módulos?</span><button type="button" class="btn sm peligro" onClick={() => { cambiar({ borrarGrupos: [g.id] }, 'Grupo borrado'); decir(g.nombre + ' borrado. Puedes deshacerlo.'); setUI({ grupo: '' }); cerrar(); }}>Sí, borrar</button><button type="button" class="btn sm" onClick={() => setBorrar(false)}>No</button></span>
            : <button type="button" class="btn sm peligro" onClick={() => setBorrar(true)}><Icono n="papelera" t={14} /> Borrar grupo</button>}
          <span class="fila"><button type="button" class="btn" onClick={cerrar}>Cancelar</button><button class="btn pri" type="submit">Guardar</button></span>
        </div>
      </form>
    </Ventana>
  );
}
