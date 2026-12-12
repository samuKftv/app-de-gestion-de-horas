// Calendario del curso: semanas, días lectivos, festivos y fechas en español.

export interface NoLectivo { id: string; desde: string; hasta: string; motivo: string }
export interface Curso { inicio: string; fin: string; noLectivos: NoLectivo[] }

const DAY = 864e5;
export const toD = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const toS = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => toS(toD(s) + n * DAY);
export const dow = (s: string) => (new Date(toD(s)).getUTCDay() + 6) % 7; // 0 = lunes
export const mondayOf = (s: string) => addDays(s, -dow(s));
/**
 * Cualquier fecha que pueda venir guardada («2026-9-14», «14/09/2026», «2026-09-14T00:00:00Z»,
 * un número o una fecha de Firestore) en «2026-09-14». Si no se entiende, ''.
 */
export function fechaISO(x: unknown): string {
  let y = 0, m = 0, d = 0;
  if (typeof x === 'string') {
    const t = x.trim();
    let r = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t);
    if (r) { y = +r[1]; m = +r[2]; d = +r[3]; }
    else if ((r = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?!\d)/.exec(t))) { d = +r[1]; m = +r[2]; y = +r[3] < 100 ? 2000 + +r[3] : +r[3]; }
    else return '';
  } else {
    const o = x as { toDate?: () => Date; seconds?: number } | null;
    const ms = typeof x === 'number' ? (x < 1e11 ? x * 1000 : x)
      : x instanceof Date ? x.getTime()
      : o && typeof o.toDate === 'function' ? o.toDate().getTime()
      : o && typeof o.seconds === 'number' ? o.seconds * 1000 : NaN;
    if (!isFinite(ms)) return '';
    const f = new Date(ms);
    y = f.getFullYear(); m = f.getMonth() + 1; d = f.getDate();
  }
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return '';
  const iso = y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  return toS(toD(iso)) === iso ? iso : '';
}
export const hoyISO = () => { const t = new Date(); return toS(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())); };

export const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const dN = (s: string) => +s.slice(8, 10);
const mN = (s: string) => +s.slice(5, 7) - 1;
/** "7 dic" */
export const fCorta = (s: string) => dN(s) + ' ' + MESES[mN(s)];
/** "7 de diciembre" */
export const fLarga = (s: string) => dN(s) + ' de ' + MESES_L[mN(s)];
/** "7–11 de diciembre" o "28 de diciembre – 1 de enero" */
export const rango = (a: string, b: string) => mN(a) === mN(b) ? dN(a) + '–' + dN(b) + ' de ' + MESES_L[mN(b)] : fLarga(a) + ' – ' + fLarga(b);
export const diaMes = (s: string) => dN(s);

export interface Semana {
  i: number;
  lunes: string;
  viernes: string;
  domingo: string;
  dias: string[]; // lunes … viernes
  lectivos: boolean[]; // por día
  festivos: { fecha: string; motivo: string }[];
  /** ningún día lectivo (vacaciones o fuera del curso) */
  sinClase: boolean;
}

/** Calendario calculado a partir del curso. */
export class Calendario {
  readonly semanas: Semana[] = [];
  private noLect = new Map<string, string>();
  private t0: number;
  readonly curso: Curso;

  constructor(curso: Curso) {
    this.curso = curso;
    for (const r of curso.noLectivos || []) {
      if (!r.desde) continue;
      const hasta = r.hasta && r.hasta >= r.desde ? r.hasta : r.desde;
      for (let d = r.desde, k = 0; d <= hasta && k < 400; d = addDays(d, 1), k++) this.noLect.set(d, r.motivo || 'No lectivo');
    }
    const lunes0 = mondayOf(curso.inicio);
    this.t0 = toD(lunes0);
    for (let m = lunes0, i = 0; m <= curso.fin && i < 80; m = addDays(m, 7), i++) {
      const dias = [0, 1, 2, 3, 4].map((k) => addDays(m, k));
      const lectivos = dias.map((d) => this.lectivo(d));
      this.semanas.push({
        i, lunes: m, viernes: dias[4], domingo: addDays(m, 6), dias, lectivos,
        festivos: dias.filter((d) => this.enCurso(d) && this.noLect.has(d)).map((d) => ({ fecha: d, motivo: this.noLect.get(d)! })),
        sinClase: !lectivos.some(Boolean),
      });
    }
  }
  enCurso(d: string) { return d >= this.curso.inicio && d <= this.curso.fin; }
  lectivo(d: string) { return dow(d) < 5 && this.enCurso(d) && !this.noLect.has(d); }
  /** Motivo si el día está dentro del curso pero no hay clase. */
  motivo(d: string): string { return this.enCurso(d) ? this.noLect.get(d) || '' : 'Fuera del curso'; }
  idx(d: string) { return Math.floor((toD(d) - this.t0) / (7 * DAY)); }
  /** Semana de una fecha, ajustada al curso. */
  semanaDe(d: string): number { return Math.max(0, Math.min(this.semanas.length - 1, this.idx(d))); }
  /** Semana en la que estamos (o la primera/última si estamos fuera del curso). */
  actual(): number { return this.semanaDe(hoyISO()); }
}
