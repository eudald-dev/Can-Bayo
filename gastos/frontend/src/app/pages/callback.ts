import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../api.service';

@Component({
  selector: 'app-callback',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="page center">
      @if (state() === 'loading') {
        <h1>Conectando con tu banco…</h1>
        <p>Estamos descargando tus cuentas y tus primeros movimientos.</p>
      } @else if (state() === 'ok') {
        <h1>✅ ¡Banco conectado!</h1>
        <p>Hemos importado {{ nAccounts() }} cuenta(s) y tus movimientos.</p>
        <a routerLink="/" class="btn">Ir al resumen</a>
      } @else {
        <h1>⚠️ No se pudo completar la conexión</h1>
        <p>{{ errorMsg() }}</p>
        <a routerLink="/conexion" class="btn">Volver a intentarlo</a>
      }
    </div>
  `,
  styles: [`
    .center { text-align:center; padding-top:48px; }
    .btn { display:inline-block; margin-top:16px; padding:10px 18px; background:var(--accent); color:#fff;
           border-radius:10px; text-decoration:none; }
  `],
})
export class CallbackPage {
  private api = inject(ApiService);
  state = signal<'loading' | 'ok' | 'error'>('loading');
  nAccounts = signal(0);
  errorMsg = signal('');

  constructor() {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state') || '';
    const error = params.get('error');

    if (error) {
      this.state.set('error');
      this.errorMsg.set('El banco rechazó o canceló la autorización (' + error + ').');
      return;
    }
    if (!code) {
      this.state.set('error');
      this.errorMsg.set('No recibimos el código de autorización. Vuelve a empezar la conexión.');
      return;
    }
    // Comprobación anti-CSRF: el state debe coincidir con el que guardamos.
    const expected = localStorage.getItem('eb_state');
    if (expected && state && expected !== state) {
      this.state.set('error');
      this.errorMsg.set('La verificación de seguridad (state) no coincide. Inténtalo de nuevo.');
      return;
    }

    this.api.ebCallback(code, state).subscribe({
      next: (accounts) => {
        this.nAccounts.set(accounts.length);
        this.state.set('ok');
        localStorage.removeItem('eb_state');
      },
      error: (e) => {
        this.state.set('error');
        this.errorMsg.set(e?.error?.detail || 'Error al crear la sesión. Puede que no completaras la autorización.');
      },
    });
  }
}
