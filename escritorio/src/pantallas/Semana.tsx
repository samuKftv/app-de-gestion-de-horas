// La semana: guardias y permanencias de la noche, quién no llega a su mínimo y qué cambia.
import { NavSemana } from '../app.tsx';
import { Icono, alcanceTxt, dentro, fmtH, preguntar, useArrastre } from '../componentes/comun.tsx';
import { anadir, cambiosSemana, cuadranteNoche, hueco, reemplazar, semanaDocente, sinSesion, type Alcance } from '../lib/calculo.ts';
import { fCorta, rango } from '../lib/curso.ts';
import { cambiar, deshacer, useEstado } from '../lib/datos.ts';
import { DIAS, DIAS_C, chocan, hm, sesionesNoche, type Sesion } from '../lib/horario.ts';
import { corto, type Docente } from '../lib/modelo.ts';
import { decir, ir, useUI } from '../ui.ts';
import { Fragment } from 'preact';
import { useRef } from 'preact/hooks';

interface Dato { docente: string; horaId?: string; tipo: string; dia?: number; ses?: Sesion }
interface Obj { papelera?: boolean; dia: number; k: number; ok: boolean; motivo: string }

export function Semana({ w }: { w: number }) {
  const E = useEstado();
  const U = useUI();
  const ctx = E.ctx!;
  const s = ctx.semana(w);
  const q = cuadranteNoche(ctx, w);
  const filas = sesionesNoche(ctx.periodos, 0);
  const minG = E.datos!.config.guardiasPorSesion;
  const { arr, empezar } = useArrastre<Dato>();
  const papelera = useRef<HTMLDivElement>(null);
  const guaId = E.datos!.config.tipos.find((t) => t.parte === 'GUARDIA')?.id || 'gua';

  // Solo los tuyos: los del centro están para consultar
  const tuyos = E.datos!.docentes.filter((d) => !d.delCentro);
  const totales = tuyos.map((d) => ({ d, t: semanaDocente(ctx, d, w).total }));
  const faltan = s.sinClase ? [] : totales.filter((x) => x.d.minimo > 0 && x.t < x.d.minimo);

  const objetivo = (x: number, y: number, dato: Dato): Obj | null => {
    if (dato.horaId && dentro(papelera.current, x, y)) return { papelera: true, dia: 0, k: 0, ok: true, motivo: '' };
    const el = document.elementFromPoint(x, y)?.closest('[data-celda]') as HTMLElement | null;
    if (!el) return null;
    const [dia, k] = el.dataset.celda!.split('-').map(Number);
    const c = q[dia][k];
    const d = ctx.docente(dato.docente)!;
    if (dato.dia === dia && dato.ses?.ini === c.ses.ini) return { dia, k, ok: true, motivo: '' };
    if ([...c.guardias, ...c.permanencias].some((p) => p.docente.id === d.id)) return { dia, k, ok: false, motivo: corto(d.nombre) + ' ya está a esa hora' };
    const motivo = hueco(ctx, d, w, dia, c.ses.ini, c.ses.fin, dato.horaId ? [dato.horaId] : []) || '';
    return { dia, k, ok: !motivo, motivo };
  };

  const aplicar = (d: Docente, horas: Docente['horas'], msg: string, a: Alcance) => {
    cambiar({ docentes: [{ ...d, horas }] }, msg);
    decir(msg + alcanceTxt(a));
  };

  const quitar = (dato: Dato) => {
    const d = ctx.docente(dato.docente)!;
    const h = d.horas.find((x) => x.id === dato.horaId)!;
    const nom = ctx.tipo(h.tipo).nombre;
    const msg = nom + ' de ' + corto(d.nombre) + ' quitada (' + DIAS[dato.dia!].toLowerCase() + ' ' + hm(dato.ses!.ini) + ').';
    preguntar({ que: 'Quitas ' + nom.toLowerCase() + ' a ' + d.nombre + ' el ' + DIAS[dato.dia!].toLowerCase() + ' a las ' + hm(dato.ses!.ini) + '.',
      aplicar: (a) => aplicar(d, reemplazar(d.horas, h.id, sinSesion(h, dato.ses!, ctx.periodos), s, a), msg, a) });
  };

  const soltar = (dato: Dato, x: number, y: number) => {
    const o = objetivo(x, y, dato);
    if (!o) return;
    if (o.papelera) return quitar(dato);
    if (!o.ok) return decir(o.motivo + ': no se ha cambiado nada.', true);
    const c = q[o.dia][o.k];
    const d = ctx.docente(dato.docente)!;
    const destino = DIAS[o.dia].toLowerCase() + ' ' + hm(c.ses.ini);
    if (dato.horaId) {
      if (dato.dia === o.dia && dato.ses!.ini === c.ses.ini) return;
      const h = d.horas.find((z) => z.id === dato.horaId)!;
      const nom = ctx.tipo(h.tipo).nombre;
      const msg = nom + ' de ' + corto(d.nombre) + ': del ' + DIAS[dato.dia!].toLowerCase() + ' ' + hm(dato.ses!.ini) + ' al ' + destino + '.';
      preguntar({ que: 'Mueves la ' + nom.toLowerCase() + ' de ' + d.nombre + ' del ' + DIAS[dato.dia!].toLowerCase() + ' ' + hm(dato.ses!.ini) + ' al ' + destino + '.',
        aplicar: (a) => aplicar(d, reemplazar(d.horas, h.id, [...sinSesion(h, dato.ses!, ctx.periodos), { dia: o.dia, ini: c.ses.ini, fin: c.ses.fin }], s, a), msg, a) });
    } else {
      const nom = ctx.tipo(dato.tipo).nombre;
      const msg = nom + ' para ' + corto(d.nombre) + ' el ' + destino + '.';
      preguntar({ que: 'Pones a ' + d.nombre + ' de ' + nom.toLowerCase() + ' el ' + destino + '.',
        aplicar: (a) => aplicar(d, anadir(d.horas, { tipo: dato.tipo, dia: o.dia, ini: c.ses.ini, fin: c.ses.fin }, s, a), msg, a) });
    }
  };

  const obj = arr ? objetivo(arr.x, arr.y, arr.dato) : null;

  // Cosas que revisar esta semana
  const revisar: { t: string; ir?: () => void; txt?: string }[] = [];
  for (const g of E.datos!.grupos) for (const m of g.delCentro ? [] : g.modulos)
    if (!m.aula && m.desde <= s.domingo && m.hasta >= s.lunes) revisar.push({ t: m.codigo + ' (' + g.nombre + ') no tiene aula', ir: () => ir('grupos', { grupo: g.id }), txt: 'Ver' });
  for (const d of tuyos) {
    const bs = semanaDocente(ctx, d, w).bloques;
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i], b = bs[j];
      if (a.dia === b.dia && (a.horaId || b.horaId) && chocan(a.ini, a.fin, b.ini, b.fin))
        revisar.push({ t: corto(d.nombre) + ': ' + a.titulo + ' y ' + b.titulo + ' a la vez (' + DIAS[a.dia].toLowerCase() + ' ' + hm(a.ini) + ')', ir: () => ir('docentes', { docente: d.id }), txt: 'Ver' });
    }
  }
  const cortas = q.flat().filter((c) => s.lectivos[c.dia] && c.guardias.length < minG).length;
  if (cortas) revisar.unshift({ t: cortas + (cortas === 1 ? ' sesión' : ' sesiones') + ' con menos de ' + minG + ' guardias' });
  const cambios = cambiosSemana(ctx, w);

  return (
    <>
      <div class="hdr">
        <div>
          <span class="mut sm">{rango(s.lunes, s.viernes)}</span>
          <h1 class="ttl">{s.sinClase ? 'Semana sin clase' : 'Semana ' + (w + 1) + ' de ' + ctx.cal.semanas.length}</h1>
        </div>
        <div class="bar-h">
          <NavSemana w={w} />
          <button class="btn" disabled={!E.nDeshacer} onClick={() => { const m = deshacer(); decir(m ? 'Deshecho: ' + m : ''); }}><Icono n="deshacer" t={15} /> Deshacer</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(240px,300px)', gap: '18px', alignItems: 'start' }}>
        <section class="panel" style={{ padding: '16px' }} aria-label="Guardias de la noche">
          <div class="hdr" style={{ marginBottom: '12px', alignItems: 'center' }}>
            <h2 class="sub">Guardias de la noche</h2>
            <div class="fila" style={{ gap: '14px' }}>
              <span class="lg"><span class="dot" style={{ background: 'var(--gua)' }} />Guardia</span>
              <span class="lg"><span class="dot" style={{ background: 'var(--oc)' }} />Permanencia (OC)</span>
              <div ref={papelera} class={'trash' + (obj?.papelera ? ' ok' : '')} style={{ padding: '6px 12px' }}><Icono n="papelera" t={15} /> Quitar</div>
            </div>
          </div>
          <div class="gw">
            <span />
            {[0, 1, 2, 3].map((dia) => (
              <div key={dia} class="gh"><span class="d">{DIAS_C[dia].toUpperCase()}</span><span class="n">{+s.dias[dia].slice(8)}</span></div>
            ))}
            {filas.map((f, k) => (
              <Fragment key={'f' + k}>
                <div class="tl"><b>{hm(f.ini)}</b>{hm(f.fin)}</div>
                {[0, 1, 2, 3].map((dia) => {
                  const c = q[dia][k];
                  if (!c) return <div key={dia + '-' + k} class="cell" />;
                  const motivo = s.lectivos[dia] ? '' : ctx.cal.motivo(s.dias[dia]);
                  const falta = !motivo && c.guardias.length < minG;
                  const esObj = obj && !obj.papelera && obj.dia === dia && obj.k === k;
                  return (
                    <div key={dia + '-' + k} data-celda={dia + '-' + k} class={'cell' + (esObj ? (obj!.ok ? ' ok' : ' bad') : falta ? ' short' : '')}
                      aria-label={DIAS[dia] + ' ' + hm(c.ses.ini) + ': ' + c.guardias.length + ' de guardia'}>
                      <div class="row">
                        {[...c.guardias, ...c.permanencias].map((p) => {
                          const dato: Dato = { docente: p.docente.id, horaId: p.hora.id, tipo: p.tipo, dia, ses: c.ses };
                          const moviendo = arr?.dato.horaId === p.hora.id && arr?.dato.ses?.ini === c.ses.ini && arr?.dato.dia === dia;
                          return (
                            <span key={p.hora.id} class={'pc ' + (p.seccion === 'GUARDIA' ? 'g' : 'o') + (p.hora.solo ? ' once' : '') + (moviendo ? ' moving' : '')}
                              style={p.tipo !== 'gua' && p.tipo !== 'oc' ? { background: ctx.tipo(p.tipo).color } : undefined}
                              title={p.docente.nombre + ' · ' + ctx.tipo(p.tipo).nombre + (p.hora.solo ? ' · solo esta semana' : '')}
                              onPointerDown={(e) => empezar(e, dato, soltar)}>
                              {corto(p.docente.nombre)}
                              <button class="px" aria-label={'Quitar a ' + p.docente.nombre} onClick={() => quitar(dato)}><Icono n="x" t={11} /></button>
                            </span>
                          );
                        })}
                      </div>
                      {esObj && !obj!.ok ? <span class="cn bad">{obj!.motivo}</span>
                        : motivo ? <span class="cn mut">{motivo}</span>
                        : falta ? <span class="cn bad">{c.guardias.length ? 'Falta ' + (minG - c.guardias.length) + ' guardia' : 'Sin guardia'}</span>
                        : null}
                    </div>
                  );
                })}
              </Fragment>
            ))}
          </div>
          <p class={'msg' + (U.msgMal ? ' mal' : '')} aria-live="polite" style={{ margin: '12px 0 0' }}>
            {U.msg || 'Arrastra un nombre a otra sesión para cambiarle la guardia, o arrastra a alguien de «Por completar» para darle una.'}
          </p>
        </section>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <section class="panel" style={{ padding: '14px 16px' }} aria-label="Por completar">
            <h2 class="sub" style={{ marginBottom: '4px' }}>Por completar</h2>
            <p class="mut sm" style={{ margin: '0 0 10px' }}>No llegan a su mínimo esta semana. Arrástralos a una sesión.</p>
            {faltan.length ? faltan.map(({ d, t }) => (
              <span key={d.id} class="need" role="button" tabIndex={0} onPointerDown={(e) => empezar(e, { docente: d.id, tipo: guaId }, soltar)}
                onDblClick={() => ir('docentes', { docente: d.id })}>
                <span class="dot" style={{ background: 'var(--warn)' }} />{corto(d.nombre)}<span class="h">−{fmtH(d.minimo - t)} h</span>
              </span>
            )) : <p class="sm" style={{ margin: 0, color: 'var(--ok)' }}>Todos llegan a su mínimo.</p>}
          </section>
          <section class="panel" style={{ padding: '14px 16px' }} aria-label="Cambios de módulo">
            <h2 class="sub" style={{ marginBottom: '6px' }}>Cambios de módulo</h2>
            {cambios.length ? cambios.map((c) => (
              <div key={c.m.id + c.que} class="it">
                <span class={'cod' + (c.que === 'acaba' ? ' old' : '')}>{c.m.codigo}</span>
                <span>{c.que === 'empieza' ? 'Empieza' : 'Acaba'} el {DIAS[(new Date(c.fecha).getUTCDay() + 6) % 7].toLowerCase()} {fCorta(c.fecha)}<br /><span class="mut">{c.g.nombre}</span></span>
                <a href="#" onClick={(e) => { e.preventDefault(); ir('grupos', { grupo: c.g.id }); }}>Ver</a>
              </div>
            )) : <p class="mut sm" style={{ margin: 0 }}>Esta semana no empieza ni acaba ningún módulo.</p>}
          </section>
          <section class="panel" style={{ padding: '14px 16px' }} aria-label="Por revisar">
            <h2 class="sub" style={{ marginBottom: '6px' }}>Por revisar</h2>
            {revisar.length ? revisar.slice(0, 8).map((r, i) => (
              <div key={i} class="it"><span class="dot" style={{ background: 'var(--bad)' }} /><span>{r.t}</span>
                {r.ir && <a href="#" onClick={(e) => { e.preventDefault(); r.ir!(); }}>{r.txt}</a>}</div>
            )) : <p class="sm" style={{ margin: 0, color: 'var(--ok)' }}>Nada pendiente.</p>}
          </section>
        </div>
      </div>
    </>
  );
}

