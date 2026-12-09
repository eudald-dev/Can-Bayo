import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import {
  PreloadAllModules,
  provideRouter,
  withInMemoryScrolling,
  withPreloading,
  withViewTransitions,
} from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { routes } from './app.routes';
import { authInterceptor } from './auth.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Sin zone.js: la app se basa en signals y solo se redibuja lo que cambia.
    provideZonelessChangeDetection(),
    provideRouter(
      routes,
      // Transición nativa y suave entre pantallas (View Transitions API).
      withViewTransitions({ skipInitialTransition: true }),
      // Al volver atrás recupera la posición de scroll; al entrar en otra pantalla, arriba.
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
      // Las pantallas se cargan aparte pero se precargan: navegación instantánea.
      withPreloading(PreloadAllModules),
    ),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
  ],
};
