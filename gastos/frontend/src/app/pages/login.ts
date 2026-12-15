import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  template: `
    <div class="wrap">
      <form class="box card" (submit)="submit($event, pw.value)" novalidate>
        <span class="mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l5-5 4 4 8-8"/><path d="M15 8h5v5"/></svg></span>
        <h1>Mis Gastos</h1>
        <p class="lead">Introduce tu contraseña para entrar.</p>
        <div class="field">
          <label for="pw">Contraseña</label>
          <input #pw id="pw" class="input" type="password" autocomplete="current-password" autofocus
                 [attr.aria-invalid]="error() ? 'true' : null" aria-describedby="pw-err" (input)="error.set('')" />
          <p id="pw-err" class="err" role="alert">{{ error() }}</p>
        </div>
        <button class="btn btn-primary btn-block" type="submit" [disabled]="loading()">
          {{ loading() ? 'Entrando…' : 'Entrar' }}
        </button>
      </form>
    </div>
  `,
  styles: [`
    .wrap { min-height:100dvh; display:grid; align-items:center; padding:24px 16px calc(32px + var(--safe-bottom)); }
    .box { width:100%; max-width:400px; margin:0 auto; display:flex; flex-direction:column; gap:14px; padding:28px 22px 22px; }
    .mark { width:52px; height:52px; border-radius:15px; display:grid; place-items:center; background:var(--accent); color:#fff; }
    h1 { font-size:28px; font-weight:700; letter-spacing:-.02em; margin-top:4px; }
    .lead { margin-top:-8px; }
    .field label { font-size:14px; font-weight:600; }
    .err { font-size:13px; color:var(--danger); min-height:1em; }
    .err:empty { display:none; }
    [aria-invalid="true"] { border-color:var(--danger); }
    @media (min-width:900px) { .wrap { align-items:center; } }
  `],
})
export class LoginPage {
  private auth = inject(AuthService);
  private router = inject(Router);
  error = signal('');
  loading = signal(false);

  submit(e: Event, password: string) {
    e.preventDefault();
    if (!password) { this.error.set('Escribe tu contraseña.'); return; }
    this.loading.set(true);
    this.error.set('');
    this.auth.login(password).subscribe({
      next: () => this.router.navigate(['/']),
      error: () => { this.error.set('Contraseña incorrecta. Revisa mayúsculas y vuelve a probar.'); this.loading.set(false); },
    });
  }
}
