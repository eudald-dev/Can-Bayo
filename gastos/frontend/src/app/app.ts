import { Component, inject, signal } from '@angular/core';
import {
  ActivatedRoute,
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from './auth.service';
import { IconComponent, IconName } from './icon';
import { StoreService } from './store.service';

interface NavItem { path: string; label: string; icon: IconName; exact?: boolean; badge?: boolean; }

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent],
  template: `
    @if (!bare()) {
      <!-- Barra superior (móvil) -->
      <header class="topbar">
        <span class="title">{{ title() }}</span>
      </header>

      <!-- Menú lateral (escritorio) -->
      <aside class="sidebar">
        <div class="brand"><span class="logo">€</span> Mis Gastos</div>
        <nav>
          @for (n of desktopNav; track n.path) {
            <a [routerLink]="n.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: !!n.exact }">
              <app-icon [name]="n.icon" [size]="20" />
              <span>{{ n.label }}</span>
              @if (n.badge && store.pendingCount() > 0) { <span class="count">{{ store.pendingCount() }}</span> }
            </a>
          }
        </nav>
        @if (auth.authRequired() && auth.token()) {
          <button class="btn btn-ghost btn-sm logout" (click)="logout()"><app-icon name="logout" [size]="18" /> Cerrar sesión</button>
        }
      </aside>
    }

    <!-- Un único router-outlet: si hubiera dos, cada página se crearía dos veces -->
    <main [class.main]="!bare()"><router-outlet /></main>

    @if (!bare()) {
      <!-- Barra de pestañas (móvil) -->
      <nav class="tabbar" aria-label="Navegación principal">
        @for (n of tabs; track n.path) {
          <a [routerLink]="n.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: !!n.exact }">
            <span class="ic">
              <app-icon [name]="n.icon" [size]="24" />
              @if (n.badge && store.pendingCount() > 0) { <span class="dot">{{ store.pendingCount() > 99 ? '99+' : store.pendingCount() }}</span> }
            </span>
            <span>{{ n.label }}</span>
          </a>
        }
      </nav>
    }

    @if (store.toastMsg()) { <div class="toast" role="status">{{ store.toastMsg() }}</div> }
  `,
  styles: [`
    :host { display:block; min-height:100dvh; }
    .topbar { position:sticky; top:0; z-index:20; height:calc(var(--topbar-h) + var(--safe-top)); padding:var(--safe-top) 16px 0;
              display:flex; align-items:center; background:color-mix(in srgb, var(--bg) 85%, transparent);
              backdrop-filter:saturate(180%) blur(16px); -webkit-backdrop-filter:saturate(180%) blur(16px); }
    .title { font-size:20px; font-weight:700; letter-spacing:-.01em; }
    .main { padding:4px 16px calc(var(--tabbar-h) + var(--safe-bottom) + 24px); max-width:760px; margin:0 auto; }
    .tabbar { position:fixed; z-index:30; left:0; right:0; bottom:0; display:grid; grid-template-columns:repeat(5,1fr);
              height:calc(var(--tabbar-h) + var(--safe-bottom)); padding-bottom:var(--safe-bottom);
              background:color-mix(in srgb, var(--surface) 92%, transparent); border-top:1px solid var(--border);
              backdrop-filter:saturate(180%) blur(16px); -webkit-backdrop-filter:saturate(180%) blur(16px); }
    .tabbar a { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:3px;
                font-size:11px; font-weight:600; color:var(--muted); }
    .tabbar a.active { color:var(--accent); }
    .ic { position:relative; line-height:0; }
    .dot { position:absolute; top:-6px; left:14px; min-width:18px; height:18px; padding:0 5px; border-radius:99px;
           background:var(--danger); color:#fff; font-size:11px; line-height:18px; text-align:center; border:2px solid var(--surface); }
    .sidebar { display:none; }
    @media (min-width:900px) {
      .topbar, .tabbar { display:none; }
      :host:has(.sidebar) { display:grid; grid-template-columns:248px 1fr; }
      .sidebar { display:flex; flex-direction:column; position:sticky; top:0; height:100dvh; padding:22px 14px;
                 border-right:1px solid var(--border); background:var(--surface); }
      .brand { display:flex; align-items:center; gap:10px; font-weight:800; font-size:18px; padding:0 10px 22px; }
      .logo { width:32px; height:32px; border-radius:10px; display:grid; place-items:center; background:var(--accent); color:var(--accent-contrast); }
      nav { display:flex; flex-direction:column; gap:2px; }
      nav a { display:flex; align-items:center; gap:12px; padding:11px 12px; border-radius:12px; color:var(--text); font-weight:500; }
      nav a:hover { background:var(--surface-2); }
      nav a.active { background:var(--accent-soft); color:var(--accent); font-weight:700; }
      .count { margin-left:auto; background:var(--danger); color:#fff; font-size:12px; font-weight:700; padding:1px 8px; border-radius:99px; }
      .logout { margin-top:auto; justify-content:flex-start; color:var(--muted); }
      .main { padding:36px 40px 48px; max-width:900px; margin:0; width:100%; }
    }
  `],
})
export class App {
  auth = inject(AuthService);
  store = inject(StoreService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  bare = signal(location.pathname.startsWith('/login'));
  title = signal('');

  tabs: NavItem[] = [
    { path: '/', label: 'Resumen', icon: 'chart', exact: true },
    { path: '/pendientes', label: 'Pendientes', icon: 'inbox', badge: true },
    { path: '/movimientos', label: 'Movimientos', icon: 'list' },
    { path: '/conexion', label: 'Bancos', icon: 'bank' },
    { path: '/ajustes', label: 'Ajustes', icon: 'settings' },
  ];
  desktopNav: NavItem[] = [
    ...this.tabs.slice(0, 3),
    { path: '/conexion', label: 'Conectar banco', icon: 'bank' },
    { path: '/importar', label: 'Importar CSV', icon: 'upload' },
    { path: '/ajustes', label: 'Ajustes', icon: 'settings' },
  ];

  constructor() {
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe((e) => {
      const url = (e as NavigationEnd).urlAfterRedirects;
      this.bare.set(url.startsWith('/login'));
      let r = this.route;
      while (r.firstChild) r = r.firstChild;
      this.title.set(r.snapshot.data['title'] ?? 'Mis Gastos');
      if (!this.bare() && this.auth.hasAccess()) {
        this.store.refreshPending();
        this.store.loadCategories();
      }
    });
  }

  logout() {
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
