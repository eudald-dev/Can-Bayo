import { Injectable, signal } from '@angular/core';

const KEY = 'panel:pin'; // huella del PIN; si existe, este dispositivo está en modo panel

async function hash(pin: string): Promise<string> {
  const data = new TextEncoder().encode('casa-panel:' + pin);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Modo panel (spec RF-016, UI-014): la tablet solo enseña Casa. Para ver Gastos o Ajustes hay que
 * salir del panel con un PIN guardado SOLO en este dispositivo. Es una barrera de uso diario, no de seguridad: los datos los
 * protege la sesión del backend.
 */
@Injectable({ providedIn: 'root' })
export class PanelService {
  readonly active = signal(this.read() !== null);

  private read(): string | null {
    try { return localStorage.getItem(KEY); } catch { return null; }
  }

  /** Rutas que se pueden ver en modo panel. */
  allows(url: string): boolean {
    return url.startsWith('/panel') || url.startsWith('/casa') || url.startsWith('/login');
  }

  async enable(pin: string) {
    localStorage.setItem(KEY, await hash(pin));
    this.active.set(true);
  }

  async check(pin: string): Promise<boolean> {
    return (await hash(pin)) === this.read();
  }

  disable() {
    try { localStorage.removeItem(KEY); } catch { /* modo privado */ }
    this.active.set(false);
  }
}
