import { merchantName } from './merchant';
import { ApiService } from './api.service';
import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { CatIconComponent } from './cat-icon';
import { Category, Transaction } from './models';
import { IconComponent } from './icon';
import { MoneyComponent } from './money';
import { StoreService, longDate } from './store.service';

/** Hoja inferior para asignar categoría, sobre <dialog> nativo: capa superior, foco atrapado,
 *  Esc y fondo cierran. En el móvil se cierra arrastrando hacia abajo (por distancia o por un
 *  gesto rápido); el arrastre escribe el transform directamente, sin pasar por Angular. */
@Component({
  selector: 'app-category-sheet',
  standalone: true,
  imports: [CatIconComponent, IconComponent, MoneyComponent],
  template: `
    <dialog #dlg class="sheet" aria-labelledby="cs-title" (close)="onClose()" (click)="onBackdrop($event)">
      @if (shown(); as t) {
        <div class="sheet-in">
          <div class="grabber" aria-hidden="true"></div>
          <header class="head">
            <div class="head-top">
              <p class="hud">{{ bulk() ? 'Clasificar resultados de la búsqueda' : merchantMode() ? 'Mover todo el comercio a…' : when(t.booking_date) }}@if (t.bank_status === 'pending') { · <b>En curso</b> }</p>
              <button type="button" class="icon-btn" (click)="close()" aria-label="Cerrar"><app-icon name="x" [size]="20" /></button>
            </div>
            <h3 id="cs-title" class="t-title">{{ bulk() ? t.counterparty : name(t) }}</h3>
            @if (!bulk() && t.counterparty && t.description) { <p class="t-desc">{{ t.description }}</p> }
            @if (bulk()) { <p class="t-desc">{{ t.description }}</p> }
            @else { <app-money class="t-amount" [value]="t.amount" [signed]="true" /> }
          </header>

          <div #scroller class="sheet-scroll">
            @if (creating()) {
              <form class="create" (submit)="$event.preventDefault(); create()">
                <div class="create-row">
                  <app-cat-icon [name]="newName()" [color]="newColor()" />
                  <input #nn class="input" placeholder="Nombre de la categoría" aria-label="Nombre de la categoría" maxlength="40"
                         enterkeyhint="done" [value]="newName()" (input)="newName.set($any($event.target).value)" />
                </div>
                <div class="swatches" role="radiogroup" aria-label="Color">
                  @for (c of palette; track c) {
                    <button type="button" class="sw" role="radio" [attr.aria-checked]="c === newColor()" [class.on]="c === newColor()"
                            [style.background]="c" (click)="newColor.set(c)" [attr.aria-label]="'Color ' + c"></button>
                  }
                </div>
                <div class="create-actions">
                  <button type="button" class="btn btn-ghost" (click)="creating.set(false)">Cancelar</button>
                  <button type="submit" class="btn btn-primary grow" [disabled]="!newName().trim() || busy()">
                    {{ busy() ? 'Creando…' : 'Crear y usar' }}
                  </button>
                </div>
              </form>
            } @else {
            @if (bulk()) {
              <label class="switch"><span>Solo los que no tienen categoría<small class="muted">No toca lo que ya clasificaste</small></span>
                <input type="checkbox" switch class="toggle" [checked]="onlyPending()" (change)="onlyPending.set($any($event.target).checked)" /></label>
              <label class="switch"><span>Recordar para los que lleguen<small class="muted">Los nuevos con este texto se clasifican solos</small></span>
                <input type="checkbox" switch class="toggle" [checked]="learn()" (change)="learn.set($any($event.target).checked)" /></label>
            }
            @if (categories().length > 12) {
              <div class="search find">
                <app-icon name="search" [size]="18" />
                <input class="input" type="search" placeholder="Buscar categoría" enterkeyhint="search" aria-label="Buscar categoría"
                       [value]="query()" (input)="query.set($any($event.target).value)" />
              </div>
            }
            @for (sec of sections(); track sec.title) {
              @if (sec.title) { <p class="grp">{{ sec.title }}</p> }
              <div class="grid">
                @for (c of sec.items; track c.id) {
                  <button type="button" class="tile" [class.sel]="c.id === t.category_id" [attr.aria-pressed]="c.id === t.category_id"
                          (click)="pick(c.id)">
                    <app-cat-icon [name]="c.name" [color]="c.color" />
                    <span class="lbl">{{ c.name }}</span>
                  </button>
                }
              </div>
            }
            <div class="grid new-grid">
              <button type="button" class="tile new" (click)="startCreate()">
                <span class="plus"><app-icon name="plus" [size]="20" /></span>
                <span class="lbl">{{ query().trim() ? 'Crear «' + query().trim() + '»' : 'Nueva categoría' }}</span>
              </button>
            </div>
            }

            @if (merchantMode()) {
              <p class="hud note">Lo que llegue de este comercio irá también a la categoría que elijas.</p>
            }

            @if (!creating() && !bulk()) {
              <div class="danger-zone">
                @if (allowRemove() && t.category_id) {
                  <button type="button" class="btn btn-ghost btn-block" (click)="removed.emit()">
                    <app-icon name="x" [size]="18" /> Quitar categoría
                  </button>
                }
                @if (allowDelete()) {
                  <button type="button" class="btn btn-ghost btn-danger btn-block" (click)="deleted.emit()">
                    <app-icon name="trash" [size]="18" /> Eliminar movimiento
                  </button>
                }
              </div>
            }
          </div>
        </div>
      }
    </dialog>
  `,
  styles: [`
    .head { display:grid; gap:4px; padding:0 16px 14px; border-bottom:1px solid var(--line); }
    .head-top { display:flex; align-items:center; justify-content:space-between; margin:-6px -10px -4px 0; }
    .t-title { font:650 20px/1.25 var(--font-display); letter-spacing:-.015em; overflow-wrap:anywhere; }
    .t-desc { font-size:14px; color:var(--muted); overflow-wrap:anywhere; }
    .t-amount { font-size:34px; margin-top:6px; }
    .sheet-scroll { padding-top:14px; }
    .find { margin-bottom:12px; }
    .grid { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:8px; }
    @media (min-width:480px) { .grid { grid-template-columns:repeat(4, minmax(0, 1fr)); } }
    @media (min-width:640px) { .grid { grid-template-columns:repeat(5, minmax(0, 1fr)); } }
    .tile { display:flex; flex-direction:column; align-items:center; gap:6px; padding:10px 4px 8px; min-height:84px; min-width:0;
            border:0; border-radius:16px; background:var(--surface-2); color:inherit;
            transition:transform var(--dur-ui) var(--ease-out-ui), border-color var(--dur-ui), background-color var(--dur-ui); }
    .tile:active { transform:scale(.95); background:var(--press); }
    .tile.sel { background:var(--accent-soft); box-shadow:inset 0 0 0 1.5px var(--accent); }
    .lbl { max-width:100%; font-size:12.5px; font-weight:600; text-align:center; line-height:1.2; hyphens:auto; overflow-wrap:break-word; }
    .none { grid-column:1 / -1; padding:12px 4px; font-size:14px; }
    .note { margin-top:14px; }
    .grp { margin:16px 2px 8px; font-size:13px; font-weight:600; color:var(--muted); }
    .grp:first-child { margin-top:2px; }
    .new-grid { margin-top:8px; }
    .tile.new { background:transparent; box-shadow:inset 0 0 0 1.5px var(--line); color:var(--accent-text); }
    .tile.new .plus { width:40px; height:40px; border-radius:50%; display:grid; place-items:center; background:var(--accent-soft); }
    .create { display:grid; gap:14px; padding:4px 0 8px; }
    .create-row { display:flex; gap:10px; align-items:center; }
    .swatches { display:flex; flex-wrap:wrap; gap:10px; }
    .sw { width:32px; height:32px; border-radius:50%; border:0; padding:0; box-shadow:inset 0 0 0 1px rgb(0 0 0 / .08); }
    .sw.on { box-shadow:0 0 0 2px var(--surface), 0 0 0 4px var(--text); }
    .create-actions { display:flex; gap:8px; }
    .danger-zone { display:grid; gap:2px; margin-top:14px; padding-top:10px; border-top:1px solid var(--line); }
    .switch small { display:block; font-size:13px; }
    .switch + .switch { border-top:1px solid var(--line); }
  `],
})
export class CategorySheetComponent {
  txn = input<Transaction | null>(null);
  categories = input<Category[]>([]);
  allowRemove = input(false);
  /** Muestra «Eliminar movimiento». */
  allowDelete = input(false);
  /** Clasificar los resultados de una búsqueda (txn es un resumen, no un movimiento). */
  bulk = input(false);
  deleted = output<void>();
  /** Mover un comercio entero (detalle de categoría): sin interruptores de «recordar». */
  merchantMode = input(false);
  /** `all`: mover todo el comercio (`clave`) a esa categoría, no solo este movimiento. */
  picked = output<{ id: number; learn: boolean; all: boolean; clave: string; onlyPending?: boolean }>();
  removed = output<void>();
  closed = output<void>();

  private store = inject(StoreService);
  private destroyRef = inject(DestroyRef);
  private dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  private scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  /** Lo que se pinta: se mantiene mientras la hoja sale, para que no se vacíe al cerrarse. */
  shown = signal<Transaction | null>(null);
  query = signal('');
  learn = signal(true);
  onlyPending = signal(false);
  creating = signal(false);
  busy = signal(false);
  newName = signal('');
  readonly palette = ['#2563eb', '#0ea5e9', '#14b8a6', '#22c55e', '#84cc16', '#f59e0b', '#f97316', '#ef4444', '#ec4899', '#a855f7', '#6366f1', '#64748b'];
  newColor = signal(this.palette[0]);
  private api = inject(ApiService);
  private newInput = viewChild<ElementRef<HTMLInputElement>>('nn');

  /** Primero las del tipo adecuado (gasto/ingreso) y, dentro, las que más usas. */
  ordered = computed(() => {
    const t = this.shown();
    const wanted = t && t.amount > 0 ? 'ingreso' : 'gasto';
    return [...this.categories()].sort(
      (a, b) =>
        Number(b.kind === wanted) - Number(a.kind === wanted) ||
        (b.uso ?? 0) - (a.uso ?? 0) ||
        a.id - b.id,
    );
  });
  /** Con búsqueda: lista plana. Sin ella: «Más usadas» y luego por grupos (para un ingreso,
   *  primero Entradas y Entre cuentas). */
  sections = computed<{ title: string; items: Category[] }[]>(() => {
    const q = this.query().trim();
    if (q) return [{ title: '', items: this.visible() }];
    const t = this.shown();
    const income = !!t && t.amount > 0;
    const all = this.categories();
    const wanted = income ? 'ingreso' : 'gasto';
    const top = all.filter((c) => (c.uso ?? 0) > 0 && c.kind === wanted)
      .sort((a, b) => (b.uso ?? 0) - (a.uso ?? 0)).slice(0, 6);
    const groups = new Map<string, Category[]>();
    for (const c of all) {
      const g = c.grupo || 'Tuyas';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g)!.push(c);
    }
    let entries = [...groups.entries()];
    if (income) entries = [...entries.filter(([g]) => g === 'Entradas' || g === 'Entre cuentas'),
                           ...entries.filter(([g]) => g !== 'Entradas' && g !== 'Entre cuentas')];
    const out = entries.map(([title, items]) => ({ title, items }));
    return top.length >= 3 && !this.bulk() ? [{ title: 'Más usadas', items: top }, ...out] : out;
  });

  visible = computed(() => {
    const q = this.query().trim().toLocaleLowerCase('es');
    return q ? this.ordered().filter((c) => c.name.toLocaleLowerCase('es').includes(q)) : this.ordered();
  });

  constructor() {
    effect(() => {
      const t = this.txn();
      untracked(() => {
        const dlg = this.dlg().nativeElement;
        if (t) {
          this.shown.set(t);
          this.query.set('');
          this.creating.set(false);
          this.learn.set(true);
          this.onlyPending.set(false);
          dlg.style.transform = '';
          if (!dlg.open) dlg.showModal();
          this.scroller()?.nativeElement.scrollTo(0, 0);
        } else if (dlg.open) {
          dlg.close();
        }
      });
    });
    afterNextRender(() => this.enableDrag());
  }

  name = merchantName;
  when(iso: string | null) { return iso ? longDate(iso) : 'Sin fecha'; }

  /** Solo asigna este movimiento: después se pregunta por los parecidos (ClassifyFlow). */
  pick(id: number) {
    this.store.haptic();
    this.picked.emit({ id, learn: this.bulk() && this.learn(), all: this.bulk(), clave: '', onlyPending: this.onlyPending() });
  }

  /** Crear una categoría sin salir de aquí: con el nombre que estabas buscando, si lo hay. */
  startCreate() {
    this.newName.set(this.query().trim());
    this.newColor.set(this.palette[Math.floor(Math.random() * this.palette.length)]);
    this.creating.set(true);
    setTimeout(() => this.newInput()?.nativeElement.focus(), 50);
  }

  create() {
    const name = this.newName().trim();
    if (!name || this.busy()) return;
    const t = this.shown();
    this.busy.set(true);
    this.api.createCategory({ name, emoji: '', color: this.newColor(), kind: t && t.amount > 0 ? 'ingreso' : 'gasto' }).subscribe({
      next: (c) => {
        this.busy.set(false);
        this.creating.set(false);
        // Ya disponible para el resto de la app (nombres en avisos, preguntas…) sin esperar a recargar.
        this.store.categories.update((l) => [...l, { ...c, uso: 0 }]);
        this.store.loadCategories(true);
        this.pick(c.id);
      },
      error: (e) => {
        this.busy.set(false);
        this.store.toast(e?.status === 409 ? 'Ya existe una categoría con ese nombre' : 'No se pudo crear la categoría');
      },
    });
  }

  close() {
    const dlg = this.dlg().nativeElement;
    if (dlg.open) dlg.close();
  }

  /** Esc, botón Cerrar, fondo o arrastre: el padre se entera y suelta el movimiento. */
  onClose() {
    if (this.txn()) this.closed.emit();
  }

  /** Un clic cuyo destino es el propio <dialog> solo puede venir del fondo (::backdrop). */
  onBackdrop(e: MouseEvent) {
    if (e.target === this.dlg().nativeElement) this.close();
  }

  /** Arrastrar hacia abajo para cerrar. Eventos táctiles pasivos (no frenan el scroll) y
   *  pintura en requestAnimationFrame. Se cierra si pasa del 30 % de la altura o si el gesto
   *  es rápido; si no, vuelve a su sitio con la curva de la marca. */
  private enableDrag() {
    const dlg = this.dlg().nativeElement;
    let active = false, decided = false, startY = 0, lastY = 0, lastT = 0, v = 0, dy = 0, raf = 0;
    const paint = () => { raf = 0; dlg.style.transform = dy ? `translate3d(0, ${dy}px, 0)` : ''; };

    const start = (e: TouchEvent) => {
      const sc = this.scroller()?.nativeElement;
      // Dentro de la lista solo si está arriba del todo; si no, es scroll normal.
      if (e.touches.length > 1 || (sc?.contains(e.target as Node) && sc.scrollTop > 0)) return;
      if ((e.target as HTMLElement).closest('input')) return;
      active = true; decided = false; dy = 0; v = 0;
      startY = lastY = e.touches[0].clientY; lastT = e.timeStamp;
    };
    const move = (e: TouchEvent) => {
      if (!active) return;
      const y = e.touches[0].clientY;
      if (!decided) {
        if (Math.abs(y - startY) < 6) return;
        decided = true;
        if (y < startY) { active = false; return; }
        dlg.classList.add('dragging');
      }
      v = (y - lastY) / Math.max(1, e.timeStamp - lastT);
      lastY = y; lastT = e.timeStamp;
      dy = Math.max(0, y - startY);
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const end = () => {
      if (!active) return;
      active = false;
      cancelAnimationFrame(raf); raf = 0;
      dlg.classList.remove('dragging');
      const dismiss = decided && (dy > dlg.offsetHeight * 0.3 || v > 0.55);
      dy = 0;
      dlg.style.transform = '';
      if (dismiss) this.close();
    };

    const opts = { passive: true } as const;
    dlg.addEventListener('touchstart', start, opts);
    dlg.addEventListener('touchmove', move, opts);
    dlg.addEventListener('touchend', end, opts);
    dlg.addEventListener('touchcancel', end, opts);
    this.destroyRef.onDestroy(() => {
      cancelAnimationFrame(raf);
      dlg.removeEventListener('touchstart', start);
      dlg.removeEventListener('touchmove', move);
      dlg.removeEventListener('touchend', end);
      dlg.removeEventListener('touchcancel', end);
    });
  }
}
