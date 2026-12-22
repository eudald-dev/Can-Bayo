import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';

/** Número de avisos sin leer para la campana (RF-029). Se pide al abrir la app, al volver a ella
 *  y tras sincronizar; es una consulta mínima (`limit=1`). */
@Injectable({ providedIn: 'root' })
export class AvisosService {
  private api = inject(ApiService);
  private auth = inject(AuthService);
  noLeidos = signal(0);

  constructor() {
    const onVisible = () => { if (document.visibilityState === 'visible') this.refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('visibilitychange', onVisible));
  }

  refresh() {
    if (!this.auth.hasAccess()) return;
    this.api.avisos(1).subscribe({ next: (r) => this.noLeidos.set(r.no_leidos), error: () => {} });
  }

  /** Marca todo como leído (al abrir Recibidos). `hay`: la lista recién cargada trae no leídos
   *  (al abrir Avisos directamente, la campana aún no sabe cuántos hay). */
  markAllRead(hay = false) {
    if (!hay && !this.noLeidos()) return;
    this.noLeidos.set(0);
    this.api.avisosLeidos().subscribe({ next: (r) => this.noLeidos.set(r.no_leidos), error: () => {} });
  }
}
