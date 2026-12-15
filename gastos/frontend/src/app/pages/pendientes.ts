import { CatIconComponent } from '../cat-icon';
import { cleanMerchant, merchantName, initial } from '../merchant';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../api.service';
import { Transaction } from '../models';
import { EurPipe } from '../eur.pipe';
import { CategorySheetComponent } from '../category-sheet';
import { InViewDirective } from '../in-view';
import { StoreService, dayLabel, monogram } from '../store.service';
import { ClassifyFlow } from '../classify-prompt';

/** Filas por tramo: con cientos de pendientes solo se crea el DOM de lo que se va a ver. */
const PAGE = 40;

/** Cola de revisión: una tarea que se termina. Cada fila trae tus tres categorías más usadas
 *  para clasificar con un toque; «Otra…» abre la hoja completa. Se puede deshacer. */
@Component({
  selector: 'app-pendientes',
  standalone: true,
  imports: [CatIconComponent, EurPipe, CategorySheetComponent, RouterLink, InViewDirective],
  template: `
    <div class="page">
      <header class="page-head">
        <p class="hud">{{ items()?.length ?? 0 }} por revisar@if (done()) { · {{ done() }} hechos }</p>
        <h1 class="wide">Pendientes</h1>
      </header>

      @if (items() === null) {
        <div class="skeleton" style="height:112px"></div><div class="skeleton" style="height:112px"></div>
      } @else if (items()!.length === 0) {
        <div class="card empty">
          <span class="readout">0</span>
          <b>Todo clasificado</b>
          <span>@if (done()) { Has clasificado {{ done() }} movimiento{{ done() === 1 ? '' : 's' }}. }
            Los cargos nuevos aparecerán aquí.</span>
          <a class="btn btn-sm" routerLink="/">Ver el resumen</a>
        </div>
      } @else {
        <div class="progress" role="progressbar" aria-label="Revisión" aria-valuemin="0"
             [attr.aria-valuemax]="total()" [attr.aria-valuenow]="done()">
          <span [style.--v]="total() ? done() / total() : 0"></span>
        </div>
        <p class="lead">Toca una categoría. Si hay más del mismo comercio, te pregunto si van igual.</p>

        <div class="list">
          @for (t of visible(); track t.id; let i = $index) {
            <div class="row vt-row" [style.--vtn]="i < 40 ? 'p' + t.id : null">
              <button type="button" class="item" (click)="selected.set(t)" [attr.aria-label]="label(t)">
                <span class="avatar pending" aria-hidden="true">{{ ini(t) }}</span>
                <div class="item-main">
                  <div class="item-title">{{ name(t) }}</div>
                  <div class="item-sub">{{ day(t.booking_date) }}@if (t.counterparty && t.description) { · {{ clean(t.description) }} }</div>
                </div>
                <div class="item-end">
                  <span class="amount" [class.pos]="t.amount > 0">{{ t.amount | eur:'sign' }}</span>
                  @if (t.bank_status === 'pending') { <span class="badge warn">En curso</span> }
                </div>
              </button>
              <div class="quick" role="group" [attr.aria-label]="'Clasificar ' + (t.counterparty || t.description)">
                @for (c of t.amount > 0 ? quickIn() : quickOut(); track c.id) {
                  <button type="button" class="chip" (click)="quickPick(t, c.id)">
                    <app-cat-icon [name]="c.name" [color]="c.color" [small]="true" />{{ c.name }}
                  </button>
                }
                <button type="button" class="chip more" (click)="selected.set(t)">Otra…</button>
              </div>
            </div>
          }
        </div>
        @if (limit() < items()!.length) {
          <p class="more hud" (appInView)="limit.set(limit() + PAGE)">Cargando · {{ limit() }} / {{ items()!.length }}</p>
        }
      }
    </div>

    <app-category-sheet [txn]="selected()" [categories]="store.categories()" [allowDelete]="true"
                        (picked)="pickFromSheet($event)" (deleted)="remove()" (closed)="selected.set(null)" />
  `,
  styles: [`
    .progress { height:6px; border-radius:3px; background:var(--surface); overflow:hidden; }
    .progress span { display:block; height:100%; background:var(--accent); transform-origin:left; transform:scaleX(var(--v,0));
                     transition:transform var(--dur-base) var(--ease-out); }
    .row { position:relative; background:var(--surface); }
    .row + .row { border-top:1px solid var(--hairline); }
    .row .item { padding-bottom:6px; }
    .quick { display:flex; gap:6px; overflow-x:auto; scrollbar-width:none; overscroll-behavior-x:contain;
             padding:0 16px 14px 68px; scroll-padding-inline:68px 16px; }
    .quick::-webkit-scrollbar { display:none; }
    .quick .chip { min-height:36px; padding:0 12px 0 4px; font-size:13.5px; gap:7px; background:var(--surface-2); box-shadow:none; }
    .quick .chip app-cat-icon { --s:28px; }
    .quick .more { color:var(--muted); padding:0 12px; }
    p.more { text-align:center; padding:12px 0 4px; }
  `],
})
export class PendientesPage {
  private api = inject(ApiService);
  private flow = inject(ClassifyFlow);
  store = inject(StoreService);
  /** null = cargando por primera vez (sin nada en caché). */
  items = signal<Transaction[] | null>(this.store.cached('pend') ?? null);
  selected = signal<Transaction | null>(null);
  /** Clasificados en esta visita (incluye los parecidos que se clasificaron solos). */
  done = signal(0);
  total = computed(() => this.done() + (this.items()?.length ?? 0));
  limit = signal(PAGE);
  visible = computed(() => (this.items() ?? []).slice(0, this.limit()));
  readonly PAGE = PAGE;
  quickOut = computed(() => this.store.topCategories('gasto'));
  quickIn = computed(() => this.store.topCategories('ingreso'));
  day = dayLabel;
  mono = monogram;
  name = merchantName;
  clean = cleanMerchant;
  ini = (t: Transaction) => initial(merchantName(t));
  /** Movimientos que se están asignando: no deben reaparecer si llega una lista más vieja. */
  private inFlight = new Set<number>();

  constructor() {
    this.store.loadCategories();
    effect(() => {
      this.store.refreshTick();
      untracked(() => this.reload(false));
    });
  }

  private reload(animate = true, after?: (removed: number) => void) {
    this.api.pendientes().subscribe((list) => {
      const fresh = list.filter((x) => !this.inFlight.has(x.id));
      const removed = Math.max(0, (this.items()?.length ?? 0) - fresh.length);
      const apply = () => this.items.set(fresh);
      if (animate) this.store.listChange(apply); else apply();
      this.store.remember('pend', list);
      this.store.pendingCount.set(fresh.length);
      after?.(removed);
    });
  }

  quickPick(t: Transaction, categoryId: number) {
    this.store.haptic();
    this.assign(t, categoryId);
  }

  pickFromSheet(e: { id: number }) {
    const t = this.selected();
    this.selected.set(null);
    if (t) this.assign(t, e.id);
  }

  /** Borra el movimiento abierto (p. ej. un duplicado); se puede deshacer. */
  remove() {
    const t = this.selected();
    this.selected.set(null);
    if (!t) return;
    this.inFlight.add(t.id);
    this.store.listChange(() => this.items.update((l) => (l ?? []).filter((x) => x.id !== t.id)));
    this.store.pendingCount.update((n) => Math.max(0, n - 1));
    this.api.deleteTxn(t.id).subscribe({
      next: (ref) => {
        this.inFlight.delete(t.id);
        this.store.invalidate();
        this.store.toast('Movimiento eliminado', {
          label: 'Deshacer',
          run: () => this.api.restoreTxn(ref).subscribe({ next: () => { this.store.invalidate(); this.reload(); }, error: () => this.store.toast('No se pudo deshacer') }),
        });
      },
      error: () => { this.inFlight.delete(t.id); this.reload(); this.store.toast('No se pudo eliminar. Inténtalo de nuevo.'); },
    });
  }

  /** Asigna este y luego pregunta si los demás del mismo comercio van igual (y lo recuerda). */
  private assign(t: Transaction, categoryId: number) {
    this.inFlight.add(t.id);
    // Optimista: sale de la cola al momento, con su transición.
    this.store.listChange(() => this.items.update((l) => (l ?? []).filter((x) => x.id !== t.id)));
    this.done.update((n) => n + 1);
    this.store.pendingCount.update((n) => Math.max(0, n - 1));

    this.api.assign(t.id, categoryId, false).subscribe({
      next: async () => {
        this.inFlight.delete(t.id);
        await this.flow.followUp(t, categoryId);
        this.store.invalidate();
        this.store.loadCategories(true); // reordena por uso
        // Los parecidos que hayas clasificado de golpe se van también de la cola.
        this.reload(true, (extra) => {
          this.done.update((n) => n + extra);
          const c = this.store.category(categoryId);
          const name = c?.name ?? 'Clasificado';
          this.store.toast(extra > 0 ? `${name} · +${extra} parecido${extra === 1 ? '' : 's'}` : name,
            { label: 'Deshacer', run: () => this.undo(t) });
        });
      },
      error: () => {
        this.inFlight.delete(t.id);
        this.done.update((n) => Math.max(0, n - 1));
        this.reload();
        this.store.toast('No se pudo clasificar. Inténtalo de nuevo.');
      },
    });
  }

  private undo(t: Transaction) {
    this.api.unassign(t.id).subscribe({
      next: () => {
        this.store.invalidate();
        this.done.update((n) => Math.max(0, n - 1));
        this.reload();
        this.store.toast('Vuelve a pendientes');
      },
      error: () => this.store.toast('No se pudo deshacer'),
    });
  }

  label(t: Transaction) {
    return `${t.counterparty || t.description || 'Movimiento'}, ${dayLabel(t.booking_date)}, ${t.amount} euros. Elegir categoría`;
  }
  pad(n: number) { return String(n).padStart(2, '0'); }
}
