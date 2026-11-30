import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../api.service';
import { StoreService } from '../store.service';

@Component({
  selector: 'app-callback',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="page">
      <div class="card card-pad center">
        @if (state() === 'loading') {
          <div class="spinner"></div>
          <h1>Conectando con tu banco…</h1>
          <p class="lead">Descargando tus cuentas y movimientos.</p>
        } @else if (state() === 'ok') {
          <div class="big">✅</div>
          <h1>¡Banco conectado!</h1>
          <p class="lead">{{ nAccounts() }} cuenta(s) importada(s) con sus movimientos.</p>
          <a routerLink="/" class="btn btn-primary btn-block">Ver resumen</a>
        } @else {
          <div class="big">⚠️</div>
          <h1>No se pudo conectar</h1>
          <p class="lead">{{ errorMsg() }}</p>
          <a routerLink="/conexion" class="btn btn-primary btn-block">Volver a intentarlo</a>
        }
      </div>
    </div>
  `,
  styles: [`
    .center { text-align:center; display:flex; flex-direction:column; gap:12px; padding:32px 20px; margin-top:24px; }
    .center h1 { font-size:22px; }
    .big { font-size:48px; }
  `],
})
export class CallbackPage {
  private api = inject(ApiService);
  private store = inject(StoreService);
  state = signal<'loading' | 'ok' | 'error'>('loading');
  nAccounts = signal(0);
  errorMsg = signal('');

  constructor() {
    // Enable Banking vuelve a redirect_url con ?code=...&state=... (o ?error=...).
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state') || '';
    const error = params.get('error');
    const errorDesc = params.get('error_description');

    // El code solo vale una vez: lo quitamos de la URL para que recargar no lo reutilice.
    history.replaceState(null, '', window.location.pathname);

    if (error) { this.fail(`El banco canceló o rechazó la autorización (${errorDesc || error}).`); return; }
    if (!code) { this.fail('No llegó el código de autorización. Vuelve a empezar la conexión.'); return; }

    // El backend comprueba el state (anti-CSRF): así funciona aunque el banco
    // te devuelva a otro navegador distinto del que iniciaste la conexión.
    this.api.ebCallback(code, state).subscribe({
      next: (accounts) => {
        this.nAccounts.set(accounts.length);
        this.state.set('ok');
        this.store.refreshPending();
      },
      error: (e) => this.fail(e?.error?.detail || 'Error al crear la sesión con el banco.'),
    });
  }

  private fail(msg: string) {
    this.errorMsg.set(msg);
    this.state.set('error');
  }
}
