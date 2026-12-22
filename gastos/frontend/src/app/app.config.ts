import {
  ApplicationConfig,
  isDevMode,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import {
  ActivatedRouteSnapshot,
  PreloadAllModules,
  ViewTransitionInfo,
  provideRouter,
  withInMemoryScrolling,
  withPreloading,
  withViewTransitions,
} from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideServiceWorker } from '@angular/service-worker';
import { routes } from './app.routes';
import { authInterceptor } from './auth.interceptor';

/** Orden de las pantallas: decide si la transición avanza (→) o retrocede (←).
 *  El detalle de categoría va "dentro" del Resumen; importar y la vuelta del banco, de Bancos;
 *  la ficha de un aparato, dentro de Casa. */
const ORDER = ['', 'dinero', 'categoria', 'pendientes', 'movimientos', 'evolucion', 'casa', 'panel', 'conexion', 'importar', 'ajustes', 'presupuestos', 'avisos'];

function depth(snap: ActivatedRouteSnapshot): { index: number; path: string } {
  let s = snap;
  while (s.firstChild) s = s.firstChild;
  const path = s.pathFromRoot.map((r) => r.routeConfig?.path ?? '').filter(Boolean).join('/');
  return { index: ORDER.indexOf(path.split('/')[0]), path };
}

/** Transición direccional: el contenido se desliza hacia un lado según la pestaña de destino;
 *  las barras (con view-transition-name propio) se quedan quietas. Cambiar solo los filtros
 *  de una pantalla (query params) no anima. */
function onViewTransitionCreated({ transition, from, to }: ViewTransitionInfo) {
  const a = depth(from), b = depth(to);
  if (a.path === b.path) { transition.skipTransition(); return; }
  const root = document.documentElement;
  root.dataset['vt'] = b.index > a.index || b.path.startsWith(a.path + '/') ? 'fwd' : 'back';
  transition.finished.finally(() => delete root.dataset['vt']);
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Sin zone.js: la app se basa en signals y solo se redibuja lo que cambia.
    provideZonelessChangeDetection(),
    provideRouter(
      routes,
      withViewTransitions({ skipInitialTransition: true, onViewTransitionCreated }),
      // Al volver atrás recupera la posición de scroll; al entrar en otra pantalla, arriba.
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
      // Las pantallas se cargan aparte pero se precargan: navegación instantánea.
      withPreloading(PreloadAllModules),
    ),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
    // App instalable que arranca al instante y sin red (solo en la versión compilada).
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerImmediately',
    }),
  ],
};
