// Piezas comunes: iconos, anillo de horas, arrastrar con el ratón y la pregunta «¿Cuándo vale este cambio?».
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Alcance } from '../lib/calculo.ts';
import { estado } from '../lib/datos.ts';

const P: Record<string, string> = {
  semana: 'M4 5h16v15H4zM4 9h16M9 3v4M15 3v4',
  docentes: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  grupos: 'M12 3 3 8l9 5 9-5-9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5',
  parte: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  ajustes: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .3-1.5-1.5.3-2-3-1-1 2h-2l-1-2-3 1 .3 2L6.3 7.8 4.3 7.5l-1 3 2 1v1l-2 1 1 3 2-.3 1.5 1.5-.3 2 3 1 1-2h2l1 2 3-1-.3-2 1.5-1.5 2 .3 1-3-2-1z',
  candado: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z',
  x: 'M6 6l12 12M18 6 6 18',
  deshacer: 'M9 7 4 12l5 5M4 12h11a5 5 0 0 1 0 10h-3',
  izq: 'M15 5l-7 7 7 7',
  der: 'M9 5l7 7-7 7',
  abajo: 'M5 9l7 7 7-7',
  bajar: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  sol: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  luna: 'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z',
  papelera: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
  mas: 'M12 5v14M5 12h14',
  lapiz: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  aulas: 'M4 21V4h11v17M15 6h5v15M2 21h20M11 12h1',
  buscar: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
  ok: 'M5 12l5 5L20 7',
};
export function Icono({ n, t = 18 }: { n: keyof typeof P | string; t?: number }) {
  return (
    <svg width={t} height={t} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={P[n] || ''} />
    </svg>
  );
}

/** Anillo que se llena con las horas hasta el mínimo (naranja si no llega). */
export function Anillo({ valor, min, t = 18, texto }: { valor: number; min: number; t?: number; texto?: boolean }) {
  const pct = min > 0 ? Math.min(1, valor / min) : 1;
  const c = min > 0 && valor < min ? 'var(--warn)' : 'var(--ok)';
  const g = Math.max(3, Math.round(t / 6));
  return (
    <span class="anillo" style={{ width: t + 'px', height: t + 'px', background: `conic-gradient(${c} ${pct * 360}deg, var(--line2) 0)` }}>
      <span style={{ position: 'absolute', inset: g + 'px', borderRadius: '50%', background: 'var(--panel)' }} />
      {texto && <b>{fmtH(valor)}</b>}
    </span>
  );
}
export const fmtH = (n: number) => (Math.round(n * 10) / 10).toLocaleString('es-ES');

// ---------- Arrastrar con el ratón ----------

export interface Arr<T> { dato: T; x: number; y: number }

/**
 * Arrastre con eventos de puntero: funciona igual en Windows y Mac.
 * `soltar` recibe dónde se ha soltado; un clic sin mover no cuenta como arrastre.
 */
export function useArrastre<T>() {
  const [arr, setArr] = useState<Arr<T> | null>(null);
  useEffect(() => {
    document.querySelector('.app')?.classList.toggle('arrastrando', !!arr);
  }, [!!arr]);
  const empezar = (e: PointerEvent, dato: T, soltar: (dato: T, x: number, y: number) => void) => {
    if (e.button !== 0 || (e.target as Element).closest('button.x,button.px')) return;
    const x0 = e.clientX, y0 = e.clientY;
    let activo = false;
    const mover = (ev: PointerEvent) => {
      if (!activo && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
      activo = true;
      ev.preventDefault();
      setArr({ dato, x: ev.clientX, y: ev.clientY });
    };
    const quitar = () => {
      removeEventListener('pointermove', mover);
      removeEventListener('pointerup', fin);
      removeEventListener('pointercancel', cancelar);
      removeEventListener('keydown', tecla);
    };
    const fin = (ev: PointerEvent) => {
      quitar();
      if (!activo) return;
      setArr(null);
      // que el clic de después del arrastre no seleccione nada
      const parar = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
      addEventListener('click', parar, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', parar, { capture: true }), 50);
      soltar(dato, ev.clientX, ev.clientY);
    };
    const cancelar = () => { quitar(); setArr(null); };
    const tecla = (k: KeyboardEvent) => { if (k.key === 'Escape') cancelar(); };
    addEventListener('pointermove', mover);
    addEventListener('pointerup', fin);
    addEventListener('pointercancel', cancelar);
    addEventListener('keydown', tecla);
  };
  return { arr, empezar };
}

export const dentro = (el: Element | null | undefined, x: number, y: number) => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
};

// ---------- ¿Cuándo vale este cambio? ----------

export interface Pregunta { que: string; aplicar: (a: Alcance) => void; cancelar?: () => void }
let preguntaActual: Pregunta | null = null;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

/** Pregunta hasta cuándo vale un cambio, salvo que en Ajustes se haya elegido siempre lo mismo. */
export function preguntar(p: Pregunta) {
  const modo = estado().datos?.config.alMover || 'preguntar';
  if (modo !== 'preguntar') { p.aplicar(modo); return; }
  preguntaActual = p;
  avisar();
}

export function DialogoPregunta() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); oyentes.add(f); return () => { oyentes.delete(f); }; }, []);
  useEffect(() => {
    if (!preguntaActual) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar(null); };
    addEventListener('keydown', k);
    (document.querySelector('.dlg .opt') as HTMLElement | null)?.focus();
    return () => removeEventListener('keydown', k);
  });
  const p = preguntaActual;
  if (!p) return null;
  const cerrar = (a: Alcance | null) => {
    preguntaActual = null;
    avisar();
    if (a) p.aplicar(a); else p.cancelar?.();
  };
  return (
    <div class="scrim" onClick={(e) => { if (e.target === e.currentTarget) cerrar(null); }}>
      <div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlg-t">
        <h2 class="dlg-t" id="dlg-t">¿Cuándo vale este cambio?</h2>
        <p class="dlg-p">{p.que}</p>
        <button class="opt" onClick={() => cerrar('semana')}><b>Solo esta semana</b><span class="mut">La semana que viene vuelve a estar como antes.</span></button>
        <button class="opt" onClick={() => cerrar('adelante')}><b>Desde esta semana en adelante</b><span class="mut">Hasta final de curso o hasta que lo vuelvas a cambiar.</span></button>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button class="btn" onClick={() => cerrar(null)}>Cancelar</button></div>
      </div>
    </div>
  );
}

/** Ventana sencilla con contenido libre. */
export function Ventana({ titulo, children, cerrar }: { titulo: string; children: ComponentChildren; cerrar: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  return (
    <div class="scrim" onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
      <div class="dlg" role="dialog" aria-modal="true" aria-label={titulo} style={{ width: 'min(560px,100%)' }}>
        <h2 class="dlg-t" style={{ marginBottom: '14px' }}>{titulo}</h2>
        {children}
      </div>
    </div>
  );
}

export const alcanceTxt = (a: Alcance) => (a === 'semana' ? ' Solo esta semana.' : ' Desde esta semana en adelante.');
