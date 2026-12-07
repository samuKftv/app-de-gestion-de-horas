// Lee los datos de la web anterior (misma cuenta) y los pasa al formato de la app de escritorio.
import { collection, doc, getDoc, getDocs, type Firestore } from 'firebase/firestore';
import { addDays, mondayOf } from './curso.ts';
import { periodosCentro } from './horario.ts';
import { COLORES_EXTRA, configPorDefecto, nuevoId, type Datos, type Docente, type Extra, type Grupo, type Hora, type TipoHora } from './modelo.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Viejo = Record<string, any>;

const leer = async (db: Firestore, uid: string, col: string): Promise<Viejo[]> =>
  (await getDocs(collection(db, 'usuarios', uid, col))).docs.map((d) => ({ id: d.id, ...d.data() }));

export async function contarAntiguo(db: Firestore, uid: string) {
  const [g, p] = await Promise.all([leer(db, uid, 'grupos'), leer(db, uid, 'profesores')]);
  return { grupos: g.length, docentes: p.length };
}

export async function importarAntiguo(db: Firestore, uid: string): Promise<Datos> {
  const [cursoSnap, grupos, profesores, asignaciones] = await Promise.all([
    getDoc(doc(db, 'usuarios', uid, 'config', 'curso')), leer(db, uid, 'grupos'), leer(db, uid, 'profesores'), leer(db, uid, 'asignaciones'),
  ]);
  return convertir(cursoSnap.exists() ? cursoSnap.data() : null, grupos, profesores, asignaciones);
}

const POR_NOMBRE: Record<string, string> = { guardia: 'gua', oc: 'oc', ol: 'ol', atf: 'atf', 'tutoría módulo': 'tm', 'tutoria modulo': 'tm', 'tutoría': 'tu', tutoria: 'tu', rd: 'rd' };

/** Conversión pura (se puede probar sin la nube). */
export function convertir(curso: Viejo | null, grupos: Viejo[], profesores: Viejo[], asignaciones: Viejo[]): Datos {
  const config = configPorDefecto();
  if (curso?.inicio && curso?.fin) {
    config.curso = {
      inicio: curso.inicio, fin: curso.fin,
      noLectivos: (curso.noLectivos || []).filter((r: Viejo) => r.desde).map((r: Viejo) => ({ id: r.id || nuevoId(), desde: r.desde, hasta: r.hasta || r.desde, motivo: r.motivo || 'No lectivo' })),
    };
  }
  // Tipos de hora: los de siempre y los que hubiera inventados
  const tipoDe = (nombre: string): string => {
    const n = (nombre || 'Otra').trim();
    const k = POR_NOMBRE[n.toLowerCase()];
    if (k) return k;
    let t = config.tipos.find((x) => x.nombre.toLowerCase() === n.toLowerCase());
    if (!t) {
      t = { id: 'x' + nuevoId(), nombre: n, color: COLORES_EXTRA[(config.tipos.length - 8 + COLORES_EXTRA.length) % COLORES_EXTRA.length], cuenta: true, parte: '' } as TipoHora;
      config.tipos.push(t);
    }
    return t.id;
  };
  // Sesiones viejas: «d0-1810» → lunes 18:10; el final se busca en el horario del centro
  const viejos = new Map<string, Viejo>((curso?.periodos || []).map((p: Viejo) => [p.id, p]));
  const nuevos = periodosCentro();
  const sesion = (per: string): { dia: number; ini: string; fin: string } | null => {
    const v = viejos.get(per);
    if (v && v.dia != null && v.ini && v.fin) return { dia: +v.dia, ini: v.ini, fin: v.fin };
    const m = /^d(\d)-(\d\d)(\d\d)$/.exec(per || '');
    if (!m) return null;
    const dia = +m[1], ini = m[2] + ':' + m[3];
    const p = nuevos.find((x) => x.dia === dia && x.ini === ini && !x.recreo && !x.fija);
    return p ? { dia, ini, fin: p.fin } : null;
  };
  const lunes = (f?: string) => (f ? mondayOf(f) : undefined);
  const domingo = (f?: string) => (f ? addDays(mondayOf(f), 6) : undefined);

  const docentes: Docente[] = profesores.map((p) => {
    const horas: Hora[] = [];
    for (const o of p.horario || []) {
      const s = sesion(o.per);
      if (!s || /^rd$/i.test(o.tipo || '')) continue;
      const h: Hora = { id: o.id || nuevoId(), tipo: tipoDe(o.tipo), ...s };
      if (o.desde) h.desde = lunes(o.desde);
      if (o.hasta) h.hasta = domingo(o.hasta);
      horas.push(h);
    }
    const extras: Extra[] = asignaciones.filter((a) => a.profesorId === p.id && +a.horas > 0).map((a) => {
      const e: Extra = { id: a.id || nuevoId(), tipo: tipoDe(a.tipo), horas: +a.horas, descripcion: a.descripcion || '' };
      if (a.desde) e.desde = lunes(a.desde);
      if (a.hasta) e.hasta = domingo(a.hasta);
      return e;
    });
    // «NOMBRE APELLIDO (OTRA PERSONA)»: el nombre y, entre paréntesis, a quién sustituye
    const np = String(p.nombreParte || '').replace(/\s+/g, ' ').trim().match(/^(.*?)\s*(?:\(([^)]*)\)?)?$/)!;
    const d: Docente = {
      id: p.id, nombre: (p.nombre || 'Sin nombre').trim(), nombreParte: np[1].trim(),
      minimo: p.minimo === '' || p.minimo == null ? 0 : +p.minimo, horas,
    };
    if (np[2]?.trim()) d.sustituye = np[2].trim();
    if (extras.length) d.extras = extras;
    if (p.otrosNombres?.length) d.otrosNombres = p.otrosNombres;
    return d;
  });

  const ids = new Set(docentes.map((d) => d.id));
  const nuevosGrupos: Grupo[] = grupos.map((g) => ({
    id: g.id, nombre: (g.nombre || 'Grupo').trim(), nombreParte: (g.nombreParte || '').trim() || NOMBRES_PARTE_GRUPO[g.id] || '',
    dias: (g.dias || [0, 1, 2, 3]).map(Number),
    franjas: (g.franjas || []).map((f: Viejo, i: number) => ({ id: f.id || 'f' + (i + 1), ini: f.ini, fin: f.fin, horas: f.horas !== '' && f.horas != null ? +f.horas : 0 })),
    modulos: (g.modulos || []).filter((m: Viejo) => m.desde).map((m: Viejo) => ({
      id: m.id || nuevoId(), codigo: (m.nombre || '').trim() || 'Módulo',
      docentes: [m.profesorId, m.profesorId2].filter((x, i, a) => x && ids.has(x) && a.indexOf(x) === i),
      aula: m.aula || '', desde: m.desde, hasta: m.hasta && m.hasta >= m.desde ? m.hasta : m.desde, franjas: m.franjas || [],
    })),
  }));
  return { config, docentes, grupos: nuevosGrupos };
}

/** Cómo salían en el parte los grupos de la web anterior. */
const NOMBRES_PARTE_GRUPO: Record<string, string> = {
  'g-1-gm-estetica': '1º ESTÉTICA Y BELLEZA', 'g-2-gm-estetica': '2º ESTÉTICA Y BELLEZA',
  'g-1-gm-peluqueria': '1º PELUQUERÍA', 'g-2-gm-peluqueria': '2º PELUQUERÍA',
  'g-1-gm-confeccion': '1º CONFECCIÓN', 'g-2-gm-confeccion': '2º CONFECCIÓN',
  'g-1-gs-estetica': '1ºESTÉTICA INTEGRAL', 'g-2-gs-estetica': '2ºESTÉTICA INTEGRAL',
};
