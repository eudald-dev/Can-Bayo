import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../api.service';
import { AuthService } from '../auth.service';
import { Category } from '../models';
import { IconComponent } from '../icon';
import { StoreService, Theme } from '../store.service';

@Component({
  selector: 'app-ajustes',
  standalone: true,
  imports: [RouterLink, IconComponent],
  template: `
    <div class="page">
      <header class="page-head">
        <p class="hud">{{ store.categories().length }} categorías · Tema <b>{{ themeLabel() }}</b></p>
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

      <h2>Apariencia</h2>
      <div class="segmented" role="radiogroup" aria-label="Tema">
        @for (t of themes; track t.id) {
          <button role="radio" [attr.aria-checked]="store.theme() === t.id" [class.active]="store.theme() === t.id"
                  (click)="store.setTheme(t.id)">{{ t.label }}</button>
        }
      </div>

      <h2>Categorías</h2>
      <div class="list">
        @for (c of store.categories(); track c.id) {
          <div class="item">
            <span class="avatar" [style.--c]="c.color">{{ c.emoji || '·' }}</span>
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

      <h2>Nueva categoría</h2>
      <div class="card card-pad stack">
        <div class="new">
          <input class="input emoji" placeholder="🙂" maxlength="2" aria-label="Emoji" [value]="emoji()" (input)="emoji.set($any($event.target).value)" />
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
    .new { display:grid; grid-template-columns:56px 1fr 48px; gap:8px; }
    .emoji { text-align:center; padding:0; font-size:22px; }
    .color { width:48px; height:48px; padding:4px; border:1px solid var(--line); border-radius:var(--r-field); background:var(--surface); }
  `],
})
export class AjustesPage {
  private api = inject(ApiService);
  private router = inject(Router);
  auth = inject(AuthService);
  store = inject(StoreService);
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

  themeLabel = computed(() => this.themes.find((t) => t.id === this.store.theme())?.label ?? '');

  constructor() { this.store.loadCategories(true); }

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

  logout() {
    this.auth.logout();
    this.store.forget();
    this.router.navigate(['/login']);
  }
}
