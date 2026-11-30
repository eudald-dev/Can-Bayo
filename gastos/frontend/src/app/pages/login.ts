import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [],
  template: `
    <div class="wrap">
      <form class="box" (submit)="submit($event, pw.value)">
        <div class="brand">💶 Mis Gastos</div>
        <p class="sub">Introduce tu contraseña para acceder.</p>
        <input #pw type="password" placeholder="Contraseña" autofocus />
        @if (error()) { <div class="err">{{ error() }}</div> }
        <button type="submit" [disabled]="loading()">
          {{ loading() ? 'Entrando…' : 'Entrar' }}
        </button>
      </form>
    </div>
  `,
  styles: [`
    .wrap { min-height:100vh; display:flex; align-items:center; justify-content:center; padding:20px; }
    .box { background:var(--surface); border:1px solid var(--border); border-radius:16px; padding:28px;
           width:100%; max-width:340px; display:flex; flex-direction:column; gap:12px; }
    .brand { font-weight:800; font-size:20px; }
    .sub { color:var(--muted); margin:0; font-size:14px; }
    input { padding:11px 12px; border:1px solid var(--border); border-radius:10px; background:var(--bg); color:var(--text); }
    button { padding:11px; border:none; border-radius:10px; background:var(--accent); color:#fff; cursor:pointer; font-size:15px; }
    button:disabled { opacity:.5; }
    .err { color:#e53935; font-size:14px; }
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
      error: () => {
        this.error.set('Contraseña incorrecta.');
        this.loading.set(false);
      },
    });
  }
}
