import { Component, DestroyRef, inject, signal } from '@angular/core';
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

const PULL_TRIGGER = 64; // px a partir de los que soltar actualiza

/** Marco de la app. Los estilos viven en src/shell.scss (globales). */
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent],
  template: `
    @if (!bare()) {
      <header class="topbar" [class.scrolled]="scrolled()">
        <span class="title">{{ title() }}</span>
        <button class="icon-btn" (click)="store.refreshAll()" [disabled]="store.refreshing()" aria-label="Actualizar">
          <app-icon name="refresh" [size]="21" [class.spinning]="store.refreshing()" />
        </button>
      </header>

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
        <div class="bottom">
          <button class="btn btn-ghost btn-sm" (click)="store.refreshAll()" [disabled]="store.refreshing()">
            <app-icon name="refresh" [size]="18" [class.spinning]="store.refreshing()" />
            {{ store.refreshing() ? 'Actualizando…' : 'Actualizar' }}
          </button>
          @if (auth.authRequired() && auth.token()) {
            <button class="btn btn-ghost btn-sm" (click)="logout()"><app-icon name="logout" [size]="18" /> Cerrar sesión</button>
          }
        </div>
      </aside>

      <!-- Indicador de "desliza hacia abajo para actualizar" -->
      @if (pull() > 0 || store.refreshing()) {
        <div class="ptr" [class.settle]="!dragging()" aria-hidden="true"
             [style.transform]="'translate(-50%, ' + (store.refreshing() ? 56 : pull()) + 'px)'"
             [style.opacity]="store.refreshing() ? 1 : pull() / pullTrigger">
          <app-icon name="refresh" [size]="20" [class.spinning]="store.refreshing()"
                    [style.transform]="store.refreshing() ? null : 'rotate(' + pull() * 4 + 'deg)'" />
        </div>
      }
    }

    <!-- Un único router-outlet: si hubiera dos, cada página se crearía dos veces -->
    <main [class.shell-main]="!bare()" [class.pulling]="dragging()" [class.settle]="!dragging()"
          [style.transform]="pull() ? 'translateY(' + pull() * 0.5 + 'px)' : null">
      <router-outlet />
    </main>

    @if (!bare()) {
      <nav class="tabbar" aria-label="Navegación principal">
        @for (n of tabs; track n.path) {
          <a [routerLink]="n.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: !!n.exact }"
             [attr.aria-label]="n.badge && store.pendingCount() ? n.label + ', ' + store.pendingCount() + ' sin clasificar' : n.label">
            <span class="ic">
              <app-icon [name]="n.icon" [size]="22" />
              @if (n.badge && store.pendingCount() > 0) {
                <span class="dot">{{ store.pendingCount() > 99 ? '99+' : store.pendingCount() }}</span>
              }
            </span>
            <span class="lbl">{{ n.label }}</span>
          </a>
        }
      </nav>
    }

    @if (store.toastMsg()) { <div class="toast" role="status" aria-live="polite">{{ store.toastMsg() }}</div> }
  `,
})
export class App {
  auth = inject(AuthService);
  store = inject(StoreService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  bare = signal(location.pathname.startsWith('/login'));
  title = signal('');
  scrolled = signal(false);
  pull = signal(0);
  dragging = signal(false);
  pullTrigger = PULL_TRIGGER;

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
    this.listen();
  }

  /** Listeners nativos y pasivos: no bloquean el scroll y solo provocan render
   *  cuando cambia un signal (la app no usa zone.js). */
  private listen() {
    const opts = { passive: true } as const;
    const onScroll = () => {
      const s = window.scrollY > 4;
      if (s !== this.scrolled()) this.scrolled.set(s);
    };

    let startX = 0, startY = 0, tracking = false, decided = false;
    const onStart = (e: TouchEvent) => {
      if (this.bare() || window.innerWidth >= 900 || window.scrollY > 0 || this.store.refreshing()
          || document.querySelector('.sheet') || e.touches.length > 1) return;
      startX = e.touches[0].clientX; startY = e.touches[0].clientY;
      tracking = true; decided = false;
    };
    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      const dx = e.touches[0].clientX - startX, dy = e.touches[0].clientY - startY;
      if (!decided) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        decided = true;
        // Gesto horizontal (p. ej. los chips) o hacia arriba: no es "actualizar".
        if (Math.abs(dx) > Math.abs(dy) || dy < 0) { tracking = false; return; }
        this.dragging.set(true);
      }
      if (window.scrollY > 0) { tracking = false; this.dragging.set(false); this.pull.set(0); return; }
      // Resistencia progresiva, como en iOS.
      this.pull.set(Math.min(110, dy * 0.45));
    };
    const onEnd = () => {
      if (!tracking) return;
      tracking = false;
      this.dragging.set(false);
      if (this.pull() >= PULL_TRIGGER) {
        this.store.haptic();
        this.pull.set(0);
        this.store.refreshAll();
      } else {
        this.pull.set(0);
      }
    };

    window.addEventListener('scroll', onScroll, opts);
    document.addEventListener('touchstart', onStart, opts);
    document.addEventListener('touchmove', onMove, opts);
    document.addEventListener('touchend', onEnd, opts);
    document.addEventListener('touchcancel', onEnd, opts);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
    });
  }

  logout() {
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
