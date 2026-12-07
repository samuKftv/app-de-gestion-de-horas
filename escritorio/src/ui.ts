// Estado de la interfaz: pantalla, semana y selección (se recuerda en el enlace interno).
import { useEffect, useState } from 'preact/hooks';

export type Pantalla = 'semana' | 'docentes' | 'grupos' | 'aulas' | 'parte' | 'ajustes';
export interface UI { pantalla: Pantalla; w: number | null; docente: string; grupo: string; msg: string; msgMal: boolean }

const leerHash = (): Partial<UI> => {
  const [p, sel] = location.hash.replace(/^#\/?/, '').split('/');
  const pantalla = (['semana', 'docentes', 'grupos', 'aulas', 'parte', 'ajustes'] as Pantalla[]).includes(p as Pantalla) ? (p as Pantalla) : 'semana';
  return { pantalla, ...(pantalla === 'docentes' && sel ? { docente: decodeURIComponent(sel) } : {}), ...(pantalla === 'grupos' && sel ? { grupo: decodeURIComponent(sel) } : {}) };
};

let U: UI = { pantalla: 'semana', w: null, docente: '', grupo: '', msg: '', msgMal: false, ...leerHash() };
const oyentes = new Set<() => void>();
export const ui = () => U;
export function setUI(p: Partial<UI>) {
  U = { ...U, ...p };
  const sel = U.pantalla === 'docentes' ? U.docente : U.pantalla === 'grupos' ? U.grupo : '';
  const h = '#/' + U.pantalla + (sel ? '/' + encodeURIComponent(sel) : '');
  if (location.hash !== h) history.replaceState(null, '', h);
  oyentes.forEach((f) => f());
}
export const ir = (pantalla: Pantalla, extra: Partial<UI> = {}) => setUI({ pantalla, msg: '', msgMal: false, ...extra });
export const decir = (msg: string, mal = false) => setUI({ msg, msgMal: mal });

export function useUI(): UI {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); oyentes.add(f); return () => { oyentes.delete(f); }; }, []);
  return U;
}
