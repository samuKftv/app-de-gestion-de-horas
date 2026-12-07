import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cadenasDia, encajar, horasTramo, periodosCentro, chocan, aMin, sesionesNoche } from './horario.ts';
import { Calendario } from './curso.ts';
import { Contexto, semanaDocente, reemplazar, anadir, hueco, cuadranteNoche, cambiosSemana, sinSesion } from './calculo.ts';
import { datosDemo, CURSO_CENTRO, type Hora } from './modelo.ts';

const P = periodosCentro();

test('cadenas del día', () => {
  assert.equal(cadenasDia(P, 0).length, 1, 'lunes: mañana, tarde y noche seguidas');
  assert.equal(cadenasDia(P, 2).length, 3, 'miércoles: mañana, tarde y noche desfasadas');
  assert.equal(cadenasDia(P, 3).length, 3, 'jueves: igual');
  const vie = cadenasDia(P, 4);
  assert.equal(vie.length, 1);
  assert.equal(vie[0].at(-1)!.fin, '20:00', 'el viernes acaba a las 20:00');
  assert.equal(sesionesNoche(P, 2).length, 5);
});

test('horas de un tramo', () => {
  assert.equal(horasTramo(P, 0, '18:10', '20:00'), 2);
  assert.equal(horasTramo(P, 0, '20:00', '22:45'), 3);
  assert.equal(horasTramo(P, 2, '14:00', '15:00'), 1, 'RD');
  assert.equal(horasTramo(P, 3, '18:10', '20:00'), 2, 'jueves noche, sin contar la tarde desfasada');
  assert.equal(horasTramo(P, 0, '16:45', '17:15'), 1, 'recreo suelto: mínimo 1');
});

test('encajar al arrastrar', () => {
  assert.deepEqual(encajar(P, 0, aMin('20:10'), 1), { ini: '20:00', fin: '20:55' });
  assert.deepEqual(encajar(P, 2, aMin('18:20'), 1, 'noche'), { ini: '18:10', fin: '19:05' });
  assert.deepEqual(encajar(P, 2, aMin('18:20'), 1, 'tarde'), { ini: '18:00', fin: '18:50' });
  assert.equal(encajar(P, 4, aMin('21:00'), 1), null, 'el viernes no hay noche');
  assert.deepEqual(encajar(P, 0, aMin('22:30'), 2), { ini: '20:55', fin: '22:45' }, 'no se sale del final');
});

test('choques', () => {
  assert.ok(chocan('18:10', '19:05', '18:10', '20:00'));
  assert.ok(!chocan('20:05', '21:00', '20:55', '21:50'), 'tarde y noche desfasadas no chocan');
  assert.ok(!chocan('18:10', '19:05', '19:05', '20:00'));
});

test('calendario', () => {
  const c = new Calendario(CURSO_CENTRO);
  assert.equal(c.semanas[0].lunes, '2026-09-14');
  assert.equal(c.semanas.length, 39);
  const w = c.semanaDe('2026-12-07');
  assert.equal(c.semanas[w].festivos.length, 2, '7 y 8 de diciembre');
  assert.ok(c.semanas[c.semanaDe('2026-12-28')].sinClase);
});

test('semana de un docente', () => {
  const ctx = new Contexto(datosDemo());
  const w = ctx.cal.semanaDe('2026-12-14');
  const fer = ctx.docente('fer')!;
  const sd = semanaDocente(ctx, fer, w);
  assert.ok(sd.bloques.some((b) => b.titulo === 'PVS' && b.empieza), 'PVS empieza el lunes 14');
  assert.ok(!sd.bloques.some((b) => b.titulo === 'PUQ'));
  assert.equal(sd.total, 12 + 1 + 4 + 1, 'PVS 3 h × 4 noches + RD + 4 guardias + tutoría');
  const ele = semanaDocente(ctx, ctx.docente('ele')!, w);
  assert.deepEqual(ele.bloques.filter((b) => b.tipo === 'mod').map((b) => b.titulo + b.dia), ['CSY0', 'CSY1', 'CSY2', 'PCH3']);
});

test('cambios solo esta semana y en adelante', () => {
  const ctx = new Contexto(datosDemo());
  const w = 14;
  const s = ctx.semana(w);
  const h: Hora = { id: 'x', tipo: 'gua', dia: 0, ini: '20:00', fin: '20:55' };
  const una = reemplazar([h], 'x', [{ dia: 1, ini: '20:00', fin: '20:55' }], s, 'semana');
  assert.equal(una.length, 3);
  assert.equal(una[0].hasta, '2026-12-20');
  assert.ok(una[1].solo && una[1].desde === s.lunes && una[1].hasta === s.domingo && una[1].dia === 1);
  assert.equal(una[2].desde, '2026-12-28');
  assert.equal(una[2].dia, 0);
  const sig = reemplazar([h], 'x', [{ dia: 1, ini: '20:00', fin: '20:55' }], s, 'adelante');
  assert.equal(sig.length, 2);
  assert.equal(sig[1].desde, s.lunes);
  assert.equal(sig[1].hasta, undefined);
  const quitar = reemplazar([h], 'x', [], s, 'adelante');
  assert.equal(quitar.length, 1);
  assert.equal(quitar[0].hasta, '2026-12-20');
  const nueva = anadir([], { tipo: 'oc', dia: 2, ini: '18:10', fin: '19:05' }, s, 'semana');
  assert.ok(nueva[0].solo);
  // Una hora que empieza esta semana y se quita en adelante desaparece
  assert.equal(reemplazar([{ ...h, desde: s.lunes }], 'x', [], s, 'adelante').length, 0);
});

test('huecos, cuadrante y cambios de módulo', () => {
  const ctx = new Contexto(datosDemo());
  const w = ctx.cal.semanaDe('2026-12-14');
  const ana = ctx.docente('ana')!;
  assert.match(hueco(ctx, ana, w, 0, '18:10', '19:05')!, /IJK/);
  assert.equal(hueco(ctx, ana, w, 0, '20:55', '21:50'), null);
  assert.match(hueco(ctx, ana, w, 4, '18:10', '20:55')!, /viernes/);
  const q = cuadranteNoche(ctx, w);
  assert.equal(q.length, 4);
  assert.ok(q[0][2].guardias.some((p) => p.docente.id === 'ana'));
  const cs = cambiosSemana(ctx, w).map((c) => c.m.codigo + c.que);
  assert.deepEqual(cs, ['PVSempieza', 'CSYacaba', 'PCHempieza']);
  assert.deepEqual(sinSesion({ id: 'a', tipo: 'gua', dia: 0, ini: '18:10', fin: '20:55' }, { ini: '19:05', fin: '20:00' }, P),
    [{ dia: 0, ini: '18:10', fin: '19:05' }, { dia: 0, ini: '20:00', fin: '20:55' }]);
});

test('traer los datos de la web anterior', async () => {
  const { convertir } = await import('./importar.ts');
  const curso = { inicio: '2026-09-17', fin: '2027-06-11', noLectivos: [{ id: 'a', desde: '2026-10-12', hasta: '2026-10-12', motivo: 'Fiesta' }] };
  const grupos = [{ id: 'g1', nombre: '1º X', dias: [0, 1, 2, 3], franjas: [{ id: 'f1', ini: '18:10', fin: '20:00', horas: 2 }],
    modulos: [{ id: 'm1', nombre: 'ABC', profesorId: 'p1', profesorId2: 'p1', aula: 'Aula 1', desde: '2026-09-17', hasta: '2026-12-11', franjas: ['f1'] }, { id: 'm2', nombre: 'SIN', franjas: ['f1'] }] }];
  const profesores = [{ id: 'p1', nombre: 'Prueba Uno', minimo: '21', horario: [
    { id: 'o1', per: 'd0-2000', tipo: 'Guardia', desde: '2026-10-14' }, { id: 'o2', per: 'd2-1400', tipo: 'RD' }, { id: 'o3', per: 'd3-2055', tipo: 'Clase externa' }] }];
  const asignaciones = [{ id: 'a1', profesorId: 'p1', tipo: 'Clases', horas: 2, descripcion: 'Otro ciclo' }];
  const d = convertir(curso, grupos, profesores, asignaciones);
  assert.equal(d.config.curso.noLectivos.length, 1);
  assert.deepEqual(d.grupos[0].modulos.map((m) => m.codigo), ['ABC'], 'sin fechas no se trae');
  assert.deepEqual(d.grupos[0].modulos[0].docentes, ['p1'], 'sin repetir docente');
  const p = d.docentes[0];
  assert.equal(p.minimo, 21);
  assert.deepEqual(p.horas.map((h) => [h.tipo, h.dia, h.ini, h.fin, h.desde ?? '']), [['gua', 0, '20:00', '20:55', '2026-10-12'], [p.horas[1].tipo, 3, '20:55', '21:50', '']]);
  assert.ok(d.config.tipos.some((t) => t.nombre === 'Clase externa'), 'tipo nuevo creado');
  assert.equal(p.extras?.[0].horas, 2);
});
