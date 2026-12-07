// Parte de guardias: de momento muestra lo que irá en la noche; generar el archivo llega en la siguiente fase.
import { NavSemana } from '../app.tsx';
import { cuadranteNoche } from '../lib/calculo.ts';
import { rango } from '../lib/curso.ts';
import { useEstado } from '../lib/datos.ts';
import { DIAS, hm } from '../lib/horario.ts';

export function Parte({ w }: { w: number }) {
  const E = useEstado();
  const ctx = E.ctx!;
  const s = ctx.semana(w);
  const q = cuadranteNoche(ctx, w);
  return (
    <>
      <div class="hdr">
        <div>
          <span class="mut sm">{rango(s.lunes, s.viernes)}</span>
          <h1 class="ttl">Parte de guardias</h1>
        </div>
        <NavSemana w={w} />
      </div>
      <div class="aviso">
        <span><b>En construcción.</b> Aquí subirás los 5 partes de la semana y te devolveré el nuevo, con la mañana y la tarde tal cual y la noche rehecha. Para terminarlo necesito los partes de una semana de ejemplo.</span>
      </div>
      <section class="panel" style={{ padding: '16px 18px' }} aria-label="Lo que irá en la noche">
        <h2 class="sub" style={{ marginBottom: '10px' }}>Lo que irá en la noche</h2>
        <div class="wk" style={{ gridTemplateColumns: '96px repeat(4,minmax(0,1fr))' }}>
          <span />
          {[0, 1, 2, 3].map((d) => <span key={d} class="mut" style={{ fontWeight: 600 }}>{DIAS[d]} {+s.dias[d].slice(8)}</span>)}
          {q[0].map((c0, k) => [
            <span key={'l' + k} class="mut">{hm(c0.ses.ini)}–{hm(c0.ses.fin)}</span>,
            ...[0, 1, 2, 3].map((d) => {
              const c = q[d][k];
              if (!s.lectivos[d]) return <div key={d} class="c"><span class="mut">{ctx.cal.motivo(s.dias[d])}</span></div>;
              return (
                <div key={d} class="c">
                  <span class="mut sm">GUARDIA</span><br />
                  {c.guardias.map((p) => p.docente.nombreParte || p.docente.nombre).join(', ') || <span style={{ color: 'var(--bad)' }}>nadie</span>}<br />
                  <span class="mut sm">PERMANENCIA</span><br />
                  {c.permanencias.map((p) => p.docente.nombreParte || p.docente.nombre).join(', ') || <span class="mut">—</span>}
                </div>
              );
            }),
          ])}
        </div>
      </section>
    </>
  );
}
