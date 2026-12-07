// Calendario del curso: semanas, días lectivos, festivos y fechas en español.

export interface NoLectivo { id: string; desde: string; hasta: string; motivo: string }
export interface Curso { inicio: string; fin: string; noLectivos: NoLectivo[] }

const DAY = 864e5;
export const toD = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const toS = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => toS(toD(s) + n * DAY);
export const dow = (s: string) => (new Date(toD(s)).getUTCDay() + 6) % 7; // 0 = lunes
export const mondayOf = (s: string) => addDays(s, -dow(s));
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
