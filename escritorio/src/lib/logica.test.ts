import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cadenasDia, encajar, horasTramo, periodosCentro, chocan, aMin, sesionesNoche } from './horario.ts';
import { addDays, Calendario, fechaISO } from './curso.ts';
import { Contexto, semanaDocente, reemplazar, anadir, hueco, cuadranteNoche, cambiosSemana, sinSesion } from './calculo.ts';
import { datosDemo, CURSO_CENTRO, sanear, type Hora } from './modelo.ts';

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

// ---------- Parte de guardias (documento inventado, con los docentes de la demostración) ----------

const docx = async (tablas: string[][][]) => {
  const { default: JSZip } = await import('jszip');
  const p = (t: string) => `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t>${t}</w:t></w:r></w:p>`;
  const tc = (t: string) => `<w:tc>${(t ? t.split(' / ') : ['']).map(p).join('')}</w:tc>`;
  const cuerpo = tablas.map((f) => `<w:tbl>${f.map((c) => `<w:tr>${c.map(tc).join('')}</w:tr>`).join('')}</w:tbl>`).join('<w:p/>');
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  z.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${cuerpo}</w:body></w:document>`);
  return z.generateAsync({ type: 'uint8array' });
};
const xmlNode = async () => {
  const { DOMParser, XMLSerializer } = await import('@xmldom/xmldom');
  return { parser: () => new DOMParser() as unknown as globalThis.DOMParser, serializer: () => new XMLSerializer() as unknown as globalThis.XMLSerializer };
};
const G = '---------------------------', A = '-----';
const lunesNoche = [
  ['TURNO DE NOCHE', 'DÍA: LUNES', 'FECHA : 07-12-2026'],
  ['LECTIVAS', 'AULA', '18:10-19:05', '', 'AULA', '19:05-20:00', '', 'AULA', '20:00-20:55', ''],
  ['1º ESTÉTICA', '9', 'IJK / ANA MARTÍN', '', '9', 'IJK / ANA MARTÍN', '', '1', 'IMH / BRUNO / DÍAZ', ''],
  ['2º PELUQUERÍA', 'T1C', 'CRM / DANIEL ORTEGA', '', 'T1C', 'CRM / DANIEL ORTEGA', '', '7', 'PUQ / FERNANDO LEÓN', ''],
  ['OTRO GRUPO', '3', 'XYZ / ALGUIEN DE FUERA', '', A, G, '', A, G, ''],
  ['PERMANENCIA', '', '', '', '', '', '', '', '', ''],
  ['GUARDIA', '', 'BRUNO DÍAZ / ELENA SUÁREZ / PERSONA AJENA', '', '', 'ANA MARTÍN / HUGO RIVAS', '', '', 'DANIEL ORTEGA / (OTRA PERSONA)', ''],
];
const lunesTarde = [
  ['TURNO DE TARDE', 'DÍA: LUNES', 'FECHA :07-12-2026'],
  ['LECTIVAS', 'AULA', '17:15 – 18:10', '', 'AULA', '18:10 – 19:05', ''],
  ['GUARDIA', '', 'CARMEN GIL (N)', '', '', 'ELENA SUÁREZ / PERSONA AJENA', ''],
];

test('parte: rehace la noche y tus docentes', async () => {
  const P = await import('./parte.ts');
  const xml = await xmlNode();
  const datos = datosDemo();
  datos.docentes.find((d) => d.id === 'hug')!.sustituye = 'PERSONA X';
  datos.docentes.find((d) => d.id === 'dan')!.nombreParte = 'DANIEL ORTEGA';
  const ctx = new Contexto(datos);
  const w = ctx.cal.semanaDe('2026-12-14');
  const bytes = await docx([lunesTarde, lunesNoche]);
  const parte = await P.abrirParte('ffd05d5a-1.LUNES_07-12.docx', bytes, xml);
  assert.equal(parte.dia, 0);
  assert.equal(parte.fecha, '2026-12-07');
  const plan = P.planificar(parte, ctx, w);
  const de = (fila: string, hora: string, tipo = 'clase') => plan.cambios.find((c) => c.fila === fila && c.hora.startsWith(hora) && (c.tipo === tipo || fila === c.tipo.toUpperCase()))?.lineas;
  assert.equal(plan.cambios.filter((c) => c.tipo === 'fecha').length, 2);
  assert.equal(de('1º ESTÉTICA', '18:10'), undefined, 'mismo módulo y docente: no se toca');
  assert.equal(de('1º ESTÉTICA', '18:10', 'aula'), undefined, '«Aula 9» es el 9 del parte');
  assert.equal(de('1º ESTÉTICA', '20:00'), undefined, '«BRUNO» / «DÍAZ» en dos líneas también es él');
  assert.deepEqual(de('2º PELUQUERÍA', '20:00'), ['PVS', 'FERNANDO LEÓN'], 'el 14 empieza PVS');
  assert.equal(plan.cambios.some((c) => c.fila === 'OTRO GRUPO'), false, 'los grupos que no son tuyos no se tocan');
  assert.ok(plan.avisos.some((x) => x.includes('1º Estética Superior')), 'avisa del grupo que no está en el parte');
  assert.equal(de('GUARDIA', '18:10'), undefined);
  assert.deepEqual(de('GUARDIA', '19:05'), ['HUGO RIVAS', '(PERSONA X)', 'FERNANDO LEÓN'], 'Ana sobra en la noche y se quita; Hugo sustituye');
  assert.deepEqual(de('GUARDIA', '20:00'), ['DANIEL ORTEGA', 'ANA MARTÍN'], 'Daniel ya no sustituye a nadie');
  assert.deepEqual(plan.sobran.map((s) => [s.docente, s.turno, s.quitado]), [['Carmen Gil', 'tarde', false], ['Ana Martín', 'noche', true]]);
  // Decidir lo contrario
  const otro = P.planificar(await P.abrirParte('x.docx', bytes, xml), ctx, w, new Map([[plan.sobran[1].clave, false]]));
  assert.deepEqual(otro.cambios.find((c) => c.fila === 'GUARDIA' && c.hora.startsWith('19:05'))!.lineas, ['ANA MARTÍN', 'HUGO RIVAS', '(PERSONA X)', 'FERNANDO LEÓN']);
  // Se escribe y, al leerlo de nuevo, ya no hay nada que cambiar
  P.aplicar(parte, plan);
  const nuevo = await P.abrirParte('n.docx', await P.guardarParte(parte, xml), xml);
  assert.equal(nuevo.fecha, '2026-12-14');
  const otra = P.planificar(nuevo, ctx, w);
  assert.deepEqual(otra.cambios.map((c) => c.fila + c.hora), []);
  assert.equal(P.nombreNuevo('ffd05d5a-1.LUNES_07-12.docx', '2026-12-14'), '1.LUNES_14-12.docx');
  assert.equal(P.nombreNuevo('Parte martes.odt', '2026-12-15'), 'Parte martes_15-12.odt');
  const vista = P.vista(nuevo, otra, ctx);
  assert.equal(vista.length, 2);
  assert.ok(vista[1].filas.find((f) => f.etiqueta === '2º PELUQUERÍA')!.tuya);
});

test('parte: aprende lo que falta', async () => {
  const P = await import('./parte.ts');
  const S = await import('./sincronizar.ts');
  const datos = datosDemo();
  datos.docentes.find((d) => d.id === 'bru')!.nombreParte = '';
  datos.docentes.find((d) => d.id === 'car')!.nombre = 'Carmen Gil Pérez';
  datos.grupos[0].modulos[1].aula = '';
  const parte = await P.abrirParte('lunes.docx', await docx([lunesTarde, lunesNoche]), await xmlNode());
  const r = S.revisar([S.leerParte(parte)], datos);
  const t = (id: string) => r.propuestas.find((p) => p.id === id)?.titulo;
  assert.equal(t('no|bru'), 'Bruno Díaz sale en el parte como «BRUNO DÍAZ»');
  assert.equal(t('no|car'), '«Carmen Gil Pérez» pasa a llamarse «Carmen Gil», como en el parte');
  assert.equal(t('no|ana'), undefined, 'ya se llama como en el parte');
  const aula = r.propuestas.find((p) => p.id === 'gt|g1|0|20:00')!;
  assert.ok(aula.marcada, 'el aula que falta se rellena');
  const c = S.aplicarPropuestas(datos, r.propuestas, new Set([aula.id]));
  assert.equal(c.grupos[0].modulos.find((m) => m.id === 'm2')!.aula, '1', 'en el mismo módulo, sin partirlo');
});

// ---------- Volcar los partes enteros en la app ----------

const lunesManana = [
  ['TURNO DE MAÑANA', 'DÍA: LUNES', 'FECHA :07-12-2026'],
  ['LECTIVAS', 'AULA', '8:00 – 8:55', '', 'AULA', '8:55 – 9:50', '', 'AULA', '9:50 – 10:45', ''],
  ['1º A ALGO DE MAÑANA', 'T1E', 'DPA / LUCÍA / VEGA', '', 'T1E', 'DPA / LUCÍA  / VEGA', '', '3 / 4', 'IMH / LUCÍA VEGA / MARIO PAZ', ''],
  ['GUARDIA', '', 'LUCÍA VEGA', '', '', 'MARIO PAZ / (JUANA RGUEZ)', '', '', 'MARIO PAZ / (JUANA RODRÍGUEZ)', ''],
];

test('sincronizar: personas de una celda', async () => {
  const S = await import('./sincronizar.ts');
  const n = (l: string[], c = true) => S.personasDe(l, c).map((x) => x.nombre + (x.sustituye ? ' (' + x.sustituye + ')' : ''));
  assert.deepEqual(n(['ROSA ELENA', 'VIDAL']), ['ROSA ELENA VIDAL']);
  assert.deepEqual(n(['BRUNO', 'DÍAZ', 'ELENA', 'SUÁREZ']), ['BRUNO DÍAZ', 'ELENA SUÁREZ']);
  assert.deepEqual(n(['NURIA SOTO', 'INÉS DE LA CRUZ']), ['NURIA SOTO', 'INÉS DE LA CRUZ']);
  assert.deepEqual(n(['M.ª', 'LUISA', 'PRADO']), ['M.ª LUISA PRADO']);
  assert.deepEqual(n(['LAURA SOL', '(CONCHA RGUEZ)']), ['LAURA SOL (CONCHA RGUEZ)']);
  assert.deepEqual(n(['CARMEN GIL (N)', 'PEPE (ANA)'], false), ['CARMEN GIL', 'PEPE (ANA)']);
});

test('sincronizar: vuelca docentes, grupos y guardias, y la segunda vez no hay nada', async () => {
  const P = await import('./parte.ts');
  const S = await import('./sincronizar.ts');
  const xml = await xmlNode();
  const datos = datosDemo();
  const parte = await P.abrirParte('lunes.docx', await docx([lunesManana, lunesTarde, lunesNoche]), xml);
  const r = S.revisar([S.leerParte(parte)], datos);
  const por = (id: string) => r.propuestas.find((p) => p.id === id);
  // Docentes nuevos: los de la noche son tuyos; los de la mañana y la tarde, del centro
  const alguien = r.propuestas.find((p) => p.titulo.startsWith('Añadir a Alguien de Fuera'))!;
  assert.equal(alguien.seccion, 'nuevos');
  const lucia = r.propuestas.find((p) => p.titulo.startsWith('Añadir a Lucía Vega'))!;
  assert.equal(lucia.seccion, 'centro');
  const mario = r.propuestas.find((p) => p.titulo.startsWith('Añadir a Mario Paz'))!;
  assert.match(mario.titulo, /sustituye a Juana Rodríguez/, '«RGUEZ» es la forma corta de «RODRÍGUEZ»');
  assert.equal(r.propuestas.filter((p) => p.titulo.startsWith('Añadir a Juana')).length, 0);
  // Grupos nuevos con su horario y el grupo de la noche que no estaba
  const manana = por('ga|manana|1AALGODEMANANA')!;
  assert.equal(manana.seccion, 'centro');
  assert.ok(manana.necesita.includes(lucia.id), 'necesita a sus docentes');
  assert.equal(por('ga|noche|OTROGRUPO')!.seccion, 'grupos');
  // Guardias: Ana sale a las 19:05 y la app la tiene a otras horas: no se marca sola
  const ana = por('h|ana|0|GUARDIA')!;
  assert.equal(ana.marcada, false);
  // La tabla de la noche de este parte acaba a las 20:55: lo de después no se toca
  assert.equal(ana.titulo, 'Ana Martín · guardia del lunes: 20:00–20:55 → 19:05–20:00');
  assert.ok(ana.detalle.some((x) => x.includes('21:50–22:45 el parte no dice nada')));
  assert.equal(por('h|dan|0|PERMANENCIA'), undefined, 'su permanencia de las 21:50 no sale en el parte');
  // Aplicar todo y volver a revisar: ya no hay nada que proponer
  const c = S.aplicarPropuestas(datos, r.propuestas, new Set(r.propuestas.map((p) => p.id)));
  const d2 = { ...datos, docentes: [...datos.docentes.filter((x) => !c.docentes.some((y) => y.id === x.id)), ...c.docentes], grupos: [...datos.grupos.filter((x) => !c.grupos.some((y) => y.id === x.id)), ...c.grupos] };
  const g = d2.grupos.find((x) => x.nombreParte === '1º A ALGO DE MAÑANA')!;
  assert.equal(g.nombre, '1º A Algo de Mañana');
  assert.ok(g.delCentro);
  assert.deepEqual(g.modulos.map((m) => m.codigo + ' ' + m.aula + ' ' + m.franjas.map((f) => g.franjas.find((x) => x.id === f)!.ini).join()), ['DPA T1E 08:00', 'IMH 3 / 4 09:50'], 'dos horas seguidas, un módulo');
  assert.equal(g.franjas[0].horas, 2);
  assert.deepEqual(d2.docentes.find((x) => x.id === 'ana')!.horas.filter((h) => h.dia === 0 && h.desde === '2026-12-07').map((h) => h.ini + '–' + h.fin),
    ['19:05–20:00', '21:50–22:45'], 'cambia lo del parte y se queda lo de fuera');
  const r2 =S.revisar([S.leerParte(parte)], d2);
  assert.deepEqual(r2.propuestas.map((p) => p.titulo), []);
  // El parte de la noche sigue sin tocar a los del centro
  const ctx = new Contexto(d2);
  const plan = P.planificar(await P.abrirParte('lunes.docx', await docx([lunesManana, lunesTarde, lunesNoche]), xml), ctx, ctx.cal.semanaDe('2026-12-07'));
  // Solo cambia lo que el propio parte dice: Daniel sustituye a alguien (sale así en la guardia)
  assert.deepEqual(plan.cambios.filter((x) => x.tipo !== 'fecha').map((x) => x.fila + ' ' + x.hora + ' ' + x.lineas.join('/')),
    ['2º PELUQUERÍA 18:10–19:05 CRM/DANIEL ORTEGA/(OTRA PERSONA)', '2º PELUQUERÍA 19:05–20:00 CRM/DANIEL ORTEGA/(OTRA PERSONA)']);
  assert.deepEqual(plan.sobran, []);
});

test('sincronizar: cambiar un tramo desde una semana', async () => {
  const S = await import('./sincronizar.ts');
  const { moduloEn } = await import('./calculo.ts');
  const g = { id: 'g', nombre: 'G', nombreParte: 'G', dias: [0, 1], franjas: [{ id: 'f1', ini: '18:10', fin: '20:00', horas: 2 }], modulos: [
    { id: 'a', codigo: 'AAA', docentes: ['x'], aula: '1', desde: '2026-09-17', hasta: '2027-06-11', franjas: ['f1'] },
    { id: 'c', codigo: 'CCC', docentes: ['x'], aula: '1', desde: '2027-02-01', hasta: '2027-06-11', franjas: ['f1'], dias: [0] }] };
  g.modulos[0].hasta = '2027-01-31';
  S.ponerTramo(g, 0, '2026-12-09', '18:10', '19:05', { codigo: 'BBB', ids: ['y'], aula: '2', n: 1 }, { inicio: '2026-09-17', fin: '2027-06-11' });
  const en = (f: string, dia: number, ini: string, fin: string) => moduloEn(g, f, dia, ini, fin)?.codigo;
  assert.equal(en('2026-11-30', 0, '18:10', '19:05'), 'AAA', 'lo de antes no cambia');
  assert.equal(en('2026-12-07', 0, '18:10', '19:05'), 'BBB', 'desde el lunes de esa semana');
  assert.equal(en('2026-12-07', 0, '19:05', '20:00'), 'AAA', 'el resto del tramo sigue igual');
  assert.equal(en('2026-12-08', 1, '18:10', '20:00'), 'AAA', 'los otros días, también');
  assert.equal(en('2027-02-01', 0, '18:10', '19:05'), 'CCC', 'lo ya previsto se respeta');
  assert.equal(g.modulos.find((m) => m.codigo === 'BBB')!.hasta, '2027-01-31');
});

test('sincronizar: dos fichas de la misma persona se juntan', async () => {
  const P = await import('./parte.ts');
  const S = await import('./sincronizar.ts');
  const datos = datosDemo();
  datos.docentes.push({ id: 'ana2', nombre: 'ANA MARTÍN', nombreParte: 'ANA MARTÍN', minimo: 0, horas: [
    { id: 'x1', tipo: 'gua', dia: 1, ini: '18:10', fin: '19:05' }, { id: 'x2', tipo: 'gua', dia: 0, ini: '21:50', fin: '22:45' }] });
  datos.grupos[0].modulos[0].docentes = ['ana2'];
  const parte = await P.abrirParte('lunes.docx', await docx([lunesTarde, lunesNoche]), await xmlNode());
  const r = S.revisar([S.leerParte(parte)], datos);
  const jn = r.propuestas.find((p) => p.id === 'jn|ana2')!;
  assert.ok(jn.marcada, 'mismo nombre: se marca sola');
  assert.ok(!r.propuestas.some((p) => p.id === 'gt|g1|0|18:10'), 'su módulo cuenta como de la buena');
  assert.ok(!r.avisos.some((a) => a.includes('ANA MARTÍN')), 'no sale como ausente');
  const c = S.aplicarPropuestas(datos, r.propuestas, new Set([jn.id]));
  assert.deepEqual(c.borrarDocentes, ['ana2']);
  const ana = c.docentes.find((d) => d.id === 'ana')!;
  assert.ok(ana.horas.some((h) => h.dia === 1 && h.ini === '18:10' && !h.hasta), 'el martes no hay parte: se queda');
  assert.ok(ana.horas.some((h) => h.dia === 0 && h.ini === '21:50' && h.hasta === '2026-12-06'), 'el lunes lo dice el parte desde esa semana');
  assert.deepEqual(c.grupos.find((g) => g.id === 'g1')!.modulos[0].docentes, ['ana']);
});

test('fechas guardadas con otro formato se arreglan al cargar (en Mac rompían la pantalla Semana)', () => {
  assert.equal(fechaISO('2026-12-14'), '2026-12-14');
  assert.equal(fechaISO('2026-12-1'), '2026-12-01');
  assert.equal(fechaISO('2026/9/7'), '2026-09-07');
  assert.equal(fechaISO('14/12/2026'), '2026-12-14');
  assert.equal(fechaISO('7-9-26'), '2026-09-07');
  assert.equal(fechaISO('2026-12-14T00:00:00.000Z'), '2026-12-14');
  assert.equal(fechaISO('2026-02-30'), '');
  assert.equal(fechaISO('mañana'), '');
  assert.equal(fechaISO(null), '');
  const d = datosDemo();
  const m = d.grupos[0].modulos[0];
  m.desde = '2026-12-1'; m.hasta = 'nunca';
  const h = d.docentes[0].horas[0];
  h.desde = '14/12/2026'; h.hasta = '???';
  sanear(d);
  assert.equal(m.desde, '2026-12-01');
  assert.equal(m.hasta, d.config.curso.fin, 'sin fecha de fin que se entienda: hasta el final del curso');
  assert.equal(h.desde, '2026-12-14');
  assert.ok(!('hasta' in h), 'una hora sin fin que se entienda vale hasta el final');
  const c = new Contexto(d);
  for (let w = 0; w < c.cal.semanas.length; w++) for (const x of cambiosSemana(c, w)) assert.match(x.fecha, /^\d{4}-\d{2}-\d{2}$/);
});

test('un módulo cerrado en domingo acaba el último día que tiene clase (antes rompía Semana)', () => {
  const d = datosDemo();
  const c0 = new Contexto(d);
  const g = d.grupos[0], m = g.modulos[0];
  const w = 14, s = c0.semana(w);
  m.hasta = s.domingo; // así lo deja aprobar un parte de la semana siguiente
  m.dias = [2];
  const cs = cambiosSemana(new Contexto(d), w).filter((x) => x.m.id === m.id);
  assert.deepEqual(cs.map((x) => x.que + ' ' + x.fecha), ['acaba ' + s.dias[2]], 'el miércoles, su último día de clase');
  m.desde = addDays(c0.semana(w + 1).lunes, -2); // empieza un sábado: sale la semana siguiente, el miércoles
  m.hasta = d.config.curso.fin;
  assert.deepEqual(cambiosSemana(new Contexto(d), w).filter((x) => x.m.id === m.id), []);
  assert.deepEqual(cambiosSemana(new Contexto(d), w + 1).filter((x) => x.m.id === m.id).map((x) => x.que + ' ' + x.fecha), ['empieza ' + c0.semana(w + 1).dias[2]]);
});
