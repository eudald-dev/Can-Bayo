import { Component, DestroyRef, ElementRef, afterNextRender, inject, output, signal, viewChild } from '@angular/core';
import { ApiService } from './api.service';
import { CatIconComponent } from './cat-icon';
import { EurPipe, eur } from './eur.pipe';
import { IconComponent } from './icon';
import { initial, merchantName } from './merchant';
import { MesDia, Transaction } from './models';
import { longDate } from './store.service';

/** Movimientos de un día (UI-003), sobre `dialog.sheet`: lo que se gastó, lo que entró y cada
 *  movimiento. Esc, el fondo, «Cerrar» o arrastrar hacia abajo la cierran. */
@Component({
  selector: 'app-day-sheet',
  standalone: true,
  imports: [CatIconComponent, EurPipe, IconComponent],
  template: `
    <dialog #dlg class="sheet" aria-labelledby="ds-title" (close)="closed.emit()" (click)="onBackdrop($event)">
      @if (day(); as d) {
        <div class="sheet-in">
          <div class="grabber" aria-hidden="true"></div>
          <header class="head">
            <div class="top">
              <h3 id="ds-title" class="cap">{{ title(d.iso) }}</h3>
              <button type="button" class="icon-btn" (click)="close()" aria-label="Cerrar"><app-icon name="x" [size]="20" /></button>
            </div>
            <p class="sum">
              @if (d.gasto >= 0.005) { Gastado <b>{{ d.gasto | eur }}</b> }
              @else if (d.gasto <= -0.005) { Te devolvieron <b class="pos">{{ -d.gasto | eur }}</b> }
              @else { Sin gasto }
              @if (d.ingreso >= 0.005) { · Entró <b class="pos">{{ d.ingreso | eur }}</b> }
              · {{ d.movimientos }} mov.
            </p>
          </header>
          <div #scroller class="sheet-scroll">
            @if (items(); as list) {
              @if (list.length) {
                <div class="list">
                  @for (t of list; track t.id) {
                    <div class="item">
                      @if (t.category) { <app-cat-icon [name]="t.category.name" [color]="t.category.color" /> }
                      @else { <span class="avatar pending">{{ ini(t) }}</span> }
                      <div class="item-main">
                        <div class="item-title">{{ name(t) }}</div>
                        <div class="item-sub">{{ t.category?.name || 'Sin clasificar' }}@if (t.bank_status === 'pending') { · En curso }</div>
                      </div>
                      <span class="amount" [class.pos]="t.amount > 0">{{ amount(t) }}</span>
                    </div>
                  }
                </div>
                @if (hasTransfer(list)) { <p class="hud note">Los traspasos entre tus cuentas salen aquí, pero no cuentan como gasto.</p> }
              } @else {
                <p class="muted empty">Sin movimientos este día.</p>
              }
            } @else {
              <div class="skeleton" style="height:132px"></div>
            }
          </div>
        </div>
      }
    </dialog>
  `,
  styles: [`
    .head { padding:0 16px 12px; }
    .top { display:flex; align-items:center; justify-content:space-between; gap:8px; }
    h3 { margin:0; font-size:18px; font-weight:650; }
    .cap::first-letter { text-transform:uppercase; }
    .sum { margin:4px 0 0; font-size:14px; color:var(--muted); }
    .sum b { color:var(--text); font-weight:650; font-variant-numeric:tabular-nums; }
    .sum b.pos, .amount.pos { color:var(--pos); }
    .note { margin:12px 4px 0; }
    .empty { padding:16px 4px; margin:0; }
  `],
})
export class DaySheetComponent {
  private api = inject(ApiService);
  private destroyRef = inject(DestroyRef);
  private dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  private scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  closed = output<void>();
  day = signal<(MesDia & { iso: string }) | null>(null);
  items = signal<Transaction[] | null>(null);
  name = merchantName;
  ini = (t: Transaction) => initial(merchantName(t));

  constructor() {
    afterNextRender(() => this.enableDrag());
  }

  /** Abre el día `iso` («YYYY-MM-DD») con sus cifras del informe y pide sus movimientos. */
  open(iso: string, d: MesDia) {
    this.day.set({ ...d, iso });
    this.items.set(null);
    this.api.transactions({ desde: iso, hasta: iso, limit: '200' }).subscribe({
      next: (t) => { if (this.day()?.iso === iso) this.items.set(t); },
      error: () => this.items.set([]),
    });
    const dlg = this.dlg().nativeElement;
    dlg.style.transform = '';
    if (!dlg.open) dlg.showModal();
  }

  close() {
    const dlg = this.dlg().nativeElement;
    if (dlg.open) dlg.close();
  }

  /** Un clic cuyo destino es el propio <dialog> solo puede venir del fondo (::backdrop). */
  onBackdrop(e: MouseEvent) {
    if (e.target === this.dlg().nativeElement) this.close();
  }

  title(iso: string) { return longDate(iso); }
  hasTransfer(list: Transaction[]) { return list.some((t) => t.category?.kind === 'traspaso'); }

  /** En su moneda: un pago en florines se lee en florines (la suma del día ya va en euros). */
  amount(t: Transaction) {
    if (!t.currency || t.currency === 'EUR') return eur(t.amount, 'sign');
    const s = new Intl.NumberFormat('es-ES', { style: 'currency', currency: t.currency }).format(Math.abs(t.amount));
    return (t.amount < 0 ? '−' : '+') + s;
  }

  /** Arrastrar hacia abajo para cerrar (como la hoja de categorías): táctil pasivo y pintura
   *  en requestAnimationFrame; cierra pasado el 30 % de la altura o con un gesto rápido. */
  private enableDrag() {
    const dlg = this.dlg().nativeElement;
    let active = false, startY = 0, lastY = 0, lastT = 0, v = 0, dy = 0, raf = 0;
    const paint = () => { raf = 0; dlg.style.transform = dy ? `translate3d(0, ${dy}px, 0)` : ''; };
    const start = (e: TouchEvent) => {
      const sc = this.scroller()?.nativeElement;
      if (e.touches.length > 1 || (sc?.contains(e.target as Node) && sc.scrollTop > 0)) return;
      active = true; dy = 0; v = 0;
      startY = lastY = e.touches[0].clientY; lastT = e.timeStamp;
    };
    const move = (e: TouchEvent) => {
      if (!active) return;
      const y = e.touches[0].clientY;
      v = (y - lastY) / Math.max(1, e.timeStamp - lastT);
      lastY = y; lastT = e.timeStamp;
      dy = Math.max(0, y - startY);
      if (dy > 6) dlg.classList.add('dragging');
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const end = () => {
      if (!active) return;
      active = false;
      cancelAnimationFrame(raf); raf = 0;
      dlg.classList.remove('dragging');
      const dismiss = dy > dlg.offsetHeight * 0.3 || (dy > 24 && v > 0.55);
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
