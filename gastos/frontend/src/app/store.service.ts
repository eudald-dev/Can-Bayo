import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { Category } from './models';

export type Theme = 'auto' | 'light' | 'dark';

/** Estado compartido: categorías, pendientes, caché de pantallas, avisos y tema. */
@Injectable({ providedIn: 'root' })
export class StoreService {
  private api = inject(ApiService);

  categories = signal<Category[]>([]);
  pendingCount = signal(0);
  toastMsg = signal('');
  /** Sube cuando el usuario pide refrescar (deslizar hacia abajo o botón). */
  refreshTick = signal(0);
  refreshing = signal(false);
  theme = signal<Theme>(readTheme());
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  private cache = new Map<string, unknown>();
  private ebConfigured: boolean | null = null;

  // ---- Caché "stale-while-revalidate": se pinta lo último conocido al instante
  //      y se actualiza en segundo plano. ----
  cached<T>(key: string): T | undefined {
    return this.cache.get(key) as T | undefined;
  }
  remember<T>(key: string, value: T): T {
    this.cache.set(key, value);
    return value;
  }
  /** Tras un cambio (asignar, importar, sincronizar) los datos guardados ya no valen. */
  invalidate() {
    this.cache.clear();
  }

  loadCategories(force = false) {
    if (this.categories().length && !force) return;
    this.api.categories().subscribe({ next: (c) => this.categories.set(c), error: () => {} });
  }

  refreshPending() {
    this.api.pendientes().subscribe({ next: (t) => this.pendingCount.set(t.length), error: () => {} });
  }

  category(id: number | null | undefined): Category | undefined {
    return id == null ? undefined : this.categories().find((c) => c.id === id);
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
          next: (r) => { finish(r.nuevos ? `${r.nuevos} movimiento(s) nuevo(s)` : 'Todo al día'); resolve(); },
          error: () => { finish(); resolve(); },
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

  toast(msg: string) {
    this.toastMsg.set(msg);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastMsg.set(''), 2600);
  }

  /** Vibración corta de confirmación (Android; en iOS no hace nada). */
  haptic() {
    try { navigator.vibrate?.(10); } catch { /* sin soporte */ }
  }

  setTheme(t: Theme) {
    this.theme.set(t);
    applyTheme(t);
    try { localStorage.setItem('theme', t); } catch { /* modo privado */ }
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
    const media = m.getAttribute('media') || '';
    const isDarkMeta = media.includes('dark');
    const color = t === 'auto' ? (isDarkMeta ? '#0c0d12' : '#f4f5f9') : t === 'dark' ? '#0c0d12' : '#f4f5f9';
    m.setAttribute('content', color);
  });
}

/** Fecha local en formato YYYY-MM-DD (toISOString usa UTC y puede cambiar el día). */
export function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** "Hoy", "Ayer" o "lun, 24 nov". */
export function dayLabel(iso: string | null): string {
  if (!iso) return 'Sin fecha';
  const today = isoDate(new Date());
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (iso === today) return 'Hoy';
  if (iso === isoDate(y)) return 'Ayer';
  const [yy, mm, dd] = iso.split('-').map(Number);
  const d = new Date(yy, mm - 1, dd);
  const sameYear = yy === new Date().getFullYear();
  const s = new Intl.DateTimeFormat('es-ES', {
    weekday: 'short', day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }),
  }).format(d);
  return s.charAt(0).toUpperCase() + s.slice(1); // "Lun, 7 dic" (el mes, en minúscula)
}

/** "hace 5 min", "hace 3 h", "hace 2 días". */
export function timeAgo(iso: string | null): string {
  if (!iso) return 'sin sincronizar';
  // El backend guarda UTC; si la fecha llega sin zona horaria, la tratamos como UTC.
  const withTz = /[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z';
  const diff = (Date.now() - new Date(withTz).getTime()) / 1000;
  if (diff < 60) return 'ahora mismo';
  if (diff < 3600) return `hace ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `hace ${Math.floor(diff / 3600)} h`;
  return `hace ${Math.floor(diff / 86400)} días`;
}
