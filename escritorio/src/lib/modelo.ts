// Tipos de datos de la app y valores con los que arranca.
import { fechaISO, type Curso } from './curso.ts';
import { aMin, periodosCentro, type Periodo, type Turno } from './horario.ts';

export type SeccionParte = 'LECTIVAS' | 'GUARDIA' | 'PERMANENCIA' | '';

export interface TipoHora {
  id: string;
  nombre: string;
  color: string; // valor CSS
  cuenta: boolean; // cuenta para el mínimo
  parte: SeccionParte; // dónde sale en el parte de guardias
  sistema?: boolean; // Módulo y RD: no se añaden a mano
}

export type AlMover = 'preguntar' | 'semana' | 'adelante';
export type Tema = 'auto' | 'claro' | 'oscuro';

export interface Config {
  curso: Curso;
  periodos: Periodo[];
  tipos: TipoHora[];
  alMover: AlMover;
  tema: Tema;
  guardiasPorSesion: number;
}

/** Una hora puesta a mano (guardia, OC, tutoría…), vigente entre dos fechas. */
export interface Hora {
  id: string;
  tipo: string;
  dia: number;
  ini: string;
  fin: string;
  desde?: string; // lunes de la primera semana (sin fecha: desde el principio)
  hasta?: string; // domingo de la última semana (sin fecha: hasta el final)
  solo?: boolean; // cambio hecho «solo esta semana»
  nota?: string;
}

/** Horas sin hora fija (p. ej. clases con grupos de fuera), que cuentan para el mínimo. */
export interface Extra { id: string; tipo: string; horas: number; descripcion: string; desde?: string; hasta?: string }

export interface Docente {
  id: string;
  nombre: string;
  nombreParte: string; // como aparece en el parte de guardias
  sustituye?: string; // a quién sustituye (sale debajo, entre paréntesis)
  otrosNombres?: string[];
  minimo: number;
  horas: Hora[];
  extras?: Extra[];
  /** No es de la noche: sale de los partes y está para consultar (no se toca al hacer el parte). */
  delCentro?: boolean;
}

export interface Franja { id: string; ini: string; fin: string; horas: number }

export interface Modulo {
  id: string;
  codigo: string;
  docentes: string[]; // 1 o 2 (desdoble)
  aula: string;
  desde: string;
  hasta: string;
  franjas: string[];
  /** Días en que se da (sin poner: los del grupo). */
  dias?: number[];
}

export interface Grupo {
  id: string;
  nombre: string;
  nombreParte: string;
  dias: number[];
  franjas: Franja[];
  modulos: Modulo[];
  turno?: Turno;
  /** De la mañana o la tarde: sale de los partes y está para consultar. */
  delCentro?: boolean;
}

export interface Datos { config: Config; docentes: Docente[]; grupos: Grupo[] }

/**
 * Deja las fechas de los datos como «2026-09-14», que es lo que entiende toda la app, y pone
 * listas vacías donde falten. Cambia los datos que recibe y los devuelve.
 */
export function sanear(d: Partial<Datos>, curso?: Curso): Partial<Datos> {
  const fija = <T extends object>(o: T, k: keyof T, si: string | null) => {
    const v = o[k];
    if (v === undefined || v === null || v === '') { if (si !== null && v !== undefined) (o as Record<keyof T, unknown>)[k] = si; return; }
    const f = fechaISO(v);
    if (f === v) return;
    if (f) (o as Record<keyof T, unknown>)[k] = f;
    else if (si === null) delete o[k];
    else (o as Record<keyof T, unknown>)[k] = si;
  };
  const c = d.config?.curso;
  if (c) {
    const def = CURSO_CENTRO;
    fija(c, 'inicio', def.inicio);
    fija(c, 'fin', def.fin);
    if (Array.isArray(c.noLectivos)) {
      c.noLectivos = c.noLectivos.filter((n) => n && fechaISO(n.desde));
      for (const n of c.noLectivos) { fija(n, 'desde', ''); fija(n, 'hasta', n.desde); if (n.hasta < n.desde) n.hasta = n.desde; }
    } else c.noLectivos = [];
  }
  const cu = c || curso || CURSO_CENTRO;
  for (const x of d.docentes || []) {
    if (!Array.isArray(x.horas)) x.horas = [];
    for (const h of x.horas) { fija(h, 'desde', null); fija(h, 'hasta', null); }
    for (const e of x.extras || []) { fija(e, 'desde', null); fija(e, 'hasta', null); }
  }
  for (const g of d.grupos || []) {
    if (!Array.isArray(g.modulos)) g.modulos = [];
    if (!Array.isArray(g.franjas)) g.franjas = [];
    if (!Array.isArray(g.dias)) g.dias = [];
    for (const m of g.modulos) {
      if (!Array.isArray(m.franjas)) m.franjas = [];
      if (!Array.isArray(m.docentes)) m.docentes = [];
      fija(m, 'desde', cu.inicio);
      fija(m, 'hasta', cu.fin);
      if (!m.desde) m.desde = cu.inicio;
      if (!m.hasta) m.hasta = cu.fin;
      if (m.hasta < m.desde) m.hasta = m.desde;
    }
  }
  return d;
}

export const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const clon = <T>(o: T): T => JSON.parse(JSON.stringify(o));

export const TIPOS_DEF: TipoHora[] = [
  { id: 'mod', nombre: 'Módulo', color: 'var(--mod)', cuenta: true, parte: 'LECTIVAS', sistema: true },
  { id: 'gua', nombre: 'Guardia', color: 'var(--gua)', cuenta: true, parte: 'GUARDIA' },
  { id: 'oc', nombre: 'OC', color: 'var(--oc)', cuenta: true, parte: 'PERMANENCIA' },
  { id: 'ol', nombre: 'OL', color: 'var(--ol)', cuenta: true, parte: '' },
  { id: 'atf', nombre: 'ATF', color: 'var(--atf)', cuenta: true, parte: '' },
  { id: 'tm', nombre: 'Tutoría módulo', color: 'var(--tm)', cuenta: true, parte: '' },
  { id: 'tu', nombre: 'Tutoría', color: 'var(--tu)', cuenta: true, parte: '' },
  { id: 'rd', nombre: 'RD', color: 'var(--rd)', cuenta: true, parte: '', sistema: true },
];
export const COLORES_EXTRA = ['#f2c94c', '#ff9f8f', '#8fd3ff', '#b5e48c', '#e0a6ff', '#ffd6a5'];

export const CURSO_CENTRO: Curso = {
  inicio: '2026-09-17',
  fin: '2027-06-11',
  noLectivos: [
    { id: 'nl1', desde: '2026-10-12', hasta: '2026-10-12', motivo: 'Fiesta Nacional' },
    { id: 'nl2', desde: '2026-11-02', hasta: '2026-11-02', motivo: 'Festivo' },
    { id: 'nl3', desde: '2026-12-05', hasta: '2026-12-08', motivo: 'Puente de diciembre' },
    { id: 'nl4', desde: '2026-12-23', hasta: '2027-01-10', motivo: 'Navidad' },
    { id: 'nl5', desde: '2027-02-02', hasta: '2027-02-02', motivo: 'Festivo' },
    { id: 'nl6', desde: '2027-02-22', hasta: '2027-02-26', motivo: 'Carnaval' },
    { id: 'nl7', desde: '2027-03-20', hasta: '2027-03-28', motivo: 'Semana Santa' },
    { id: 'nl8', desde: '2027-05-03', hasta: '2027-05-03', motivo: 'Festivo' },
    { id: 'nl9', desde: '2027-05-31', hasta: '2027-05-31', motivo: 'Festivo' },
  ],
};

export const configPorDefecto = (): Config => ({
  curso: clon(CURSO_CENTRO),
  periodos: periodosCentro(),
  tipos: clon(TIPOS_DEF),
  alMover: 'preguntar',
  tema: 'auto',
  guardiasPorSesion: 2,
});

export const FRANJAS_NOCHE: Franja[] = [
  { id: 'f1', ini: '18:10', fin: '20:00', horas: 2 },
  { id: 'f2', ini: '20:00', fin: '22:45', horas: 3 },
];

/** Días en que se da un módulo. */
export const diasModulo = (g: Grupo, m: Modulo) => (m.dias && m.dias.length ? m.dias : g.dias);

/** Turno de un grupo: el que tiene puesto o el de su primera franja. */
export function turnoGrupo(g: Grupo): Turno {
  if (g.turno) return g.turno;
  const ini = Math.min(...g.franjas.map((f) => aMin(f.ini)), 24 * 60);
  return ini >= aMin('18:10') ? 'noche' : ini >= aMin('14:00') ? 'tarde' : 'manana';
}
export const NOMBRE_TURNO: Record<Turno, string> = { manana: 'Mañana', tarde: 'Tarde', noche: 'Noche' };

/** Aulas de un módulo, sin la palabra «Aula»: «Aula T1P / 2» → ['T1P', '2']. */
export const aulasDe = (aula: string) => (aula || '').split('/').map((x) => x.trim().replace(/^aula\s+/i, '').trim()).filter((x) => x && !/^[-–—\s]+$/.test(x));

const MINUSCULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e']);
const TRAS = "-’'(.ªº/"; // después de estos, mayúscula
const LETRA = /\p{L}/u;
/** «M.ª CARMEN DE LEÓN» → «M.ª Carmen de León» (para enseñar los nombres del parte). */
export function nombrePropio(s: string): string {
  // Sin «lookbehind» en la expresión: los Mac anteriores a macOS 13.3 no lo entienden y la app no arrancaba
  return (s || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('es').split(' ').map((w, i) => {
    if (i > 0 && MINUSCULAS.has(w)) return w;
    let out = '', antes = '';
    for (const c of w) { out += (antes === '' || TRAS.includes(antes)) && LETRA.test(c) ? c.toLocaleUpperCase('es') : c; antes = c; }
    return out;
  }).join(' ');
}

/** Nombre corto para listas: «Ana Martín Ruiz» → «Ana M.» */
const PREFIJO = /^(m\.?ª\.?|ma\.|m\.)$/i;
const PARTICULA = /^(de|del|la|las|los|y|e)$/i;
/**
 * Nombre corto de cada docente, sin repetir: «Mª Paz G.»; si hay dos iguales,
 * con el primer apellido entero («Mª Paz Gallardo») y, si aun así coinciden, el nombre entero.
 */
export function nombresCortos(docentes: { id: string; nombre: string }[]): Map<string, string> {
  const partes = (n: string) => {
    const w = (n || '').trim().split(/\s+/).filter(Boolean);
    let i = 1;
    let pila = w[0] || '';
    if (PREFIJO.test(pila) && w[1]) { pila += ' ' + w[1]; i = 2; }
    const resto = w.slice(i).filter((x) => !PARTICULA.test(x));
    return { pila, ap: resto[0] || '', entero: w.join(' ') };
  };
  const ps = docentes.map((d) => ({ id: d.id, ...partes(d.nombre) }));
  const nivel = [
    (p: (typeof ps)[number]) => p.pila + (p.ap ? ' ' + p.ap[0] + '.' : ''),
    (p: (typeof ps)[number]) => p.pila + (p.ap ? ' ' + p.ap : ''),
    (p: (typeof ps)[number]) => p.entero,
  ];
  const out = new Map<string, string>();
  for (const p of ps) {
    let txt = p.entero;
    for (const f of nivel) {
      const t = f(p);
      if (ps.filter((q) => f(q).toLocaleLowerCase('es') === t.toLocaleLowerCase('es')).length === 1) { txt = t; break; }
    }
    out.set(p.id, txt);
  }
  return out;
}

export const corto = (nombre: string) => {
  const p = (nombre || '').trim().split(/\s+/);
  return p.length > 1 ? p[0] + ' ' + p[1][0] + '.' : p[0] || '';
};

/** Datos inventados para probar la app sin cuenta (modo demostración). */
export function datosDemo(): Datos {
  const config = configPorDefecto();
  const D = (id: string, nombre: string, minimo: number, horas: [string, number, string, string][]): Docente => ({
    id, nombre, nombreParte: nombre.toUpperCase(), minimo,
    horas: horas.map(([tipo, dia, ini, fin], k) => ({ id: id + 'h' + k, tipo, dia, ini, fin })),
  });
  // [tipo, día, hora de inicio] de la noche (sesiones de 55 min) y alguna de tarde
  const N = (x: [string, number, string][]): [string, number, string, string][] =>
    x.map(([t, d, i]) => { const [h, m] = i.split(':').map(Number); const f = h * 60 + m + (i === '16:40' ? 50 : 55); return [t, d, i, String(Math.floor(f / 60)).padStart(2, '0') + ':' + String(f % 60).padStart(2, '0')]; });
  const docentes: Docente[] = [
    D('ana', 'Ana Martín', 24, N([['gua', 0, '20:00'], ['gua', 0, '21:50'], ['gua', 1, '20:55'], ['gua', 2, '20:00'], ['gua', 2, '21:50'], ['gua', 3, '20:55'], ['tm', 0, '17:15'], ['ol', 1, '17:15']])),
    D('bru', 'Bruno Díaz', 21, N([['gua', 0, '18:10'], ['gua', 1, '19:05'], ['oc', 2, '18:10'], ['gua', 3, '18:10'], ['tm', 2, '16:40']])),
    D('car', 'Carmen Gil', 18, N([['gua', 0, '20:55'], ['gua', 1, '20:55'], ['gua', 2, '20:00'], ['gua', 3, '20:00'], ['oc', 3, '21:50']])),
    D('dan', 'Daniel Ortega', 24, N([['gua', 0, '20:00'], ['oc', 0, '21:50'], ['gua', 1, '20:00'], ['gua', 1, '21:50'], ['gua', 2, '20:55'], ['gua', 2, '21:50'], ['gua', 3, '21:50'], ['ol', 3, '16:50']])),
    D('ele', 'Elena Suárez', 18, N([['gua', 0, '18:10'], ['gua', 1, '19:05'], ['gua', 2, '18:10'], ['gua', 3, '19:05']])),
    D('fer', 'Fernando León', 21, N([['gua', 0, '19:05'], ['gua', 1, '18:10'], ['gua', 2, '19:05'], ['gua', 3, '18:10'], ['tu', 1, '17:15']])),
    D('gra', 'Gracia Herrera', 18, N([['gua', 0, '20:55'], ['gua', 1, '20:00'], ['gua', 1, '21:50'], ['oc', 2, '20:55'], ['gua', 3, '20:00']])),
    D('hug', 'Hugo Rivas', 21, N([['gua', 0, '19:05'], ['gua', 1, '18:10'], ['gua', 2, '19:05'], ['oc', 3, '19:05']])),
  ];
  const fr = () => FRANJAS_NOCHE.map((f) => ({ ...f }));
  const M = (id: string, codigo: string, docentes: string[], aula: string, desde: string, hasta: string, franja: string): Modulo =>
    ({ id, codigo, docentes, aula, desde, hasta, franjas: [franja] });
  const grupos: Grupo[] = [
    { id: 'g1', nombre: '1º Estética', nombreParte: '1º ESTÉTICA', dias: [0, 1, 2, 3], franjas: fr(), modulos: [
      M('m1', 'IJK', ['ana'], 'Aula 9', '2026-09-17', '2027-06-11', 'f1'),
      M('m2', 'IMH', ['bru'], 'Aula 1', '2026-09-17', '2027-06-11', 'f2')] },
    { id: 'g2', nombre: '2º Peluquería', nombreParte: '2º PELUQUERÍA', dias: [0, 1, 2, 3], franjas: fr(), modulos: [
      M('m3', 'CRM', ['dan'], 'Aula T1C', '2026-09-17', '2027-02-05', 'f1'),
      M('m4', 'DCP', ['car'], 'Aula T1C', '2027-02-08', '2027-06-11', 'f1'),
      M('m5', 'PUQ', ['fer'], 'Aula 7', '2026-09-17', '2026-12-11', 'f2'),
      M('m6', 'PVS', ['fer'], 'Aula 7', '2026-12-14', '2027-06-11', 'f2')] },
    { id: 'g3', nombre: '1º Estética Superior', nombreParte: '1º EST. SUPERIOR', dias: [0, 1, 2, 3], franjas: fr(), modulos: [
      M('m7', 'EIC', ['gra'], 'Aula T1P', '2026-09-17', '2027-06-11', 'f1'),
      M('m8', 'CSY', ['ele', 'hug'], 'Aula T1C', '2026-09-17', '2026-12-16', 'f2'),
      M('m9', 'PCH', ['ele', 'hug'], '', '2026-12-17', '2027-06-11', 'f2')] },
    { id: 'g4', nombre: 'Semipresencial', nombreParte: 'SEMIPRESENCIAL', dias: [4], franjas: [{ id: 'f1', ini: '12:10', fin: '14:00', horas: 2 }], modulos: [
      M('m10', 'EIE', ['car'], 'Aula 2', '2026-09-17', '2027-06-11', 'f1')] },
  ];
  return { config, docentes, grupos };
}
