import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  template: `
    <div class="wrap scene">
      <form class="box" (submit)="submit($event, pw.value)" novalidate>
        <p class="hud">Acceso · <b>Privado</b></p>
        <h1 class="wide">Gastos<i aria-hidden="true"></i></h1>
        <p class="lead">Tu dinero, cada día. Introduce tu contraseña para entrar.</p>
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
    .wrap { min-height:100dvh; display:grid; align-items:end; padding:24px 20px calc(32px + var(--safe-bottom)); }
    .box { width:100%; max-width:400px; margin:0 auto; display:flex; flex-direction:column; gap:16px; }
    h1 { font-size:56px; line-height:.9; text-transform:uppercase; display:flex; align-items:flex-start; gap:6px; }
    h1 i { width:12px; height:12px; border-radius:50%; background:var(--accent); margin-top:6px; }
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
