// Lee los partes enteros (mañana, tarde y noche) y propone lo que la app necesita para estar al día:
// el profesorado con su nombre del parte y a quién sustituye, los grupos con sus módulos y aulas,
// y las guardias y permanencias. No se cambia nada hasta que se aprueba.
// Lo de la noche es tuyo; lo de la mañana y la tarde queda «del centro», para consultar.
import { vigente } from './calculo.ts';
import { addDays, mondayOf, type Semana } from './curso.ts';
import { aHora, aMin, DIAS, hm, type Turno } from './horario.ts';
import { aulasDe, clon, diasModulo, nombrePropio, nuevoId, NOMBRE_TURNO, turnoGrupo, type Datos, type Docente, type Franja, type Grupo, type Hora, type Modulo } from './modelo.ts';
import { celdaAulaDe, claveTxt, codigoParte, esGuion, estructura, FILAS, nombreGrupo, parecidos, type ParteAbierto, type Seccion } from './parte.ts';

// ---------- Lectura de un parte ----------

export interface NombreLeido { nombre: string; sustituye: string }
export interface CeldaLeida { ini: string; fin: string; codigo: string; personas: NombreLeido[]; aula: string }
/** Una fila de grupo de un turno, un día: sus clases hora a hora (código vacío: no hay clase). */
export interface FilaLeida { turno: Turno; etiqueta: string; clave: string; dia: number; fecha: string; celdas: CeldaLeida[] }
export interface PuestoLeido { turno: Turno; seccion: Seccion; dia: number; fecha: string; ini: string; fin: string; persona: NombreLeido }
/** Las horas que tiene cada fila GUARDIA o PERMANENCIA del parte (lo de fuera, el parte no lo dice). */
export interface TramoLeido { dia: number; seccion: Seccion; ini: string; fin: string }
export interface Lectura { filas: FilaLeida[]; puestos: PuestoLeido[]; fechas: Map<number, string>; cubre: TramoLeido[] }

const ABREV = /^(M\.?\s*ª\.?|MA\.|DE|DEL|LA|LAS|LOS|Y)$/i;
const palabras = (l: string) => l.split(/\s+/).filter((w) => w && !ABREV.test(w)).length;

/**
 * Las personas de una celda. En las clases los nombres suelen ir partidos («ROSA ELENA» / «VIDAL»);
 * en guardia y permanencia, uno por línea. Lo que va entre paréntesis es a quién sustituye.
 */
export function personasDe(lineas: string[], clase: boolean): NombreLeido[] {
  const ls = lineas.map((l) => (l || '').replace(/\s+/g, ' ').trim()).filter((l) => l && !esGuion(l));
  const out: NombreLeido[] = [];
  let cur = '';
  const cerrar = () => { if (cur) out.push({ nombre: cur, sustituye: '' }); cur = ''; };
  const sust = (t: string) => {
    t = t.replace(/^\(|\)$/g, '').trim();
    if (t.replace(/[^\p{L}]/gu, '').length <= 2) return; // notas como «(N)»
    cerrar();
    const u = out[out.length - 1];
    if (u && !u.sustituye) u.sustituye = t;
  };
  ls.forEach((l, i) => {
    if (l.startsWith('(')) return sust(l);
    const m = l.match(/^([^()]*?)\s*(\([^)]*\)?)\s*$/); // «PEPE (ANA)» en una sola línea
    const n = (m ? m[1] : l).trim();
    if (n) {
      if (!cur) cur = n;
      else {
        const sig = ls[i + 1];
        const sigSola = !!sig && !sig.startsWith('(') && palabras(sig) === 1;
        const unir = palabras(cur) <= 1 || (clase && palabras(n) === 1 && !sigSola);
        if (unir) cur += ' ' + n; else { cerrar(); cur = n; }
      }
    }
    if (m) sust(m[2]);
  });
  cerrar();
  return out;
}

/** Todo lo que dice un parte: las clases de cada grupo y quién está de guardia y de permanencia. */
export function leerParte(P: ParteAbierto): Lectura {
  const res: Lectura = { filas: [], puestos: [], fechas: new Map(), cubre: [] };
  if (P.dia == null || !P.fecha) return res;
  const dia = P.dia, fecha = P.fecha;
  res.fechas.set(dia, fecha);
  const filas = new Map<string, FilaLeida>();
  for (const T of estructura(P)) {
    if (!T.turno) continue;
    const turno = T.turno;
    for (const fila of T.filas) {
      if (!fila.length) continue;
      const etiqueta = P.lineas(fila[0]).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
      const clave = claveTxt(etiqueta);
      if (!clave || clave === 'LECTIVAS' || clave === 'AULA') continue;
      const sec = FILAS[clave];
      if (sec) for (const col of T.cols) res.cubre.push({ dia, seccion: sec, ini: col.ini, fin: col.fin });
      for (const col of T.cols) {
        const celda = fila[col.j];
        if (!celda || P.cubierta(celda)) continue;
        const lineas = P.lineas(celda).filter((l) => l && !esGuion(l));
        if (sec) {
          for (const persona of personasDe(lineas, false)) res.puestos.push({ turno, seccion: sec, dia, fecha, ini: col.ini, fin: col.fin, persona });
          continue;
        }
        const k = turno + '|' + clave;
        let f = filas.get(k);
        if (!f) { f = { turno, etiqueta, clave, dia, fecha, celdas: [] }; filas.set(k, f); }
        if (f.celdas.some((c) => c.ini === col.ini)) continue;
        const ca = celdaAulaDe(P, fila, col.j);
        const aula = ca && lineas.length ? P.lineas(ca).filter((l) => l && !esGuion(l)).join(' / ') : '';
        f.celdas.push({ ini: col.ini, fin: col.fin, codigo: lineas.length ? codigoParte(lineas[0]) : '', personas: lineas.length ? personasDe(lineas.slice(1), true) : [], aula });
      }
    }
  }
  for (const f of filas.values()) { f.celdas.sort((a, b) => aMin(a.ini) - aMin(b.ini)); res.filas.push(f); }
  return res;
}

// ---------- Personas: juntar las formas de escribir a cada una y buscarla en la app ----------

export interface Persona {
  clave: string;
  nombre: string; // como sale más veces en el parte
  variantes: Map<string, number>;
  sustituye: string;
  veces: number;
  noche: boolean;
  docente: Docente | null; // la ficha de la app que le corresponde
  por: 'nombre' | 'puesto' | 'nuevo';
  id: string;
}

const mejorTexto = (m: Map<string, number>) =>
  [...m.entries()].sort((a, b) => b[1] - a[1] || +a[0].endsWith('.') - +b[0].endsWith('.') || b[0].length - a[0].length)[0]?.[0] || '';
const PARTICULAS = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'Y']);
const fichas = (s: string) => (s || '').replace(/-/g, ' ').split(/\s+/).map(claveTxt).filter((w) => w && !PARTICULAS.has(w));
/** «RGUEZ» es «RODRÍGUEZ», «GLEZ» es «GONZÁLEZ», «FCO» es «FRANCISCO»… */
const abrevia = (a: string, b: string) => {
  if (a.length > 5 || b.length - a.length < 2 || a[0] !== b[0] || a[a.length - 1] !== b[b.length - 1]) return false;
  let i = 0;
  for (const c of b) if (c === a[i]) i++;
  return i === a.length;
};
/** ¿Es el mismo nombre con alguna palabra abreviada? (las demás, iguales) */
const abreviado = (x: string, y: string) => {
  const a = fichas(x), b = fichas(y);
  if (a.length !== b.length || a.length < 2) return false;
  let iguales = 0, cortas = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) { if (a[i].length >= 3) iguales++; continue; }
    if (abrevia(a[i], b[i]) || abrevia(b[i], a[i])) { cortas++; continue; }
    return false;
  }
  return iguales > 0 && cortas > 0;
};
/** El texto que más sale de los que no son abreviatura de otro («FCO» → «FRANCISCO»). */
const textoEntero = (m: Map<string, number>) => {
  const vs = [...m.keys()];
  const enteros = new Map([...m].filter(([v]) => !vs.some((u) => u !== v && claveTxt(u).length > claveTxt(v).length && (claveTxt(u).startsWith(claveTxt(v)) || abreviado(v, u)))));
  return mejorTexto(enteros.size ? enteros : m);
};
const clavesApp = (d: Docente) => [...new Set([d.nombreParte, d.nombre, ...(d.otrosNombres || [])].map((x) => claveTxt(x || '')).filter((k) => k.length >= 3))];
/** ¿Es el mismo nombre? Igual, uno dentro del otro (si son largos) o con una letra de diferencia. */
const casan = (a: string, b: string, ta = '', tb = '') => {
  if (!a || !b) return 0;
  if (a === b) return 1000 + a.length;
  const n = Math.min(a.length, b.length);
  if (n >= 8 && (a.includes(b) || b.includes(a))) return n;
  if (n >= 10 && parecidos(a, b, 1)) return n - 1;
  if (ta && tb && abreviado(ta, tb)) return n - 2;
  return 0;
};

/** Una ficha de la app que es la misma persona que otra (las dos casan con el mismo nombre del parte). */
export interface Doble { d: Docente; con: Docente; fuerte: boolean }

export function juntarPersonas(nombres: { n: NombreLeido; noche: boolean }[], docentes: Docente[]): { personas: Persona[]; de: (n: NombreLeido) => Persona | undefined; dobles: Doble[] } {
  const porClave = new Map<string, { texto: string; variantes: Map<string, number>; sust: Map<string, number>; veces: number; noche: boolean }>();
  for (const { n, noche } of nombres) {
    const k = claveTxt(n.nombre);
    if (k.length < 3) continue;
    let p = porClave.get(k);
    if (!p) { p = { texto: n.nombre, variantes: new Map(), sust: new Map(), veces: 0, noche: false }; porClave.set(k, p); }
    p.veces++;
    p.variantes.set(n.nombre, (p.variantes.get(n.nombre) || 0) + 1);
    if (n.sustituye) p.sust.set(n.sustituye, (p.sust.get(n.sustituye) || 0) + 1);
    if (noche) p.noche = true;
  }
  // Formas cortadas o con erratas («SALAZAR-C.», «VALVERD.»): con la única que encaja
  const claves = [...porClave.keys()];
  const padre = new Map(claves.map((k) => [k, k]));
  const raiz = (k: string) => { while (padre.get(k) !== k) k = padre.get(k)!; return k; };
  const texto = (k: string) => porClave.get(k)!.texto;
  for (let vuelta = 0, cambia = true; cambia && vuelta < 4; vuelta++) {
    cambia = false;
    for (const a of [...claves].sort((x, y) => x.length - y.length)) {
      const cand = claves.filter((b) => b !== a && b.length >= a.length
        && ((a.length >= 5 && b.startsWith(a)) || (a.length >= 10 && parecidos(a, b, 1)) || abreviado(texto(a), texto(b))));
      const raices = new Set(cand.map(raiz));
      raices.delete(raiz(a));
      if (raices.size === 1) { padre.set(raiz(a), [...raices][0]); cambia = true; }
    }
  }
  const grupos = new Map<string, Persona & { sust: Map<string, number> }>();
  const deClave = new Map<string, Persona>();
  for (const [k, x] of porClave) {
    const r = raiz(k);
    let p = grupos.get(r);
    if (!p) { p = { clave: '', nombre: '', variantes: new Map(), sust: new Map(), sustituye: '', veces: 0, noche: false, docente: null, por: 'nuevo', id: '' }; grupos.set(r, p); }
    p.veces += x.veces;
    p.noche ||= x.noche;
    for (const [v, c] of x.variantes) p.variantes.set(v, (p.variantes.get(v) || 0) + c);
    for (const [v, c] of x.sust) p.sust.set(v, (p.sust.get(v) || 0) + c);
    deClave.set(k, p);
  }
  const personas = [...grupos.values()];
  for (const p of personas) {
    p.nombre = textoEntero(p.variantes);
    p.clave = claveTxt(p.nombre);
    // A quién sustituye: lo que más se repite (juntando tildes y erratas)
    const porSust: Map<string, number>[] = [];
    for (const [v, c] of p.sust) {
      const g = porSust.find((m) => [...m.keys()].some((t) => parecidos(claveTxt(t), claveTxt(v)) || abreviado(t, v)));
      if (g) g.set(v, c); else porSust.push(new Map([[v, c]]));
    }
    const total = (m: Map<string, number>) => [...m.values()].reduce((s, x) => s + x, 0);
    const mejor = porSust.sort((a, b) => total(b) - total(a))[0];
    p.sustituye = mejor ? textoEntero(mejor) : '';
  }
  // A cada una, su ficha de la app: primero por el nombre…
  const pares: { p: Persona; d: Docente; s: number }[] = [];
  for (const p of personas) {
    const vs = [...p.variantes.keys()];
    for (const d of docentes) {
      const ts = [d.nombreParte, d.nombre, ...(d.otrosNombres || [])].filter((x) => claveTxt(x || '').length >= 3);
      const s = Math.max(0, ...vs.flatMap((v) => ts.map((t) => casan(claveTxt(v), claveTxt(t), v, t))));
      if (s) pares.push({ p, d, s });
    }
  }
  const usados = new Set<Docente>();
  for (const { p, d } of pares.sort((a, b) => b.s - a.s)) {
    if (p.docente || usados.has(d)) continue;
    p.docente = d; p.por = 'nombre'; usados.add(d);
  }
  // …y si no está, quizá ocupa el puesto de alguien de la app al que sustituye
  for (const p of personas) {
    if (p.docente || !p.sustituye) continue;
    const ks = claveTxt(p.sustituye);
    const d = docentes.find((x) => !usados.has(x) && (clavesApp(x).some((c) => casan(ks, c)) || casan(ks, claveTxt(x.sustituye || ''))));
    if (d) { p.docente = d; p.por = 'puesto'; usados.add(d); }
  }
  // Fichas repetidas: casan con una persona que ya tiene la suya
  const dobles: Doble[] = [];
  for (const { p, d } of pares) {
    if (usados.has(d) || !p.docente || p.por !== 'nombre') continue;
    const ts = [d.nombreParte, d.nombre, ...(d.otrosNombres || [])].filter(Boolean);
    const fuerte = [...p.variantes.keys(), p.docente.nombreParte, p.docente.nombre].some((v) => ts.some((t) => claveTxt(v) === claveTxt(t) || abreviado(v, t)));
    dobles.push({ d, con: p.docente, fuerte });
    usados.add(d);
  }
  for (const p of personas) p.id = p.docente ? p.docente.id : 'd' + nuevoId();
  return { personas, de: (n) => deClave.get(claveTxt(n.nombre)), dobles };
}

// ---------- Propuestas ----------

export type SeccionRevision = 'nuevos' | 'nombres' | 'grupos' | 'guardias' | 'centro';
export const SECCIONES: [SeccionRevision, string, string][] = [
  ['nuevos', 'Docentes nuevos de la noche', 'Salen en la noche del parte y no están en la app.'],
  ['nombres', 'Nombres y sustituciones', 'Para que cada docente se llame como en el parte.'],
  ['grupos', 'Tus grupos de la noche', 'Módulos, docentes y aulas que el parte dice de otra forma.'],
  ['guardias', 'Guardias y permanencias de tus docentes', 'Según las filas GUARDIA y PERMANENCIA.'],
  ['centro', 'Del centro (mañana y tarde)', 'Solo para consultar: su horario, sus clases y las aulas ocupadas. No se toca al hacer el parte.'],
];

export interface Propuesta {
  id: string;
  seccion: SeccionRevision;
  titulo: string;
  detalle: string[];
  /** Marcada al empezar: lo que llena un hueco sí; lo que contradice lo que pusiste en la app, no. */
  marcada: boolean;
  /** Otras propuestas sin las que esta no tiene sentido (p. ej., el docente nuevo de un módulo). */
  necesita: string[];
  orden: number;
  aplicar: (b: Borrador) => void;
}
export interface Revision { propuestas: Propuesta[]; avisos: string[]; dias: number[]; lunes: string | null }

/** Copia de los datos sobre la que se aplican las propuestas elegidas. */
export class Borrador {
  private d: Map<string, Docente>;
  private g: Map<string, Grupo>;
  readonly tocD = new Set<string>();
  readonly tocG = new Set<string>();
  readonly borrados = new Set<string>();
  readonly datos: Datos;
  constructor(datos: Datos) {
    this.datos = datos;
    this.d = new Map(datos.docentes.map((x) => [x.id, x]));
    this.g = new Map(datos.grupos.map((x) => [x.id, x]));
  }
  docente(id: string): Docente | undefined {
    if (!this.tocD.has(id) && this.d.has(id)) { this.d.set(id, clon(this.d.get(id)!)); this.tocD.add(id); }
    return this.d.get(id);
  }
  grupo(id: string): Grupo | undefined {
    if (!this.tocG.has(id) && this.g.has(id)) { this.g.set(id, clon(this.g.get(id)!)); this.tocG.add(id); }
    return this.g.get(id);
  }
  poner(x: Docente | Grupo, tipo: 'd' | 'g') {
    if (tipo === 'd') { this.d.set(x.id, x as Docente); this.tocD.add(x.id); } else { this.g.set(x.id, x as Grupo); this.tocG.add(x.id); }
  }
  borrarDocente(id: string) { this.borrados.add(id); this.tocD.delete(id); this.d.delete(id); }
  cambio() {
    return { docentes: [...this.tocD].filter((id) => this.d.has(id)).map((id) => this.d.get(id)!), grupos: [...this.tocG].map((id) => this.g.get(id)!), borrarDocentes: [...this.borrados] };
  }
}

/** Aplica las propuestas elegidas (y las que necesitan) y devuelve lo que cambia. */
export function aplicarPropuestas(datos: Datos, propuestas: Propuesta[], elegidas: Set<string>) {
  const b = new Borrador(datos);
  for (const p of [...propuestas].sort((x, y) => x.orden - y.orden)) if (elegidas.has(p.id) && p.necesita.every((n) => elegidas.has(n))) p.aplicar(b);
  return b.cambio();
}

// ---------- Ayudas de horario ----------

const claveAula = (a: string) => aulasDe(a).map(claveTxt).join('/');
const claveCodigo = (c: string) => claveTxt(codigoParte(c));
const claveMod = (m: { codigo: string; docentes: string[]; aula: string }) => claveCodigo(m.codigo) + '|' + [...m.docentes].sort().join(',') + '|' + claveAula(m.aula);
const cerca = (a: string, b: string, t = 5) => Math.abs(aMin(a) - aMin(b)) <= t;
const pisan = (a1: string, b1: string, a2: string, b2: string) => aMin(a1) < aMin(b2) && aMin(a2) < aMin(b1);

/** Franja del grupo con esas horas (si no la hay, se crea). */
function franjaPara(g: Grupo, ini: string, fin: string, horas: number): Franja {
  let f = g.franjas.find((x) => cerca(x.ini, ini) && cerca(x.fin, fin));
  if (!f) {
    f = { id: 'f' + nuevoId(), ini, fin, horas: Math.max(1, horas) };
    g.franjas.push(f);
    g.franjas.sort((a, b) => aMin(a.ini) - aMin(b.ini) || aMin(a.fin) - aMin(b.fin));
  }
  return f;
}

interface Tramo { ini: string; fin: string; n: number; codigo: string; ids: string[]; aula: string; vacio: boolean; clave: string }
/** Celdas seguidas con la misma clase, juntas. */
function tramos(celdas: { ini: string; fin: string; codigo: string; ids: string[]; aula: string }[]): Tramo[] {
  const out: Tramo[] = [];
  for (const c of celdas) {
    const vacio = !c.codigo;
    const clave = vacio ? '' : claveMod({ codigo: c.codigo, docentes: c.ids, aula: c.aula });
    const u = out[out.length - 1];
    if (u && u.clave === clave && cerca(c.ini, u.fin, 2)) { u.fin = c.fin; u.n++; continue; }
    out.push({ ini: c.ini, fin: c.fin, n: 1, codigo: c.codigo, ids: c.ids, aula: c.aula, vacio, clave });
  }
  return out;
}

/** Los módulos que no tienen días propios pasan a tenerlos (para poder cambiar uno solo de sus días). */
function fijarDias(g: Grupo) { for (const m of g.modulos) if (!m.dias?.length) m.dias = [...g.dias]; }

/**
 * Desde el lunes de la semana de `fecha`, el grupo tiene en ese día y tramo lo que dice el parte (o nada).
 * Lo de antes se conserva hasta el domingo anterior y lo que queda fuera del tramo sigue igual.
 */
export function ponerTramo(g: Grupo, dia: number, fecha: string, ini: string, fin: string, nuevo: { codigo: string; ids: string[]; aula: string; n: number } | null, curso: { inicio: string; fin: string }) {
  const L = mondayOf(fecha) < curso.inicio ? curso.inicio : mondayOf(fecha);
  const fr = (id: string) => g.franjas.find((x) => x.id === id);
  fijarDias(g);
  for (const m of [...g.modulos]) {
    if (m.desde > fecha || m.hasta < fecha || !m.dias!.includes(dia)) continue;
    const fs = m.franjas.map(fr).filter(Boolean) as Franja[];
    if (!fs.some((f) => pisan(f.ini, f.fin, ini, fin))) continue;
    const desde = m.desde > L ? m.desde : L, hasta = m.hasta;
    const resto = m.dias!.filter((d) => d !== dia);
    if (m.desde >= L) { if (resto.length) m.dias = resto; else g.modulos.splice(g.modulos.indexOf(m), 1); }
    else { m.hasta = addDays(L, -1); if (resto.length) g.modulos.push({ ...clon(m), id: 'm' + nuevoId(), desde: L, hasta, dias: resto }); }
    // Lo que no está en el tramo sigue igual ese día
    for (const f of fs) {
      const trozos: [string, string][] = [];
      if (!pisan(f.ini, f.fin, ini, fin)) trozos.push([f.ini, f.fin]);
      else { if (aMin(f.ini) < aMin(ini)) trozos.push([f.ini, ini]); if (aMin(fin) < aMin(f.fin)) trozos.push([fin, f.fin]); }
      for (const [x, y] of trozos) {
        const h = Math.round((f.horas * (aMin(y) - aMin(x))) / Math.max(1, aMin(f.fin) - aMin(f.ini)));
        g.modulos.push({ ...clon(m), id: 'm' + nuevoId(), desde, hasta, franjas: [franjaPara(g, x, y, h).id], dias: [dia] });
      }
    }
  }
  if (nuevo) {
    const f = franjaPara(g, ini, fin, nuevo.n);
    // Hasta el día antes de que empiece otro módulo ya previsto en ese hueco
    let hasta = curso.fin;
    for (const m of g.modulos) {
      if (m.desde > fecha && m.dias!.includes(dia) && m.franjas.some((id) => { const x = fr(id); return !!x && pisan(x.ini, x.fin, ini, fin); }))
        if (addDays(m.desde, -1) < hasta) hasta = addDays(m.desde, -1);
    }
    const k = claveMod({ codigo: nuevo.codigo, docentes: nuevo.ids, aula: nuevo.aula });
    const igual = g.modulos.find((m) => m.franjas.length === 1 && m.franjas[0] === f.id && m.desde === L && m.hasta === hasta && claveMod(m) === k);
    if (igual) { if (!igual.dias!.includes(dia)) igual.dias = [...igual.dias!, dia].sort(); }
    else g.modulos.push({ id: 'm' + nuevoId(), codigo: nuevo.codigo, docentes: nuevo.ids, aula: nuevo.aula, desde: L, hasta, franjas: [f.id], dias: [dia] });
    if (!g.dias.includes(dia)) g.dias = [...g.dias, dia].sort();
  }
}

type Bloque = [string, string];
/** Junta las sesiones seguidas en bloques. */
function bloques(xs: { ini: string; fin: string }[]): Bloque[] {
  const out: Bloque[] = [];
  for (const x of [...xs].sort((a, b) => aMin(a.ini) - aMin(b.ini))) {
    const u = out[out.length - 1];
    if (u && aMin(x.ini) <= aMin(u[1]) + 2) { if (aMin(x.fin) > aMin(u[1])) u[1] = x.fin; continue; }
    out.push([x.ini, x.fin]);
  }
  return out;
}
const txtBloques = (bs: Bloque[]) => bs.map(([a, b]) => hm(a) + '–' + hm(b)).join(' y ') || 'nada';
const mismosBloques = (a: Bloque[], b: Bloque[]) => a.length === b.length && a.every((x, i) => cerca(x[0], b[i][0], 2) && cerca(x[1], b[i][1], 2));
/** Lo de `bs` que cae dentro de `cub` (o fuera), sin trozos de menos de 10 minutos. */
function recortar(bs: Bloque[], cub: Bloque[], dentro: boolean): Bloque[] {
  const out: Bloque[] = [];
  for (const [a, b] of bs) {
    let t = aMin(a);
    const fin = aMin(b);
    for (const [c, d] of cub) {
      const ci = Math.max(t, aMin(c)), cf = Math.min(fin, aMin(d));
      if (cf <= ci) continue;
      if (!dentro && ci > t) out.push([aHora(t), aHora(ci)]);
      if (dentro) out.push([aHora(ci), aHora(cf)]);
      t = cf;
    }
    if (!dentro && t < fin) out.push([aHora(t), b]);
  }
  return out.filter(([a, b]) => aMin(b) - aMin(a) >= 10);
}
const dentroDe = (a: Bloque[], b: Bloque[]) => a.every((x) => b.some((y) => aMin(y[0]) <= aMin(x[0]) + 2 && aMin(y[1]) >= aMin(x[1]) - 2));
const semanaDe = (lunes: string) => ({ lunes, domingo: addDays(lunes, 6) }) as Semana;

/** Grupo de la mañana o la tarde: «1º A CARACTERI-ZACIÓN» → «1º A Caracterización». */
export const nombreDeGrupo = (etq: string) => nombrePropio(etq.replace(/(\p{L})-\s*(\p{L})/gu, '$1$2').replace(/\s*\/\s*/g, ' '));

// ---------- La revisión ----------

/** Compara lo que dicen los partes con la app y devuelve las propuestas de cambio. */
export function revisar(lecturas: Lectura[], datos: Datos): Revision {
  const curso = datos.config.curso;
  const avisos: string[] = [];
  const fechas = new Map<number, string>();
  for (const l of lecturas) for (const [d, f] of l.fechas) fechas.set(d, f);
  const filas = lecturas.flatMap((l) => l.filas);
  const puestos = lecturas.flatMap((l) => l.puestos);
  const cubre = lecturas.flatMap((l) => l.cubre || []);
  const cubiertas = (dia: number, sec: Seccion) => bloques(cubre.filter((c) => c.dia === dia && c.seccion === sec));
  const lunesSet = new Set([...fechas.values()].map(mondayOf));
  if (lunesSet.size > 1) avisos.push('Los partes son de semanas distintas: cada cambio empieza en la semana de su parte.');
  const tipoDe = (sec: Seccion) => datos.config.tipos.find((t) => t.parte === sec)?.id || (sec === 'GUARDIA' ? 'gua' : 'oc');
  const seccionDe = (tipo: string) => datos.config.tipos.find((t) => t.id === tipo)?.parte || '';
  const propuestas: Propuesta[] = [];

  // Personas
  // Es de la noche quien da clase en la noche o está de guardia o permanencia desde las 20:00
  // (antes, la tabla de la noche repite a la gente de la tarde)
  const nombres = [
    ...filas.flatMap((f) => f.celdas.flatMap((c) => c.personas.map((n) => ({ n, noche: f.turno === 'noche' })))),
    ...puestos.map((p) => ({ n: p.persona, noche: p.turno === 'noche' && aMin(p.ini) >= aMin('20:00') })),
  ];
  const { personas, de, dobles } = juntarPersonas(nombres, datos.docentes);
  // Las fichas repetidas cuentan como la buena al comparar los módulos
  const alias = new Map(dobles.map((x) => [x.d.id, x.con.id]));
  const mismos = (a: string[], b: string[]) => [...new Set(a.map((x) => alias.get(x) || x))].sort().join(',') === [...new Set(b.map((x) => alias.get(x) || x))].sort().join(',');
  const idDe = (n: NombreLeido) => de(n)?.id || '';
  const porId = new Map(personas.map((p) => [p.id, p]));
  const nombreDe = (id: string) => { const p = porId.get(id); return p ? nombrePropio(p.nombre) : datos.docentes.find((d) => d.id === id)?.nombre || '?'; };
  const necesita = (ids: string[]) => [...new Set(ids.filter((id) => porId.get(id)?.por === 'nuevo').map((id) => 'nd|' + porId.get(id)!.clave))];

  // Guardias y permanencias de cada persona (si sale en la tarde y en la noche a la vez, cuenta la noche)
  const sesiones = new Map<Persona, Map<string, { ini: string; fin: string; turno: Turno }[]>>();
  for (const x of puestos) {
    const p = de(x.persona);
    if (!p) continue;
    if (!sesiones.has(p)) sesiones.set(p, new Map());
    const k = x.dia + '|' + x.seccion;
    const m = sesiones.get(p)!;
    if (!m.has(k)) m.set(k, []);
    const l = m.get(k)!;
    if (!l.some((s) => s.ini === x.ini && s.fin === x.fin)) l.push({ ini: x.ini, fin: x.fin, turno: x.turno });
  }
  const bloquesDe = (p: Persona, dia: number, sec: Seccion): Bloque[] => {
    const l = sesiones.get(p)?.get(dia + '|' + sec) || [];
    return bloques(l.filter((s) => s.turno === 'noche' || !l.some((o) => o.turno === 'noche' && pisan(o.ini, o.fin, s.ini, s.fin))));
  };
  const SECS: Seccion[] = ['GUARDIA', 'PERMANENCIA'];
  const resumenHoras = (p: Persona) => SECS.map((sec) => {
    const xs = [...fechas.keys()].sort().flatMap((dia) => bloquesDe(p, dia, sec).map((b) => DIAS[dia].slice(0, 3).toLowerCase() + ' ' + txtBloques([b])));
    return xs.length ? (sec === 'GUARDIA' ? 'Guardia: ' : 'Permanencia: ') + xs.join(', ') : '';
  }).filter(Boolean);
  const clasesDe = (p: Persona) => {
    const s = new Set<string>();
    for (const f of filas) for (const c of f.celdas) if (c.personas.some((n) => de(n) === p)) s.add(c.codigo + ' en ' + f.etiqueta);
    return [...s];
  };

  // Docentes nuevos
  for (const p of personas) {
    if (p.por !== 'nuevo') continue;
    const horas: Hora[] = [];
    for (const dia of fechas.keys()) for (const sec of SECS) for (const [ini, fin] of bloquesDe(p, dia, sec)) horas.push({ id: nuevoId(), tipo: tipoDe(sec), dia, ini, fin });
    const otros = [...p.variantes.keys()].filter((v) => claveTxt(v) !== p.clave).map((v) => v.toUpperCase());
    const nuevo: Docente = {
      id: p.id, nombre: nombrePropio(p.nombre), nombreParte: p.nombre.toUpperCase(), minimo: 0, horas,
      ...(p.sustituye ? { sustituye: p.sustituye.toUpperCase() } : {}), ...(otros.length ? { otrosNombres: otros } : {}), ...(p.noche ? {} : { delCentro: true }),
    };
    const clases = clasesDe(p);
    propuestas.push({
      id: 'nd|' + p.clave, seccion: p.noche ? 'nuevos' : 'centro', orden: 0, marcada: true, necesita: [],
      titulo: 'Añadir a ' + nuevo.nombre + (p.sustituye ? ' (sustituye a ' + nombrePropio(p.sustituye) + ')' : ''),
      detalle: [...(clases.length ? ['Clases: ' + clases.slice(0, 6).join(', ') + (clases.length > 6 ? '…' : '')] : []), ...resumenHoras(p)],
      aplicar: (b) => b.poner(clon(nuevo), 'd'),
    });
  }

  // Nombres, sustituciones y puestos
  for (const p of personas) {
    const d = p.docente;
    if (!d) continue;
    const sec: SeccionRevision = d.delCentro ? 'centro' : 'nombres';
    const otros = [...p.variantes.keys()].filter((v) => claveTxt(v) !== p.clave).map((v) => v.toUpperCase());
    const nombre = nombrePropio(p.nombre), parte = p.nombre.toUpperCase();
    if (p.por === 'puesto') {
      propuestas.push({
        id: 'pu|' + d.id, seccion: sec, orden: 1, marcada: true, necesita: [],
        titulo: nombre + ' sustituye a ' + d.nombre,
        detalle: ['La ficha de ' + d.nombre + ' (sus horas y módulos) pasa a ' + nombre + ', que sale con «(' + (p.sustituye || d.nombreParte).toUpperCase() + ')» debajo.'],
        aplicar: (b) => {
          const x = b.docente(d.id);
          if (!x) return;
          x.nombre = nombre; x.nombreParte = parte; x.sustituye = (p.sustituye || d.nombreParte || d.nombre).toUpperCase();
          x.otrosNombres = otros.length ? otros : undefined;
        },
      });
      continue;
    }
    const nuevosOtros = otros.filter((o) => !(d.otrosNombres || []).some((x) => claveTxt(x) === claveTxt(o)));
    if (d.nombre !== nombre || (d.nombreParte || '') !== parte || nuevosOtros.length) {
      const titulo = d.nombre !== nombre ? '«' + d.nombre + '» pasa a llamarse «' + nombre + '», como en el parte'
        : (d.nombreParte || '') !== parte ? d.nombre + ' sale en el parte como «' + parte + '»'
        : 'Reconocer a ' + d.nombre + ' cuando lo escriben «' + nuevosOtros.join('», «') + '»';
      propuestas.push({
        id: 'no|' + d.id, seccion: sec, orden: 1, marcada: true, necesita: [], titulo,
        detalle: d.nombre !== nombre && d.nombreParte && claveTxt(d.nombreParte) !== claveTxt(parte) ? ['En el parte: «' + d.nombreParte + '» → «' + parte + '»'] : [],
        aplicar: (b) => {
          const x = b.docente(d.id);
          if (!x) return;
          x.nombre = nombre; x.nombreParte = parte;
          const o = [...(x.otrosNombres || []), ...nuevosOtros, ...(d.nombreParte && claveTxt(d.nombreParte) !== claveTxt(parte) ? [d.nombreParte.toUpperCase()] : [])];
          x.otrosNombres = o.length ? [...new Set(o)] : undefined;
        },
      });
    }
    const sa = claveTxt(d.sustituye || ''), sp = claveTxt(p.sustituye);
    if (sp && !parecidos(sa, sp)) {
      propuestas.push({
        id: 'su|' + d.id, seccion: sec, orden: 1, marcada: true, necesita: [],
        titulo: nombre + ' sustituye a ' + nombrePropio(p.sustituye),
        detalle: d.sustituye ? ['En la app sustituía a ' + nombrePropio(d.sustituye) + '.'] : [],
        aplicar: (b) => { const x = b.docente(d.id); if (x) x.sustituye = p.sustituye.toUpperCase(); },
      });
    } else if (!sp && sa) {
      propuestas.push({
        id: 'su|' + d.id, seccion: sec, orden: 1, marcada: false, necesita: [],
        titulo: d.nombre + ' ya no sustituye a ' + nombrePropio(d.sustituye!),
        detalle: ['En el parte sale sin nadie entre paréntesis.'],
        aplicar: (b) => { const x = b.docente(d.id); if (x) delete x.sustituye; },
      });
    }
  }
  // Dos fichas para la misma persona: se juntan en la que casa mejor con el parte
  for (const { d, con, fuerte } of dobles) {
    const p = personas.find((x) => x.docente === con)!;
    const nombre = nombrePropio(p.nombre);
    propuestas.push({
      id: 'jn|' + d.id, seccion: d.delCentro && con.delCentro ? 'centro' : 'nombres', orden: 2, marcada: fuerte, necesita: [],
      titulo: '«' + d.nombre + '» y «' + nombre + '» son la misma persona: una sola ficha',
      detalle: [
        'Los módulos, las horas y los nombres de «' + d.nombre + '» pasan a «' + nombre + '», y esa ficha desaparece.',
        ...(fuerte ? [] : ['Los nombres se parecen pero no son iguales: compruébalo antes de aprobarlo.']),
      ],
      aplicar: (b) => {
        const x = b.docente(con.id);
        if (!x) return;
        for (const g of b.datos.grupos) {
          if (!g.modulos.some((m) => m.docentes.includes(d.id))) continue;
          const y = b.grupo(g.id)!;
          for (const m of y.modulos) if (m.docentes.includes(d.id)) m.docentes = [...new Set(m.docentes.map((z) => (z === d.id ? con.id : z)))];
        }
        // Sus guardias y permanencias de los días de los partes las dice el parte desde esa semana
        for (const h of d.horas) {
          const f = fechas.get(h.dia);
          const y: Hora = { ...h, id: nuevoId() };
          if (f && SECS.includes(seccionDe(h.tipo) as Seccion)) {
            const fin = addDays(mondayOf(f), -1);
            if (!y.hasta || y.hasta > fin) y.hasta = fin;
            if (y.desde && y.desde > y.hasta) continue;
          }
          if (!x.horas.some((z) => z.tipo === y.tipo && z.dia === y.dia && z.ini === y.ini && z.fin === y.fin && (z.desde || '') === (y.desde || '') && (z.hasta || '') === (y.hasta || ''))) x.horas.push(y);
        }
        if (d.extras?.length) x.extras = [...(x.extras || []), ...d.extras];
        const ks = new Set([x.nombreParte, ...(x.otrosNombres || [])].map(claveTxt));
        const otros = [...(x.otrosNombres || [])];
        for (const n of [d.nombreParte, d.nombre.toUpperCase(), ...(d.otrosNombres || [])]) if (n && !ks.has(claveTxt(n))) { ks.add(claveTxt(n)); otros.push(n.toUpperCase()); }
        x.otrosNombres = otros.length ? otros : undefined;
        x.minimo = Math.max(x.minimo, d.minimo);
        if (!x.sustituye && d.sustituye) x.sustituye = d.sustituye;
        if (x.delCentro && !d.delCentro) delete x.delCentro;
        b.borrarDocente(d.id);
      },
    });
  }
  const vistos = new Set([...personas.map((p) => p.docente?.id), ...dobles.map((x) => x.d.id)].filter(Boolean));
  const ausentes = datos.docentes.filter((d) => !d.delCentro && !vistos.has(d.id));
  if (ausentes.length && fechas.size) avisos.push('No salen en estos partes (se quedan como están): ' + ausentes.map((d) => d.nombre).join(', ') + '.');

  // Guardias y permanencias de los docentes que ya están en la app
  for (const p of personas) {
    const d = p.docente;
    if (!d) continue;
    for (const dia of [...fechas.keys()].sort()) {
      const lunes = mondayOf(fechas.get(dia)!);
      for (const sec of SECS) {
        // Solo se compara a las horas que tiene esa fila del parte
        const cub = cubiertas(dia, sec);
        if (!cub.length) continue;
        const enApp = d.horas.filter((h) => h.dia === dia && seccionDe(h.tipo) === sec && vigente(h, semanaDe(lunes)));
        const app = recortar(bloques(enApp), cub, true), parte = recortar(bloquesDe(p, dia, sec), cub, true);
        const fuera = recortar(bloques(enApp), cub, false);
        if (mismosBloques(app, parte)) continue;
        const soloAnade = dentroDe(app, parte);
        const que = sec === 'GUARDIA' ? 'guardia' : 'permanencia';
        propuestas.push({
          id: 'h|' + d.id + '|' + dia + '|' + sec, seccion: d.delCentro ? 'centro' : 'guardias', orden: 3,
          marcada: !!d.delCentro || soloAnade, necesita: p.por === 'puesto' ? ['pu|' + d.id] : [],
          titulo: nombrePropio(p.nombre) + ' · ' + que + ' del ' + DIAS[dia].toLowerCase() + ': ' + txtBloques(app) + ' → ' + txtBloques(parte),
          detalle: [
            ...(soloAnade || d.delCentro ? [] : ['La app tiene otra cosa: si lo apruebas, cambia desde esa semana en adelante.']),
            ...(fuera.length ? ['A las ' + txtBloques(fuera) + ' el parte no dice nada: eso se queda como está.'] : []),
          ],
          aplicar: (b) => {
            const x = b.docente(d.id);
            if (!x) return;
            const s = semanaDe(lunes);
            const out: Hora[] = [];
            for (const h of x.horas) {
              if (h.dia !== dia || seccionDe(h.tipo) !== sec || !vigente(h, s)) { out.push(h); continue; }
              if (!h.desde || h.desde < lunes) { const y = { ...h, hasta: addDays(lunes, -1) }; delete y.solo; if (!y.desde || y.desde <= y.hasta) out.push(y); }
            }
            const resto = recortar(bloques(x.horas.filter((h) => h.dia === dia && seccionDe(h.tipo) === sec && vigente(h, s))), cub, false);
            for (const [ini, fin] of bloques([...parte, ...resto].map(([ini, fin]) => ({ ini, fin })))) out.push({ id: nuevoId(), tipo: enApp[0]?.tipo || tipoDe(sec), dia, ini, fin, desde: lunes });
            x.horas = out;
          },
        });
      }
    }
  }

  // Grupos: cada fila del parte, con su turno (el mismo nombre puede ser de la tarde y de la noche)
  const leidos = new Map<string, { turno: Turno; clave: string; etiqueta: string; dias: Map<number, FilaLeida> }>();
  for (const f of filas) {
    const k = f.turno + '|' + f.clave;
    if (!leidos.has(k)) leidos.set(k, { turno: f.turno, clave: f.clave, etiqueta: f.etiqueta, dias: new Map() });
    leidos.get(k)!.dias.set(f.dia, f);
  }
  const celdasCon = (f: FilaLeida) => f.celdas.map((c) => ({ ini: c.ini, fin: c.fin, codigo: c.codigo, aula: c.aula, ids: [...new Set(c.personas.map(idDe).filter(Boolean))] }));
  const usados = new Set<Grupo>();
  const buscar = (turno: Turno, clave: string) => datos.grupos.find((g) => !usados.has(g) && turnoGrupo(g) === turno && (claveTxt(nombreGrupo(g)) === clave || claveTxt(g.nombre) === clave));
  const pares: [typeof leidos extends Map<string, infer V> ? V : never, Grupo | undefined][] = [];
  for (const x of leidos.values()) { const g = buscar(x.turno, x.clave); if (g) usados.add(g); pares.push([x, g]); }
  // Tus grupos de la noche que en el parte se escriben algo distinto
  for (const par of pares) {
    const [x, g0] = par;
    if (g0 || x.turno !== 'noche') continue;
    const cand = datos.grupos.filter((g) => !usados.has(g) && !g.delCentro && turnoGrupo(g) === 'noche' && [nombreGrupo(g), g.nombre].some((n) => casan(claveTxt(n), x.clave) || parecidos(claveTxt(n), x.clave)));
    if (cand.length !== 1) continue;
    const g = cand[0];
    usados.add(g);
    par[1] = g;
    propuestas.push({
      id: 'gn|' + g.id, seccion: 'grupos', orden: 1, marcada: true, necesita: [],
      titulo: g.nombre + ' sale en el parte como «' + x.etiqueta + '»',
      detalle: ['Hasta ahora la app lo buscaba como «' + nombreGrupo(g) + '».'],
      aplicar: (b) => { const y = b.grupo(g.id); if (y) y.nombreParte = x.etiqueta; },
    });
  }
  const txtMod = (codigo: string, ids: string[], aula: string) => codigo + (ids.length ? ' (' + ids.map(nombreDe).join(' y ') + ')' : '') + (aulasDe(aula).length ? ' · aula ' + aulasDe(aula).join(' / ') : '');
  for (const [x, g] of pares) {
    const delCentro = g ? !!g.delCentro : x.turno !== 'noche';
    const seccion: SeccionRevision = delCentro ? 'centro' : 'grupos';
    if (!g) {
      // Grupo nuevo, con todo su horario desde el principio del curso
      const nuevo: Grupo = { id: 'g' + nuevoId(), nombre: nombreDeGrupo(x.etiqueta), nombreParte: x.etiqueta, dias: [], franjas: [], modulos: [], turno: x.turno, ...(delCentro ? { delCentro: true } : {}) };
      const ids = new Set<string>();
      const detalle: string[] = [];
      for (const dia of [...x.dias.keys()].sort()) {
        const ts = tramos(celdasCon(x.dias.get(dia)!)).filter((t) => !t.vacio);
        if (ts.length) detalle.push(DIAS[dia] + ': ' + ts.map((t) => hm(t.ini) + ' ' + txtMod(t.codigo, t.ids, t.aula)).join(' · '));
        for (const t of ts) {
          t.ids.forEach((i) => ids.add(i));
          const f = franjaPara(nuevo, t.ini, t.fin, t.n);
          const m = nuevo.modulos.find((y) => y.franjas[0] === f.id && claveMod(y) === t.clave);
          if (m) m.dias!.push(dia);
          else nuevo.modulos.push({ id: 'm' + nuevoId(), codigo: t.codigo, docentes: t.ids, aula: t.aula, desde: curso.inicio, hasta: curso.fin, franjas: [f.id], dias: [dia] });
          if (!nuevo.dias.includes(dia)) nuevo.dias.push(dia);
        }
      }
      if (!nuevo.modulos.length) continue;
      nuevo.dias.sort();
      propuestas.push({
        id: 'ga|' + x.turno + '|' + x.clave, seccion, orden: 2, marcada: true, necesita: necesita([...ids]),
        titulo: 'Añadir el grupo ' + nuevo.nombre + ' (' + NOMBRE_TURNO[x.turno].toLowerCase() + ') con su horario: ' + nuevo.modulos.length + (nuevo.modulos.length === 1 ? ' módulo' : ' módulos'),
        detalle, aplicar: (b) => b.poner(clon(nuevo), 'g'),
      });
      continue;
    }
    // Grupo que ya está: se compara hora a hora en la fecha de cada parte
    const cambios: { dia: number; fecha: string; t: Tramo; antes: string; hueco: boolean; rellenar?: Modulo }[] = [];
    for (const dia of [...x.dias.keys()].sort()) {
      const f = x.dias.get(dia)!;
      const cs = celdasCon(f).map((c) => {
        const m = moduloEnTramo(g, f.fecha, dia, c.ini, c.fin);
        const igual = !m ? !c.codigo : !!c.codigo && claveCodigo(m.codigo) === claveCodigo(c.codigo)
          && (!c.ids.length || mismos(c.ids, m.docentes))
          && (!aulasDe(c.aula).length || claveAula(c.aula) === claveAula(m.aula));
        return { ...c, m, igual };
      });
      // Las horas distintas, juntas cuando dicen lo mismo
      let i = 0;
      while (i < cs.length) {
        if (cs[i].igual) { i++; continue; }
        let j = i + 1;
        const k = cs[i].codigo ? claveMod({ codigo: cs[i].codigo, docentes: cs[i].ids, aula: cs[i].aula }) : '';
        while (j < cs.length && !cs[j].igual && (cs[j].codigo ? claveMod({ codigo: cs[j].codigo, docentes: cs[j].ids, aula: cs[j].aula }) : '') === k && cerca(cs[j].ini, cs[j - 1].fin, 2)) j++;
        const grupo = cs.slice(i, j);
        const t = tramos(grupo)[0];
        t.ini = grupo[0].ini; t.fin = grupo[grupo.length - 1].fin; t.n = grupo.length;
        const mods = [...new Set(grupo.map((c) => c.m).filter(Boolean))] as Modulo[];
        const antes = mods.length ? mods.map((m) => txtMod(m.codigo, m.docentes, m.aula)).join(', ') : 'sin clase';
        // Hueco: no había nada, o el mismo módulo sin aula o sin docente
        const mismo = mods.length === 1 && grupo.every((c) => c.m === mods[0]) && !!t.codigo && claveCodigo(mods[0].codigo) === claveCodigo(t.codigo)
          && (!mods[0].docentes.length || !t.ids.length || mismos(t.ids, mods[0].docentes))
          && (!mods[0].aula.trim() || !aulasDe(t.aula).length || claveAula(t.aula) === claveAula(mods[0].aula));
        const hueco = (!mods.length && !!t.codigo) || mismo;
        cambios.push({ dia, fecha: f.fecha, t, antes, hueco, ...(mismo ? { rellenar: mods[0] } : {}) });
        i = j;
      }
    }
    if (!cambios.length) continue;
    const aplicarUno = (b: Borrador, c: (typeof cambios)[number]) => {
      const y = b.grupo(g.id);
      if (!y) return;
      if (c.rellenar) {
        // Mismo módulo: solo se completa lo que le falta (en todas sus fechas)
        const m = y.modulos.find((z) => z.id === c.rellenar!.id);
        if (m) { if (!m.aula.trim() && c.t.aula) m.aula = c.t.aula; if (!m.docentes.length && c.t.ids.length) m.docentes = c.t.ids; }
        return;
      }
      ponerTramo(y, c.dia, c.fecha, c.t.ini, c.t.fin, c.t.vacio ? null : { codigo: c.t.codigo, ids: c.t.ids, aula: c.t.aula, n: c.t.n }, curso);
    };
    const linea = (c: (typeof cambios)[number]) => DIAS[c.dia] + ' ' + hm(c.t.ini) + '–' + hm(c.t.fin) + ': ' + c.antes + ' → ' + (c.t.vacio ? 'sin clase' : txtMod(c.t.codigo, c.t.ids, c.t.aula));
    if (delCentro) {
      propuestas.push({
        id: 'gc|' + g.id, seccion, orden: 2, marcada: true, necesita: necesita(cambios.flatMap((c) => c.t.ids)),
        titulo: 'Horario de ' + g.nombre + ' (' + NOMBRE_TURNO[x.turno].toLowerCase() + '): ' + cambios.length + (cambios.length === 1 ? ' cambio' : ' cambios'),
        detalle: cambios.map(linea), aplicar: (b) => cambios.forEach((c) => aplicarUno(b, c)),
      });
    } else {
      for (const c of cambios) {
        propuestas.push({
          id: 'gt|' + g.id + '|' + c.dia + '|' + c.t.ini, seccion, orden: 2, marcada: c.hueco, necesita: necesita(c.t.ids),
          titulo: g.nombre + ' · ' + linea(c),
          detalle: c.hueco ? [] : ['La app tiene otra cosa: si lo apruebas, cambia desde esa semana en adelante.'],
          aplicar: (b) => aplicarUno(b, c),
        });
      }
    }
  }

  // Horas «sin hora fija» que quizá ya salen como clases en los grupos de la mañana o la tarde
  for (const p of personas) {
    const d = p.docente;
    if (!d || d.delCentro || !(d.extras || []).length) continue;
    if (filas.some((f) => f.turno !== 'noche' && f.celdas.some((c) => c.personas.some((n) => de(n) === p))))
      avisos.push(d.nombre + ' tiene horas «sin hora fija» y también clases de ' + (filas.some((f) => f.turno === 'tarde' && f.celdas.some((c) => c.personas.some((n) => de(n) === p))) ? 'la tarde' : 'la mañana') + ' en el parte: si son las mismas, quítalas de su ficha para no contarlas dos veces.');
  }
  return { propuestas, avisos, dias: [...fechas.keys()].sort(), lunes: lunesSet.size ? [...lunesSet].sort()[0] : null };
}

/** Módulo de un grupo una fecha en una hora (la franja tiene que pisar la hora). */
function moduloEnTramo(g: Grupo, fecha: string, dia: number, ini: string, fin: string): Modulo | null {
  const mitad = (aMin(ini) + aMin(fin)) / 2;
  return g.modulos.find((m) => m.desde <= fecha && fecha <= m.hasta && diasModulo(g, m).includes(dia) && m.franjas.some((fid) => {
    const f = g.franjas.find((x) => x.id === fid);
    return !!f && aMin(f.ini) <= mitad && mitad < aMin(f.fin);
  })) || null;
}
