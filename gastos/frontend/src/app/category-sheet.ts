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
import { ApiService } from './api.service';
import { Category, Similar, Transaction } from './models';
import { IconComponent } from './icon';
import { MoneyComponent } from './money';
import { StoreService, longDate } from './store.service';

/** Hoja inferior para asignar categoría, sobre <dialog> nativo: capa superior, foco atrapado,
 *  Esc y fondo cierran. En el móvil se cierra arrastrando hacia abajo (por distancia o por un
 *  gesto rápido); el arrastre escribe el transform directamente, sin pasar por Angular. */
@Component({
  selector: 'app-category-sheet',
  standalone: true,
  imports: [IconComponent, MoneyComponent],
  template: `
    <dialog #dlg class="sheet" aria-labelledby="cs-title" (close)="onClose()" (click)="onBackdrop($event)">
      @if (shown(); as t) {
        <div class="sheet-in">
          <div class="grabber" aria-hidden="true"></div>
          <header class="head">
            <div class="head-top">
              <p class="hud">{{ merchantMode() ? 'Mover todo el comercio a…' : when(t.booking_date) }}@if (t.bank_status === 'pending') { · <b>En curso</b> }</p>
              <button type="button" class="icon-btn" (click)="close()" aria-label="Cerrar"><app-icon name="x" [size]="20" /></button>
            </div>
            <h3 id="cs-title" class="t-title">{{ t.counterparty || t.description || 'Movimiento' }}</h3>
            @if (t.counterparty && t.description) { <p class="t-desc">{{ t.description }}</p> }
            <app-money class="t-amount" [value]="t.amount" [signed]="true" />
          </header>

          <div #scroller class="sheet-scroll">
            @if (categories().length > 12) {
              <div class="search find">
                <app-icon name="search" [size]="18" />
                <input class="input" type="search" placeholder="Buscar categoría" enterkeyhint="search" aria-label="Buscar categoría"
                       [value]="query()" (input)="query.set($any($event.target).value)" />
              </div>
            }
            <div class="grid">
              @for (c of visible(); track c.id) {
                <button type="button" class="tile" [class.sel]="c.id === t.category_id" [attr.aria-pressed]="c.id === t.category_id"
                        (click)="pick(c.id)">
                  <span class="avatar" [style.--c]="c.color">{{ c.emoji || '·' }}</span>
                  <span class="lbl">{{ c.name }}</span>
                </button>
              } @empty {
                <p class="none muted">Ninguna categoría se llama así. Créala en Ajustes.</p>
              }
            </div>

            @if (merchantMode()) {
              <p class="hud note">Lo que llegue de este comercio irá también a la categoría que elijas.</p>
            } @else {
            @if (similar(); as s) {
              @if (s.otros > 0) {
                <label class="switch">
                  <span>Cambiar también los otros {{ s.otros }}<small class="muted">Todo lo de «{{ s.comercio }}», ya clasificado o no</small></span>
                  <input type="checkbox" switch class="toggle" [checked]="all()" (change)="all.set($any($event.target).checked)" />
                </label>
              }
            }
            @if (!all()) {
              <label class="switch">
                <span>Recordar para cargos parecidos<small class="muted">{{ similar()?.bizum ? 'Los Bizum a personas se clasifican uno a uno' : 'La próxima vez se clasifican solos' }}</small></span>
                <input type="checkbox" switch class="toggle" [checked]="learn()" [disabled]="similar()?.bizum" (change)="learn.set($any($event.target).checked)" />
              </label>
            }
            }

            @if (allowRemove() && t.category_id) {
              <button type="button" class="btn btn-ghost btn-danger btn-block" (click)="removed.emit()">
                <app-icon name="x" [size]="18" /> Quitar categoría (vuelve a Pendientes)
              </button>
            }
          </div>
        </div>
      }
    </dialog>
  `,
  styles: [`
    .head { display:grid; gap:4px; padding:0 16px 14px; border-bottom:1px solid var(--line); }
    .head-top { display:flex; align-items:center; justify-content:space-between; margin:-6px -10px -4px 0; }
    .t-title { font:680 20px/1.2 var(--font-display); font-stretch:112%; letter-spacing:-.015em; overflow-wrap:anywhere; }
    .t-desc { font-size:14px; color:var(--muted); overflow-wrap:anywhere; }
    .t-amount { font-size:34px; margin-top:6px; }
    .sheet-scroll { padding-top:14px; }
    .find { margin-bottom:12px; }
    .grid { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:8px; }
    @media (min-width:480px) { .grid { grid-template-columns:repeat(4, minmax(0, 1fr)); } }
    @media (min-width:640px) { .grid { grid-template-columns:repeat(5, minmax(0, 1fr)); } }
    .tile { display:flex; flex-direction:column; align-items:center; gap:6px; padding:10px 4px 8px; min-height:84px; min-width:0;
            border:1px solid var(--line); border-radius:var(--r-card); background:transparent; color:inherit;
            transition:transform var(--dur-ui) var(--ease-out-ui), border-color var(--dur-ui), background-color var(--dur-ui); }
    .tile:active { transform:scale(.95); background:var(--press); }
    .tile.sel { border-color:var(--accent); box-shadow:inset 0 0 0 1px var(--accent); }
    .lbl { max-width:100%; font-size:12.5px; font-weight:600; text-align:center; line-height:1.2; hyphens:auto; overflow-wrap:break-word; }
    .none { grid-column:1 / -1; padding:12px 4px; font-size:14px; }
    .switch { margin-top:12px; }
    .switch small { display:block; font-size:13px; }
    .note { margin-top:14px; }
  `],
})
export class CategorySheetComponent {
  txn = input<Transaction | null>(null);
  categories = input<Category[]>([]);
  allowRemove = input(false);
  /** Mover un comercio entero (detalle de categoría): sin interruptores de «recordar». */
  merchantMode = input(false);
  /** `all`: mover todo el comercio (`clave`) a esa categoría, no solo este movimiento. */
  picked = output<{ id: number; learn: boolean; all: boolean; clave: string }>();
  removed = output<void>();
  closed = output<void>();

  private store = inject(StoreService);
  private api = inject(ApiService);
  private destroyRef = inject(DestroyRef);
  private dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  private scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  /** Lo que se pinta: se mantiene mientras la hoja sale, para que no se vacíe al cerrarse. */
  shown = signal<Transaction | null>(null);
  learn = signal(true);
  all = signal(false);
  similar = signal<Similar | null>(null);
  query = signal('');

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
          this.all.set(false);
          this.similar.set(null);
          if (!this.merchantMode()) this.api.similar(t.id).subscribe({
            next: (s) => { if (this.shown()?.id === t.id) this.similar.set(s); },
            error: () => {},
          });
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

  when(iso: string | null) { return iso ? longDate(iso) : 'Sin fecha'; }

  pick(id: number) {
    this.store.haptic();
    const s = this.similar();
    const all = this.all() && !!s?.clave;
    this.picked.emit({ id, learn: all || this.learn(), all, clave: all ? s!.clave : '' });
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
