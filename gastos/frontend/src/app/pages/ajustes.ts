import { CatIconComponent } from '../cat-icon';
import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../api.service';
import { AuthService } from '../auth.service';
import { CasaProvider, CasaStatus, Category } from '../models';
import { CasaService, casaError } from '../casa.service';
import { IconComponent } from '../icon';
import { InstallService } from '../install.service';
import { PanelService } from '../panel.service';
import { StoreService, Theme } from '../store.service';

@Component({
  selector: 'app-ajustes',
  standalone: true,
  imports: [CatIconComponent, RouterLink, IconComponent],
  template: `
    <div class="page">
      <header class="page-head">
        <p class="hud">{{ store.categories().length }} categorías</p>
        <h1 class="wide">Ajustes</h1>
      </header>

      <h2>Control</h2>
      <div class="list">
        <a class="item" routerLink="/presupuestos">
          <span class="avatar muted"><app-icon name="target" [size]="20" [stroke]="1.8" /></span>
          <div class="item-main"><div class="item-title">Presupuestos y avisos</div><div class="item-sub">Límites al mes por categoría · aviso al 80 % y al pasarte</div></div>
          <app-icon name="chevron" [size]="20" />
        </a>
        <a class="item" routerLink="/evolucion">
          <span class="avatar muted"><app-icon name="calendar" [size]="20" [stroke]="1.8" /></span>
          <div class="item-main"><div class="item-title">Mes a mes</div><div class="item-sub">Lo que entra y sale de cada categoría cada mes</div></div>
          <app-icon name="chevron" [size]="20" />
        </a>
      </div>

      <h2>Datos</h2>
      <div class="list">
        <a class="item" routerLink="/conexion">
          <span class="avatar muted"><app-icon name="bank" [size]="20" [stroke]="1.8" /></span>
          <div class="item-main"><div class="item-title">Conectar banco</div><div class="item-sub">Enable Banking · Sabadell, Revolut…</div></div>
          <app-icon name="chevron" [size]="20" />
        </a>
        <a class="item" routerLink="/importar">
          <span class="avatar muted"><app-icon name="upload" [size]="20" [stroke]="1.8" /></span>
          <div class="item-main"><div class="item-title">Importar CSV</div><div class="item-sub">Extractos descargados del banco</div></div>
          <app-icon name="chevron" [size]="20" />
        </a>
      </div>

      <h2>Desde cuándo guardar</h2>
      <div class="card card-pad stack start">
        <label class="field">
          <span>Guardar movimientos desde</span>
          <input class="input" type="date" [value]="startDate()" (change)="pickStart($any($event.target).value)" />
        </label>
        <p class="muted small">
          @if (savedStart()) { Ahora se guardan desde el {{ fmt(savedStart()!) }}. }
          @else { Ahora se guarda todo lo que llega del banco. }
          Lo anterior a la fecha no se sincroniza ni se importa.
        </p>
        @if (startDate() && startDate() !== savedStart()) {
          <button class="btn btn-block" [class.btn-danger]="toDelete() > 0" [class.btn-primary]="!toDelete()" (click)="applyStart()" [disabled]="startBusy()">
            @if (toDelete() > 0) { <app-icon name="trash" [size]="18" /> Borrar {{ toDelete() }} movimientos anteriores }
            @else { Guardar desde el {{ fmt(startDate()) }} }
          </button>
        }
      </div>

      <h2>Casa</h2>
      @if (casaStatus()?.activa === false) {
        <p class="alert warn"><app-icon name="alert" [size]="20" /><span>{{ casaStatus()!.motivo }}</span></p>
      }
      @if (providers() === null) {
        <div class="skeleton" style="height:64px"></div>
      } @else if (!providers()!.length) {
        <p class="alert"><app-icon name="home" [size]="20" /><span>Aún no hay proveedores de aparatos. Se añaden cuando se confirmen las marcas de tus aparatos. Para probar con aparatos simulados en local: <code>CASA_FAKE=1</code> en el <code>.env</code>.</span></p>
      } @else {
        <div class="list">
          @for (p of providers()!; track p.provider) {
            <div class="item">
              <span class="avatar muted"><app-icon name="home" [size]="20" [stroke]="1.8" /></span>
              <div class="item-main">
                <div class="item-title">{{ p.label }}</div>
                <div class="item-sub">
                  @switch (p.status) {
                    @case ('ok') { Conectado · {{ p.devices }} aparatos }
                    @case ('caducada') { <span class="badge warn">Caducada</span> Vuelve a conectar }
                    @case ('error') { <span class="badge danger">Error</span> {{ p.last_error }} }
                    @default { {{ p.help }} }
                  }
                </div>
              </div>
              @if (p.status === 'ok') {
                <button class="btn btn-sm btn-ghost" [disabled]="casaBusy()" (click)="disconnectProvider(p)">Desconectar</button>
              } @else {
                <button class="btn btn-sm btn-primary" [disabled]="casaBusy() || p.auth === 'oauth'" (click)="connectProvider(p)">
                  {{ p.auth === 'oauth' ? 'Pronto' : 'Conectar' }}
                </button>
              }
            </div>
          }
        </div>
      }

      <div class="list panel-item">
        <button class="item" (click)="startPanel()">
          <span class="avatar muted"><app-icon name="tv" [size]="20" [stroke]="1.8" /></span>
          <div class="item-main"><div class="item-title">Modo panel en este dispositivo</div><div class="item-sub">Para la tablet de casa: solo Casa, botones grandes y pantalla encendida. Salir pide un PIN.</div></div>
          <app-icon name="chevron" [size]="20" />
        </button>
      </div>

      <h2>App</h2>
      @if (install.installed()) {
        <div class="alert ok"><app-icon name="check" [size]="20" /><div>Instalada en este dispositivo.</div></div>
      } @else if (install.canInstall()) {
        <button class="btn btn-primary btn-block" (click)="installApp()"><app-icon name="download" [size]="20" /> Instalar app</button>
      } @else if (install.ios) {
        <div class="alert"><app-icon name="download" [size]="20" /><div>En Safari: <b>Compartir → Añadir a pantalla de inicio</b>.</div></div>
      } @else {
        <div class="alert"><app-icon name="download" [size]="20" /><div>En Chrome: menú <b>⋮ → Instalar app</b>. Ábrela desde su dirección <b>https://</b> para que se pueda instalar.</div></div>
      }

      <h2>Apariencia</h2>
      <div class="segmented" role="radiogroup" aria-label="Tema">
        @for (t of themes; track t.id) {
          <button role="radio" [attr.aria-checked]="store.theme() === t.id" [class.active]="store.theme() === t.id"
                  (click)="store.setTheme(t.id)">{{ t.label }}</button>
        }
      </div>

      <h2>Categorías</h2>
      @for (g of catGroups(); track g.title) {
        <p class="grp">{{ g.title }}</p>
        <div class="list">
        @for (c of g.items; track c.id) {
          <div class="item">
            <app-cat-icon [name]="c.name" [color]="c.color" />
            <div class="item-main">
              <div class="item-title">{{ c.name }}</div>
              <div class="item-sub">{{ kindLabel[c.kind] }}@if (c.uso) { · {{ c.uso }} mov. }</div>
            </div>
            @if (!c.is_system) {
              <button class="icon-btn" (click)="remove(c)" [attr.aria-label]="'Eliminar ' + c.name"><app-icon name="trash" [size]="19" /></button>
            }
          </div>
        }
        </div>
      }

      <h2>Nueva categoría</h2>
      <div class="card card-pad stack">
        <div class="new">
          <app-cat-icon [name]="name()" [color]="color()" />
          <input class="input" placeholder="Nombre (p. ej. Gimnasio)" aria-label="Nombre de la categoría" [value]="name()" (input)="name.set($any($event.target).value)" />
          <input class="color" type="color" [value]="color()" (input)="color.set($any($event.target).value)" aria-label="Color" />
        </div>
        <div class="segmented">
          <button [class.active]="kind() === 'gasto'" (click)="kind.set('gasto')">Gasto</button>
          <button [class.active]="kind() === 'ingreso'" (click)="kind.set('ingreso')">Ingreso</button>
          <button [class.active]="kind() === 'traspaso'" (click)="kind.set('traspaso')">Traspaso</button>
        </div>
        <button class="btn btn-primary btn-block" (click)="add()" [disabled]="!name().trim()">
          <app-icon name="plus" [size]="20" /> {{ name().trim() ? 'Añadir «' + name().trim() + '»' : 'Añadir categoría' }}
        </button>
      </div>

      @if (auth.authRequired() && auth.token()) {
        <h2>Sesión</h2>
        <button class="btn btn-block btn-danger" (click)="logout()"><app-icon name="logout" [size]="20" /> Cerrar sesión</button>
      }
    </div>
  `,
  styles: [`
    .panel-item { margin-top: 8px; }
    button.item { width: 100%; text-align: left; background: none; border: 0; font: inherit; color: inherit; }
    .small { font-size:13.5px; }
    .grp { margin:6px 6px -6px; font-size:13px; font-weight:600; color:var(--muted); }
    .start .btn-danger { background:var(--neg-soft); }
    .new { display:grid; grid-template-columns:40px 1fr 48px; gap:10px; align-items:center; }
    .color { width:48px; height:48px; padding:4px; border:0; border-radius:var(--r-field); background:var(--surface-2); }
  `],
})
export class AjustesPage {
  private api = inject(ApiService);
  private router = inject(Router);
  auth = inject(AuthService);
  store = inject(StoreService);
  install = inject(InstallService);
  private panel = inject(PanelService);
  private casa = inject(CasaService);
  providers = signal<CasaProvider[] | null>(null);
  casaStatus = signal<CasaStatus | null>(null);
  casaBusy = signal(false);
  emoji = signal('');
  name = signal('');
  color = signal('#946a46');
  kind = signal<Category['kind']>('gasto');
  kindLabel: Record<Category['kind'], string> = {
    gasto: 'Gasto', ingreso: 'Ingreso', traspaso: 'Traspaso entre cuentas · no cuenta',
  };
  themes: { id: Theme; label: string }[] = [
    { id: 'auto', label: 'Automático' },
    { id: 'light', label: 'Claro' },
    { id: 'dark', label: 'Oscuro' },
  ];

  /** Categorías por grupo, en el orden del catálogo (el servidor ya las manda ordenadas). */
  catGroups = computed(() => {
    const out: { title: string; items: Category[] }[] = [];
    for (const c of this.store.categories()) {
      const title = c.grupo || 'Tuyas';
      let g = out.find((x) => x.title === title);
      if (!g) { g = { title, items: [] }; out.push(g); }
      g.items.push(c);
    }
    return out;
  });

  themeLabel = computed(() => this.themes.find((t) => t.id === this.store.theme())?.label ?? '');

  /** «Guardar desde»: la fecha elegida, la guardada y cuántos movimientos hay antes. */
  savedStart = signal<string | null>(null);
  startDate = signal('');
  toDelete = signal(0);
  startBusy = signal(false);

  constructor() {
    this.store.loadCategories(true);
    this.loadProviders();
    this.api.dataStart().subscribe({ next: (r) => { this.savedStart.set(r.desde); this.startDate.set(r.desde ?? ''); }, error: () => {} });
  }

  fmt(iso: string) {
    return new Date(iso + 'T00:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  pickStart(v: string) {
    this.startDate.set(v);
    this.toDelete.set(0);
    if (v) this.api.dataStart(v).subscribe({ next: (r) => this.toDelete.set(r.anteriores), error: () => {} });
  }

  applyStart() {
    const d = this.startDate();
    const n = this.toDelete();
    if (n > 0 && !confirm(`Se borrarán ${n} movimientos anteriores al ${this.fmt(d)}. No se puede deshacer. ¿Seguir?`)) return;
    this.startBusy.set(true);
    this.api.setDataStart(d || null).subscribe({
      next: (r) => {
        this.startBusy.set(false);
        this.savedStart.set(r.desde);
        this.toDelete.set(0);
        this.store.invalidate();
        this.store.refreshPending();
        this.store.toast(r.borrados ? `${r.borrados} movimientos borrados` : 'Guardado');
      },
      error: () => { this.startBusy.set(false); this.store.toast('No se pudo guardar. Inténtalo de nuevo.'); },
    });
  }

  private loadProviders() {
    this.casa.providers().subscribe({ next: (p) => this.providers.set(p), error: () => this.providers.set([]) });
    this.api.casaStatus().subscribe({ next: (s) => this.casaStatus.set(s), error: () => {} });
  }

  connectProvider(p: CasaProvider) {
    let body: Record<string, unknown> = {};
    if (p.auth === 'token') {
      const token = prompt(`Token personal de ${p.label}\n\n${p.help}`);
      if (!token?.trim()) return;
      body = { token: token.trim() };
    }
    this.casaBusy.set(true);
    this.casa.connect(p.provider, body).subscribe({
      next: (r) => { this.store.toast(`${p.label} conectado · ${r.devices} aparatos`); this.casa.load(true).catch(() => {}); },
      error: (e) => this.store.toast(casaError(e)),
    }).add(() => { this.casaBusy.set(false); this.loadProviders(); });
  }

  disconnectProvider(p: CasaProvider) {
    if (!confirm(`¿Desconectar ${p.label}? Sus aparatos dejarán de aparecer en Casa.`)) return;
    this.casaBusy.set(true);
    this.casa.disconnect(p.provider).subscribe({
      next: () => { this.store.toast(`${p.label} desconectado`); this.casa.load(false).catch(() => {}); },
      error: (e) => this.store.toast(casaError(e)),
    }).add(() => { this.casaBusy.set(false); this.loadProviders(); });
  }

  add() {
    const name = this.name().trim();
    if (!name) return;
    this.api.createCategory({ name, emoji: this.emoji(), color: this.color(), kind: this.kind() }).subscribe({
      next: () => {
        this.name.set(''); this.emoji.set('');
        this.store.loadCategories(true);
        this.store.toast('Categoría creada');
      },
      error: (e) => this.store.toast(e?.error?.detail || 'No se pudo crear'),
    });
  }

  remove(c: Category) {
    if (!confirm(`¿Eliminar "${c.name}"? Sus movimientos volverán a Pendientes.`)) return;
    this.api.deleteCategory(c.id).subscribe({
      next: () => {
        this.store.invalidate();
        this.store.loadCategories(true);
        this.store.refreshPending();
        this.store.toast('Categoría eliminada');
      },
      error: (e) => this.store.toast(e?.error?.detail || 'No se pudo eliminar'),
    });
  }

  async startPanel() {
    const pin = prompt('Elige un PIN de 4 cifras para salir del modo panel');
    if (pin === null) return;
    if (!/^\d{4}$/.test(pin.trim())) { this.store.toast('El PIN tiene que tener 4 cifras'); return; }
    if (prompt('Repite el PIN')?.trim() !== pin.trim()) { this.store.toast('Los PIN no coinciden'); return; }
    await this.panel.enable(pin.trim());
    this.router.navigate(['/panel']);
  }

  async installApp() {
    if (await this.install.install()) this.store.toast('App instalada');
  }

  logout() {
    this.auth.logout();
    this.store.forget();
    this.router.navigate(['/login']);
  }
}
