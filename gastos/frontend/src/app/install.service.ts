import { Injectable, signal } from '@angular/core';

/** Evento `beforeinstallprompt` de Chrome (no está en los tipos del DOM). */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type W = Window & { __installPrompt?: InstallPromptEvent | null };

/**
 * Instalar la app (PWA) desde Ajustes. Chrome lanza `beforeinstallprompt` al cargar, antes de
 * que exista este servicio: el script de index.html lo guarda en `window.__installPrompt`.
 * Solo funciona en la app compilada servida por HTTPS (Vercel) o en localhost.
 */
@Injectable({ providedIn: 'root' })
export class InstallService {
  private w = window as W;
  readonly canInstall = signal(!!this.w.__installPrompt);
  readonly installed = signal(
    matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
  );
  readonly ios = /iphone|ipad|ipod/i.test(navigator.userAgent);

  constructor() {
    addEventListener('app-installable', () => this.canInstall.set(!!this.w.__installPrompt));
    addEventListener('appinstalled', () => {
      this.w.__installPrompt = null;
      this.canInstall.set(false);
      this.installed.set(true);
    });
  }

  /** Muestra el diálogo del navegador. Devuelve true si el usuario acepta. */
  async install(): Promise<boolean> {
    const evt = this.w.__installPrompt;
    if (!evt) return false;
    await evt.prompt();
    const { outcome } = await evt.userChoice;
    this.w.__installPrompt = null; // el aviso solo se puede usar una vez
    this.canInstall.set(false);
    return outcome === 'accepted';
  }
}
