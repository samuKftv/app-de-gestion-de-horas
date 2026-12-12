// Cálculos: el horario de un docente en una semana, sus horas, choques y el cuadrante de guardias.
import { addDays, Calendario, dow, type Semana } from './curso.ts';
import { aMin, chocan, horasTramo, sesionesNoche, type Sesion } from './horario.ts';
import { aulasDe, diasModulo, nombresCortos, nuevoId, type Datos, type Docente, type Grupo, type Hora, type Modulo, type TipoHora } from './modelo.ts';

export interface Bloque {
  key: string;
  tipo: string;
  dia: number;
  ini: string;
  fin: string;
  horas: number;
  titulo: string;
  detalle: string;
  fijo: boolean; // módulos y RD: no se arrastran
  horaId?: string;
  solo?: boolean;
  empieza?: boolean;
  termina?: boolean;
  festivo?: string;
  moduloId?: string;
  grupoId?: string;
}

export interface SemanaDocente {
  bloques: Bloque[];
  total: number;
  porTipo: Record<string, number>;
  extras: { tipo: string; horas: number; descripcion: string }[];
}

/** Todo lo calculado a partir de los datos (se rehace cuando cambian). */
export class Contexto {
  readonly cal: Calendario;
  readonly tipos: Map<string, TipoHora>;
  readonly datos: Datos;
  constructor(datos: Datos) {
    this.datos = datos;
    this.cal = new Calendario(datos.config.curso);
    this.tipos = new Map(datos.config.tipos.map((t) => [t.id, t]));
  }
  private _porId?: Map<string, Docente>;
  private _cortos?: Map<string, string>;
  get periodos() { return this.datos.config.periodos; }
  docente(id: string) { return (this._porId ??= new Map(this.datos.docentes.map((d) => [d.id, d]))).get(id); }
  /** Nombre corto que no se confunde con el de otro docente. */
  corto(id: string) { return (this._cortos ??= nombresCortos(this.datos.docentes)).get(id) || this.docente(id)?.nombre || '?'; }
  tipo(id: string): TipoHora { return this.tipos.get(id) || { id, nombre: id, color: 'var(--line2)', cuenta: true, parte: '' }; }
  semana(w: number): Semana { return this.cal.semanas[Math.max(0, Math.min(this.cal.semanas.length - 1, w))]; }
}

export const vigente = (h: { desde?: string; hasta?: string }, s: Semana) =>
  (!h.desde || h.desde <= s.domingo) && (!h.hasta || h.hasta >= s.lunes);

/** Módulos que imparte un docente (con su grupo). */
export function modulosDe(ctx: Contexto, id: string): { m: Modulo; g: Grupo }[] {
  const out: { m: Modulo; g: Grupo }[] = [];
  for (const g of ctx.datos.grupos) for (const m of g.modulos) if (m.docentes.includes(id)) out.push({ m, g });
  return out;
}

export function semanaDocente(ctx: Contexto, d: Docente, w: number): SemanaDocente {
  const s = ctx.semana(w);
  const bloques: Bloque[] = [];
  // Módulos, sacados del horario de los grupos
  for (const { m, g } of modulosDe(ctx, d.id)) {
    for (const dia of diasModulo(g, m)) {
      const fecha = s.dias[dia];
      if (!fecha || fecha < m.desde || fecha > m.hasta) continue;
      for (const fid of m.franjas) {
        const f = g.franjas.find((x) => x.id === fid);
        if (!f) continue;
        bloques.push({
          key: m.id + fid + dia, tipo: 'mod', dia, ini: f.ini, fin: f.fin, horas: f.horas || horasTramo(ctx.periodos, dia, f.ini, f.fin),
          titulo: m.codigo, detalle: g.nombre + (m.aula ? ' · ' + m.aula : ' · sin aula'), fijo: true,
          empieza: fecha === m.desde, termina: fecha === m.hasta, festivo: ctx.cal.lectivo(fecha) ? undefined : ctx.cal.motivo(fecha),
          moduloId: m.id, grupoId: g.id,
        });
      }
    }
  }
  // Sesiones fijas para todos (RD)
  for (const p of ctx.periodos) {
    if (!p.fija) continue;
    const fecha = s.dias[p.dia];
    if (!ctx.cal.enCurso(fecha)) continue;
    bloques.push({ key: 'fija' + p.id, tipo: p.fija, dia: p.dia, ini: p.ini, fin: p.fin, horas: 1, titulo: ctx.tipo(p.fija).nombre, detalle: 'Fija para todos', fijo: true,
      festivo: ctx.cal.lectivo(fecha) ? undefined : ctx.cal.motivo(fecha) });
  }
  // Horas puestas a mano
  for (const h of d.horas) {
    if (!vigente(h, s)) continue;
    const t = ctx.tipo(h.tipo);
    bloques.push({ key: h.id, tipo: h.tipo, dia: h.dia, ini: h.ini, fin: h.fin, horas: horasTramo(ctx.periodos, h.dia, h.ini, h.fin),
      titulo: t.nombre, detalle: h.nota || '', fijo: false, horaId: h.id, solo: h.solo,
      festivo: ctx.cal.lectivo(s.dias[h.dia]) ? undefined : ctx.cal.motivo(s.dias[h.dia]) });
  }
  bloques.sort((a, b) => a.dia - b.dia || a.ini.localeCompare(b.ini));
  const porTipo: Record<string, number> = {};
  let total = 0;
  for (const b of bloques) {
    porTipo[b.tipo] = (porTipo[b.tipo] || 0) + b.horas;
    if (ctx.tipo(b.tipo).cuenta) total += b.horas;
  }
  const extras = (d.extras || []).filter((e) => vigente(e, s)).map((e) => ({ tipo: e.tipo, horas: e.horas, descripcion: e.descripcion }));
  for (const e of extras) {
    porTipo[e.tipo] = (porTipo[e.tipo] || 0) + e.horas;
    if (ctx.tipo(e.tipo).cuenta) total += e.horas;
  }
  return { bloques, total, porTipo, extras };
}

/** ¿Puede el docente estar en ese tramo esa semana? Devuelve el motivo si no. */
export function hueco(ctx: Contexto, d: Docente, w: number, dia: number, ini: string, fin: string, ignorar?: string[]): string | null {
  const s = ctx.semana(w);
  if (dia === 4 && fin > '20:00') return 'El viernes no hay noche';
  for (const b of semanaDocente(ctx, d, w).bloques) {
    if (b.dia !== dia || (b.horaId && ignorar?.includes(b.horaId))) continue;
    if (chocan(b.ini, b.fin, ini, fin)) return d.nombre.split(' ')[0] + ' tiene ' + b.titulo + ' a esa hora';
  }
  if (!s.dias[dia]) return 'Fuera del curso';
  return null;
}

/** Choques de un docente en las semanas siguientes (para avisar al cambiar «en adelante»). */
export function primerChoque(ctx: Contexto, d: Docente, desde: number): { w: number; texto: string } | null {
  for (let w = desde; w < ctx.cal.semanas.length; w++) {
    const bs = semanaDocente(ctx, d, w).bloques;
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i], b = bs[j];
      if (a.dia === b.dia && chocan(a.ini, a.fin, b.ini, b.fin) && (a.horaId || b.horaId))
        return { w, texto: (a.horaId ? a.titulo : b.titulo) + ' choca con ' + (a.horaId ? b.titulo : a.titulo) };
    }
  }
  return null;
}

// ---------- Cambios con alcance ----------

export type Alcance = 'semana' | 'adelante';
export type Posicion = Pick<Hora, 'dia' | 'ini' | 'fin'> & Partial<Pick<Hora, 'tipo' | 'nota'>>;

const limpio = (h: Hora): Hora => {
  const o: Hora = { ...h };
  for (const k of Object.keys(o) as (keyof Hora)[]) if (o[k] === undefined) delete o[k];
  return o;
};

/**
 * Sustituye una hora por otras (ninguna = quitarla, una = moverla, varias = partirla)
 * a partir de la semana `s`. Con «semana» solo cambia esa semana; con «adelante»,
 * desde esa semana hasta el final de su vigencia. Lo anterior a esa semana no se toca.
 */
export function reemplazar(horas: Hora[], horaId: string, nuevas: Posicion[], s: Semana, alcance: Alcance): Hora[] {
  const h = horas.find((x) => x.id === horaId);
  if (!h) return horas;
  const out: Hora[] = [];
  const antes = !h.desde || h.desde < s.lunes;
  if (antes) out.push({ ...h, hasta: addDays(s.lunes, -1) });
  const sigLunes = addDays(s.lunes, 7);
  if (alcance === 'adelante') {
    for (const n of nuevas) out.push({ ...h, ...n, id: antes ? nuevoId() : h.id, desde: s.lunes, hasta: h.hasta, solo: h.solo });
  } else {
    for (const n of nuevas) out.push({ ...h, ...n, id: nuevoId(), desde: s.lunes, hasta: s.domingo, solo: true });
    if (!h.hasta || h.hasta >= sigLunes) out.push({ ...h, id: antes || nuevas.length ? nuevoId() : h.id, desde: sigLunes });
  }
  // Ids únicos si se parte en varias
  const vistos = new Set<string>();
  const res = out.map((x) => { if (vistos.has(x.id)) x = { ...x, id: nuevoId() }; vistos.add(x.id); return limpio(x); });
  return horas.flatMap((x) => (x.id === horaId ? res : [x])).filter((x) => !x.desde || !x.hasta || x.desde <= x.hasta);
}

/** Añade una hora nueva desde la semana `s` (solo esa semana o en adelante). */
export function anadir(horas: Hora[], p: Posicion & { tipo: string }, s: Semana, alcance: Alcance): Hora[] {
  const h: Hora = alcance === 'semana'
    ? { id: nuevoId(), tipo: p.tipo, dia: p.dia, ini: p.ini, fin: p.fin, desde: s.lunes, hasta: s.domingo, solo: true }
    : { id: nuevoId(), tipo: p.tipo, dia: p.dia, ini: p.ini, fin: p.fin, desde: s.lunes };
  return [...horas, limpio(h)];
}

/** Quita una sesión de una hora que dura varias: devuelve los trozos que quedan. */
export function sinSesion(h: Hora, ses: { ini: string; fin: string }, periodos: Parameters<typeof horasTramo>[0]): Posicion[] {
  const out: Posicion[] = [];
  if (h.ini < ses.ini) out.push({ dia: h.dia, ini: h.ini, fin: ses.ini });
  if (ses.fin < h.fin) out.push({ dia: h.dia, ini: ses.fin, fin: h.fin });
  return out.filter((p) => horasTramo(periodos, p.dia, p.ini, p.fin) > 0);
}

// ---------- Cuadrante de guardias de la noche ----------

export interface Puesto { docente: Docente; hora: Hora; tipo: 'gua' | 'oc' | string; seccion: 'GUARDIA' | 'PERMANENCIA' }
export interface Celda { dia: number; ses: Sesion; guardias: Puesto[]; permanencias: Puesto[] }

/** Quién está de guardia y de permanencia en cada sesión de la noche, de lunes a jueves. */
export function cuadranteNoche(ctx: Contexto, w: number): Celda[][] {
  const s = ctx.semana(w);
  const dias: Celda[][] = [];
  for (let dia = 0; dia < 4; dia++) {
    const fila: Celda[] = sesionesNoche(ctx.periodos, dia).map((ses) => ({ dia, ses, guardias: [], permanencias: [] }));
    for (const d of ctx.datos.docentes) for (const h of d.delCentro ? [] : d.horas) {
      if (h.dia !== dia || !vigente(h, s)) continue;
      const sec = ctx.tipo(h.tipo).parte;
      if (sec !== 'GUARDIA' && sec !== 'PERMANENCIA') continue;
      for (const c of fila) if (h.ini <= c.ses.ini && h.fin >= c.ses.fin)
        (sec === 'GUARDIA' ? c.guardias : c.permanencias).push({ docente: d, hora: h, tipo: h.tipo, seccion: sec });
    }
    dias.push(fila);
  }
  return dias;
}

/** Módulo que da un grupo una fecha (día `dia`) en un tramo de horas (el de una franja o una columna del parte). */
export function moduloEn(g: Grupo, fecha: string, dia: number, ini: string, fin: string, margen = 5): Modulo | null {
  return g.modulos.find((m) => m.desde <= fecha && fecha <= m.hasta && diasModulo(g, m).includes(dia) && m.franjas.some((fid) => {
    const f = g.franjas.find((x) => x.id === fid);
    return f && aMin(f.ini) <= aMin(ini) + margen && aMin(f.fin) >= aMin(fin) - margen;
  })) || null;
}

/** ¿Coinciden dos módulos del mismo grupo en algún día, franja y fecha? */
export function sePisan(g: Grupo, a: Modulo, b: Modulo): boolean {
  if (a.id === b.id || a.desde > b.hasta || b.desde > a.hasta) return false;
  if (!diasModulo(g, a).some((d) => diasModulo(g, b).includes(d))) return false;
  const fr = (m: Modulo) => m.franjas.map((id) => g.franjas.find((f) => f.id === id)).filter(Boolean) as { ini: string; fin: string }[];
  return fr(a).some((x) => fr(b).some((y) => aMin(x.ini) < aMin(y.fin) && aMin(y.ini) < aMin(x.fin)));
}

/** Aulas ocupadas un día de la semana `w`: cada clase con su hora, grupo y módulo. */
export interface Ocupacion { aula: string; ini: string; fin: string; grupo: Grupo; modulo: Modulo }
export function ocupacion(ctx: Contexto, w: number, dia: number): Ocupacion[] {
  const fecha = ctx.semana(w).dias[dia];
  const out: Ocupacion[] = [];
  if (!fecha) return out;
  for (const g of ctx.datos.grupos) for (const m of g.modulos) {
    if (m.desde > fecha || m.hasta < fecha || !diasModulo(g, m).includes(dia)) continue;
    for (const fid of m.franjas) {
      const f = g.franjas.find((x) => x.id === fid);
      if (f) for (const aula of aulasDe(m.aula)) out.push({ aula, ini: f.ini, fin: f.fin, grupo: g, modulo: m });
    }
  }
  return out;
}

/** Cambios de módulo (empiezan o acaban) en una semana. */
export function cambiosSemana(ctx: Contexto, w: number): { g: Grupo; m: Modulo; que: 'empieza' | 'acaba'; fecha: string }[] {
  const s = ctx.semana(w);
  const out: { g: Grupo; m: Modulo; que: 'empieza' | 'acaba'; fecha: string }[] = [];
  const { inicio, fin } = ctx.datos.config.curso;
  // El primer y el último día de clase (un módulo que se cierra «el domingo» acaba el viernes de antes)
  const dentro = (f: string | null) => !!f && f >= s.lunes && f <= s.viernes;
  for (const g of ctx.datos.grupos) for (const m of g.delCentro ? [] : g.modulos) {
    const ds = diasModulo(g, m);
    const clase = (desde: string, paso: 1 | -1) => {
      for (let i = 0, f = desde; i < 7; i++, f = addDays(f, paso)) if (f >= m.desde && f <= m.hasta && ds.includes(dow(f))) return f;
      return null;
    };
    const a = m.desde > inicio ? clase(m.desde, 1) : null, b = m.hasta < fin ? clase(m.hasta, -1) : null;
    if (dentro(a)) out.push({ g, m, que: 'empieza', fecha: a! });
    if (dentro(b)) out.push({ g, m, que: 'acaba', fecha: b! });
  }
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
}
