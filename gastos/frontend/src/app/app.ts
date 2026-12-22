import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  ActivatedRoute,
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { filter } from 'rxjs';
import { AuthService } from './auth.service';
import { PanelService } from './panel.service';
import { IconComponent, IconName } from './icon';
import { StoreService, timeAgo } from './store.service';
import { ClassifyPromptComponent } from './classify-prompt';
import { AvisosService } from './avisos.service';
import { splashDone } from './splash';

interface NavItem { path: string; label: string; icon: IconName; exact?: boolean; badge?: boolean; }

const PULL_TRIGGER = 72; // px (ya con resistencia) a partir de los que soltar actualiza
const PULL_MAX = 120;

/** Marco de la app. Los estilos viven en src/shell.scss (globales). */
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, ClassifyPromptComponent],
  template: `
    @if (!bare()) {
      <header class="topbar" [class.scrolled]="scrolled()">
        <span class="title">{{ title() }}</span>
        <span class="hud">{{ syncText() }}</span>
        <a class="icon-btn bell" routerLink="/avisos" [attr.aria-label]="avisos.noLeidos() ? 'Avisos, ' + avisos.noLeidos() + ' sin leer' : 'Avisos'">
          <app-icon name="bell" [size]="20" />
          @if (avisos.noLeidos() > 0) { <span class="dot">{{ avisos.noLeidos() > 9 ? '9+' : avisos.noLeidos() }}</span> }
        </a>
        <button class="icon-btn" (click)="store.refreshAll()" [disabled]="store.refreshing()" aria-label="Actualizar">
          <app-icon name="refresh" [size]="20" [class.spinning]="store.refreshing()" />
        </button>
      </header>

      <aside class="sidebar">
        <div class="brand wide">Gastos<i aria-hidden="true"></i></div>
        <p class="hud">{{ syncText() }}</p>
        <nav aria-label="Navegación principal">
          @for (n of desktopNav; track n.path) {
            <a [routerLink]="n.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: !!n.exact }"
               ariaCurrentWhenActive="page">
              <app-icon [name]="n.icon" [size]="20" [stroke]="1.8" />
              <span>{{ n.label }}</span>
              @if (n.badge && store.pendingCount() > 0) { <span class="count">{{ store.pendingCount() }}</span> }
              @if (n.path === '/avisos' && avisos.noLeidos() > 0) { <span class="count">{{ avisos.noLeidos() }}</span> }
            </a>
          }
        </nav>
        <div class="bottom">
          <button class="btn btn-ghost btn-sm" (click)="store.refreshAll()" [disabled]="store.refreshing()">
            <app-icon name="refresh" [size]="18" [class.spinning]="store.refreshing()" />
            {{ store.refreshing() ? 'Sincronizando…' : 'Sincronizar el banco' }}
          </button>
          @if (auth.authRequired() && auth.token()) {
            <button class="btn btn-ghost btn-sm" (click)="logout()"><app-icon name="logout" [size]="18" /> Cerrar sesión</button>
          }
        </div>
      </aside>

      <!-- Deslizar para actualizar: el aro se completa al tirar (se pinta sin pasar por Angular) -->
      <div #ptr class="ptr settle" [class.busy]="store.refreshing()" aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <circle #ring cx="12" cy="12" r="9" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"
                  transform="rotate(-90 12 12)" opacity=".9" />
        </svg>
      </div>
    }

    <!-- Un único router-outlet: si hubiera dos, cada página se crearía dos veces -->
    <main #main id="main" [class.shell-main]="!bare()" class="settle">
      <router-outlet />
    </main>

    @if (!bare()) {
      <nav class="tabbar" aria-label="Pestañas">
        @for (n of tabs; track n.path) {
          <a [routerLink]="n.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: !!n.exact }"
             ariaCurrentWhenActive="page" (click)="tabTap(n.path)"
             [attr.aria-label]="n.badge && store.pendingCount() ? n.label + ', ' + store.pendingCount() + ' sin clasificar' : n.label">
            <span class="ic">
              <app-icon [name]="n.icon" [size]="22" [stroke]="1.7" />
              @if (n.badge && store.pendingCount() > 0) {
                <span class="dot">{{ store.pendingCount() > 99 ? '99+' : store.pendingCount() }}</span>
              }
            </span>
            <span class="lbl">{{ n.label }}</span>
          </a>
        }
      </nav>
    }

    <app-classify-prompt />

    <!-- Aviso en popover: queda por encima de las hojas modales (<dialog>) -->
    <div #toast class="toast" popover="manual" role="status" aria-live="polite">
      <span>{{ store.toastMsg() }}</span>
      @if (store.toastAction(); as a) {
        <button type="button" (click)="runToastAction()">{{ a.label }}</button>
      }
    </div>
  `,
})
export class App {
  auth = inject(AuthService);
  store = inject(StoreService);
  avisos = inject(AvisosService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private injector = inject(Injector);

  private mainEl = viewChild.required<ElementRef<HTMLElement>>('main');
  private ptrEl = viewChild<ElementRef<HTMLElement>>('ptr');
  private ringEl = viewChild<ElementRef<SVGCircleElement>>('ring');
  private toastEl = viewChild.required<ElementRef<HTMLElement>>('toast');

  private panel = inject(PanelService);
  // Sin barras: login y modo panel de la tablet (allí solo se ve Casa).
  bare = signal(location.pathname.startsWith('/login') || this.panel.active());
  title = signal('');
  scrolled = signal(false);
  private now = signal(Date.now());
  syncLabel = computed(() => (this.now(), timeAgo(this.store.lastSync())));
  syncText = computed(() => (this.store.lastSync() == null ? 'Sin sincronizar' : `Actualizado ${this.syncLabel()}`));

  // Bancos se usa poco (una vez cada ~90 días): en el móvil vive en Ajustes. Casa tiene pestaña
  // propia; Mes a mes sigue en la barra lateral y en Ajustes → Control.
  tabs: NavItem[] = [
    { path: '/', label: 'Resumen', icon: 'chart', exact: true },
    { path: '/pendientes', label: 'Pendientes', icon: 'inbox', badge: true },
    { path: '/movimientos', label: 'Movimientos', icon: 'list' },
    { path: '/casa', label: 'Casa', icon: 'home' },
    { path: '/ajustes', label: 'Ajustes', icon: 'settings' },
  ];
  desktopNav: NavItem[] = [
    ...this.tabs.slice(0, 1),
    { path: '/dinero', label: 'Mi dinero', icon: 'wallet' },
    ...this.tabs.slice(1, 3),
    { path: '/evolucion', label: 'Mes a mes', icon: 'calendar' },
    { path: '/casa', label: 'Casa', icon: 'home' },
    { path: '/presupuestos', label: 'Presupuestos', icon: 'target' },
    { path: '/avisos', label: 'Avisos', icon: 'bell' },
    { path: '/conexion', label: 'Bancos', icon: 'bank' },
    { path: '/importar', label: 'Importar CSV', icon: 'upload' },
    { path: '/ajustes', label: 'Ajustes', icon: 'settings' },
  ];

  constructor() {
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe((e) => {
      const url = (e as NavigationEnd).urlAfterRedirects;
      // Modo panel: fuera de Casa solo se entra con el PIN (se pide al salir del panel).
      if (this.panel.active() && !this.panel.allows(url)) { this.router.navigateByUrl('/panel'); return; }
      this.bare.set(url.startsWith('/login') || this.panel.active());
      let r = this.route;
      while (r.firstChild) r = r.firstChild;
      const title = r.snapshot.data['title'] ?? 'Mis Gastos';
      this.title.set(title);
      document.title = `${title} · Mis Gastos`;
      this.now.set(Date.now());
      // Pantalla de arranque (UI-018): el Resumen la retira al pintar sus datos; cualquier otra
      // pantalla (también el login al que redirige la guarda) en cuanto se pinta.
      if (url.split(/[?#]/)[0] !== '/') afterNextRender(splashDone, { injector: this.injector });
      if (!this.bare() && this.auth.hasAccess()) {
        this.store.refreshPending();
        this.store.loadCategories();
        if (!url.startsWith('/avisos')) this.avisos.refresh();
      }
    });

    // El aviso se vuelve a abrir en cada mensaje para quedar encima de la última hoja abierta.
    effect(() => {
      const msg = this.store.toastMsg();
      const el = this.toastEl().nativeElement;
      if (typeof el.showPopover !== 'function') { el.classList.toggle('show', !!msg); return; }
      try {
        if (el.matches(':popover-open')) el.hidePopover();
        if (msg) el.showPopover();
      } catch { /* el navegador cerró el popover por su cuenta */ }
    });

    // Lectura «Sync · hace 5 min» al día sin redibujar nada más.
    const clock = setInterval(() => this.now.set(Date.now()), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(clock));

    // Tras sincronizar (deslizar o ↻) puede haber avisos nuevos.
    effect(() => { if (this.store.refreshTick()) this.avisos.refresh(); });

    this.watchUpdates();
    this.listen();
  }

  runToastAction() {
    const a = this.store.toastAction();
    this.store.dismissToast();
    a?.run();
  }

  /** Tocar la pestaña en la que ya estás sube arriba del todo, como en iOS. */
  tabTap(path: string) {
    if (this.router.isActive(path, { paths: 'exact', queryParams: 'ignored', fragment: 'ignored', matrixParams: 'ignored' })) {
      window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  }

  /** Actualización automática (versión compilada con service worker). Busca versión nueva al
   *  abrir, al volver a la app y cada 30 min. Si llega al abrirla, recarga al momento; si
   *  estás usándola, espera a que salgas y vuelvas para no cortarte a mitad de algo. */
  private watchUpdates() {
    const sw = inject(SwUpdate);
    if (!sw.isEnabled) return;
    const opened = Date.now();
    let ready = false;
    const apply = () => sw.activateUpdate().then(() => document.location.reload()).catch(() => document.location.reload());
    const busy = () => !!document.querySelector('dialog[open]') || document.activeElement?.matches('input, textarea, select');
    const check = () => sw.checkForUpdate().catch(() => false);

    sw.versionUpdates.pipe(filter((e) => e.type === 'VERSION_READY')).subscribe(() => {
      ready = true;
      if (Date.now() - opened < 15000 && !busy()) {
        this.store.toast('Actualizando a la versión nueva…');
        setTimeout(apply, 600);
      }
    });
    // Si la copia guardada está rota, se recarga desde la red.
    sw.unrecoverable.subscribe(() => document.location.reload());

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && ready) apply();       // al salir: ya estará al volver
      else if (document.visibilityState === 'visible') check();
    });
    check();
    setInterval(check, 30 * 60 * 1000);
  }

  /** Scroll y gesto de actualizar con listeners nativos y pasivos: no bloquean el scroll.
   *  Durante el arrastre se escribe el transform directamente en un requestAnimationFrame,
   *  sin signals: Angular no redibuja nada en cada fotograma. */
  private listen() {
    const opts = { passive: true } as const;
    const onScroll = () => {
      const s = window.scrollY > 44;
      if (s !== this.scrolled()) this.scrolled.set(s);
    };

    let startX = 0, startY = 0, tracking = false, decided = false, pull = 0, raf = 0, armed = false;
    const paint = () => {
      raf = 0;
      const main = this.mainEl().nativeElement;
      const ptr = this.ptrEl()?.nativeElement;
      const ring = this.ringEl()?.nativeElement;
      const p = Math.min(1, pull / PULL_TRIGGER);
      main.style.transform = pull ? `translate3d(0, ${pull * 0.45}px, 0)` : '';
      if (ptr) {
        ptr.style.transform = pull ? `translate3d(-50%, ${pull}px, 0)` : '';
        ptr.style.opacity = pull ? String(Math.min(1, p * 1.4)) : '';
        ptr.classList.toggle('ready', p >= 1);
      }
      ring?.setAttribute('stroke-dashoffset', String(100 - p * 100));
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(paint); };
    const setDragging = (on: boolean) => {
      this.mainEl().nativeElement.classList.toggle('settle', !on);
      this.ptrEl()?.nativeElement.classList.toggle('settle', !on);
    };

    const onStart = (e: TouchEvent) => {
      if (this.bare() || window.innerWidth >= 900 || window.scrollY > 0 || this.store.refreshing()
          || document.querySelector('dialog[open]') || e.touches.length > 1) return;
      startX = e.touches[0].clientX; startY = e.touches[0].clientY;
      tracking = true; decided = false; armed = false;
    };
    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      const dx = e.touches[0].clientX - startX, dy = e.touches[0].clientY - startY;
      if (!decided) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        decided = true;
        // Gesto horizontal (los chips) o hacia arriba: no es "actualizar".
        if (Math.abs(dx) > Math.abs(dy) || dy < 0) { tracking = false; return; }
        setDragging(true);
      }
      if (window.scrollY > 0) { tracking = false; setDragging(false); pull = 0; schedule(); return; }
      // Resistencia progresiva, como en iOS: cuanto más tiras, menos se mueve.
      pull = PULL_MAX * (1 - Math.exp(-Math.max(0, dy) / 260));
      // Un toque háptico al cruzar el umbral, y otro si vuelves atrás y lo cruzas de nuevo.
      if (!armed && pull >= PULL_TRIGGER) { armed = true; this.store.haptic(); }
      else if (armed && pull < PULL_TRIGGER) armed = false;
      schedule();
    };
    const onEnd = () => {
      if (!tracking) return;
      tracking = false;
      setDragging(false);
      const fire = pull >= PULL_TRIGGER;
      pull = 0;
      schedule();
      if (fire) this.store.refreshAll();
    };

    window.addEventListener('scroll', onScroll, opts);
    document.addEventListener('touchstart', onStart, opts);
    document.addEventListener('touchmove', onMove, opts);
    document.addEventListener('touchend', onEnd, opts);
    document.addEventListener('touchcancel', onEnd, opts);
    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
    });
  }

  logout() {
    this.auth.logout();
    this.store.forget();
    this.router.navigate(['/login']);
  }
}
