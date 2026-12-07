// Ajustes: apariencia, qué hacer al mover una hora, tipos de hora, curso, copias y la app.
import { useEffect, useState } from 'preact/hooks';
import { Icono } from '../componentes/comun.tsx';
import { fLarga } from '../lib/curso.ts';
import { cambiar, estado, reemplazarTodo, salir, useEstado } from '../lib/datos.ts';
import { buscarActualizacion, copiaDelDia, deTexto, elegirCopia, enEscritorio, exportar, ultimaCopia, versionApp } from '../lib/escritorio.ts';
import { DIAS, hm, periodosCentro } from '../lib/horario.ts';
import { COLORES_EXTRA, nuevoId, type AlMover, type Config, type SeccionParte, type Tema, type TipoHora } from '../lib/modelo.ts';
import { decir, useUI } from '../ui.ts';

const SECCIONES: [SeccionParte, string][] = [['LECTIVAS', 'LECTIVAS'], ['GUARDIA', 'GUARDIA'], ['PERMANENCIA', 'PERMANENCIA'], ['', 'No sale']];

export function Ajustes() {
  const E = useEstado();
  const U = useUI();
  const c = E.datos!.config;
  const [version, setVersion] = useState('');
  const [copia, setCopia] = useState(ultimaCopia());
  const [restaurar, setRestaurar] = useState<{ txt: string; n: string } | null>(null);
  useEffect(() => { versionApp().then(setVersion, () => {}); }, []);
  const poner = (p: Partial<Config>, msg: string) => { cambiar({ config: { ...estado().datos!.config, ...p } }, msg); decir(msg); };
  const setTipo = (id: string, p: Partial<TipoHora>, msg: string) => poner({ tipos: c.tipos.map((t) => (t.id === id ? { ...t, ...p } : t)) }, msg);
  const enUso = (id: string) => E.datos!.docentes.some((d) => d.horas.some((h) => h.tipo === id) || (d.extras || []).some((x) => x.tipo === id));
  const dias = [0, 1, 2, 3, 4].map((d) => {
    const ps = c.periodos.filter((p) => p.dia === d && !p.recreo && !p.fija);
    const t = (tu: string) => ps.filter((p) => p.turno === tu);
    const r = (tu: string) => { const x = t(tu); return x.length ? hm(x[0].ini) + '–' + hm(x[x.length - 1].fin) : ''; };
    return { d, man: r('manana'), tar: r('tarde'), noc: r('noche'), fija: c.periodos.find((p) => p.dia === d && p.fija) };
  });

  const seg = <T extends string>(val: T, ops: [T, string][], set: (v: T) => void, label: string) => (
    <div class="seg" role="group" aria-label={label}>
      {ops.map(([k, n]) => <button key={k} class={k === val ? 'on' : ''} aria-pressed={k === val} onClick={() => set(k)}>{n}</button>)}
    </div>
  );

  return (
    <div class="wrapA">
      <div>
        <span class="mut sm">Se guardan en la nube y valen igual en todos tus ordenadores</span>
        <h1 class="ttl">Ajustes</h1>
      </div>
      {U.msg && <p class={'msg' + (U.msgMal ? ' mal' : '')} aria-live="polite" style={{ margin: 0 }}>{U.msg}</p>}

      <section class="panel sec" aria-label="Apariencia y forma de trabajar">
        <div class="cols2">
          <div>
            <h2 class="sub" style={{ marginBottom: '4px' }}>Apariencia</h2>
            <p class="mut sm" style={{ margin: '0 0 12px' }}>«Según el ordenador» se pone clara u oscura como lo tengas en Windows o Mac.</p>
            {seg<Tema>(c.tema, [['auto', 'Según el ordenador'], ['claro', 'Claro'], ['oscuro', 'Oscuro']], (v) => poner({ tema: v }, 'Tema cambiado.'), 'Tema')}
          </div>
          <div>
            <h2 class="sub" style={{ marginBottom: '4px' }}>Al mover o quitar una hora</h2>
            <p class="mut sm" style={{ margin: '0 0 12px' }}>Hasta cuándo vale el cambio.</p>
            {seg<AlMover>(c.alMover, [['preguntar', 'Preguntar cada vez'], ['semana', 'Solo esa semana'], ['adelante', 'En adelante']], (v) => poner({ alMover: v }, v === 'preguntar' ? 'Al soltar una hora te preguntaré hasta cuándo vale.' : 'Los cambios valdrán ' + (v === 'semana' ? 'solo para esa semana.' : 'desde esa semana en adelante.')), 'Al mover una hora')}
          </div>
        </div>
      </section>

      <section class="panel sec" aria-label="Tipos de hora">
        <div class="hd">
          <div><h2 class="sub">Tipos de hora</h2><span class="mut sm">Pulsa la etiqueta del parte para cambiarla. Los nombres de los tipos nuevos se pueden escribir.</span></div>
          <button class="btn sm" onClick={() => { const n = c.tipos.filter((t) => !TIPO_BASE.has(t.id)).length; poner({ tipos: [...c.tipos, { id: 'x' + nuevoId(), nombre: 'Tipo nuevo', color: COLORES_EXTRA[n % COLORES_EXTRA.length], cuenta: true, parte: '' }] }, 'Tipo nuevo añadido al final de la lista.'); }}>+ Añadir tipo</button>
        </div>
        <div class="tr th"><span>Tipo</span><span>Cuenta para su mínimo</span><span>En el parte va en</span></div>
        {c.tipos.map((t) => {
          const sig = SECCIONES[(SECCIONES.findIndex(([k]) => k === t.parte) + 1) % SECCIONES.length][0];
          const nombreSec = SECCIONES.find(([k]) => k === t.parte)![1];
          return (
            <div key={t.id} class="tr">
              <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span class="dot" style={{ width: '11px', height: '11px', background: t.color }} />
                {TIPO_BASE.has(t.id)
                  ? <span style={{ color: 'var(--hi)', fontWeight: 500 }}>{t.nombre}</span>
                  : <input class="inp sm" style={{ maxWidth: '170px' }} value={t.nombre} aria-label="Nombre del tipo" onChange={(e) => setTipo(t.id, { nombre: e.currentTarget.value.trim() || 'Tipo' }, 'Nombre cambiado.')} />}
                {t.id === 'mod' && <span class="mut sm">sale de los grupos</span>}
                {t.id === 'rd' && <span class="mut sm">miércoles 14:00–15:00, fija</span>}
                {!TIPO_BASE.has(t.id) && !enUso(t.id) && <button class="btn sm" aria-label={'Quitar ' + t.nombre} onClick={() => poner({ tipos: c.tipos.filter((z) => z.id !== t.id) }, t.nombre + ' quitado.')}><Icono n="x" t={12} /></button>}
              </span>
              <span><button class={'sw' + (t.cuenta ? ' on' : '')} role="switch" aria-checked={t.cuenta} aria-label={t.nombre + ' cuenta para su mínimo'} onClick={() => setTipo(t.id, { cuenta: !t.cuenta }, t.nombre + (t.cuenta ? ' ya no cuenta' : ' cuenta') + ' para el mínimo de horas.')} /></span>
              <span><button class={'pp' + (t.parte ? '' : ' none')} aria-label={t.nombre + ': en el parte va en ' + nombreSec + '. Pulsa para cambiar'} onClick={() => setTipo(t.id, { parte: sig }, t.nombre + ' en el parte: ' + SECCIONES.find(([k]) => k === sig)![1] + '.')}>{nombreSec}</button></span>
            </div>
          );
        })}
        <div class="tr">
          <span style={{ color: 'var(--hi)', fontWeight: 500 }}>Guardias por sesión</span>
          <span class="mut sm">Por debajo, la sesión sale en rojo</span>
          <span><input class="inp sm" style={{ width: '70px' }} type="number" min="0" max="6" value={c.guardiasPorSesion} onChange={(e) => poner({ guardiasPorSesion: Math.max(0, +e.currentTarget.value || 0) }, 'Guardias por sesión: ' + e.currentTarget.value + '.')} aria-label="Guardias por sesión" /></span>
        </div>
      </section>

      <div class="cols2">
        <section class="panel sec" aria-label="Horario del centro">
          <div class="hd"><h2 class="sub">Horario del centro</h2>
            <button class="btn sm" onClick={() => poner({ periodos: periodosCentro() }, 'Horario del centro restablecido.')}>Restablecer</button></div>
          {dias.map((x, i) => (
            <div key={x.d} class="hd2" style={i === 0 ? { borderTop: 0 } : undefined}><b>{DIAS[x.d]}</b>
              <span>{[x.man && 'Mañana ' + x.man, x.fija && 'RD ' + hm(x.fija.ini) + '–' + hm(x.fija.fin), x.tar && 'Tarde ' + x.tar, x.noc ? 'Noche ' + x.noc : x.d === 4 ? 'sin noche' : ''].filter(Boolean).join(' · ')}</span></div>
          ))}
        </section>
        <Curso />
      </div>

      <div class="cols2">
        <section class="panel sec" aria-label="Datos y copias de seguridad">
          <h2 class="sub" style={{ marginBottom: '6px' }}>Datos y copias</h2>
          <p style={{ margin: 0 }}>{E.demo ? 'Modo demostración: los datos solo se guardan en este ordenador.' : 'Todo se guarda en la nube y en este ordenador. Si te quedas sin internet, sigue funcionando y se pone al día al volver.'}</p>
          {enEscritorio() && <p class="mut sm" style={{ margin: '8px 0 0' }}>{copia ? 'Última copia: ' + copia : 'Todavía no hay copias'} · Una al día, se guardan las últimas 30.</p>}
          <div class="fila" style={{ marginTop: '12px' }}>
            {enEscritorio() && <button class="btn sm" onClick={async () => { const t = await copiaDelDia(E.datos!, true); setCopia(ultimaCopia()); decir('Copia de seguridad hecha a las ' + t + '.'); }}>Hacer copia ahora</button>}
            <button class="btn sm" onClick={async () => { if (await exportar(E.datos!)) decir('Copia guardada.'); }}>Guardar una copia…</button>
            <button class="btn sm" onClick={async () => {
              const txt = await elegirCopia();
              if (!txt) return;
              try { const d = deTexto(txt); setRestaurar({ txt, n: d.docentes.length + ' docentes y ' + d.grupos.length + ' grupos' }); } catch (e) { decir((e as Error).message, true); }
            }}>Restaurar una copia…</button>
          </div>
          {restaurar && (
            <div class="aviso mal" style={{ marginTop: '12px' }}>
              <span>Se cambiará todo por la copia ({restaurar.n}). Se puede deshacer.</span>
              <button class="btn sm peligro" onClick={() => { reemplazarTodo(deTexto(restaurar.txt)); setRestaurar(null); decir('Copia restaurada.'); }}>Restaurar</button>
              <button class="btn sm" onClick={() => setRestaurar(null)}>Cancelar</button>
            </div>
          )}
        </section>
        <section class="panel sec" aria-label="Aplicación">
          <h2 class="sub" style={{ marginBottom: '6px' }}>Aplicación</h2>
          <p style={{ margin: 0 }}>Versión {version} · Windows y Mac</p>
          {!E.demo && E.usuario?.email && <p class="mut sm" style={{ margin: '6px 0 0' }}>Cuenta: {E.usuario.email}</p>}
          <p class="mut sm" style={{ margin: '8px 0 12px' }}>Al abrirla mira si hay una versión nueva y te avisa arriba.</p>
          <div class="fila">
            {enEscritorio() && <button class="btn sm" onClick={async () => { try { const a = await buscarActualizacion(); decir(a ? 'Hay una versión nueva (' + a.version + '): sale el aviso arriba al volver a abrir la app.' : 'Estás en la última versión.'); } catch { decir('No he podido mirar si hay versión nueva (¿sin internet?).', true); } }}>Buscar actualizaciones</button>}
            <button class="btn sm" onClick={() => salir()}>{E.demo ? 'Borrar la demostración' : 'Cerrar sesión'}</button>
          </div>
        </section>
      </div>
    </div>
  );
}

const TIPO_BASE = new Set(['mod', 'gua', 'oc', 'ol', 'atf', 'tm', 'tu', 'rd']);

function Curso() {
  const E = useEstado();
  const c = E.datos!.config;
  const cu = c.curso;
  const [abierto, setAbierto] = useState(false);
  const poner = (curso: typeof cu, msg: string) => { cambiar({ config: { ...estado().datos!.config, curso } }, msg); decir(msg); };
  const semanas = E.ctx!.cal.semanas.length;
  return (
    <section class="panel sec" aria-label="Curso">
      <div class="hd"><h2 class="sub">Curso {cu.inicio.slice(0, 4)}-{cu.fin.slice(2, 4)}</h2><button class="btn sm" onClick={() => setAbierto(!abierto)}>{abierto ? 'Cerrar' : 'Cambiar fechas'}</button></div>
      <p style={{ margin: '0 0 4px' }}>Del {fLarga(cu.inicio)} al {fLarga(cu.fin)} · {semanas} semanas</p>
      <p class="mut sm" style={{ margin: 0 }}>{cu.noLectivos.length} periodos sin clase (festivos y vacaciones). No salen en el parte.</p>
      {abierto && (
        <div class="det" style={{ marginTop: '14px' }}>
          <div class="fila">
            <label class="campo">Empieza<input class="inp sm" type="date" value={cu.inicio} onChange={(e) => e.currentTarget.value && poner({ ...cu, inicio: e.currentTarget.value }, 'Inicio de curso cambiado.')} /></label>
            <label class="campo">Acaba<input class="inp sm" type="date" value={cu.fin} onChange={(e) => e.currentTarget.value && poner({ ...cu, fin: e.currentTarget.value }, 'Fin de curso cambiado.')} /></label>
          </div>
          {cu.noLectivos.map((r) => (
            <div key={r.id} class="fila">
              <input class="inp sm" style={{ flex: '1 1 140px', width: 'auto' }} value={r.motivo} aria-label="Motivo" onChange={(e) => poner({ ...cu, noLectivos: cu.noLectivos.map((z) => (z.id === r.id ? { ...z, motivo: e.currentTarget.value } : z)) }, 'Guardado.')} />
              <input class="inp sm" style={{ width: '140px' }} type="date" value={r.desde} aria-label="Desde" onChange={(e) => poner({ ...cu, noLectivos: cu.noLectivos.map((z) => (z.id === r.id ? { ...z, desde: e.currentTarget.value, hasta: z.hasta < e.currentTarget.value ? e.currentTarget.value : z.hasta } : z)) }, 'Guardado.')} />
              <input class="inp sm" style={{ width: '140px' }} type="date" value={r.hasta} aria-label="Hasta" onChange={(e) => poner({ ...cu, noLectivos: cu.noLectivos.map((z) => (z.id === r.id ? { ...z, hasta: e.currentTarget.value } : z)) }, 'Guardado.')} />
              <button class="btn sm" aria-label={'Quitar ' + r.motivo} onClick={() => poner({ ...cu, noLectivos: cu.noLectivos.filter((z) => z.id !== r.id) }, r.motivo + ' quitado.')}><Icono n="x" t={12} /></button>
            </div>
          ))}
          <button class="btn link sm" style={{ alignSelf: 'flex-start' }} onClick={() => poner({ ...cu, noLectivos: [...cu.noLectivos, { id: nuevoId(), desde: cu.inicio, hasta: cu.inicio, motivo: 'Festivo' }] }, 'Día sin clase añadido: cambia la fecha.')}>+ Día sin clase</button>
        </div>
      )}
    </section>
  );
}
