// Parte de guardias: lee los .docx / .odt del centro y los rehace para otra semana.
// Solo se tocan la fecha, las clases de la noche de tus grupos y, en las filas GUARDIA y
// PERMANENCIA de cualquier turno, los nombres de tus docentes. Todo lo demás queda igual.
import JSZip from 'jszip';
import { vigente, type Contexto } from './calculo.ts';
import { aMin } from './horario.ts';
import type { Docente, Grupo, Modulo } from './modelo.ts';

const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const NS_T = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0';
const NS_X = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0';
const DIAS_PARTE: Record<string, number> = { LUNES: 0, MARTES: 1, MIERCOLES: 2, JUEVES: 3, VIERNES: 4 };
const RE_HORA = /(\d{1,2})[:.](\d{2})\d*\s*[-–—]\s*(\d{1,2})[:.](\d{2})/;
const RE_FECHA = /(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/;
export const GUION_CELDA = '---------------------------';
export const GUION_AULA = '-----';
type Seccion = 'GUARDIA' | 'PERMANENCIA';
const FILAS: Record<string, Seccion> = { GUARDIA: 'GUARDIA', PERMANENCIA: 'PERMANENCIA' };

/** Texto para comparar: sin tildes, mayúsculas, solo letras y números («M.ª» = «MA»). */
export const claveTxt = (s: string) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
  .replace(/M\s*\.?\s*ª/g, 'MA').replace(/[^A-Z0-9]/g, '');
const hhmm = (h: string, m: string) => String(+h).padStart(2, '0') + ':' + m;
const fechaParte = (iso: string) => iso.slice(8, 10) + '-' + iso.slice(5, 7) + '-' + iso.slice(0, 4);
const esGuion = (l: string) => /^[-–—\s]+$/.test(l);
const hijos = (el: Node, nombres: string[]): Element[] =>
  Array.from(el.childNodes).filter((n) => n.nodeType === 1 && nombres.includes((n as Element).localName)) as Element[];
/** «Opt (EIC)» se escribe y se compara como «EIC». */
export const codigoParte = (s: string) => (s || '').replace(/^\s*opt\.?\s*/i, '').replace(/^\((.*)\)$/, '$1').trim();
const claveModulo = (s: string) => claveTxt(codigoParte(s));

// ---------- Nombres del profesorado ----------

/** Líneas con las que sale un docente: su nombre y, si sustituye a alguien, «(SUSTITUIDO)» debajo. */
export const lineasDocente = (d: Docente): string[] => {
  const n = (d.nombreParte || '').trim() || d.nombre.toUpperCase();
  const s = (d.sustituye || '').trim();
  return s ? [n, '(' + s.replace(/^\(|\)$/g, '') + ')'] : [n];
};
const claves = (nombres: (string | undefined)[]) => {
  const out = new Set<string>();
  for (const n of nombres) { const k = claveTxt(n || ''); if (k.length >= 3) out.add(k); }
  return [...out];
};
/** Claves de su propio nombre (no de a quién sustituye). */
const clavesDocente = (d: Docente) => claves([(d.nombreParte || '').trim() || d.nombre, ...(d.otrosNombres || [])]);
const casa = (k: string, c: string) => (c.length >= 8 ? k.includes(c) : k === c);
/** Separa «NOMBRE (SUSTITUIDO)» en el nombre y lo que va entre paréntesis. */
const separar = (lineas: string[]) => {
  // Las notas cortas como «(N)» no son sustituciones
  const t = lineas.join('\n').replace(/\(\s*[^)\s]{0,2}\s*\)/g, ' ');
  const entre = [...t.matchAll(/\(([^)]*)\)?/g)].map((m) => m[1]).join(' ');
  return { nombre: t.replace(/\([^)]*\)?/g, ' '), entre };
};
/**
 * Docente de la app al que corresponde un nombre del parte (o ninguno).
 * Cuenta su nombre; lo que va entre paréntesis solo sirve si el nombre no es de nadie.
 */
export function duenoEntrada(lineas: string[], docentes: Docente[]): Docente | null {
  return reconocer(lineas, docentes)?.d || null;
}
type Por = 'nombre' | 'puesto';
function reconocer(lineas: string[], docentes: Docente[]): { d: Docente; por: Por } | null {
  const { nombre, entre } = separar(lineas);
  const mejor = (k: string, cl: (d: Docente) => string[]) => {
    let m: Docente | null = null, largo = 0;
    if (k) for (const d of docentes) for (const c of cl(d)) if (casa(k, c) && c.length > largo) { m = d; largo = c.length; }
    return m;
  };
  const d = mejor(claveTxt(nombre), clavesDocente);
  if (d) return { d, por: 'nombre' };
  // «PEPE (ANA)»: si Pepe no está en la app, es el puesto de quien sustituye ahora a Ana o, si no hay nadie, de Ana
  const p = mejor(claveTxt(entre), (x) => claves([x.sustituye])) || mejor(claveTxt(entre), clavesDocente);
  return p ? { d: p, por: 'puesto' } : null;
}
/** Distancia de edición pequeña (una letra de más o de menos en un apellido abreviado). */
function parecidos(a: string, b: string): boolean {
  if (a === b) return true;
  if (!a || !b || Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 2) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length] <= 2;
}
/** ¿Está escrito este profesorado (con sus sustituciones), y nadie más? */
function coinciden(lineas: string[], docs: Docente[]): boolean {
  const ents = agruparNombres(lineas, docs);
  return ents.length === docs.length && ents.every((e, i) => !!e.dueno && e.por === 'nombre' && ents.findIndex((x) => x.dueno === e.dueno) === i
    && parecidos(claveTxt(separar(e.lineas).entre), claveTxt(e.dueno.sustituye || '')));
}
export interface Entrada { lineas: string[]; dueno: Docente | null; por?: Por }
/**
 * Agrupa las líneas de una celda en nombres: una línea que empieza por «(» (el sustituido)
 * va con la anterior, y un nombre partido en dos líneas («NOMBRE» / «APELLIDO») se junta si así se reconoce a alguien.
 */
export function agruparNombres(lineas: string[], docentes: Docente[] = []): Entrada[] {
  const out: Entrada[] = [];
  for (const l of lineas) {
    const t = (l || '').trim();
    if (!t || esGuion(t)) continue;
    const u = out[out.length - 1];
    if (u && t.startsWith('(')) { u.lineas.push(t); const r = reconocer(u.lineas, docentes); u.dueno = r?.d || null; u.por = r?.por; continue; }
    if (u && !u.dueno && u.lineas.length === 1 && !/\s/.test(u.lineas[0]) && !/\s/.test(t)) {
      const r = reconocer([u.lineas[0] + ' ' + t], docentes);
      if (r) { u.lineas.push(t); u.dueno = r.d; u.por = r.por; continue; }
    }
    const r = reconocer([t], docentes);
    out.push({ lineas: [t], dueno: r?.d || null, por: r?.por });
  }
  return out;
}

// ---------- Lectura de documentos ----------

interface Adaptador {
  tablas(): { el: Element; filas: Element[][] }[];
  lineas(c: Element): string[];
  texto(el: Element): string;
  cubierta(c: Element): boolean;
  escribir(c: Element, lineas: string[]): void;
  /** Cambia un trozo de texto sin tocar el formato (p. ej., la fecha). */
  sustituir(c: Element, re: RegExp, nuevo: string): boolean;
}

/** Cambia el texto que casa con `re` repartido entre varios nodos, dejando el resto como estaba. */
function sustituirEn(nodos: { get: () => string; set: (s: string) => void }[], re: RegExp, nuevo: string): boolean {
  const textos = nodos.map((n) => n.get());
  const m = textos.join('').match(re);
  if (!m || m.index == null) return false;
  let ini = m.index, fin = m.index + m[0].length, pos = 0, puesto = false;
  textos.forEach((t, i) => {
    const a = pos, b = pos + t.length;
    pos = b;
    if (b <= ini || a >= fin) return;
    const desde = Math.max(ini, a) - a, hasta = Math.min(fin, b) - a;
    nodos[i].set(t.slice(0, desde) + (puesto ? '' : nuevo) + t.slice(hasta));
    puesto = true;
  });
  return puesto;
}

function adaptadorDocx(doc: Document): Adaptador {
  const parrafos = (c: Element) => hijos(c, ['p']);
  const textoW = (n: Node): string => {
    let s = '';
    for (const ch of Array.from(n.childNodes)) {
      if (ch.nodeType !== 1) continue;
      const ln = (ch as Element).localName;
      if (ln === 't') s += ch.textContent;
      else if (ln === 'br' || ln === 'cr') s += '\n';
      else if (ln === 'tab') s += ' ';
      else if (ln !== 'pPr' && ln !== 'rPr' && ln !== 'delText' && ln !== 'instrText') s += textoW(ch);
    }
    return s;
  };
  return {
    tablas: () => Array.from(doc.getElementsByTagNameNS(NS_W, 'tbl')).map((t) => ({ el: t, filas: hijos(t, ['tr']).map((tr) => hijos(tr, ['tc'])) })),
    lineas: (c) => parrafos(c).flatMap((p) => textoW(p).split('\n')).map((s) => s.trim()),
    texto: (el) => Array.from(el.getElementsByTagNameNS(NS_W, 't')).map((t) => t.textContent).join(' '),
    cubierta: () => false,
    escribir: (c, lineas) => {
      // Cada línea copia el formato del párrafo que ocupaba su sitio (o del último)
      const ps = parrafos(c);
      const formatos = ps.map((p) => {
        const r0 = p.getElementsByTagNameNS(NS_W, 'r')[0];
        return { pPr: hijos(p, ['pPr'])[0] || null, rPr: r0 ? hijos(r0, ['rPr'])[0] || null : null };
      });
      ps.forEach((p) => c.removeChild(p));
      (lineas.length ? lineas : ['']).forEach((linea, i) => {
        const f = formatos[Math.min(i, formatos.length - 1)];
        const p = doc.createElementNS(NS_W, 'w:p');
        if (f?.pPr) p.appendChild(f.pPr.cloneNode(true));
        const r = doc.createElementNS(NS_W, 'w:r');
        if (f?.rPr) r.appendChild(f.rPr.cloneNode(true));
        const t = doc.createElementNS(NS_W, 'w:t');
        t.textContent = linea;
        r.appendChild(t);
        p.appendChild(r);
        c.appendChild(p);
      });
    },
    sustituir: (c, re, nuevo) => sustituirEn(Array.from(c.getElementsByTagNameNS(NS_W, 't')).map((t) => ({ get: () => t.textContent || '', set: (s: string) => { t.textContent = s; } })), re, nuevo),
  };
}

function adaptadorOdt(doc: Document): Adaptador {
  const filas = (t: Element) => {
    const out: Element[] = [];
    for (const ch of hijos(t, ['table-row', 'table-header-rows', 'table-rows', 'table-row-group'])) {
      if (ch.localName === 'table-row') out.push(ch); else out.push(...hijos(ch, ['table-row']));
    }
    return out;
  };
  const celdas = (tr: Element) => {
    const out: Element[] = [];
    for (const c of hijos(tr, ['table-cell', 'covered-table-cell'])) {
      const n = Math.min(+(c.getAttributeNS(NS_T, 'number-columns-repeated') || 1), 60);
      for (let i = 0; i < n; i++) out.push(c);
    }
    return out;
  };
  const parrafos = (c: Element) => hijos(c, ['p', 'h']);
  const textoNodo = (n: Node): string => {
    let s = '';
    for (const ch of Array.from(n.childNodes)) {
      if (ch.nodeType === 3) s += ch.nodeValue;
      else if (ch.nodeType === 1) {
        const e = ch as Element;
        if (e.localName === 'line-break') s += '\n';
        else if (e.localName === 's') s += ' '.repeat(+(e.getAttributeNS(NS_X, 'c') || 1));
        else if (e.localName === 'tab') s += ' ';
        else if (e.localName !== 'note' && e.localName !== 'annotation') s += textoNodo(e);
      }
    }
    return s;
  };
  return {
    tablas: () => Array.from(doc.getElementsByTagNameNS(NS_T, 'table')).map((t) => ({ el: t, filas: filas(t).map(celdas) })),
    lineas: (c) => parrafos(c).flatMap((p) => textoNodo(p).split('\n')).map((s) => s.trim()),
    texto: (el) => el.textContent || '',
    cubierta: (c) => c.localName === 'covered-table-cell',
    escribir: (c, lineas) => {
      const ps = parrafos(c);
      const formatos = ps.filter((p) => p.localName === 'p').map((p) => ({ p, span: p.getElementsByTagNameNS(NS_X, 'span')[0] || null }));
      ps.forEach((p) => c.removeChild(p));
      (lineas.length ? lineas : ['']).forEach((linea, i) => {
        const f = formatos[Math.min(i, formatos.length - 1)];
        const p = f ? (f.p.cloneNode(false) as Element) : doc.createElementNS(NS_X, 'text:p');
        if (f?.span) { const sp = f.span.cloneNode(false); sp.textContent = linea; p.appendChild(sp); }
        else p.textContent = linea;
        c.appendChild(p);
      });
    },
    sustituir: (c, re, nuevo) => {
      const nodos: Node[] = [];
      const ver = (n: Node) => { for (const ch of Array.from(n.childNodes)) { if (ch.nodeType === 3) nodos.push(ch); else if (ch.nodeType === 1) ver(ch); } };
      ver(c);
      return sustituirEn(nodos.map((n) => ({ get: () => n.nodeValue || '', set: (s: string) => { n.nodeValue = s; } })), re, nuevo);
    },
  };
}

export interface Xml { parser: () => DOMParser; serializer: () => XMLSerializer }
const XML_NAVEGADOR: Xml = { parser: () => new DOMParser(), serializer: () => new XMLSerializer() };

export interface ParteAbierto extends Adaptador {
  nombre: string;
  tipo: 'docx' | 'odt';
  zip: JSZip;
  ruta: string;
  doc: Document;
  dia: number | null;
  fecha: string | null;
}

export async function abrirParte(nombre: string, datos: ArrayBuffer | Uint8Array, xml: Xml = XML_NAVEGADOR): Promise<ParteAbierto> {
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(datos); } catch { throw new Error('No es un documento .docx ni .odt.'); }
  const esOdt = !!zip.file('content.xml') && !zip.file('word/document.xml');
  const ruta = esOdt ? 'content.xml' : 'word/document.xml';
  const f = zip.file(ruta);
  if (!f) throw new Error('No es un documento .docx ni .odt.');
  const doc = xml.parser().parseFromString(await f.async('string'), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length || !doc.documentElement) throw new Error('El documento está dañado o no se puede leer.');
  const P = { nombre, tipo: esOdt ? 'odt' : 'docx', zip, ruta, doc, dia: null, fecha: null, ...(esOdt ? adaptadorOdt(doc) : adaptadorDocx(doc)) } as ParteAbierto;
  const t = claveTxt(doc.documentElement.textContent || '');
  const m = t.match(/DIA(LUNES|MARTES|MIERCOLES|JUEVES|VIERNES)/) || claveTxt(nombre).match(/(LUNES|MARTES|MIERCOLES|JUEVES|VIERNES)/);
  const fe = (doc.documentElement.textContent || '').match(/FECHA\s*:?\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/i);
  P.dia = m ? DIAS_PARTE[m[1]] : null;
  P.fecha = fe ? (fe[3].length === 2 ? '20' + fe[3] : fe[3]) + '-' + fe[2].padStart(2, '0') + '-' + fe[1].padStart(2, '0') : null;
  return P;
}

export async function guardarParte(P: ParteAbierto, xml: Xml = XML_NAVEGADOR): Promise<Uint8Array> {
  let s = xml.serializer().serializeToString(P.doc);
  if (!s.startsWith('<?xml')) s = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + s;
  P.zip.file(P.ruta, s, { createFolders: false });
  if (P.tipo === 'odt' && P.zip.file('mimetype')) P.zip.file('mimetype', await P.zip.file('mimetype')!.async('string'), { compression: 'STORE' });
  return P.zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

// ---------- Estructura de las tablas ----------

export type TurnoParte = 'manana' | 'tarde' | 'noche' | '';
interface Col { j: number; ini: string; fin: string }
interface Tabla { turno: TurnoParte; filas: Element[][]; cols: Col[]; cabecera: Element[] }

function estructura(P: ParteAbierto): Tabla[] {
  const out: Tabla[] = [];
  for (const tb of P.tablas()) {
    const h = tb.filas.findIndex((f) => f.length && claveTxt(P.lineas(f[0]).join(' ')) === 'LECTIVAS');
    if (h < 0) continue;
    const t = claveTxt(P.texto(tb.el));
    const turno: TurnoParte = t.includes('TURNODENOCHE') ? 'noche' : t.includes('TURNODETARDE') ? 'tarde' : t.includes('TURNODEMANANA') ? 'manana' : '';
    const cols: Col[] = [];
    tb.filas[h].forEach((c, j) => {
      if (P.cubierta(c) || (j > 0 && tb.filas[h][j - 1] === c)) return;
      const m = P.lineas(c).join(' ').match(RE_HORA);
      if (!m) return;
      let ini = hhmm(m[1], m[2]);
      const fin = hhmm(m[3], m[4]);
      const prev = cols[cols.length - 1];
      if (prev && aMin(fin) - aMin(ini) < 20 && aMin(prev.fin) < aMin(ini)) ini = prev.fin; // erratas como «13:505»
      cols.push({ j, ini, fin });
    });
    out.push({ turno, filas: tb.filas.slice(h + 1), cols, cabecera: tb.filas[h] });
  }
  return out;
}
const celdaAulaDe = (P: ParteAbierto, fila: Element[], j: number) => {
  for (let k = j - 1; k > 0; k--) if (!P.cubierta(fila[k]) && fila[k] !== fila[j]) return fila[k];
  return null;
};

// ---------- Plan de cambios ----------

export interface CambioParte {
  celda: Element;
  lineas: string[];
  antes: string[];
  tipo: 'fecha' | 'clase' | 'aula' | 'guardia' | 'permanencia';
  fila: string;
  hora: string;
  turno: TurnoParte;
  /** Solo se cambia este trozo de texto (la fecha), respetando el formato. */
  sustituir?: [RegExp, string];
}
/** Un docente tuyo que está en el parte a una hora que la app no le da. */
export interface Sobra { clave: string; docente: string; seccion: Seccion; fila: string; hora: string; turno: TurnoParte; quitado: boolean }
export interface Plan { dia: number | null; fecha: string | null; cambios: CambioParte[]; sobran: Sobra[]; avisos: string[] }

const nombreGrupo = (g: Grupo) => (g.nombreParte || '').trim() || g.nombre;

/** Módulo que da un grupo en una fecha a la hora de una columna del parte. */
function moduloEn(g: Grupo, fecha: string, dia: number, col: Col): Modulo | null {
  if (!g.dias.includes(dia)) return null;
  return g.modulos.find((m) => m.desde <= fecha && fecha <= m.hasta && m.franjas.some((fid) => {
    const f = g.franjas.find((x) => x.id === fid);
    return f && aMin(f.ini) <= aMin(col.ini) + 5 && aMin(f.fin) >= aMin(col.fin) - 5;
  })) || null;
}
/** Aula del módulo anterior de la misma franja (para uno nuevo que aún no tiene). */
const aulaPrevia = (g: Grupo, m: Modulo) => g.modulos
  .filter((x) => x.id !== m.id && x.aula && x.hasta < m.desde && x.franjas.some((f) => m.franjas.includes(f)))
  .sort((a, b) => b.hasta.localeCompare(a.hasta))[0];

/**
 * Qué celdas cambiar en un parte para la semana `w`.
 * Quien sobra se quita en la noche y se deja en la mañana y la tarde, salvo que
 * `decisiones` diga otra cosa (clave → true: quitar, false: dejar).
 */
export function planificar(P: ParteAbierto, ctx: Contexto, w: number, decisiones: Map<string, boolean> = new Map()): Plan {
  const res: Plan = { dia: P.dia, fecha: null, cambios: [], sobran: [], avisos: [] };
  if (P.dia == null) { res.avisos.push('No encuentro de qué día es (DÍA: LUNES…).'); return res; }
  const dia = P.dia;
  const s = ctx.semana(w);
  const fecha = s.dias[dia];
  res.fecha = fecha;
  const docentes = ctx.datos.docentes;
  const vistas = new Set<Element>();
  const cambiar = (celda: Element | null, lineas: string[], info: Omit<CambioParte, 'celda' | 'lineas' | 'antes'>) => {
    if (!celda || vistas.has(celda)) return;
    vistas.add(celda);
    const antes = P.lineas(celda).filter(Boolean);
    if (antes.join('\n') === lineas.filter(Boolean).join('\n')) return;
    res.cambios.push({ celda, lineas, antes, ...info });
  };
  if (!ctx.cal.lectivo(fecha)) res.avisos.push('El ' + fechaParte(fecha) + ' no hay clase (' + ctx.cal.motivo(fecha) + ').');

  // 1. La fecha
  for (const tb of P.tablas()) for (const fila of tb.filas) for (const c of fila) {
    if (P.cubierta(c) || vistas.has(c)) continue;
    const ls = P.lineas(c);
    const k = ls.findIndex((l) => /FECHA/i.test(l) && RE_FECHA.test(l));
    if (k < 0) continue;
    cambiar(c, ls.map((l, i) => (i === k ? l.replace(RE_FECHA, fechaParte(fecha)) : l)).filter(Boolean), { tipo: 'fecha', fila: 'Fecha', hora: '', turno: '', sustituir: [RE_FECHA, fechaParte(fecha)] });
  }

  const tablas = estructura(P);
  const periodos = ctx.periodos.filter((p) => p.dia === dia && !p.recreo && !p.fija);
  const periodosDeCol = (col: Col) => periodos.filter((x) => Math.abs(aMin(x.ini) - aMin(col.ini)) <= 2 && Math.abs(aMin(x.fin) - aMin(col.fin)) <= 2);
  const seccion = (tipo: string) => ctx.tipo(tipo).parte;
  // Horas de cada docente esta semana en ese día
  const horasDe = (d: Docente, sec: Seccion) => d.horas.filter((h) => h.dia === dia && vigente(h, s) && seccion(h.tipo) === sec);
  // Los miércoles y jueves la tarde y la noche no cuadran: una hora que se solapa con la columna se respeta.
  const cubre = (d: Docente, sec: Seccion, col: Col) => horasDe(d, sec).some((h) => Math.min(aMin(h.fin), aMin(col.fin)) - Math.max(aMin(h.ini), aMin(col.ini)) > 0);

  // Dónde aparece ya cada docente (por fila y hora) y en qué tablas existe esa hora
  const presencia = new Map<string, Map<string, Set<number>>>();
  const paginas = new Map<string, { ti: number; turno: TurnoParte }[]>();
  tablas.forEach((T, ti) => {
    for (const fila of T.filas) {
      const sec = fila.length ? FILAS[claveTxt(P.lineas(fila[0]).join(' '))] : undefined;
      if (!sec) continue;
      for (const col of T.cols) {
        const celda = fila[col.j];
        const per = periodosDeCol(col)[0];
        if (!per || !celda || P.cubierta(celda)) continue;
        const k = sec + '|' + per.ini + per.fin;
        if (!paginas.has(k)) paginas.set(k, []);
        paginas.get(k)!.push({ ti, turno: T.turno });
        for (const e of agruparNombres(P.lineas(celda), docentes)) {
          const d = e.dueno;
          if (!d) continue;
          if (!presencia.has(k)) presencia.set(k, new Map());
          const m = presencia.get(k)!;
          if (!m.has(d.id)) m.set(d.id, new Set());
          m.get(d.id)!.add(ti);
        }
      }
    }
  });
  const paginaDestino = (k: string, ini: string, turno: string) => {
    const ps = paginas.get(k) || [];
    const noche = aMin(ini) >= aMin('18:10') ? ps.find((x) => x.turno === 'noche') : null;
    return (noche || ps.find((x) => x.turno === turno) || ps[0] || { ti: -1 }).ti;
  };

  const faltan = new Set<string>();
  const sinNombre = new Set<string>();
  tablas.forEach((T, ti) => {
    for (const fila of T.filas) {
      if (!fila.length) continue;
      const etqTxt = P.lineas(fila[0]).filter(Boolean).join(' ');
      const etq = claveTxt(etqTxt);
      // 2. Clases de la noche de tus grupos
      const g = T.turno === 'noche' ? ctx.datos.grupos.find((x) => claveTxt(nombreGrupo(x)) === etq) : null;
      if (g) {
        for (const col of T.cols) {
          const celda = fila[col.j];
          if (!celda || P.cubierta(celda)) continue;
          const ca = celdaAulaDe(P, fila, col.j);
          const actual = P.lineas(celda).filter(Boolean);
          const m = moduloEn(g, fecha, dia, col);
          const info = { tipo: 'clase' as const, fila: etqTxt, hora: col.ini + '–' + col.fin, turno: T.turno };
          if (!m) {
            if (!(actual.length && actual.every(esGuion))) { cambiar(celda, [GUION_CELDA], info); if (ca) cambiar(ca, [GUION_AULA], { ...info, tipo: 'aula' }); }
            continue;
          }
          const docs = m.docentes.map((id) => ctx.docente(id)).filter(Boolean) as Docente[];
          const mismos = coinciden(actual.slice(1), docs);
          for (const d of docs) if (!d.nombreParte?.trim()) sinNombre.add(d.nombre);
          const mismoCodigo = actual.length > 0 && claveModulo(actual[0]) === claveModulo(m.codigo);
          if (!(mismos && mismoCodigo)) {
            // Si siguen los mismos docentes se respeta cómo estaban escritos
            cambiar(celda, [codigoParte(m.codigo), ...(mismos ? actual.slice(1) : docs.flatMap(lineasDocente))], info);
          }
          const prev = m.aula.trim() ? null : aulaPrevia(g, m);
          // En el parte el aula va sin la palabra «Aula» (la columna ya se llama así)
          const aula = (m.aula.trim() || prev?.aula || '').split('/').map((x) => x.trim().replace(/^aula\s+/i, '')).filter(Boolean);
          if (!m.aula.trim()) faltan.add(m.codigo + ' (' + g.nombre + ')' + (prev ? ': pongo la de ' + prev.codigo + ', ' + prev.aula : ''));
          if (ca) {
            const la = P.lineas(ca).filter(Boolean);
            if (aula.length) { if (claveTxt(la.join('/')) !== claveTxt(aula.join('/'))) cambiar(ca, aula, { ...info, tipo: 'aula' }); }
            else if (la.every(esGuion)) cambiar(ca, [''], { ...info, tipo: 'aula' });
          }
        }
        continue;
      }
      // 3. GUARDIA y PERMANENCIA (cualquier turno): solo tus docentes
      const sec = FILAS[etq];
      if (!sec) continue;
      for (const col of T.cols) {
        const celda = fila[col.j];
        if (!celda || P.cubierta(celda)) continue;
        const pers = periodosDeCol(col);
        if (!pers.length) continue; // hora que la app no lleva
        const k = sec + '|' + pers[0].ini + pers[0].fin;
        const pres = presencia.get(k) || new Map<string, Set<number>>();
        const esperados = docentes
          .filter((d) => horasDe(d, sec).some((h) => pers.some((p) => h.ini <= p.ini && h.fin >= p.fin)))
          .filter((d) => (pres.has(d.id) ? pres.get(d.id)!.has(ti) : paginaDestino(k, pers[0].ini, pers[0].turno) === ti));
        const final: string[] = [];
        const puestos = new Set<string>();
        for (const e of agruparNombres(P.lineas(celda), docentes)) {
          const d = e.dueno;
          if (!d) { final.push(...e.lineas); continue; }
          if (esperados.includes(d) || cubre(d, sec, col)) {
            // Se respeta cómo estaba escrito salvo que haya cambiado (p. ej., a quién sustituye)
            if (!puestos.has(d.id)) { final.push(...(coinciden(e.lineas, [d]) ? e.lineas : lineasDocente(d))); puestos.add(d.id); }
            continue;
          }
          const clave = P.dia + '|' + ti + '|' + etq + '|' + col.ini + '|' + d.id;
          const quitado = decisiones.get(clave) ?? T.turno === 'noche';
          res.sobran.push({ clave, docente: d.nombre, seccion: sec, fila: etqTxt, hora: col.ini + '–' + col.fin, turno: T.turno, quitado });
          // Si se deja, y es la misma persona, se escribe como la tiene la app (p. ej., ya no sustituye a nadie)
          if (!quitado) final.push(...(e.por === 'nombre' && !coinciden(e.lineas, [d]) ? lineasDocente(d) : e.lineas));
        }
        for (const d of esperados) if (!puestos.has(d.id)) { final.push(...lineasDocente(d)); if (!d.nombreParte?.trim()) sinNombre.add(d.nombre); }
        cambiar(celda, final, { tipo: sec === 'GUARDIA' ? 'guardia' : 'permanencia', fila: etqTxt, hora: col.ini + '–' + col.fin, turno: T.turno });
      }
    }
  });
  for (const f of faltan) res.avisos.push('Falta el aula de ' + f + '.');
  // Grupos con clase de noche ese día que no salen en el parte (se llaman distinto)
  const enNoche = new Set(tablas.filter((T) => T.turno === 'noche').flatMap((T) => T.filas.map((f) => (f.length ? claveTxt(P.lineas(f[0]).join(' ')) : ''))));
  if (enNoche.size) for (const g of ctx.datos.grupos) {
    const noche = g.franjas.some((f) => aMin(f.fin) > aMin('18:10') + 30);
    if (g.dias.includes(dia) && noche && !enNoche.has(claveTxt(nombreGrupo(g))))
      res.avisos.push('El grupo ' + g.nombre + ' no está en la noche del parte como «' + nombreGrupo(g) + '». Cambia cómo aparece en el parte (en Grupos) para que se rellene.');
  }
  for (const n of sinNombre) res.avisos.push('Pongo a ' + n + ' como «' + n.toUpperCase() + '»: falta cómo aparece en el parte.');
  return res;
}

export function aplicar(P: ParteAbierto, plan: Plan) {
  for (const c of plan.cambios) {
    if (!(c.sustituir && P.sustituir(c.celda, ...c.sustituir))) P.escribir(c.celda, c.lineas);
  }
}

/** Nombre del archivo nuevo: la fecha del nombre se cambia por la nueva. */
export function nombreNuevo(nombre: string, fecha: string): string {
  const dm = fecha.slice(8, 10) + '-' + fecha.slice(5, 7);
  const limpio = nombre.replace(/^[0-9a-f]{8}-(?=\d)/i, '');
  return /\d{1,2}-\d{1,2}(?=[^\d]*\.(docx|odt)$)/i.test(limpio)
    ? limpio.replace(/\d{1,2}-\d{1,2}(?=[^\d]*\.(docx|odt)$)/i, dm)
    : limpio.replace(/(\.(docx|odt))$/i, '_' + dm + '$1');
}

// ---------- Aprender de los partes ----------

export interface Sugerencia {
  clave: string;
  que: 'nombre' | 'sustituye' | 'aula';
  docente?: string; // id
  grupo?: string;
  modulo?: string; // id
  valor: string;
  texto: string;
  veces: number; // cuántas veces aparece así (se elige la más repetida)
}

const palabras = (s: string) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().split(/[^A-Z]+/).filter((w) => w.length >= 3);
const parecido = (d: Docente, txt: string) => { const a = palabras(d.nombre), b = palabras(txt); return b.filter((w) => a.some((x) => x.startsWith(w) || w.startsWith(x))).length; };

/**
 * Lo que los partes subidos dicen y la app no sabe: cómo aparece un docente que no tiene nombre
 * para el parte, a quién sustituye y el aula de un módulo que no la tiene.
 * Solo mira las clases de la noche de tus grupos y en la fecha de cada parte.
 */
export function aprender(lista: ParteAbierto[], ctx: Contexto): Sugerencia[] {
  const out = new Map<string, Sugerencia>();
  const poner = (x: Omit<Sugerencia, 'veces'>) => {
    const k = x.clave + '|' + x.valor;
    const y = out.get(k);
    if (y) y.veces++; else out.set(k, { ...x, veces: 1 });
  };
  const docentes = ctx.datos.docentes;
  for (const P of lista) {
    if (P.dia == null || !P.fecha) continue;
    for (const T of estructura(P)) {
      if (T.turno !== 'noche') continue;
      for (const fila of T.filas) {
        if (!fila.length) continue;
        const etq = claveTxt(P.lineas(fila[0]).join(' '));
        const g = ctx.datos.grupos.find((x) => claveTxt(nombreGrupo(x)) === etq);
        if (!g) continue;
        for (const col of T.cols) {
          const celda = fila[col.j];
          if (!celda || P.cubierta(celda)) continue;
          const lin = P.lineas(celda).filter((l) => l && !esGuion(l));
          const m = lin.length ? moduloEn(g, P.fecha, P.dia, col) : null;
          if (!m || claveModulo(m.codigo) !== claveModulo(lin[0])) continue;
          const ca = celdaAulaDe(P, fila, col.j);
          const la = ca ? P.lineas(ca).filter((l) => l && !esGuion(l)) : [];
          if (!m.aula.trim() && la.length) poner({ clave: 'a|' + m.id, que: 'aula', grupo: g.id, modulo: m.id, valor: la.join(' / '), texto: m.codigo + ' (' + g.nombre + ') está en el aula ' + la.join(' / ') });
          const docs = m.docentes.map((id) => ctx.docente(id)).filter(Boolean) as Docente[];
          const ents = agruparNombres(lin.slice(1), docentes);
          // Los ya reconocidos: ¿sustituyen a alguien que la app no sabe?
          for (const e of ents) {
            const d = e.dueno;
            const { entre } = separar(e.lineas);
            if (d && docs.includes(d) && entre.trim() && claveTxt(entre) !== claveTxt(d.sustituye || '') && !clavesDocente(d).some((c) => claveTxt(entre).includes(c)))
              poner({ clave: 's|' + d.id, que: 'sustituye', docente: d.id, valor: entre.trim(), texto: d.nombre + ' sustituye a ' + entre.trim() });
          }
          // Los que no tienen nombre para el parte
          const anotar = (d: Docente, e: Entrada) => {
            const { nombre, entre } = separar(e.lineas);
            const n = nombre.replace(/\s+/g, ' ').trim();
            if (!n) return;
            poner({ clave: 'n|' + d.id, que: 'nombre', docente: d.id, valor: n, texto: d.nombre + ' aparece como «' + n + '»' });
            if (entre.trim() && !d.sustituye) poner({ clave: 's|' + d.id, que: 'sustituye', docente: d.id, valor: entre.trim(), texto: d.nombre + ' sustituye a ' + entre.trim() });
          };
          for (const e of ents) if (e.dueno && e.por === 'nombre' && docs.includes(e.dueno) && !e.dueno.nombreParte?.trim()) anotar(e.dueno, e);
          const libres = docs.filter((d) => !d.nombreParte?.trim() && !ents.some((e) => e.dueno === d));
          let sueltas = ents.filter((e) => !e.dueno);
          if (!libres.length || !sueltas.length) continue;
          if (sueltas.length > 1 && sueltas.every((e) => e.lineas.length === 1 && !/\s/.test(e.lineas[0]))) sueltas = [{ lineas: [sueltas.map((e) => e.lineas[0]).join(' ')], dueno: null }];
          if (libres.length === 1 && sueltas.length === 1) anotar(libres[0], sueltas[0]);
          else for (const d of libres) {
            // Desdobles: se reparte por las palabras del nombre
            const pts = sueltas.map((e) => parecido(d, e.lineas.join(' ')));
            const max = Math.max(...pts);
            if (max > 0 && pts.filter((x) => x === max).length === 1) anotar(d, sueltas[pts.indexOf(max)]);
          }
        }
      }
    }
  }
  return elegirSugerencias([...out.values()]);
}

/** Junta sugerencias (de uno o varios partes) y deja, para cada cosa, el valor que más se repite. */
export function elegirSugerencias(xs: Sugerencia[]): Sugerencia[] {
  const suma = new Map<string, Sugerencia>();
  for (const x of xs) {
    const k = x.clave + '|' + x.valor;
    const y = suma.get(k);
    if (y) suma.set(k, { ...y, veces: y.veces + x.veces }); else suma.set(k, { ...x });
  }
  const mejor = new Map<string, Sugerencia>();
  for (const x of suma.values()) { const y = mejor.get(x.clave); if (!y || x.veces > y.veces) mejor.set(x.clave, x); }
  return [...mejor.values()];
}

// ---------- Vista previa ----------

export interface CeldaVista { aula: string[]; texto: string[]; cambio: boolean; antes?: string[]; aulaAntes?: string[] }
export interface FilaVista { etiqueta: string; tipo: 'clase' | 'GUARDIA' | 'PERMANENCIA' | 'otra'; celdas: CeldaVista[]; tuya: boolean }
export interface TablaVista { turno: TurnoParte; horas: string[]; filas: FilaVista[] }

/** Las tablas del parte (ya cambiado, con `aplicar`) y lo que ha cambiado en cada celda. */
export function vista(P: ParteAbierto, plan: Plan, ctx: Contexto): TablaVista[] {
  const cambio = new Map(plan.cambios.map((c) => [c.celda, c]));
  const corta = (h: string) => h.replace(/^0/, '');
  return estructura(P).map((T) => ({
    turno: T.turno,
    horas: T.cols.map((c) => corta(c.ini) + '–' + corta(c.fin)),
    filas: T.filas.filter((f) => f.length && P.lineas(f[0]).some(Boolean)).map((f) => {
      const etq = P.lineas(f[0]).filter(Boolean).join(' ');
      const k = claveTxt(etq);
      const sec = FILAS[k];
      const tuya = !sec && T.turno === 'noche' && ctx.datos.grupos.some((g) => claveTxt(nombreGrupo(g)) === k);
      return {
        etiqueta: etq, tipo: sec || (tuya ? 'clase' : 'otra'), tuya,
        celdas: T.cols.map((c) => {
          const celda = f[c.j];
          const ca = sec ? null : celdaAulaDe(P, f, c.j);
          const cc = celda ? cambio.get(celda) : undefined, ac = ca ? cambio.get(ca) : undefined;
          return {
            aula: ca ? P.lineas(ca).filter(Boolean) : [], texto: celda ? P.lineas(celda).filter(Boolean) : [],
            cambio: !!(cc || ac), ...(cc ? { antes: cc.antes } : {}), ...(ac ? { aulaAntes: ac.antes } : {}),
          };
        }),
      };
    }),
  }));
}

/** Abre un parte, calcula lo que cambia para la semana `w` y lo aplica (listo para ver y guardar). */
export async function prepararParte(nombre: string, bytes: Uint8Array, ctx: Contexto, w: number, decisiones?: Map<string, boolean>, xml?: Xml) {
  const P = await abrirParte(nombre, bytes, xml);
  const sugerencias = aprender([P], ctx);
  const plan = planificar(P, ctx, w, decisiones);
  aplicar(P, plan);
  return { P, plan, sugerencias, tablas: vista(P, plan, ctx), nombreNuevo: plan.fecha ? nombreNuevo(nombre, plan.fecha) : nombre };
}
