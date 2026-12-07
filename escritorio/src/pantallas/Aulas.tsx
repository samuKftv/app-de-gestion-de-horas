// Aulas: qué aula está ocupada en cada sesión (con el grupo y el módulo) y cuáles quedan libres.
// Sale de los módulos de todos los grupos: los tuyos y los del centro que traen los partes.
import { Fragment } from 'preact';
import { useState } from 'preact/hooks';
import { NavSemana } from '../app.tsx';
import { Icono } from '../componentes/comun.tsx';
import { ocupacion, type Contexto, type Ocupacion } from '../lib/calculo.ts';
import { dow, hoyISO, rango } from '../lib/curso.ts';
import { useEstado } from '../lib/datos.ts';
import { aMin, DIAS, DIAS_C, hm, type Turno } from '../lib/horario.ts';
import { aulasDe, NOMBRE_TURNO } from '../lib/modelo.ts';
import { claveTxt } from '../lib/parte.ts';
import { ir } from '../ui.ts';

/** Todas las aulas que salen en algún módulo, ordenadas («2» antes que «10»). */
export function todasLasAulas(ctx: Contexto): string[] {
  const m = new Map<string, string>();
  for (const g of ctx.datos.grupos) for (const x of g.modulos) for (const a of aulasDe(x.aula)) if (!m.has(claveTxt(a))) m.set(claveTxt(a), a);
  return [...m.values()].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
}
const pisa = (o: { ini: string; fin: string }, ini: string, fin: string) => Math.min(aMin(o.fin), aMin(fin)) - Math.max(aMin(o.ini), aMin(ini)) > 10;

/** Aulas libres un día de la semana `w` entre dos horas. */
export function aulasLibres(ctx: Contexto, w: number, dia: number, ini: string, fin: string, salvo?: string): string[] {
  const ocupadas = new Set(ocupacion(ctx, w, dia).filter((o) => o.modulo.id !== salvo && pisa(o, ini, fin)).map((o) => claveTxt(o.aula)));
  return todasLasAulas(ctx).filter((a) => !ocupadas.has(claveTxt(a)));
}

export function Aulas({ w }: { w: number }) {
  const E = useEstado();
  const ctx = E.ctx!;
  const s = ctx.semana(w);
  const hoy = hoyISO();
  const [dia, setDia] = useState(s.dias.includes(hoy) ? Math.min(4, dow(hoy)) : 0);
  const [abiertos, setAbiertos] = useState<Set<Turno>>(new Set(['noche', 'tarde', 'manana']));
  const aulas = todasLasAulas(ctx);
  const occ = ocupacion(ctx, w, dia);
  const fecha = s.dias[dia];
  const motivo = s.lectivos[dia] ? '' : ctx.cal.motivo(fecha) || 'Sin clase';

  const cab = (
    <div class="hdr">
      <div>
        <span class="mut sm">{s.sinClase ? 'Semana sin clase' : 'Semana ' + (w + 1)} · {rango(s.lunes, s.viernes)}</span>
        <h1 class="ttl">Aulas</h1>
      </div>
      <NavSemana w={w} />
    </div>
  );
  if (!aulas.length) return (
    <>
      {cab}
      <div class="panel vacio">
        <p>Todavía no hay aulas en la app.</p>
        <p class="mut sm" style={{ maxWidth: '460px', margin: '0 auto 12px' }}>Sube los partes de una semana y aprueba los cambios: salen los grupos de la mañana y la tarde con sus aulas.</p>
        <button class="btn pri" onClick={() => ir('parte')}>Ir al parte de guardias</button>
      </div>
    </>
  );

  return (
    <>
      {cab}
      <div class="bar-h">
        <div class="seg" role="tablist" aria-label="Día">
          {DIAS_C.map((d, i) => <button key={d} role="tab" aria-selected={i === dia} class={i === dia ? 'on' : ''} onClick={() => setDia(i)}>{d} {+s.dias[i].slice(8)}</button>)}
        </div>
        <span class="fila" style={{ gap: '14px', marginLeft: 'auto' }}>
          <span class="lg"><span class="swt" style={{ background: 'var(--mod)' }} />Tus grupos</span>
          <span class="lg"><span class="swt" style={{ background: 'var(--accbg)', border: '1px solid var(--line2)' }} />Del centro</span>
          <span class="lg"><span class="swt" style={{ border: '1.5px dashed var(--ok)' }} />Libre</span>
          <span class="lg"><span class="swt" style={{ border: '1.5px solid var(--bad)' }} />Dos grupos a la vez</span>
        </span>
      </div>
      {motivo && <div class="aviso"><span>El {DIAS[dia].toLowerCase()} {+fecha.slice(8)} no hay clase ({motivo}). Se ve lo que habría.</span></div>}
      {(['manana', 'tarde', 'noche'] as Turno[]).map((t) => {
        const ses = ctx.periodos.filter((p) => p.dia === dia && p.turno === t && !p.recreo && !p.fija).sort((a, b) => aMin(a.ini) - aMin(b.ini));
        if (!ses.length) return null;
        const abierto = abiertos.has(t);
        const libres = ses.map((p) => aulas.filter((a) => !occ.some((o) => claveTxt(o.aula) === claveTxt(a) && pisa(o, p.ini, p.fin))).length);
        return (
          <section key={t} class="panel sec" aria-label={NOMBRE_TURNO[t]}>
            <button class="tt" aria-expanded={abierto} onClick={() => setAbiertos((a) => { const b = new Set(a); if (b.has(t)) b.delete(t); else b.add(t); return b; })}>
              <Icono n={abierto ? 'abajo' : 'der'} t={14} /> {NOMBRE_TURNO[t]}
              <span class="mut sm">{hm(ses[0].ini)}–{hm(ses[ses.length - 1].fin)} · entre {Math.min(...libres)} y {Math.max(...libres)} aulas libres</span>
            </button>
            {abierto && (
              <div class="ptw">
                <div class="aug" style={{ gridTemplateColumns: '64px repeat(' + ses.length + ',minmax(84px,1fr))' }}>
                  <span />
                  {ses.map((p, i) => <span key={p.id} class="h">{hm(p.ini)}–{hm(p.fin)}<i>{libres[i]} libres</i></span>)}
                  {aulas.map((a) => (
                    <Fragment key={a}>
                      <span class="l">{a}</span>
                      {ses.map((p) => <Celda key={p.id} os={occ.filter((o) => claveTxt(o.aula) === claveTxt(a) && pisa(o, p.ini, p.fin))} aula={a} ini={p.ini} />)}
                    </Fragment>
                  ))}
                </div>
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}

function Celda({ os, aula, ini }: { os: Ocupacion[]; aula: string; ini: string }) {
  const E = useEstado();
  if (!os.length) return <span class="ac libre" title={'Aula ' + aula + ' libre a las ' + hm(ini)} />;
  const quien = (o: Ocupacion) => o.modulo.docentes.map((id) => E.ctx!.docente(id)?.nombre).filter(Boolean).join(' y ');
  const tuyo = os.some((o) => !o.grupo.delCentro);
  return (
    <button class={'ac oc' + (tuyo ? ' tuyo' : '') + (os.length > 1 ? ' doble' : '')} onClick={() => ir('grupos', { grupo: os[0].grupo.id })}
      title={os.map((o) => o.grupo.nombre + ' · ' + o.modulo.codigo + (quien(o) ? ' · ' + quien(o) : '') + ' · ' + hm(o.ini) + '–' + hm(o.fin)).join('\n')}>
      {os.map((o) => <span key={o.modulo.id + o.ini}><b>{o.modulo.codigo}</b>{o.grupo.nombre}</span>)}
    </button>
  );
}
