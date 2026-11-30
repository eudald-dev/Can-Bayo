import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  template: `
    <div class="wrap">
      <form class="card card-pad box" (submit)="submit($event, pw.value)">
        <div class="logo">€</div>
        <h1>Mis Gastos</h1>
        <p class="lead">Introduce tu contraseña para entrar.</p>
        <input #pw class="input" type="password" placeholder="Contraseña" autocomplete="current-password" autofocus />
        @if (error()) { <div class="alert danger">{{ error() }}</div> }
        <button class="btn btn-primary btn-block" type="submit" [disabled]="loading()">
          {{ loading() ? 'Entrando…' : 'Entrar' }}
        </button>
      </form>
    </div>
  `,
  styles: [`
    .wrap { min-height:100dvh; display:grid; place-items:center; padding:20px 16px calc(20px + var(--safe-bottom)); }
    .box { width:100%; max-width:380px; display:flex; flex-direction:column; gap:14px; padding:28px 22px; }
    .logo { width:52px; height:52px; border-radius:16px; display:grid; place-items:center; font-size:26px; font-weight:800;
            background:var(--accent); color:var(--accent-contrast); }
  `],
})
export class LoginPage {
  private auth = inject(AuthService);
  private router = inject(Router);
  error = signal('');
  loading = signal(false);

  submit(e: Event, password: string) {
    e.preventDefault();
    if (!password) return;
    this.loading.set(true);
    this.error.set('');
    this.auth.login(password).subscribe({
      next: () => this.router.navigate(['/']),
      error: () => { this.error.set('Contraseña incorrecta.'); this.loading.set(false); },
    });
  }
}
