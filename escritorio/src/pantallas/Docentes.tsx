// Horario de un docente: se arrastran las horas, se añaden desde la paleta y se quitan en la papelera.
import { useRef, useState } from 'preact/hooks';
import { NavSemana } from '../app.tsx';
import { Anillo, Icono, Ventana, alcanceTxt, dentro, fmtH, preguntar, useArrastre } from '../componentes/comun.tsx';
import { anadir, hueco, modulosDe, primerChoque, reemplazar, semanaDocente, type Alcance, type Bloque } from '../lib/calculo.ts';
import { fCorta, rango } from '../lib/curso.ts';
import { cambiar, deshacer, estado, useEstado } from '../lib/datos.ts';
import { DIAS, DIAS_C, aMin, encajar, hm, turnoDe, type Turno } from '../lib/horario.ts';
import { nuevoId, type Docente, type Hora } from '../lib/modelo.ts';
import { claveTxt } from '../lib/parte.ts';
import { decir, setUI, useUI } from '../ui.ts';

const PX = 1; // píxeles por minuto
let editarAlAbrir = '';

export function nuevoDocente() {
  const id = nuevoId();
  cambiar({ docentes: [{ id, nombre: 'Docente nuevo', nombreParte: 'DOCENTE NUEVO', minimo: 18, horas: [] }] }, 'Docente nuevo');
  editarAlAbrir = id;
  setUI({ pantalla: 'docentes', docente: id, msg: '' });
}

interface Dato { horaId?: string; tipo: string; n: number; off: number; dia?: number; ini?: string; turno: Turno | null; titulo: string }
interface Obj { papelera?: boolean; dia: number; ini: string; fin: string; ok: boolean; motivo: string }

export function Docentes({ w }: { w: number }) {
  const E = useEstado();
  const U = useUI();
  const ctx = E.ctx!;
  const d = ctx.docente(U.docente) || E.datos!.docentes.find((x) => !x.delCentro) || E.datos!.docentes[0];
  const [editando, setEditando] = useState(editarAlAbrir);
  const [pend, setPend] = useState<Obj | null>(null);
  const { arr, empezar } = useArrastre<Dato>();
  const cols = useRef<(HTMLDivElement | null)[]>([]);
  const papelera = useRef<HTMLDivElement>(null);
  if (editarAlAbrir && editando !== editarAlAbrir) setEditando(editarAlAbrir);
  editarAlAbrir = '';

  if (!d) return (
    <div class="panel vacio">
      <p>Todavía no hay docentes.</p>
      <button class="btn pri" onClick={nuevoDocente}>Añadir el primero</button>
    </div>
  );

  const s = ctx.semana(w);
  const sd = semanaDocente(ctx, d, w);
  const rs = Math.floor(Math.min(14 * 60, ...sd.bloques.map((b) => aMin(b.ini))) / 60) * 60;
  const re = Math.ceil(Math.max(23 * 60, ...sd.bloques.map((b) => aMin(b.fin))) / 60) * 60;
  const alto = (re - rs) * PX;
  const nombre1 = d.nombre.split(' ')[0];
  const tipos = E.datos!.config.tipos.filter((t) => !t.sistema);
  const ordenTipo = (id: string) => E.datos!.config.tipos.findIndex((t) => t.id === id);

  const objetivo = (x: number, y: number, dato: Dato): Obj | null => {
    if (dato.horaId && dentro(papelera.current, x, y)) return { papelera: true, dia: 0, ini: '', fin: '', ok: true, motivo: '' };
    for (let dia = 0; dia < 5; dia++) {
      const col = cols.current[dia];
      if (!dentro(col, x, y)) continue;
      const r = col!.getBoundingClientRect();
      const t = rs + (y - r.top) / PX - dato.off;
      const pos = encajar(ctx.periodos, dia, t + 1, dato.n, dato.turno);
      if (!pos) {
        const a = Math.max(rs, Math.round(t)), f = a + dato.n * 55;
        return { dia, ini: hmMin(a), fin: hmMin(f), ok: false, motivo: dia === 4 && t >= 20 * 60 - 30 ? 'El viernes no hay noche' : 'A esa hora no hay clase' };
      }
      const motivo = hueco(ctx, d, w, dia, pos.ini, pos.fin, dato.horaId ? [dato.horaId] : []) || '';
      return { dia, ...pos, ok: !motivo, motivo };
    }
    return null;
  };

  const aplicar = (horas: Docente['horas'], msg: string, a: Alcance) => {
    cambiar({ docentes: [{ ...d, horas }] }, msg);
    let txt = msg + alcanceTxt(a);
    const ctx2 = estado().ctx!;
    const ch = a === 'adelante' ? primerChoque(ctx2, ctx2.docente(d.id)!, w) : null;
    if (ch) txt += ' Ojo: en la semana ' + (ch.w + 1) + ' (' + fCorta(ctx2.semana(ch.w).lunes) + ') ' + ch.texto + '.';
    decir(txt, !!ch);
  };

  const soltar = (dato: Dato, x: number, y: number) => {
    const o = objetivo(x, y, dato);
    if (!o) return;
    if (o.papelera) return quitar(dato.horaId!, dato.titulo, dato.dia!, dato.ini!);
    if (!o.ok) return decir(o.motivo + ': no se ha cambiado nada.', true);
    if (dato.horaId) {
      if (o.dia === dato.dia && o.ini === dato.ini) return;
      const msg = dato.titulo + ' de ' + nombre1 + ': del ' + DIAS[dato.dia!].toLowerCase() + ' ' + hm(dato.ini!) + ' al ' + DIAS[o.dia].toLowerCase() + ' ' + hm(o.ini) + '.';
      setPend(o);
      preguntar({
        que: 'Mueves ' + msg.replace('.', '') + '.',
        aplicar: (a) => { setPend(null); aplicar(reemplazar(d.horas, dato.horaId!, [{ dia: o.dia, ini: o.ini, fin: o.fin }], s, a), msg, a); },
        cancelar: () => setPend(null),
      });
    } else {
      const msg = dato.titulo + ' nueva para ' + nombre1 + ': ' + DIAS[o.dia].toLowerCase() + ' ' + hm(o.ini) + '–' + hm(o.fin) + '.';
      setPend(o);
      preguntar({
        que: 'Añades ' + msg.replace(' nueva', '').replace('.', '') + '.',
        aplicar: (a) => { setPend(null); aplicar(anadir(d.horas, { tipo: dato.tipo, dia: o.dia, ini: o.ini, fin: o.fin }, s, a), msg, a); },
        cancelar: () => setPend(null),
      });
    }
  };

  const quitar = (horaId: string, titulo: string, dia: number, ini: string) => {
    const msg = titulo + ' del ' + DIAS[dia].toLowerCase() + ' ' + hm(ini) + ' quitada a ' + nombre1 + '.';
    preguntar({ que: 'Quitas ' + titulo + ' del ' + DIAS[dia].toLowerCase() + ' a las ' + hm(ini) + '.', aplicar: (a) => aplicar(reemplazar(d.horas, horaId, [], s, a), msg, a) });
  };

  const obj = arr ? objetivo(arr.x, arr.y, arr.dato) : null;
  const fantasma = obj && !obj.papelera ? obj : pend;
  const arrastrandoId = arr?.dato.horaId;

  const empezarBloque = (e: PointerEvent, b: Bloque) => {
    if (b.fijo) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    empezar(e, { horaId: b.horaId, tipo: b.tipo, n: b.horas, off: (e.clientY - r.top) / PX, dia: b.dia, ini: b.ini, turno: turnoDe(ctx.periodos, b.dia, b.ini), titulo: b.titulo }, soltar);
  };

  return (
    <>
      <div class="hdr">
        <div>
          <span class="mut sm">{s.sinClase ? 'Semana sin clase' : 'Semana ' + (w + 1)} · {rango(s.lunes, s.viernes)}</span>
          <h1 class="ttl">{d.nombre}</h1>
          <div class="fila mut sm" style={{ marginTop: '6px' }}>
            <span>
              {d.delCentro ? 'Del centro: sale de los partes, para consultar' : 'De la noche'}
              {d.nombreParte && claveTxt(d.nombreParte) !== claveTxt(d.nombre) && <> · en el parte: <b style={{ color: 'var(--tx)' }}>{d.nombreParte}</b></>}
              {d.sustituye && <> · sustituye a <b style={{ color: 'var(--tx)' }}>{d.sustituye}</b></>}
            </span>
            <button class="btn link sm" onClick={() => setEditando(d.id)}><Icono n="lapiz" t={13} /> Editar</button>
          </div>
        </div>
        {d.minimo > 0 ? (
          <div class="fila" style={{ gap: '14px' }}>
            <Anillo valor={sd.total} min={d.minimo} t={64} texto />
            <div class="sm">
              <div style={{ color: 'var(--hi)', fontWeight: 600 }}>{fmtH(sd.total)} de {d.minimo} h</div>
              <div class={sd.total < d.minimo ? '' : 'mut'} style={sd.total < d.minimo ? { color: 'var(--warn)' } : undefined}>
                {sd.total < d.minimo ? 'Le faltan ' + fmtH(d.minimo - sd.total) + ' h' : sd.total > d.minimo ? 'Tiene ' + fmtH(sd.total - d.minimo) + ' h de más' : 'Justo su mínimo'}
              </div>
            </div>
          </div>
        ) : (
          <div class="sm" style={{ textAlign: 'right' }}>
            <div style={{ color: 'var(--hi)', fontWeight: 600 }}>{fmtH(sd.total)} h esta semana</div>
            <div class="mut">Sin mínimo</div>
          </div>
        )}
      </div>

      <div class="hdr" style={{ alignItems: 'center' }}>
        <div class="fila" style={{ gap: '14px' }}>
          {Object.entries(sd.porTipo).sort((a, b) => ordenTipo(a[0]) - ordenTipo(b[0])).map(([t, h]) => (
            <span key={t} class="tp"><span class="dot" style={{ background: ctx.tipo(t).color }} />{ctx.tipo(t).nombre} <span class="q">{fmtH(h)}</span></span>
          ))}
        </div>
        <div class="bar-h">
          <NavSemana w={w} />
          <button class="btn" disabled={!E.nDeshacer} onClick={() => { const m = deshacer(); decir(m ? 'Deshecho: ' + m : ''); }}><Icono n="deshacer" t={15} /> Deshacer</button>
        </div>
      </div>

      <div class="hdr herr">
        <div class="paleta">
          <span class="mut sm">Arrastra para añadir:</span>
          {tipos.map((t) => (
            <span key={t.id} class="chip" role="button" tabIndex={0} title={'Arrastra al horario para añadir ' + t.nombre}
              onPointerDown={(e) => empezar(e, { tipo: t.id, n: 1, off: 27, turno: null, titulo: t.nombre }, soltar)}>
              <span class="dot" style={{ background: t.color }} />{t.nombre}
            </span>
          ))}
        </div>
        <div ref={papelera} class={'trash' + (obj?.papelera ? ' ok' : '')} title="Arrastra aquí una hora para quitarla"><Icono n="papelera" t={16} /> Quitar</div>
      </div>

      <div class="panel" style={{ padding: '14px 16px 16px' }}>
        <div class="calw" style={{ marginBottom: '8px' }}>
          <span />
          {s.dias.map((f, i) => (
            <div key={f} class="dh"><span class="d">{DIAS_C[i].toUpperCase()}</span><span class="n">{+f.slice(8)}</span>{!s.lectivos[i] && <span class="fm" title={ctx.cal.motivo(f) || 'Sin clase'}>{ctx.cal.motivo(f) || 'Sin clase'}</span>}</div>
          ))}
        </div>
        <div class="calw">
          <div class="hrs" style={{ height: alto + 'px' }}>
            {Array.from({ length: (re - rs) / 60 + 1 }, (_, k) => (
              <span key={k} class="hr" style={{ top: k * 60 * PX + 'px' }}>{rs / 60 + k}:00</span>
            ))}
          </div>
          {s.dias.map((fecha, dia) => {
            const motivo = s.lectivos[dia] ? '' : ctx.cal.motivo(fecha);
            return (
              <div key={fecha} class="col" ref={(el) => { cols.current[dia] = el; }} style={{ height: alto + 'px' }}
                aria-label={DIAS[dia] + (motivo ? ', ' + motivo : '')}>
                {motivo && <div class="fest" />}
                {dia === 4 && re > 20 * 60 && <div class="nada" style={{ top: (20 * 60 - rs) * PX + 'px', bottom: 0 }}>Sin noche</div>}
                {conCarriles(sd.bloques.filter((b) => b.dia === dia)).map(({ b, l, n }) => (
                  <div key={b.key} class={'blk' + (b.tipo === 'rd' ? ' t-rd' : '') + (b.fijo ? ' lock' : '') + (b.solo ? ' once' : '') + (b.festivo ? ' festivo' : '') + (arrastrandoId && arrastrandoId === b.horaId ? ' moving' : '')}
                    style={{ top: (aMin(b.ini) - rs) * PX + 'px', height: Math.max(22, (aMin(b.fin) - aMin(b.ini)) * PX - 2) + 'px', background: ctx.tipo(b.tipo).color, ...(n > 1 ? { left: `calc(${(l / n) * 100}% + 3px)`, right: 'auto', width: `calc(${100 / n}% - 6px)` } : {}) }}
                    title={b.titulo + ' · ' + hm(b.ini) + '–' + hm(b.fin) + (b.detalle ? ' · ' + b.detalle : '') + (b.fijo ? (b.tipo === 'mod' ? ' · se cambia en Grupos' : '') : ' · arrastra para mover')}
                    onPointerDown={(e) => empezarBloque(e, b)}>
                    <span class="bn">{b.titulo}{b.empieza && <span class="bd" style={{ marginLeft: '5px' }}>empieza</span>}{b.termina && <span class="bd" style={{ marginLeft: '5px' }}>acaba</span>}</span>
                    <span class="tm">{hm(b.ini)}–{hm(b.fin)}{b.solo ? ' · solo esta semana' : ''}</span>
                    {b.detalle && <span class="tm">{b.detalle}</span>}
                    {b.fijo
                      ? <span class="lk"><Icono n="candado" t={12} /></span>
                      : <button class="x" aria-label={'Quitar ' + b.titulo + ' del ' + DIAS[dia].toLowerCase() + ' ' + hm(b.ini)} onClick={() => quitar(b.horaId!, b.titulo, b.dia, b.ini)}><Icono n="x" t={12} /></button>}
                  </div>
                ))}
                {fantasma && fantasma.dia === dia && (
                  <div class={'ghost' + (fantasma.ok ? '' : ' bad')} style={{ top: (aMin(fantasma.ini) - rs) * PX + 'px', height: Math.max(24, (aMin(fantasma.fin) - aMin(fantasma.ini)) * PX - 2) + 'px' }}>
                    {fantasma.ok ? hm(fantasma.ini) + '–' + hm(fantasma.fin) : fantasma.motivo}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {sd.extras.length > 0 && (
          <p class="sm" style={{ margin: '14px 0 0' }}>
            <span class="mut">Sin hora fija: </span>
            {sd.extras.map((x) => ctx.tipo(x.tipo).nombre + (x.descripcion ? ' (' + x.descripcion + ')' : '') + ' ' + fmtH(x.horas) + ' h').join(' · ')}
          </p>
        )}
      </div>
      <p class={'msg' + (U.msgMal ? ' mal' : '')} aria-live="polite" style={{ margin: 0 }}>
        {U.msg || 'Arrastra una hora para moverla: se ajusta sola a las sesiones del centro. Al soltar te pregunto si es solo esta semana o en adelante. Los módulos se cambian en Grupos.'}
      </p>
      {editando && editando === d.id && <EditarDocente d={d} cerrar={() => setEditando('')} />}
    </>
  );
}

/** Bloques que se pisan, uno al lado del otro. */
function conCarriles(bs: Bloque[]): { b: Bloque; l: number; n: number }[] {
  const pisan = (a: Bloque, b: Bloque) => aMin(a.ini) < aMin(b.fin) && aMin(b.ini) < aMin(a.fin);
  const l = new Map<string, number>();
  bs.forEach((b, i) => {
    const usados = new Set(bs.slice(0, i).filter((a) => pisan(a, b)).map((a) => l.get(a.key)));
    let k = 0;
    while (usados.has(k)) k++;
    l.set(b.key, k);
  });
  return bs.map((b) => ({ b, l: l.get(b.key)!, n: 1 + Math.max(l.get(b.key)!, ...bs.filter((a) => a !== b && pisan(a, b)).map((a) => l.get(a.key)!)) }));
}

const hmMin = (m: number) => Math.floor(m / 60) + ':' + String(Math.round(m % 60)).padStart(2, '0');

const unicos = (xs: string[]) => { const v = new Set<string>(); return xs.filter((x) => x && !v.has(claveTxt(x)) && !!v.add(claveTxt(x))); };
const mismaHora = (a: Hora, b: Hora) => a.tipo === b.tipo && a.dia === b.dia && a.ini === b.ini && a.fin === b.fin && (a.desde || '') === (b.desde || '') && (a.hasta || '') === (b.hasta || '');

function EditarDocente({ d, cerrar }: { d: Docente; cerrar: () => void }) {
  const E = useEstado();
  const [nombre, setNombre] = useState(d.nombre);
  const [sust, setSust] = useState(d.sustituye || '');
  const [otros, setOtros] = useState((d.otrosNombres || []).join(', '));
  const [minimo, setMinimo] = useState(String(d.minimo));
  const [centro, setCentro] = useState(!!d.delCentro);
  const [borrar, setBorrar] = useState(false);
  const [mismo, setMismo] = useState('');
  const mods = modulosDe(E.ctx!, d.id);
  const resto = E.datos!.docentes.filter((x) => x.id !== d.id);
  const otro = resto.find((x) => x.id === mismo);

  const guardar = (e: Event) => {
    e.preventDefault();
    const n = nombre.trim().replace(/\s+/g, ' ') || 'Sin nombre';
    // El nombre es el del parte: si cambia, lo de antes queda como otra forma de escribirlo
    const parte = n !== d.nombre || !d.nombreParte ? n.toLocaleUpperCase('es') : d.nombreParte;
    const antes = d.nombreParte && claveTxt(d.nombreParte) !== claveTxt(parte) ? [d.nombreParte] : [];
    const otrosN = unicos([...otros.split(',').map((x) => x.trim().toUpperCase()), ...antes]).filter((x) => claveTxt(x) !== claveTxt(parte));
    cambiar({ docentes: [{ ...d, nombre: n, nombreParte: parte, sustituye: sust.trim().replace(/^\(|\)$/g, '').trim().toUpperCase() || undefined, otrosNombres: otrosN, minimo: Math.max(0, +minimo || 0), delCentro: centro || undefined }] }, 'Datos de ' + n);
    decir('Guardados los datos de ' + n + '.');
    cerrar();
  };

  // Dos fichas de la misma persona: se queda la otra, con los módulos, las horas y los nombres de esta
  const juntar = (o: Docente) => {
    const grupos = E.datos!.grupos.filter((g) => g.modulos.some((m) => m.docentes.includes(d.id)))
      .map((g) => ({ ...g, modulos: g.modulos.map((m) => (m.docentes.includes(d.id) ? { ...m, docentes: [...new Set(m.docentes.map((x) => (x === d.id ? o.id : x)))] } : m)) }));
    const junto: Docente = {
      ...o,
      horas: [...o.horas, ...d.horas.filter((h) => !o.horas.some((z) => mismaHora(h, z)))],
      extras: [...(o.extras || []), ...(d.extras || [])],
      otrosNombres: unicos([...(o.otrosNombres || []), d.nombreParte, ...(d.otrosNombres || [])]).filter((x) => claveTxt(x) !== claveTxt(o.nombreParte)),
      sustituye: o.sustituye || d.sustituye,
      minimo: Math.max(o.minimo, d.minimo),
      delCentro: (o.delCentro && d.delCentro) || undefined,
    };
    if (!junto.extras!.length) delete junto.extras;
    cambiar({ docentes: [junto], grupos, borrarDocentes: [d.id] }, d.nombre + ' junto con ' + o.nombre);
    decir(d.nombre + ' y ' + o.nombre + ' eran la misma persona: ahora es una sola ficha. Puedes deshacerlo.');
    setUI({ docente: o.id });
    cerrar();
  };

  const opcion = (x: Docente) => <option key={x.id} value={x.id}>{x.nombre}</option>;
  return (
    <Ventana titulo="Datos del docente" cerrar={cerrar}>
      <form class="det" onSubmit={guardar}>
        <label class="campo">Nombre (como sale en el parte)<input class="inp" value={nombre} onInput={(e) => setNombre(e.currentTarget.value)} autoFocus /><span class="mut sm">En el parte se escribe en mayúsculas: {nombre.trim().toLocaleUpperCase('es') || '—'}</span></label>
        <label class="campo">Sustituye a (si cubre una baja)<input class="inp" value={sust} placeholder="Nadie" onInput={(e) => setSust(e.currentTarget.value)} /><span class="mut sm">Sale debajo de su nombre, entre paréntesis, como en el parte.</span></label>
        <label class="campo">Otras formas de escribirlo (separadas por comas)<input class="inp" value={otros} placeholder="Ninguna" onInput={(e) => setOtros(e.currentTarget.value)} /><span class="mut sm">Para reconocerle en el parte si a veces lo escriben de otra forma.</span></label>
        <div class="fila" style={{ gap: '18px', alignItems: 'flex-end' }}>
          <label class="campo" style={{ maxWidth: '200px' }}>Mínimo de horas a la semana<input class="inp" type="number" min="0" max="40" step="0.5" value={minimo} onInput={(e) => setMinimo(e.currentTarget.value)} /></label>
          <label class="ck" style={{ marginBottom: '9px' }}><input type="checkbox" checked={centro} onChange={(e) => setCentro(e.currentTarget.checked)} />Del centro (solo para consultar)</label>
        </div>
        {centro && <span class="mut sm" style={{ marginTop: '-6px' }}>No cuenta en los totales de la semana y el parte que se genera no le cambia de sitio.</span>}
        <div class="sm">
          <div class="mut" style={{ marginBottom: '4px' }}>Sus módulos (se cambian en Grupos)</div>
          {mods.length ? mods.map(({ m, g }) => <div key={m.id}><b>{m.codigo}</b> · {g.nombre} · del {fCorta(m.desde)} al {fCorta(m.hasta)}</div>) : <span class="mut">Ninguno</span>}
        </div>
        {resto.length > 0 && (
          <div class="campo">
            <span>Es la misma persona que…</span>
            <div class="fila">
              <select class="inp" style={{ flex: 1, minWidth: 0 }} value={mismo} onChange={(e) => setMismo(e.currentTarget.value)}>
                <option value="">Nadie: es otra persona</option>
                <optgroup label="De la noche">{resto.filter((x) => !x.delCentro).map(opcion)}</optgroup>
                {resto.some((x) => x.delCentro) && <optgroup label="Del centro">{resto.filter((x) => x.delCentro).map(opcion)}</optgroup>}
              </select>
              <button type="button" class="btn" disabled={!otro} onClick={() => otro && juntar(otro)}>Juntar</button>
            </div>
            {otro && <span class="mut sm">Se queda «{otro.nombre}» con los módulos, las horas y los nombres de esta ficha, y esta desaparece.</span>}
          </div>
        )}
        <div class="fila" style={{ justifyContent: 'space-between', marginTop: '6px' }}>
          {borrar
            ? <span class="fila"><span class="sm">¿Seguro?</span><button type="button" class="btn sm peligro" onClick={() => { cambiar({ borrarDocentes: [d.id] }, 'Docente borrado'); decir(d.nombre + ' borrado. Puedes deshacerlo.'); setUI({ docente: '' }); cerrar(); }}>Sí, borrar</button><button type="button" class="btn sm" onClick={() => setBorrar(false)}>No</button></span>
            : <button type="button" class="btn sm peligro" onClick={() => setBorrar(true)}><Icono n="papelera" t={14} /> Borrar docente</button>}
          <span class="fila"><button type="button" class="btn" onClick={cerrar}>Cancelar</button><button class="btn pri" type="submit">Guardar</button></span>
        </div>
      </form>
    </Ventana>
  );
}
