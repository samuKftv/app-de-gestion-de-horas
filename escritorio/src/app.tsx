// Estructura de la app: tema, entrada, barra lateral y pantallas.
import type { ComponentChildren } from 'preact';
import { useEffect, useErrorBoundary, useState } from 'preact/hooks';
import { Anillo, DialogoPregunta, Icono, fmtH } from './componentes/comun.tsx';
import { semanaDocente } from './lib/calculo.ts';
import { cambiar, useEstado, type Estado } from './lib/datos.ts';
import { buscarActualizacion, copiaDelDia, type Actualizacion } from './lib/escritorio.ts';
import { NOMBRE_TURNO, turnoGrupo, type Docente, type Grupo, type Tema } from './lib/modelo.ts';
import { claveTxt } from './lib/parte.ts';
import type { Contexto } from './lib/calculo.ts';
import { Aulas } from './pantallas/Aulas.tsx';
import { Ajustes } from './pantallas/Ajustes.tsx';
import { Docentes, nuevoDocente } from './pantallas/Docentes.tsx';
import { Entrar, Importar } from './pantallas/Entrar.tsx';
import { Grupos, nuevoGrupo } from './pantallas/Grupos.tsx';
import { Parte } from './pantallas/Parte.tsx';
import { Semana } from './pantallas/Semana.tsx';
import { ir, setUI, useUI, type Pantalla } from './ui.ts';

const CLASE_TEMA: Record<Tema, string> = { auto: 'auto', claro: 'light', oscuro: 'dark' };
const temaLocal = (): Tema => { try { return (localStorage.getItem('cuadrante-tema') as Tema) || 'auto'; } catch { return 'auto'; } };

export function App() {
  const E = useEstado();
  const tema = E.datos?.config.tema || temaLocal();
  useEffect(() => { try { localStorage.setItem('cuadrante-tema', tema); } catch { /* nada */ } }, [tema]);
  const cls = 'app ' + CLASE_TEMA[tema];
  if (E.fase === 'cargando') return <div class={cls}><div class="carga" style={{ flex: 1 }}>Cargando…</div></div>;
  if (E.fase === 'entrar') return <div class={cls}><div style={{ flex: 1 }}><Entrar /></div></div>;
  if (E.fase === 'importar') return <div class={cls}><div style={{ flex: 1 }}><Importar /></div></div>;
  if (E.fase === 'error' || !E.ctx) return <div class={cls}><div class="carga" style={{ flex: 1 }}>{E.error || 'Algo ha fallado.'}</div></div>;
  return <Principal E={E} cls={cls} />;
}

const NAV: [Pantalla, string][] = [['semana', 'Semana'], ['docentes', 'Docentes'], ['grupos', 'Grupos'], ['aulas', 'Aulas'], ['parte', 'Parte de guardias'], ['ajustes', 'Ajustes']];

function Principal({ E, cls }: { E: Estado; cls: string }) {
  const U = useUI();
  const ctx = E.ctx!;
  const w = U.w ?? ctx.cal.actual();
  const [act, setAct] = useState<Actualizacion | null>(null);
  const [instalando, setInstalando] = useState(false);
  useEffect(() => {
    if (U.w == null) setUI({ w: ctx.cal.actual() });
    buscarActualizacion().then(setAct, () => {});
  }, []);
  // Copia de seguridad diaria en este ordenador
  useEffect(() => { if (!E.demo && E.datos) copiaDelDia(E.datos).catch(() => {}); }, [!!E.datos]);
  const tema = E.datos!.config.tema;
  const oscuroAhora = tema === 'oscuro' || (tema === 'auto' && !matchMedia('(prefers-color-scheme: light)').matches);
  const cambiarTema = () => cambiar({ config: { ...E.datos!.config, tema: oscuroAhora ? 'claro' : 'oscuro' } }, 'Tema', false);

  let contexto = null;
  if (U.pantalla === 'docentes') contexto = <ListaDocentes docentes={E.datos!.docentes} ctx={ctx} w={w} cur={U.docente || E.datos!.docentes.find((d) => !d.delCentro)?.id || E.datos!.docentes[0]?.id} />;
  else if (U.pantalla === 'grupos') contexto = <ListaGrupos grupos={E.datos!.grupos} ctx={ctx} w={w} cur={U.grupo || E.datos!.grupos.find((g) => !g.delCentro)?.id || E.datos!.grupos[0]?.id} />;

  return (
    <div class={cls}>
      <nav class="side" aria-label="Secciones">
        <div class="brand"><span class="logo" aria-hidden="true"><i /><i /><i /><i /></span>Cuadrante</div>
        {NAV.map(([k, t]) => (
          <button key={k} class={'nv' + (U.pantalla === k ? ' on' : '')} aria-current={U.pantalla === k ? 'page' : undefined} onClick={() => ir(k)}>
            <Icono n={k} /> {t}
          </button>
        ))}
        {contexto && <Protegida key={U.pantalla} lugar="la lista" corto>{contexto}</Protegida>}
        <div class="foot">
          <div>
            <Sincronia E={E} />
            <span class="mut sm">Curso {E.datos!.config.curso.inicio.slice(0, 4)}-{E.datos!.config.curso.fin.slice(2, 4)}</span>
          </div>
          <button class="ico" onClick={cambiarTema} title={oscuroAhora ? 'Pasar a modo claro' : 'Pasar a modo oscuro'} aria-label={oscuroAhora ? 'Pasar a modo claro' : 'Pasar a modo oscuro'}><Icono n={oscuroAhora ? 'sol' : 'luna'} t={16} /></button>
        </div>
      </nav>
      <main class="main">
        {act && (
          <div class="aviso">
            <span>Hay una versión nueva de la app ({act.version}).</span>
            <button class="btn pri sm" disabled={instalando} onClick={() => { setInstalando(true); act.instalar().catch(() => setInstalando(false)); }}>{instalando ? 'Instalando…' : 'Instalar y reiniciar'}</button>
          </div>
        )}
        {E.error && <div class="aviso mal">{E.error}</div>}
        <Protegida key={U.pantalla + '|' + (U.docente || '') + '|' + (U.grupo || '')} lugar="esta pantalla">
          {U.pantalla === 'semana' && <Semana w={w} />}
          {U.pantalla === 'docentes' && <Docentes w={w} />}
          {U.pantalla === 'grupos' && <Grupos w={w} />}
          {U.pantalla === 'aulas' && <Aulas w={w} />}
          {U.pantalla === 'parte' && <Parte w={w} />}
          {U.pantalla === 'ajustes' && <Ajustes />}
        </Protegida>
      </main>
      <DialogoPregunta />
    </div>
  );
}

/** Lo que hace falta para arreglarlo: versión, dónde, el mensaje y por dónde iba (en Mac la pila no trae el mensaje). */
function textoError(e: Error | undefined, error: unknown, lugar: string): string {
  const msg = (e && e.message) || String(error);
  const pila = ((e && e.stack) || '').split('\n').filter((l) => l.trim() && !l.includes(msg)).slice(0, 6);
  return ['Versión ' + __VERSION__ + ' · ' + lugar, (e && e.name ? e.name + ': ' : '') + msg, ...pila].join('\n');
}

/** Si algo falla al dibujar una parte, se avisa ahí y lo demás sigue funcionando (antes se quedaba todo en negro). */
function Protegida({ lugar, corto, children }: { lugar: string; corto?: boolean; children: ComponentChildren }) {
  const [error, reintentar] = useErrorBoundary((e) => console.error(e));
  if (!error) return <>{children}</>;
  const e = error as Error;
  if (corto) return <p class="sm" role="alert" style={{ color: 'var(--bad)', margin: '10px 4px' }}>Algo ha fallado en {lugar}: {(e && e.message) || String(error)}</p>;
  return (
    <div class="panel" style={{ padding: '18px 20px' }} role="alert">
      <h2 class="sub" style={{ marginBottom: '6px' }}>Algo ha fallado en {lugar}</h2>
      <p class="mut sm" style={{ margin: '0 0 10px' }}>Tus datos no se han tocado. Prueba otra pantalla, o haz una captura de este mensaje para arreglarlo.</p>
      <pre class="sm" style={{ whiteSpace: 'pre-wrap', margin: '0 0 12px', color: 'var(--bad)' }}>{textoError(e, error, lugar)}</pre>
      <div class="fila"><button class="btn" onClick={reintentar}>Volver a intentarlo</button><button class="btn" onClick={() => ir('semana')}>Ir a Semana</button></div>
    </div>
  );
}

function Sincronia({ E }: { E: Estado }) {
  if (E.demo) return <span class="sinc"><span class="dot" style={{ background: 'var(--warn)' }} />Modo demostración</span>;
  const [c, t] = E.sinc === 'guardado' ? ['var(--ok)', 'Guardado en la nube'] : E.sinc === 'pendiente' ? ['var(--acc)', 'Guardando…'] : ['var(--warn)', 'Sin conexión: se guarda al volver'];
  return <span class="sinc" role="status"><span class="dot" style={{ background: c }} />{t}</span>;
}

/** «Esta semana», «La semana que viene», «Hace 3 semanas»… */
export function cuando(w: number, hoy: number): string {
  const d = w - hoy;
  if (d === 0) return 'Esta semana';
  if (d === 1) return 'La semana que viene';
  if (d === -1) return 'La semana pasada';
  return d > 0 ? 'Dentro de ' + d + ' semanas' : 'Hace ' + -d + ' semanas';
}

/** Cabecera común con título y navegación de semanas. */
export function NavSemana({ w }: { w: number }) {
  const E = useEstado();
  const ctx = E.ctx!;
  const n = ctx.cal.semanas.length;
  const s = ctx.semana(w);
  const hoy = ctx.cal.actual();
  return (
    <div class="wn" role="group" aria-label="Semana">
      <button onClick={() => setUI({ w: Math.max(0, w - 1), msg: '' })} aria-label="Semana anterior" disabled={w <= 0}><Icono n="izq" t={15} /></button>
      <span class="t">{s.sinClase ? 'Sin clase' : 'Semana ' + (w + 1) + ' de ' + n}</span>
      <button onClick={() => setUI({ w: Math.min(n - 1, w + 1), msg: '' })} aria-label="Semana siguiente" disabled={w >= n - 1}><Icono n="der" t={15} /></button>
      {w !== hoy && <button onClick={() => setUI({ w: hoy, msg: '' })}>Hoy</button>}
    </div>
  );
}

const encaja = (q: string, ...t: string[]) => !q || t.some((x) => claveTxt(x).includes(q));

/** Docentes: los tuyos (con sus horas) y, plegados, los del centro. Con buscador. */
function ListaDocentes({ docentes, ctx, w, cur }: { docentes: Docente[]; ctx: Contexto; w: number; cur?: string }) {
  const [q, setQ] = useState('');
  const k = claveTxt(q);
  const tuyos = docentes.filter((d) => !d.delCentro && encaja(k, d.nombre, d.nombreParte));
  const centro = docentes.filter((d) => d.delCentro && encaja(k, d.nombre, d.nombreParte));
  const enCentro = docentes.some((d) => d.delCentro && d.id === cur);
  return (
    <div class="ctx">
      <div class="lbl">Docentes</div>
      {docentes.length > 8 && <Buscador q={q} setQ={setQ} />}
      {tuyos.map((d) => {
        const t = semanaDocente(ctx, d, w).total;
        const bajo = d.minimo > 0 && t < d.minimo;
        return (
          <button key={d.id} class={'who' + (d.id === cur ? ' on' : '')} aria-current={d.id === cur ? 'true' : undefined} onClick={() => setUI({ docente: d.id, msg: '' })}>
            {d.minimo > 0 ? <Anillo valor={t} min={d.minimo} /> : <span class="ring0" />}
            <span class="nm" title={d.nombre}>{d.nombre}</span>
            <span class={'n' + (bajo ? ' low' : '')}>{fmtH(t)}{d.minimo > 0 ? '/' + d.minimo : ' h'}</span>
          </button>
        );
      })}
      {k && !tuyos.length && !centro.length && <span class="mut sm" style={{ padding: '4px 12px' }}>Nadie se llama así.</span>}
      <button class="btn link" style={{ margin: '6px 8px' }} onClick={() => nuevoDocente()}><Icono n="mas" t={14} /> Nuevo docente</button>
      {centro.length > 0 && (
        <details class="plg" open={!!k || enCentro}>
          <summary class="lbl">Del centro ({centro.length})</summary>
          {centro.map((d) => (
            <button key={d.id} class={'who cen' + (d.id === cur ? ' on' : '')} aria-current={d.id === cur ? 'true' : undefined} onClick={() => setUI({ docente: d.id, msg: '' })}>
              <span class="nm" title={d.nombre}>{d.nombre}</span>
            </button>
          ))}
        </details>
      )}
    </div>
  );
}

/** Grupos: los tuyos de la noche y, plegados por turno, los del centro. */
function ListaGrupos({ grupos, ctx, w, cur }: { grupos: Grupo[]; ctx: Contexto; w: number; cur?: string }) {
  const [q, setQ] = useState('');
  const k = claveTxt(q);
  const s = ctx.semana(w);
  const boton = (g: Grupo) => {
    const cambia = !g.delCentro && g.modulos.some((m) => (m.desde >= s.lunes && m.desde <= s.domingo) || (m.hasta >= s.lunes && m.hasta <= s.domingo) || (!m.aula && m.hasta >= s.lunes));
    return (
      <button key={g.id} class={'grp' + (g.id === cur ? ' on' : '') + (g.delCentro ? ' cen' : '')} aria-current={g.id === cur ? 'true' : undefined} onClick={() => setUI({ grupo: g.id, msg: '' })}>
        <span class="nm" title={g.nombre}>{g.nombre}</span>{cambia && <span class="flag" title="Hay cambios cerca o falta aula" />}
      </button>
    );
  };
  const tuyos = grupos.filter((g) => !g.delCentro && encaja(k, g.nombre, g.nombreParte));
  const centro = grupos.filter((g) => g.delCentro && encaja(k, g.nombre, g.nombreParte));
  return (
    <div class="ctx">
      <div class="lbl">Grupos</div>
      {grupos.length > 8 && <Buscador q={q} setQ={setQ} />}
      {tuyos.map(boton)}
      <button class="btn link" style={{ margin: '6px 8px' }} onClick={() => nuevoGrupo()}><Icono n="mas" t={14} /> Nuevo grupo</button>
      {(['tarde', 'manana', 'noche'] as const).map((t) => {
        const gs = centro.filter((g) => turnoGrupo(g) === t);
        if (!gs.length) return null;
        return (
          <details key={t} class="plg" open={!!k || gs.some((g) => g.id === cur)}>
            <summary class="lbl">{NOMBRE_TURNO[t]} · del centro ({gs.length})</summary>
            {gs.map(boton)}
          </details>
        );
      })}
    </div>
  );
}

function Buscador({ q, setQ }: { q: string; setQ: (q: string) => void }) {
  return (
    <label class="busca"><Icono n="buscar" t={14} />
      <input class="inp sm" type="search" value={q} placeholder="Buscar" aria-label="Buscar" onInput={(e) => setQ(e.currentTarget.value)} />
    </label>
  );
}
