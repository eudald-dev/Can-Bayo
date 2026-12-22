import { ApplicationRef, Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { Category } from './models';

export type Theme = 'auto' | 'light' | 'dark';
export interface ToastAction { label: string; run: () => void; }

/** Colores de la barra del sistema (theme-color): grafito y papel de la marca. */
export const THEME_COLOR = { dark: '#0b0d12', light: '#f2f3f6' } as const;

/** Claves de la caché que se guardan en el dispositivo para pintar al instante al abrir la app.
 *  Solo datos pequeños; las listas largas de Movimientos se quedan en memoria. */
const PERSIST = /^(dash:|mes:|dinero$|budgets$|recent$|mensual$|pend$|consents|accounts$|cats$|casa$)/;
const STORAGE_KEY = 'swr:v1';

/** Estado compartido: categorías, pendientes, caché de pantallas, avisos y tema. */
@Injectable({ providedIn: 'root' })
export class StoreService {
  private api = inject(ApiService);
  private appRef = inject(ApplicationRef);

  private cache = new Map<string, unknown>(readPersisted());
  categories = signal<Category[]>(this.cached<Category[]>('cats') ?? []);
  pendingCount = signal(this.cached<unknown[]>('pend')?.length ?? 0);
  toastMsg = signal('');
  toastAction = signal<ToastAction | null>(null);
  /** Sube cuando el usuario pide refrescar (deslizar hacia abajo o botón). */
  refreshTick = signal(0);
  refreshing = signal(false);
  /** Última sincronización correcta con el banco (para la lectura de la barra superior). */
  lastSync = signal<number | null>(readNumber('lastSync'));
  theme = signal<Theme>(readTheme());
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  private persistTimer: ReturnType<typeof setTimeout> | undefined;
  private categoriesFresh = false;
  private ebConfigured: boolean | null = null;
  private hapticLabel: HTMLLabelElement | null = null;

  // ---- Caché "stale-while-revalidate": se pinta lo último conocido al instante
  //      y se actualiza en segundo plano. Lo pequeño sobrevive a cerrar la app. ----
  cached<T>(key: string): T | undefined {
    return this.cache.get(key) as T | undefined;
  }
  remember<T>(key: string, value: T): T {
    this.cache.set(key, value);
    if (PERSIST.test(key)) this.schedulePersist();
    return value;
  }
  /** Tras un cambio (asignar, importar, sincronizar) los datos guardados ya no valen. */
  invalidate() {
    const cats = this.cache.get('cats');
    this.cache.clear();
    if (cats) this.cache.set('cats', cats);
    this.schedulePersist();
  }
  /** Al cerrar sesión no queda nada del usuario en el dispositivo. */
  forget() {
    this.cache.clear();
    try { localStorage.removeItem(STORAGE_KEY); localStorage.removeItem('lastSync'); } catch { /* modo privado */ }
  }
  /** Se escribe agrupado y cuando el navegador está libre: nunca durante un gesto. */
  private schedulePersist() {
    clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      const write = () => {
        const out: Record<string, unknown> = {};
        for (const [k, v] of this.cache) if (PERSIST.test(k)) out[k] = v;
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(out)); } catch { /* lleno o privado */ }
      };
      const ric = (window as Window & { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
      if (ric) ric(write); else write();
    }, 400);
  }

  loadCategories(force = false) {
    if (this.categoriesFresh && !force) return;
    this.categoriesFresh = true;
    this.api.categories().subscribe({
      next: (c) => this.categories.set(this.remember('cats', c)),
      error: () => { this.categoriesFresh = false; },
    });
  }

  refreshPending() {
    this.api.pendientes().subscribe({
      next: (t) => { this.remember('pend', t); this.pendingCount.set(t.length); },
      error: () => {},
    });
  }

  category(id: number | null | undefined): Category | undefined {
    return id == null ? undefined : this.categories().find((c) => c.id === id);
  }

  /** Las categorías más usadas de un tipo: atajos de un toque en Pendientes. */
  topCategories(kind: 'gasto' | 'ingreso', n = 3): Category[] {
    return this.categories()
      .filter((c) => c.kind === kind)
      // Sin uso todavía, manda el orden de alta (las por defecto van de más a menos habituales).
      .sort((a, b) => (b.uso ?? 0) - (a.uso ?? 0) || a.id - b.id)
      .slice(0, n);
  }

  /** Refresco completo: sincroniza el banco (si está conectado) y recarga la pantalla. */
  refreshAll(): Promise<void> {
    if (this.refreshing()) return Promise.resolve();
    this.refreshing.set(true);
    const finish = (msg?: string) => {
      this.invalidate();
      this.loadCategories(true);
      this.refreshPending();
      this.refreshTick.update((n) => n + 1);
      this.refreshing.set(false);
      if (msg) this.toast(msg);
    };
    return new Promise((resolve) => {
      const sync = () =>
        this.api.ebSync().subscribe({
          next: (r) => {
            const err = r.errores?.[0]?.error;
            if (!err) this.markSynced();
            const msg = r.nuevos
              ? `${r.nuevos} movimiento${r.nuevos === 1 ? '' : 's'} nuevo${r.nuevos === 1 ? '' : 's'}`
              : err ? (err.startsWith('El banco limita') ? err : 'No se pudo sincronizar con el banco') : 'Todo al día';
            finish(msg);
            resolve();
          },
          error: () => { finish('No se pudo sincronizar'); resolve(); },
        });
      if (this.ebConfigured === null) {
        this.api.ebStatus().subscribe({
          next: (st) => { this.ebConfigured = st.configured; if (st.configured) sync(); else { finish(); resolve(); } },
          error: () => { this.ebConfigured = false; finish(); resolve(); },
        });
      } else if (this.ebConfigured) {
        sync();
      } else {
        finish();
        resolve();
      }
    });
  }

  private markSynced() {
    const now = Date.now();
    this.lastSync.set(now);
    try { localStorage.setItem('lastSync', String(now)); } catch { /* modo privado */ }
  }

  /** Aviso breve. Con acción (p. ej. «Deshacer») dura más para dar tiempo a pulsarla. */
  toast(msg: string, action?: ToastAction) {
    this.toastMsg.set(msg);
    this.toastAction.set(action ?? null);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.dismissToast(), action ? 5000 : 2600);
  }
  dismissToast() {
    clearTimeout(this.toastTimer);
    this.toastMsg.set('');
    this.toastAction.set(null);
  }

  /** Toque háptico de confirmación. Android: vibrate. iOS 18+: no tiene vibrate, pero
   *  pulsar un <input switch> da un toque del motor háptico; se hace con uno invisible. */
  haptic() {
    try {
      if ('vibrate' in navigator && /android/i.test(navigator.userAgent)) { navigator.vibrate(8); return; }
      if (!/iphone|ipad/i.test(navigator.userAgent)) return;
      if (!this.hapticLabel) {
        const label = document.createElement('label');
        label.setAttribute('aria-hidden', 'true');
        label.style.display = 'none';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.setAttribute('switch', '');
        label.appendChild(input);
        document.body.appendChild(label);
        this.hapticLabel = label;
      }
      this.hapticLabel.click();
    } catch { /* sin soporte */ }
  }

  /** Cambia una lista con View Transitions: las filas que quedan se deslizan a su sitio
   *  y la que sale se va hacia la derecha. Sin soporte o con menos movimiento, al instante. */
  listChange(change: () => void) {
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };
    if (!doc.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { change(); return; }
    const root = document.documentElement;
    root.classList.add('vt-list');
    const vt = doc.startViewTransition(() => { change(); this.appRef.tick(); });
    vt.finished.finally(() => root.classList.remove('vt-list'));
  }

  setTheme(t: Theme) {
    this.theme.set(t);
    // Cambio de tema con fundido (View Transition) en vez de un salto brusco de colores.
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (doc.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.documentElement.classList.add('vt-theme');
      const vt = doc.startViewTransition(() => applyTheme(t)) as { finished: Promise<void> };
      vt.finished.finally(() => document.documentElement.classList.remove('vt-theme'));
    } else applyTheme(t);
    try { localStorage.setItem('theme', t); } catch { /* modo privado */ }
  }
}

function readPersisted(): [string, unknown][] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? Object.entries(JSON.parse(raw) as Record<string, unknown>) : [];
  } catch {
    return [];
  }
}

function readNumber(key: string): number | null {
  try {
    const v = Number(localStorage.getItem(key));
    return v > 0 ? v : null;
  } catch {
    return null;
  }
}

function readTheme(): Theme {
  try {
    const t = localStorage.getItem('theme');
    return t === 'light' || t === 'dark' ? t : 'auto';
  } catch {
    return 'auto';
  }
}

/** Aplica el tema al <html> y al color de la barra del sistema. */
export function applyTheme(t: Theme) {
  const root = document.documentElement;
  if (t === 'auto') delete root.dataset['theme'];
  else root.dataset['theme'] = t;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    const isDarkMeta = (m.getAttribute('media') || '').includes('dark');
    const mode = t === 'auto' ? (isDarkMeta ? 'dark' : 'light') : t;
    m.setAttribute('content', THEME_COLOR[mode]);
  });
}

// ---------------------------------------------------------------------------
// Fechas (todas en hora local: toISOString usa UTC y puede cambiar el día)
// ---------------------------------------------------------------------------
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTHS_LONG = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** Fecha local en formato YYYY-MM-DD. */
export function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function parseIso(iso: string): Date {
  const [yy, mm, dd] = iso.split('-').map(Number);
  return new Date(yy, mm - 1, dd);
}

/** "enero" o "ene" a partir de "YYYY-MM". */
export function monthName(mes: string, long = true): string {
  const m = Number(mes.slice(5, 7)) - 1;
  return (long ? MONTHS_LONG : MONTHS)[m] ?? mes;
}

/** "Hoy", "Ayer" o "Lun 24 nov" (con año si no es el actual). */
export function dayLabel(iso: string | null): string {
  if (!iso) return 'Sin fecha';
  const now = new Date();
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (iso === isoDate(now)) return 'Hoy';
  if (iso === isoDate(y)) return 'Ayer';
  const d = parseIso(iso);
  const wd = WEEKDAYS[d.getDay()].slice(0, 3);
  const s = `${wd} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return (s.charAt(0).toUpperCase() + s.slice(1)) + (d.getFullYear() === now.getFullYear() ? '' : ` ${d.getFullYear()}`);
}

/** "martes 9 de diciembre" (formato de la marca). */
export function longDate(d: Date | string = new Date()): string {
  const date = typeof d === 'string' ? parseIso(d) : d;
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} de ${MONTHS_LONG[date.getMonth()]}`;
}

/** "hace 5 min", "hace 3 h", "hace 2 días". */
export function timeAgo(iso: string | number | null): string {
  if (iso == null) return 'sin sincronizar';
  let t: number;
  if (typeof iso === 'number') t = iso;
  else {
    // El backend guarda UTC; si la fecha llega sin zona horaria, la tratamos como UTC.
    t = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z').getTime();
  }
  const diff = (Date.now() - t) / 1000;
  if (diff < 60) return 'ahora mismo';
  if (diff < 3600) return `hace ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `hace ${Math.floor(diff / 3600)} h`;
  const days = Math.floor(diff / 86400);
  return `hace ${days} día${days === 1 ? '' : 's'}`;
}

/** Iniciales para el monograma de un comercio sin categoría ("Mercadona" → "M"). */
export function monogram(name: string): string {
  const w = (name || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/);
  return ((w[0]?.[0] ?? '?') + (w[1]?.[0] ?? '')).toUpperCase();
}
