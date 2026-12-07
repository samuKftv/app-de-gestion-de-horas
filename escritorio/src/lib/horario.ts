// Horario del centro: sesiones de cada día, cadenas de sesiones seguidas y cómo encajar una hora en ellas.

export type Turno = 'manana' | 'tarde' | 'noche';

export interface Periodo {
  id: string;
  dia: number; // 0 = lunes … 4 = viernes
  ini: string; // "HH:MM"
  fin: string;
  turno: Turno;
  recreo?: boolean;
  fija?: string; // sesión fija para todo el profesorado (p. ej. "rd")
}

export const aMin = (t: string): number => {
  const [h, m] = (t || '0:0').split(':').map(Number);
  return h * 60 + (m || 0);
};
export const aHora = (m: number): string => {
  m = Math.max(0, Math.min(24 * 60 - 1, Math.round(m)));
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
};
/** "08:05" → "8:05" para mostrar */
export const hm = (t: string): string => t.replace(/^0(\d)/, '$1');

/** Sesiones de `dur` minutos entre ini y fin, saltando los recreos. */
export function generarSesiones(dia: number, ini: string, fin: string, dur: number, recreos: [string, string][], turno: Turno): Periodo[] {
  const out: Periodo[] = [];
  const rs = recreos.map(([a, b]) => [aMin(a), aMin(b)]).sort((x, y) => x[0] - y[0]);
  let t = aMin(ini);
  const tf = aMin(fin);
  for (let k = 0; k < 40 && t < tf; k++) {
    const r = rs.find((x) => x[0] >= t && x[0] < t + dur);
    if (r) {
      out.push({ id: '', dia, ini: aHora(r[0]), fin: aHora(r[1]), turno, recreo: true });
      t = r[1];
      continue;
    }
    if (t + dur > tf) break;
    out.push({ id: '', dia, ini: aHora(t), fin: aHora(t + dur), turno });
    t += dur;
  }
  return out.map((p) => ({ ...p, id: 'd' + dia + '-' + p.turno[0] + p.ini.replace(':', '') }));
}

/** Horario del CIFP (curso 2026-27). Se puede cambiar desde Ajustes. */
export function periodosCentro(): Periodo[] {
  const r1045: [string, string][] = [['10:45', '11:15']];
  const ps: Periodo[] = [
    // Mañanas
    ...[0, 1, 3, 4].flatMap((d) => generarSesiones(d, '08:00', '14:00', 55, r1045, 'manana')),
    ...generarSesiones(2, '08:00', '13:30', 50, [['10:30', '11:00']], 'manana'),
    // Tardes
    ...[0, 1].flatMap((d) => generarSesiones(d, '14:00', '20:00', 55, [['16:45', '17:15']], 'tarde')),
    ...generarSesiones(2, '15:00', '20:30', 50, [['17:30', '18:00']], 'tarde'),
    ...generarSesiones(3, '15:00', '21:00', 55, [['17:45', '18:15']], 'tarde'),
    ...generarSesiones(4, '14:00', '20:00', 55, [['16:45', '17:15']], 'tarde'),
    // Noches (de lunes a jueves; el viernes no hay)
    ...[0, 1, 2, 3].flatMap((d) => generarSesiones(d, '18:10', '22:45', 55, [], 'noche')),
    // Reunión de departamento: miércoles de 14:00 a 15:00, para todos
    { id: 'd2-rd', dia: 2, ini: '14:00', fin: '15:00', turno: 'tarde', fija: 'rd' },
  ];
  return ps.sort((a, b) => a.dia - b.dia || a.ini.localeCompare(b.ini));
}

export interface Sesion {
  ini: string;
  fin: string;
  a: number; // minutos
  b: number;
  turnos: Turno[];
}

/** Sesiones de clase de un día (sin recreos ni fijas), sin repetir las que coinciden en tarde y noche. */
export function sesionesDia(periodos: Periodo[], dia: number): Sesion[] {
  const m = new Map<string, Sesion>();
  for (const p of periodos) {
    if (p.dia !== dia || p.recreo || p.fija) continue;
    const k = p.ini + '|' + p.fin;
    const s = m.get(k);
    if (s) { if (!s.turnos.includes(p.turno)) s.turnos.push(p.turno); }
    else m.set(k, { ini: p.ini, fin: p.fin, a: aMin(p.ini), b: aMin(p.fin), turnos: [p.turno] });
  }
  return [...m.values()].sort((x, y) => x.a - y.a || x.b - y.b);
}

/**
 * Cadenas de sesiones seguidas de un día. Una sesión sigue a otra si empieza
 * cuando la otra acaba (o tras un recreo que empieza justo entonces).
 * El miércoles y el jueves la tarde y la noche van desfasadas: son cadenas distintas.
 */
export function cadenasDia(periodos: Periodo[], dia: number): Sesion[][] {
  const ses = sesionesDia(periodos, dia);
  const recreos = periodos.filter((p) => p.dia === dia && p.recreo).map((p) => [aMin(p.ini), aMin(p.fin)]);
  const siguiente = (s: Sesion): Sesion | undefined => {
    const c = ses.filter((x) => x.a === s.b);
    if (c.length) return c.find((x) => x.turnos.some((t) => s.turnos.includes(t))) || c[0];
    const r = recreos.find(([a]) => a === s.b);
    if (r) return ses.find((x) => x.a === r[1]);
    return undefined;
  };
  const tienePrevia = new Set<Sesion>();
  for (const s of ses) { const n = siguiente(s); if (n) tienePrevia.add(n); }
  const out: Sesion[][] = [];
  for (const s of ses) {
    if (tienePrevia.has(s)) continue;
    const c: Sesion[] = [];
    for (let x: Sesion | undefined = s; x && c.length < 30; x = siguiente(x)) c.push(x);
    out.push(c);
  }
  return out;
}

/**
 * Sesiones que ocupa un tramo: las de la cadena en la que empieza (el miércoles y el jueves,
 * una hora de tarde de 18:00 a 19:40 no es la noche de 18:10 aunque se pisen).
 */
export function sesionesTramo(periodos: Periodo[], dia: number, ini: string, fin: string): Sesion[] {
  const a = aMin(ini), b = aMin(fin);
  const dentro = (s: Sesion) => s.a >= a - 2 && s.b <= b + 2;
  const cs = cadenasDia(periodos, dia).filter((c) => c.some((s) => Math.abs(s.a - a) <= 2));
  const c = cs.find((x) => x.some((s) => Math.abs(s.b - b) <= 2)) || cs[0];
  return (c || sesionesDia(periodos, dia)).filter(dentro);
}

/** Cuántas horas cuenta un tramo: las sesiones que caben enteras en él, en la mejor cadena. */
export function horasTramo(periodos: Periodo[], dia: number, ini: string, fin: string): number {
  const a = aMin(ini), b = aMin(fin);
  if (b <= a) return 0;
  const fija = periodos.find((p) => p.dia === dia && p.fija && p.ini === ini && p.fin === fin);
  if (fija) return 1;
  let best = 0;
  for (const c of cadenasDia(periodos, dia)) best = Math.max(best, c.filter((s) => s.a >= a && s.b <= b).length);
  return best || Math.max(1, Math.round((b - a) / 55));
}

/** Turno al que pertenece un tramo (por su primera sesión). */
export function turnoDe(periodos: Periodo[], dia: number, ini: string): Turno | null {
  const s = sesionesDia(periodos, dia).find((x) => x.ini === ini);
  return s ? (s.turnos.includes('noche') ? 'noche' : s.turnos[0]) : null;
}

/**
 * Encaja una hora de `n` sesiones en el día `dia`, empezando lo más cerca posible
 * del minuto `t`. Si el miércoles o el jueves hay dos cadenas a esa hora, prefiere
 * la del turno `pref`. Devuelve null si a esa hora no hay clases ese día.
 */
export function encajar(periodos: Periodo[], dia: number, t: number, n: number, pref?: Turno | null): { ini: string; fin: string } | null {
  const cadenas = cadenasDia(periodos, dia).filter((c) => c.length >= n);
  const dentro = cadenas.filter((c) => t >= c[0].a - 20 && t < c[c.length - 1].b);
  if (!dentro.length) return null;
  const c = dentro.find((x) => pref && x.some((s) => s.turnos.includes(pref))) || dentro[0];
  let i = 0, mejor = Infinity;
  c.forEach((s, k) => { const d = Math.abs(s.a - t); if (d < mejor) { mejor = d; i = k; } });
  i = Math.min(i, c.length - n);
  return { ini: c[i].ini, fin: c[i + n - 1].fin };
}

/** Dos tramos chocan si se pisan al menos la mitad del más corto (tarde y noche desfasadas no chocan). */
export function chocan(a1: string, b1: string, a2: string, b2: string): boolean {
  const x1 = aMin(a1), y1 = aMin(b1), x2 = aMin(a2), y2 = aMin(b2);
  const sol = Math.min(y1, y2) - Math.max(x1, x2);
  if (sol <= 0) return false;
  return sol * 2 >= Math.min(y1 - x1, y2 - x2);
}

/** Sesiones de la noche de un día (para el cuadrante de guardias). */
export function sesionesNoche(periodos: Periodo[], dia: number): Sesion[] {
  return sesionesDia(periodos, dia).filter((s) => s.turnos.includes('noche'));
}

export const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
export const DIAS_C = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'];
