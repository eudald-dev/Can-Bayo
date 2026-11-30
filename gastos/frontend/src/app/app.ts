import { Component, inject, signal } from '@angular/core';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from './auth.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    @if (isLogin()) {
      <router-outlet />
    } @else {
      <div class="shell">
        <aside class="nav">
          <div class="brand">💶 Mis Gastos</div>
          <nav>
            <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">📊 Resumen</a>
            <a routerLink="/pendientes" routerLinkActive="active">⏳ Pendientes</a>
            <a routerLink="/movimientos" routerLinkActive="active">📃 Movimientos</a>
            <a routerLink="/importar" routerLinkActive="active">📥 Importar CSV</a>
            <a routerLink="/conexion" routerLinkActive="active">🏦 Conectar banco</a>
            <a routerLink="/ajustes" routerLinkActive="active">🏷️ Categorías</a>
          </nav>
          @if (auth.authRequired() && auth.token()) {
            <button class="logout" (click)="logout()">Cerrar sesión</button>
          }
        </aside>
        <main class="content">
          <router-outlet />
        </main>
      </div>
    }
  `,
  styles: [`
    .shell { display:flex; min-height:100vh; }
    .nav { width:220px; flex-shrink:0; background:var(--surface); border-right:1px solid var(--border);
           padding:20px 14px; position:sticky; top:0; height:100vh; display:flex; flex-direction:column; }
    .brand { font-weight:800; font-size:18px; margin-bottom:24px; padding:0 8px; }
    .nav nav { display:flex; flex-direction:column; gap:4px; }
    .nav a { padding:10px 12px; border-radius:10px; text-decoration:none; color:var(--text); font-size:15px; }
    .nav a:hover { background:var(--bg); }
    .nav a.active { background:var(--accent); color:#fff; }
    .logout { margin-top:auto; padding:9px; border:1px solid var(--border); border-radius:10px;
              background:transparent; color:var(--muted); cursor:pointer; }
    .logout:hover { color:var(--text); }
    .content { flex:1; padding:28px 32px; max-width:1100px; }
    @media (max-width:720px){
      .shell { flex-direction:column; }
      .nav { width:auto; height:auto; position:static; border-right:none; border-bottom:1px solid var(--border); }
      .nav nav { flex-direction:row; flex-wrap:wrap; }
      .brand { margin-bottom:12px; }
      .logout { margin-top:12px; }
      .content { padding:20px 16px; }
    }
  `],
})
export class App {
  auth = inject(AuthService);
  private router = inject(Router);
  isLogin = signal(this.router.url.startsWith('/login'));

  constructor() {
    this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe((e) => this.isLogin.set((e as NavigationEnd).urlAfterRedirects.startsWith('/login')));
  }

  logout() {
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
