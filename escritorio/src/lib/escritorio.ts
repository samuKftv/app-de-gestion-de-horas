// Lo que solo existe en la app instalada: copias en el disco, abrir/guardar archivos y actualizaciones.
import type { Datos } from './modelo.ts';

export const enEscritorio = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const hoy = () => new Date().toISOString().slice(0, 10);
const hora = () => { const d = new Date(); return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); };
const CARPETA = 'copias';
const MAX_COPIAS = 30;

export const aTexto = (d: Datos) => JSON.stringify({ app: 'cuadrante-docente', version: 1, fecha: new Date().toISOString(), datos: d }, null, 1);
export function deTexto(txt: string): Datos {
  const o = JSON.parse(txt);
  const d = o?.datos || o;
  if (!d?.config || !Array.isArray(d.docentes) || !Array.isArray(d.grupos)) throw new Error('Ese archivo no es una copia de Cuadrante Docente.');
  return d;
}

/** Copia del día en la carpeta de la app (una por día; se guardan las últimas 30). */
export async function copiaDelDia(d: Datos, forzar = false): Promise<string> {
  if (!enEscritorio()) return '';
  const fs = await import('@tauri-apps/plugin-fs');
  const base = { baseDir: fs.BaseDirectory.AppData };
  await fs.mkdir(CARPETA, { ...base, recursive: true });
  const nombre = CARPETA + '/copia-' + hoy() + '.json';
  if (!forzar && (await fs.exists(nombre, base))) return '';
  await fs.writeTextFile(nombre, aTexto(d), base);
  const lista = (await fs.readDir(CARPETA, base)).map((e) => e.name).filter((n) => /^copia-.*\.json$/.test(n)).sort();
  for (const viejo of lista.slice(0, Math.max(0, lista.length - MAX_COPIAS))) await fs.remove(CARPETA + '/' + viejo, base);
  try { localStorage.setItem('cuadrante-ultima-copia', hoy() + ' ' + hora()); } catch { /* nada */ }
  return hora();
}
export const ultimaCopia = () => { try { return localStorage.getItem('cuadrante-ultima-copia') || ''; } catch { return ''; } };

/** Guarda una copia donde diga el usuario. */
export async function exportar(d: Datos): Promise<boolean> {
  const nombre = 'cuadrante-docente-' + hoy() + '.json';
  if (!enEscritorio()) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([aTexto(d)], { type: 'application/json' }));
    a.download = nombre;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return true;
  }
  const { save } = await import('@tauri-apps/plugin-dialog');
  const ruta = await save({ defaultPath: nombre, filters: [{ name: 'Copia', extensions: ['json'] }] });
  if (!ruta) return false;
  const fs = await import('@tauri-apps/plugin-fs');
  await fs.writeTextFile(ruta, aTexto(d));
  return true;
}

/** Elige un archivo de copia y devuelve su contenido (o null si se cancela). */
export async function elegirCopia(): Promise<string | null> {
  if (!enEscritorio()) {
    return new Promise((ok) => {
      const i = document.createElement('input');
      i.type = 'file';
      i.accept = '.json,application/json';
      i.onchange = () => { const f = i.files?.[0]; if (!f) return ok(null); f.text().then(ok, () => ok(null)); };
      i.click();
    });
  }
  const { open } = await import('@tauri-apps/plugin-dialog');
  const fs = await import('@tauri-apps/plugin-fs');
  const base = await (await import('@tauri-apps/api/path')).appDataDir();
  const ruta = await open({ multiple: false, defaultPath: base + '/' + CARPETA, filters: [{ name: 'Copia', extensions: ['json'] }] });
  if (!ruta || Array.isArray(ruta)) return null;
  return fs.readTextFile(ruta);
}

export interface Actualizacion { version: string; instalar: () => Promise<void> }

/** Busca una versión nueva en GitHub. */
export async function buscarActualizacion(): Promise<Actualizacion | null> {
  if (!enEscritorio()) return null;
  const { check } = await import('@tauri-apps/plugin-updater');
  const u = await check();
  if (!u) return null;
  return {
    version: u.version,
    instalar: async () => {
      await u.downloadAndInstall();
      const { relaunch } = await import('@tauri-apps/plugin-process');
      await relaunch();
    },
  };
}

export async function versionApp(): Promise<string> {
  if (!enEscritorio()) return import.meta.env.VITE_VERSION || 'navegador';
  const { getVersion } = await import('@tauri-apps/api/app');
  return getVersion();
}

const TIPOS_DOC: Record<string, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  odt: 'application/vnd.oasis.opendocument.text',
};

/**
 * Guarda varios archivos. En la app se elige una carpeta y se escriben ahí (devuelve la carpeta);
 * en el navegador se descargan uno tras otro. Devuelve null si se cancela.
 */
export async function guardarArchivos(archivos: { nombre: string; bytes: Uint8Array }[]): Promise<string | null> {
  if (!enEscritorio()) {
    for (const [i, f] of archivos.entries()) {
      const a = document.createElement('a');
      const ext = f.nombre.split('.').pop()!.toLowerCase();
      a.href = URL.createObjectURL(new Blob([f.bytes as BlobPart], { type: TIPOS_DOC[ext] || 'application/octet-stream' }));
      a.download = f.nombre;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      if (i < archivos.length - 1) await new Promise((ok) => setTimeout(ok, 350));
    }
    return 'Descargas';
  }
  const { open } = await import('@tauri-apps/plugin-dialog');
  const carpeta = await open({ directory: true, multiple: false, title: 'Elige dónde guardar los partes' });
  if (!carpeta || Array.isArray(carpeta)) return null;
  const fs = await import('@tauri-apps/plugin-fs');
  const { join } = await import('@tauri-apps/api/path');
  for (const f of archivos) await fs.writeFile(await join(carpeta, f.nombre), f.bytes);
  return carpeta;
}
