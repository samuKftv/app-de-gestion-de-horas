// Parte de guardias: subes los partes de una semana y
// 1) te enseño lo que dicen que la app no sabe (docentes, grupos, aulas, guardias) para que lo apruebes;
// 2) te devuelvo uno por día para la semana elegida, con la fecha nueva, las clases de la noche de tus
//    grupos y tus docentes en guardia y permanencia.
import { Fragment } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { NavSemana } from '../app.tsx';
import { Icono } from '../componentes/comun.tsx';
import { fLarga, rango } from '../lib/curso.ts';
import { cambiar, useEstado } from '../lib/datos.ts';
import { enEscritorio, guardarArchivos } from '../lib/escritorio.ts';
import { DIAS, DIAS_C } from '../lib/horario.ts';
import { abrirParte, guardarParte, prepararParte, type ParteAbierto, type Plan, type TablaVista, type TurnoParte } from '../lib/parte.ts';
import { aplicarPropuestas, leerParte, revisar, SECCIONES, type Lectura, type Propuesta, type Revision } from '../lib/sincronizar.ts';
import { decir, setUI, useUI } from '../ui.ts';

interface Subido { nombre: string; bytes: Uint8Array }
interface Dia { nombre: string; P: ParteAbierto; plan: Plan; tablas: TablaVista[]; nombreNuevo: string }

// Los partes subidos se quedan mientras la app está abierta, aunque cambies de pantalla
let SUBIDOS: Subido[] = [];
let ERRORES: string[] = [];
let LECTURAS: Lectura[] = [];
let PASO: 1 | 2 | null = null;
let ORIGEN: number | null = null; // semana de la que son los partes subidos
let ELECCION = new Map<string, boolean>();
const DECISIONES = new Map<string, boolean>();

const TURNOS: [TurnoParte, string][] = [['noche', 'Noche'], ['tarde', 'Tarde'], ['manana', 'Mañana']];
const esGuion = (l: string) => /^[-–—\s]+$/.test(l);

export function Parte({ w }: { w: number }) {
  const E = useEstado();
  const U = useUI();
  const ctx = E.ctx!;
  const s = ctx.semana(w);
  const [subidos, setSubidos] = useState<Subido[]>(SUBIDOS);
  const [errores, setErrores] = useState<string[]>(ERRORES);
  const [dias, setDias] = useState<Dia[] | null>(null);
  const [version, setVersion] = useState(0); // cambia al decidir quitar o dejar a alguien
  const [sel, setSel] = useState(0);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [encima, setEncima] = useState(false);
  const [lecturas, setLecturas] = useState<Lectura[]>(LECTURAS);
  const [paso, setPasoE] = useState<1 | 2 | null>(PASO);
  const [origen, setOrigen] = useState<number | null>(ORIGEN);
  const setPaso = (p: 1 | 2) => { PASO = p; setPasoE(p); };
  // Lo que dicen los partes comparado con la app (se rehace al aprobar)
  const rev = useMemo(() => (lecturas.length ? revisar(lecturas, E.datos!) : null), [lecturas, E.datos]);

  // Se rehace al cambiar los partes, la semana, los datos o una decisión
  useEffect(() => {
    if (!subidos.length) { setDias(null); return; }
    let vale = true;
    setCargando(true);
    Promise.all(subidos.map(async (f) => ({ nombre: f.nombre, ...(await prepararParte(f.nombre, f.bytes, ctx, w, DECISIONES)) })))
      .then((r) => { if (vale) setDias(r.sort((a, b) => (a.P.dia ?? 9) - (b.P.dia ?? 9))); })
      .catch((e) => { if (vale) decir('No he podido preparar los partes: ' + (e as Error).message, true); })
      .finally(() => { if (vale) setCargando(false); });
    return () => { vale = false; };
  }, [subidos, ctx, w, version]);

  async function subir(files: File[]) {
    const docs = files.filter((f) => /\.(docx|odt)$/i.test(f.name));
    if (!docs.length) { decir('Elige archivos .docx u .odt.', true); return; }
    setCargando(true);
    const nuevos: Subido[] = [], mal: string[] = [], fechas: string[] = [];
    const porDia = new Map<number, string>();
    for (const f of docs) {
      const bytes = new Uint8Array(await f.arrayBuffer());
      try {
        const P = await abrirParte(f.name, bytes);
        if (P.dia == null) { mal.push(f.name + ': no encuentro de qué día es («DÍA: LUNES…»).'); continue; }
        if (porDia.has(P.dia)) mal.push('Hay dos partes del ' + DIAS[P.dia].toLowerCase() + ': uso ' + f.name + ' y no ' + porDia.get(P.dia) + '.');
        porDia.set(P.dia, f.name);
        if (P.fecha) fechas.push(P.fecha);
        nuevos.push({ nombre: f.name, bytes });
      } catch (e) { mal.push(f.name + ': ' + (e as Error).message); }
    }
    const quedan = nuevos.filter((n) => [...porDia.values()].includes(n.nombre));
    SUBIDOS = quedan;
    ERRORES = mal;
    DECISIONES.clear();
    ELECCION = new Map();
    PASO = null;
    LECTURAS = await Promise.all(quedan.map(async (f) => leerParte(await abrirParte(f.nombre, f.bytes))));
    setLecturas(LECTURAS);
    setPasoE(null);
    setErrores(mal);
    setSubidos(quedan);
    setSel(0);
    if (!quedan.length) { setCargando(false); return; }
    // Si los partes son de la semana elegida, lo normal es preparar la siguiente
    const ws = new Set(fechas.map((f) => ctx.cal.semanaDe(f)));
    const de = ws.size === 1 ? [...ws][0] : null;
    ORIGEN = de != null && de >= 0 ? de : null;
    setOrigen(ORIGEN);
    decir('');
    if (de === w && w < ctx.cal.semanas.length - 1) setUI({ w: w + 1 });
  }

  function elegir() {
    const i = document.createElement('input');
    i.type = 'file';
    i.multiple = true;
    i.accept = '.docx,.odt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text';
    i.onchange = () => subir(Array.from(i.files || []));
    i.click();
  }

  async function descargar(lista: Dia[]) {
    setGuardando(true);
    try {
      const archivos = [];
      for (const d of lista) archivos.push({ nombre: d.nombreNuevo, bytes: await guardarParte(d.P) });
      const donde = await guardarArchivos(archivos);
      if (donde) decir((archivos.length === 1 ? 'Guardado ' + archivos[0].nombre : 'Guardados los ' + archivos.length + ' partes') + (enEscritorio() ? ' en ' + donde + '.' : '.'));
    } catch (e) {
      decir('No he podido guardarlos: ' + (e as Error).message, true);
    } finally { setGuardando(false); }
  }

  const soltar = {
    onDragOver: (e: DragEvent) => { e.preventDefault(); setEncima(true); },
    onDragLeave: () => setEncima(false),
    onDrop: (e: DragEvent) => { e.preventDefault(); setEncima(false); subir(Array.from(e.dataTransfer?.files || [])); },
  };

  const cab = (
    <div class="hdr">
      <div>
        <span class="mut sm">{s.sinClase ? 'Semana sin clase' : 'Semana ' + (w + 1)} · {rango(s.lunes, s.viernes)}</span>
        <h1 class="ttl">Parte de guardias</h1>
      </div>
      <NavSemana w={w} />
    </div>
  );
  const msg = U.msg && <p class={'msg' + (U.msgMal ? ' mal' : '')} aria-live="polite" style={{ margin: 0 }}>{U.msg}</p>;

  if (!subidos.length) {
    return (
      <>
        {cab}
        {msg}
        {errores.map((e) => <div key={e} class="aviso mal">{e}</div>)}
        <section class={'panel soltar' + (encima ? ' encima' : '')} aria-label="Subir los partes" {...soltar}>
          <Icono n="parte" t={34} />
          <h2 class="sub">Sube los partes de una semana</h2>
          <p class="mut" style={{ maxWidth: '560px', margin: 0 }}>
            Arrastra aquí los partes de lunes a viernes (.docx u .odt) o elígelos. Primero te enseño lo que dicen que la app no sabe (docentes, grupos, aulas y guardias) para que lo apruebes. Luego te devuelvo uno por día para la semana del <b style={{ color: 'var(--tx)' }}>{rango(s.lunes, s.viernes)}</b>, con la fecha nueva, las clases de la noche de tus grupos y tus docentes en guardia y permanencia. La mañana y la tarde quedan igual.
          </p>
          <button class="btn pri" onClick={elegir} disabled={cargando}>{cargando ? 'Leyendo…' : 'Elegir partes'}</button>
        </section>
      </>
    );
  }

  const dia = dias?.[Math.min(sel, dias.length - 1)];
  const de = origen != null && origen !== w && origen < ctx.cal.semanas.length ? ctx.semana(origen) : null;
  const pendientes = rev?.propuestas.length || 0;
  const pasoVer = paso ?? (pendientes ? 1 : 2);
  const total = dias?.reduce((n, d) => n + d.plan.cambios.filter((c) => c.tipo !== 'fecha').length, 0) ?? 0;

  return (
    <>
      {cab}
      <div class="bar-h" {...soltar}>
        <span class="sm" style={{ marginRight: 'auto' }}>
          {subidos.length} {subidos.length === 1 ? 'parte' : 'partes'}{de && <> del {rango(de.lunes, de.viernes)}</>} → semana del <b style={{ color: 'var(--hi)' }}>{rango(s.lunes, s.viernes)}</b>
          {dias && <span class="mut"> · {total === 0 ? 'solo cambia la fecha' : total + (total === 1 ? ' celda cambia' : ' celdas cambian')}</span>}
        </span>
        <button class="btn" onClick={elegir} disabled={cargando}>Subir otros partes</button>
        <button class="btn pri" onClick={() => dias && descargar(dias)} disabled={!dias || cargando || guardando}>
          {guardando ? 'Guardando…' : enEscritorio() ? 'Guardar los ' + (dias?.length || '') + ' partes…' : 'Descargar los ' + (dias?.length || '')}
        </button>
      </div>
      {msg}
      {errores.map((e) => <div key={e} class="aviso mal">{e}</div>)}
      <div class="pasos" role="tablist" aria-label="Pasos">
        <button role="tab" aria-selected={pasoVer === 1} class={'paso' + (pasoVer === 1 ? ' on' : '') + (!pendientes ? ' hecho' : '')} onClick={() => setPaso(1)}>
          <span class="nm">{pendientes ? '1' : <Icono n="ok" t={13} />}</span>Revisar lo que dicen los partes
          {pendientes > 0 && <span class="cnt si" style={{ marginLeft: 0 }}>{pendientes}</span>}
        </button>
        <button role="tab" aria-selected={pasoVer === 2} class={'paso' + (pasoVer === 2 ? ' on' : '')} onClick={() => setPaso(2)}>
          <span class="nm">2</span>Partes del {rango(s.lunes, s.viernes)}
        </button>
      </div>
      {pasoVer === 1 ? (rev && <Revisar rev={rev} seguir={() => setPaso(2)} />) : !dias ? <div class="vacio">Preparando los partes…</div> : (
        <>
          <div class="seg" role="tablist" aria-label="Día">
            {dias.map((d, i) => {
              const n = d.plan.cambios.filter((c) => c.tipo !== 'fecha').length;
              return (
                <button key={d.nombre} role="tab" aria-selected={i === sel} class={i === sel ? 'on' : ''} onClick={() => setSel(i)}>
                  {d.P.dia != null ? DIAS_C[d.P.dia] : d.nombre} {d.plan.fecha ? +d.plan.fecha.slice(8) : ''}
                  <span class={'cnt' + (n ? ' si' : '')}>{n}</span>
                </button>
              );
            })}
          </div>
          {dia && <DiaParte d={dia} descargar={() => descargar([dia])} guardando={guardando} decidir={(k, q) => { DECISIONES.set(k, q); setVersion((v) => v + 1); }} />}
        </>
      )}
    </>
  );
}

function DiaParte({ d, descargar, guardando, decidir }: { d: Dia; descargar: () => void; guardando: boolean; decidir: (clave: string, quitar: boolean) => void }) {
  const cambios = d.plan.cambios.filter((c) => c.tipo !== 'fecha');
  const [abiertos, setAbiertos] = useState<Set<TurnoParte>>(new Set(['noche']));
  const noche = d.plan.sobran.filter((x) => x.turno === 'noche');
  const resto = d.plan.sobran.filter((x) => x.turno !== 'noche');
  const titulo = (d.P.dia != null ? DIAS[d.P.dia] + ' ' : '') + (d.plan.fecha ? fLarga(d.plan.fecha) : d.nombre);
  return (
    <section class="panel sec" aria-label={'Parte: ' + titulo}>
      <div class="hd">
        <div>
          <h2 class="sub">{titulo}</h2>
          <span class="mut sm">De {d.nombre.replace(/^[0-9a-f]{8}-(?=\d)/i, '')} → <b style={{ color: 'var(--tx)' }}>{d.nombreNuevo}</b></span>
        </div>
        <button class="btn sm" onClick={descargar} disabled={guardando}>{enEscritorio() ? 'Guardar este día…' : 'Descargar este día'}</button>
      </div>
      {d.plan.avisos.map((a) => <div key={a} class="aviso" style={{ marginBottom: '10px' }}><span>{a}</span></div>)}
      {TURNOS.map(([t, nombre]) => {
        const ts = d.tablas.filter((x) => x.turno === t);
        if (!ts.length) return null;
        const n = cambios.filter((c) => c.turno === t).length;
        const abierto = abiertos.has(t);
        return (
          <div key={t} class="turno">
            <button class="tt" aria-expanded={abierto} onClick={() => setAbiertos((a) => { const b = new Set(a); if (b.has(t)) b.delete(t); else b.add(t); return b; })}>
              <Icono n={abierto ? 'abajo' : 'der'} t={14} /> {nombre}
              <span class="mut sm">{n ? n + (n === 1 ? ' cambio' : ' cambios') : 'sin cambios'}{t !== 'noche' ? ' · solo guardia y permanencia' : ''}</span>
            </button>
            {abierto && <Rejilla tablas={ts} soloFilas={t !== 'noche'} />}
          </div>
        );
      })}
      {noche.length > 0 && (
        <div style={{ marginTop: '16px' }}>
          <h3 class="sub3">En el parte, pero no en la app</h3>
          <p class="mut sm" style={{ margin: '0 0 6px' }}>Tus docentes que estaban en la noche a una hora que la app no les da. Los quito; si la app está mal, déjalos.</p>
          {noche.map((x) => <Sobra key={x.clave} x={x} decidir={decidir} />)}
        </div>
      )}
      {resto.length > 0 && (
        <details class="lista" style={{ marginTop: '14px' }}>
          <summary>Mañana y tarde: {resto.length} {resto.length === 1 ? 'vez' : 'veces'} sale un docente tuyo a una hora que la app no le da · {resto.filter((x) => !x.quitado).length} se dejan</summary>
          <p class="mut sm" style={{ margin: '6px 0' }}>La mañana y la tarde se dejan como estaban salvo que digas lo contrario.</p>
          {resto.map((x) => <Sobra key={x.clave} x={x} decidir={decidir} />)}
        </details>
      )}
      {cambios.length > 0 && (
        <details class="lista" style={{ marginTop: '14px' }}>
          <summary>Lista de cambios ({cambios.length})</summary>
          {cambios.map((c, i) => (
            <div key={i} class="it">
              <span class="mut" style={{ minWidth: '170px' }}>{TURNOS.find((t) => t[0] === c.turno)?.[1]} · {c.fila} · {c.hora}{c.tipo === 'aula' ? ' (aula)' : ''}</span>
              <span><s class="mut">{c.antes.filter((l) => !esGuion(l)).join(' · ') || '—'}</s> → {c.lineas.filter((l) => l && !esGuion(l)).join(' · ') || '—'}</span>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}

function Sobra({ x, decidir }: { x: Plan['sobran'][number]; decidir: (clave: string, quitar: boolean) => void }) {
  return (
    <div class="sobra">
      <span><b>{x.docente}</b> <span class="mut">· {x.seccion === 'GUARDIA' ? 'Guardia' : 'Permanencia'} · {TURNOS.find((t) => t[0] === x.turno)?.[1] || ''} {x.hora}</span></span>
      <span class="seg mini" role="group" aria-label={'Qué hago con ' + x.docente + ' a las ' + x.hora}>
        <button class={x.quitado ? 'on' : ''} aria-pressed={x.quitado} onClick={() => decidir(x.clave, true)}>Quitar</button>
        <button class={!x.quitado ? 'on' : ''} aria-pressed={!x.quitado} onClick={() => decidir(x.clave, false)}>Dejar</button>
      </span>
    </div>
  );
}

/** Las tablas de un turno juntas, como una sola rejilla (filas por nombre, columnas por hora). */
function Rejilla({ tablas, soloFilas }: { tablas: TablaVista[]; soloFilas: boolean }) {
  const cols = tablas.flatMap((t, ti) => t.horas.map((h, ci) => ({ h, ti, ci })));
  const etiquetas: string[] = [];
  for (const t of tablas) for (const f of t.filas) if (!etiquetas.includes(f.etiqueta) && (!soloFilas || f.tipo === 'GUARDIA' || f.tipo === 'PERMANENCIA')) etiquetas.push(f.etiqueta);
  if (!cols.length || !etiquetas.length) return <p class="mut sm">Nada que mostrar.</p>;
  return (
    <div class="ptw">
      <div class="pt" style={{ gridTemplateColumns: '128px repeat(' + cols.length + ',minmax(118px,1fr))' }}>
        <span />
        {cols.map((c) => <span key={c.ti + '-' + c.ci} class="h">{c.h}</span>)}
        {etiquetas.map((e) => {
          const fila = tablas.flatMap((t) => t.filas).find((f) => f.etiqueta === e)!;
          return (
            <Fragment key={e}>
              <span class={'l' + (fila.tuya || fila.tipo !== 'otra' ? ' tuya' : '')}>{e}</span>
              {cols.map((c) => {
                const f = tablas[c.ti].filas.find((x) => x.etiqueta === e);
                const celda = f?.celdas[c.ci];
                if (!celda) return <span key={c.ti + '-' + c.ci} class="c vacia" />;
                const vacia = celda.texto.every(esGuion);
                const antes = [celda.antes && 'Antes: ' + (celda.antes.filter((l) => !esGuion(l)).join(' / ') || 'nada'), celda.aulaAntes && 'Aula antes: ' + (celda.aulaAntes.filter((l) => !esGuion(l)).join(' / ') || 'ninguna')].filter(Boolean).join('\n');
                return (
                  <div key={c.ti + '-' + c.ci} class={'c' + (celda.cambio ? ' nuevo' : '') + (f!.tipo === 'otra' ? ' otra' : '')} title={antes || undefined}>
                    {celda.aula.some((l) => !esGuion(l)) && <span class="au">{celda.aula.filter((l) => !esGuion(l)).join(' / ')}</span>}
                    {vacia ? <span class="mut">—</span> : celda.texto.map((l, i) => <span key={i} class={'ln' + (l.startsWith('(') ? ' sus' : '') + (i === 0 && f!.tipo !== 'GUARDIA' && f!.tipo !== 'PERMANENCIA' ? ' cd' : '')}>{l}</span>)}
                  </div>
                );
              })}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

/** Paso 1: lo que dicen los partes y la app no sabe. Se marca, se aprueba y se puede deshacer. */
function Revisar({ rev, seguir }: { rev: Revision; seguir: () => void }) {
  const E = useEstado();
  const [el, setEl] = useState<Map<string, boolean>>(ELECCION);
  const porId = new Map(rev.propuestas.map((p) => [p.id, p]));
  const marcada = (p?: Propuesta) => !!p && (el.get(p.id) ?? p.marcada);
  // Marcar algo marca lo que necesita (el docente nuevo de un módulo); desmarcarlo desmarca lo que depende de ello
  const poner = (ids: string[], v: boolean) => {
    const m = new Map(el);
    const pila = [...ids];
    while (pila.length) {
      const id = pila.pop()!;
      if (!ids.includes(id) && (m.get(id) ?? porId.get(id)?.marcada) === v) continue;
      m.set(id, v);
      if (v) pila.push(...(porId.get(id)?.necesita || []).filter((n) => !(m.get(n) ?? porId.get(n)?.marcada)));
      else pila.push(...rev.propuestas.filter((q) => q.necesita.includes(id) && (m.get(q.id) ?? q.marcada)).map((q) => q.id));
    }
    ELECCION = m;
    setEl(m);
  };
  const elegidas = new Set(rev.propuestas.filter((p) => marcada(p) && p.necesita.every((n) => marcada(porId.get(n)))).map((p) => p.id));
  const aprobar = () => {
    const c = aplicarPropuestas(E.datos!, rev.propuestas, elegidas);
    const n = elegidas.size;
    cambiar(c, n + (n === 1 ? ' cambio' : ' cambios') + ' de los partes');
    ELECCION = new Map();
    setEl(ELECCION);
    decir('Aprobados ' + n + (n === 1 ? ' cambio' : ' cambios') + '. Si algo no te convence, «Deshacer» (en Semana, Docentes o Grupos) lo quita de golpe.');
    seguir();
  };
  if (!rev.propuestas.length) return (
    <section class="panel sec" aria-label="Revisar">
      <h2 class="sub">La app ya sabe todo lo que dicen estos partes</h2>
      {rev.avisos.map((a) => <p key={a} class="mut sm" style={{ margin: '6px 0 0' }}>{a}</p>)}
      <button class="btn pri" style={{ marginTop: '12px' }} onClick={seguir}>Ver los partes</button>
    </section>
  );
  const lista = (ps: Propuesta[]) => (
    <div class="rv">
      {ps.map((p) => (
        <label key={p.id} class={'pr' + (!p.marcada ? ' contra' : '')}>
          <input type="checkbox" checked={marcada(p)} onChange={(e) => poner([p.id], e.currentTarget.checked)} />
          <span class="tx">{p.titulo}
            {p.detalle.slice(0, 6).map((d, i) => <span key={i} class="dt">{d}</span>)}
            {p.detalle.length > 6 && <span class="dt">…</span>}
          </span>
        </label>
      ))}
    </div>
  );
  const todas = (ps: Propuesta[], etiqueta: string) => {
    const n = ps.filter((p) => elegidas.has(p.id)).length;
    return (
      <label class="ck sm"><input type="checkbox" checked={n === ps.length} ref={(x) => { if (x) x.indeterminate = n > 0 && n < ps.length; }}
        onChange={(e) => poner(ps.map((p) => p.id), e.currentTarget.checked)} aria-label={etiqueta} />{n} de {ps.length}</label>
    );
  };
  const boton = <button class="btn pri" onClick={aprobar} disabled={!elegidas.size}>Aprobar {elegidas.size} {elegidas.size === 1 ? 'cambio' : 'cambios'}</button>;
  return (
    <section class="panel sec" aria-label="Revisar lo que dicen los partes">
      <div class="hd">
        <div>
          <h2 class="sub">Lo que dicen los partes y la app no tiene</h2>
          <span class="mut sm">Marca lo que quieras guardar y apruébalo. Lo que contradice algo que pusiste tú sale sin marcar.</span>
        </div>
        <span class="fila"><button class="btn" onClick={seguir}>Ahora no</button>{boton}</span>
      </div>
      {rev.avisos.map((a) => <div key={a} class="aviso" style={{ marginBottom: '8px' }}><span>{a}</span></div>)}
      {SECCIONES.map(([k, titulo, desc]) => {
        const ps = rev.propuestas.filter((p) => p.seccion === k);
        if (!ps.length) return null;
        if (k === 'centro') {
          const dn = ps.filter((p) => p.id.startsWith('nd|')).length, gn = ps.filter((p) => p.id.startsWith('ga|') || p.id.startsWith('gc|')).length;
          const resto = ps.length - dn - gn;
          return (
            <div key={k}>
              <div class="rvh"><h3 class="sub3">{titulo}</h3><span class="mut sm">{desc}</span>{todas(ps, 'Todo lo del centro')}</div>
              <details class="lista">
                <summary>{[dn ? dn + (dn === 1 ? ' docente' : ' docentes') : '', gn ? gn + (gn === 1 ? ' grupo' : ' grupos') : '', resto ? resto + ' cambios más' : ''].filter(Boolean).join(', ')} · ver uno a uno</summary>
                {lista(ps)}
              </details>
            </div>
          );
        }
        return (
          <div key={k}>
            <div class="rvh"><h3 class="sub3">{titulo}</h3><span class="mut sm">{desc}</span>{todas(ps, 'Todo: ' + titulo)}</div>
            {lista(ps)}
          </div>
        );
      })}
      <div class="fila" style={{ justifyContent: 'flex-end', marginTop: '14px' }}><button class="btn" onClick={seguir}>Ahora no</button>{boton}</div>
    </section>
  );
}
