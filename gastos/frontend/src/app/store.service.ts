import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { Category } from './models';

/** Estado compartido: categorías, contador de pendientes y avisos (toast). */
@Injectable({ providedIn: 'root' })
export class StoreService {
  private api = inject(ApiService);

  categories = signal<Category[]>([]);
  pendingCount = signal(0);
  toastMsg = signal('');
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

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

  toast(msg: string) {
    this.toastMsg.set(msg);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastMsg.set(''), 2600);
  }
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
  return new Intl.DateTimeFormat('es-ES', {
    weekday: 'short', day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }),
  }).format(d);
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
