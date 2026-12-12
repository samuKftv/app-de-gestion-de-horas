// Almacén de la app: estado, cambios con deshacer y sincronización con la nube.
import { useEffect, useState } from 'preact/hooks';
import { Contexto } from './calculo.ts';
import { clon, configPorDefecto, datosDemo, sanear, type Config, type Datos, type Docente, type Grupo } from './modelo.ts';

export type Fase = 'cargando' | 'entrar' | 'importar' | 'listo' | 'error';
export type Sinc = 'guardado' | 'pendiente' | 'sin-conexion';

export interface Estado {
  fase: Fase;
  demo: boolean;
  usuario: { uid: string; email: string } | null;
  datos: Datos | null;
  ctx: Contexto | null;
  sinc: Sinc;
  error: string;
  importable: { grupos: number; docentes: number } | null;
  nDeshacer: number;
}

export interface Parcial { config?: Config | null; docentes?: Docente[]; grupos?: Grupo[] }

/** Lo que hace falta de un servidor de datos (la nube o, en demostración, este ordenador). */
export interface Backend {
  guardarConfig(c: Config): Promise<void>;
  guardar(col: 'docentes' | 'grupos', x: Docente | Grupo): Promise<void>;
  borrar(col: 'docentes' | 'grupos', id: string): Promise<void>;
  salir(): Promise<void>;
}

export interface Cambio {
  docentes?: Docente[];
  grupos?: Grupo[];
  borrarDocentes?: string[];
  borrarGrupos?: string[];
  config?: Config;
}

interface Paso { antes: { docentes: [string, Docente | null][]; grupos: [string, Grupo | null][]; config?: Config }; msg: string }

let E: Estado = { fase: 'cargando', demo: false, usuario: null, datos: null, ctx: null, sinc: 'guardado', error: '', importable: null, nDeshacer: 0 };
const oyentes = new Set<() => void>();
let backend: Backend | null = null;
let historial: Paso[] = [];

export const estado = () => E;
export function poner(p: Partial<Estado>) {
  E = { ...E, ...p };
  if (p.datos !== undefined) E.ctx = E.datos ? new Contexto(E.datos) : null;
  oyentes.forEach((f) => f());
}
export function useEstado(): Estado {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); oyentes.add(f); return () => { oyentes.delete(f); }; }, []);
  return E;
}

const porNombre = <T extends { nombre: string }>(a: T, b: T) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true, sensitivity: 'base' });

/** Mezcla lo que llega del servidor con lo que ya hay. */
export function recibir(p: Parcial) {
  const d: Datos = E.datos ? { ...E.datos } : { config: configPorDefecto(), docentes: [], grupos: [] };
  if (p.config) { d.config = { ...configPorDefecto(), ...p.config }; sanear({ config: d.config }); }
  if (p.docentes) d.docentes = [...p.docentes].sort(porNombre);
  if (p.grupos) d.grupos = [...p.grupos].sort(porNombre);
  sanear({ docentes: p.docentes, grupos: p.grupos }, d.config.curso);
  poner({ datos: d });
}

export function usarBackend(b: Backend | null) { backend = b; historial = []; poner({ nDeshacer: 0 }); }

/** Aplica un cambio, lo guarda y lo apunta para poder deshacerlo. */
export function cambiar(c: Cambio, msg = '', apuntar = true) {
  if (!E.datos) return;
  const d = E.datos;
  const paso: Paso = { antes: { docentes: [], grupos: [] }, msg };
  const docs = new Map(d.docentes.map((x) => [x.id, x]));
  const grs = new Map(d.grupos.map((x) => [x.id, x]));
  for (const x of c.docentes || []) { paso.antes.docentes.push([x.id, docs.get(x.id) || null]); docs.set(x.id, x); backend?.guardar('docentes', x); }
  for (const id of c.borrarDocentes || []) { paso.antes.docentes.push([id, docs.get(id) || null]); docs.delete(id); backend?.borrar('docentes', id); }
  for (const x of c.grupos || []) { paso.antes.grupos.push([x.id, grs.get(x.id) || null]); grs.set(x.id, x); backend?.guardar('grupos', x); }
  for (const id of c.borrarGrupos || []) { paso.antes.grupos.push([id, grs.get(id) || null]); grs.delete(id); backend?.borrar('grupos', id); }
  let config = d.config;
  if (c.config) { paso.antes.config = d.config; config = c.config; backend?.guardarConfig(config); }
  if (apuntar) { historial.push(paso); if (historial.length > 50) historial.shift(); }
  poner({ datos: { config, docentes: [...docs.values()].sort(porNombre), grupos: [...grs.values()].sort(porNombre) }, nDeshacer: historial.length });
}

/** Deshace el último cambio. Devuelve lo que se ha deshecho. */
export function deshacer(): string {
  const p = historial.pop();
  if (!p) return '';
  const c: Cambio = { docentes: [], grupos: [], borrarDocentes: [], borrarGrupos: [] };
  for (const [id, x] of p.antes.docentes.reverse()) x ? c.docentes!.push(x) : c.borrarDocentes!.push(id);
  for (const [id, x] of p.antes.grupos.reverse()) x ? c.grupos!.push(x) : c.borrarGrupos!.push(id);
  if (p.antes.config) c.config = p.antes.config;
  cambiar(c, '', false);
  poner({ nDeshacer: historial.length });
  return p.msg;
}

/** Sustituye todos los datos (al restaurar una copia o importar). */
export function reemplazarTodo(nuevos: Datos) {
  if (!E.datos) return;
  sanear(nuevos);
  cambiar({
    config: nuevos.config,
    docentes: nuevos.docentes,
    grupos: nuevos.grupos,
    borrarDocentes: E.datos.docentes.filter((x) => !nuevos.docentes.some((y) => y.id === x.id)).map((x) => x.id),
    borrarGrupos: E.datos.grupos.filter((x) => !nuevos.grupos.some((y) => y.id === x.id)).map((x) => x.id),
  }, 'Copia restaurada');
}

export async function salir() { await backend?.salir(); }

// ---------- Modo demostración (sin cuenta, se guarda en este ordenador) ----------

const CLAVE_DEMO = 'cuadrante-demo';
export function arrancarDemo() {
  let datos: Datos;
  try { datos = JSON.parse(localStorage.getItem(CLAVE_DEMO) || ''); } catch { datos = datosDemo(); }
  if (!datos || !datos.config) datos = datosDemo();
  // Se guarda justo después de aplicar el cambio
  const guardarLocal = async () => queueMicrotask(() => { try { localStorage.setItem(CLAVE_DEMO, JSON.stringify(E.datos)); } catch { /* sin almacenamiento */ } });
  usarBackend({ guardarConfig: guardarLocal, guardar: guardarLocal, borrar: guardarLocal, salir: async () => { try { localStorage.removeItem(CLAVE_DEMO); } catch { /* nada */ } location.reload(); } });
  const d = clon(datos);
  sanear(d);
  poner({ demo: true, usuario: { uid: 'demo', email: '' }, fase: 'listo', datos: d });
}
