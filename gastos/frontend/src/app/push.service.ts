import { Injectable, inject, signal } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { firstValueFrom, take } from 'rxjs';
import { ApiService } from './api.service';

export type PushState = 'cargando' | 'no-disponible' | 'bloqueado' | 'activo' | 'inactivo';
/** Por qué no se pueden activar los avisos aquí (para explicarlo en pantalla). */
export type PushBlocker = '' | 'https' | 'dev' | 'navegador';

/** Avisos de presupuesto con Web Push. Los muestra el service worker de Angular (ngsw),
 *  así que solo funcionan en la app compilada y en un contexto seguro (https o localhost). */
@Injectable({ providedIn: 'root' })
export class PushService {
  private sw = inject(SwPush);
  private api = inject(ApiService);
  state = signal<PushState>('cargando');
  blocker = signal<PushBlocker>('');

  constructor() {
    const blocker: PushBlocker =
      !window.isSecureContext ? 'https'
      : !('Notification' in window) || !('PushManager' in window) ? 'navegador'
      : !this.sw.isEnabled ? 'dev' : '';
    if (blocker) {
      this.unavailable(blocker);
      return;
    }
    this.sw.subscription.subscribe((s) => {
      if (Notification.permission === 'denied') this.state.set('bloqueado');
      else this.state.set(s ? 'activo' : 'inactivo');
    });
  }

  private unavailable(why: PushBlocker) {
    this.blocker.set(why);
    this.state.set('no-disponible');
  }

  /** Pide permiso, se suscribe al servicio de push del navegador y se lo dice al backend. */
  async enable() {
    const { clave } = await firstValueFrom(this.api.pushKey());
    const sub = await this.sw.requestSubscription({ serverPublicKey: clave });
    await firstValueFrom(this.api.pushSubscribe(sub.toJSON()));
  }

  async disable() {
    const sub = await firstValueFrom(this.sw.subscription.pipe(take(1)));
    if (sub) await firstValueFrom(this.api.pushUnsubscribe(sub.endpoint));
    await this.sw.unsubscribe().catch(() => undefined);
  }

  test() {
    return firstValueFrom(this.api.pushTest());
  }
}
