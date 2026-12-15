import { Component, ElementRef, Injectable, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from './api.service';
import { Category, Similar, Transaction } from './models';
import { EurPipe } from './eur.pipe';
import { StoreService, dayLabel } from './store.service';

interface Ask {
  txn: Transaction;
  category: Category | undefined;
  similar: Similar;
  resolve: (clave: string | null) => void;
}

/** Después de clasificar un movimiento, pregunta si los demás del mismo comercio o concepto
 *  van igual. Si dices que sí, se clasifican todos y la app lo recuerda: lo que llegue de ese
 *  comercio en las próximas sincronizaciones se clasifica solo. */
@Injectable({ providedIn: 'root' })
export class ClassifyFlow {
  private api = inject(ApiService);
  private store = inject(StoreService);
  /** Pregunta abierta (la pinta <app-classify-prompt> en el armazón de la app). */
  readonly pending = signal<Ask | null>(null);

  /** Llamar cuando el movimiento ya está asignado (sin aprender). Devuelve cuántos más se han
   *  clasificado (0 si dijiste «solo este» o no había más). */
  async followUp(t: Transaction, categoryId: number): Promise<number> {
    const s = await firstValueFrom(this.api.similar(t.id)).catch(() => null);
    if (!s || s.bizum || !s.clave || s.generica) return 0;
    if (s.otros === 0) {
      // No hay más que preguntar: se recuerda para los que lleguen.
      await firstValueFrom(this.api.moveMerchant(s.clave, categoryId)).catch(() => null);
      return 0;
    }
    const clave = await new Promise<string | null>((resolve) =>
      this.pending.set({ txn: t, category: this.store.category(categoryId), similar: s, resolve }),
    );
    if (!clave) return 0;
    try {
      const r = await firstValueFrom(this.api.moveMerchant(clave, categoryId));
      // El movimiento que acabas de clasificar cuenta dentro de «cambiados» si casa con la clave.
      return Math.max(0, r.cambiados - 1);
    } catch {
      this.store.toast('No se pudieron clasificar los demás. Inténtalo de nuevo.');
      return 0;
    }
  }
}

@Component({
  selector: 'app-classify-prompt',
  standalone: true,
  imports: [EurPipe],
  template: `
    <dialog #dlg class="sheet" aria-labelledby="cp-title" (close)="answer(null)" (click)="onBackdrop($event)">
      @if (ask(); as a) {
        <div class="sheet-in">
          <div class="grabber" aria-hidden="true"></div>
          <div class="sheet-scroll body">
            <p class="hud">Clasificado como {{ a.category?.emoji }} <b>{{ a.category?.name }}</b></p>
            <h3 id="cp-title" class="q">
              @if (sim().otros > 0) {
                ¿Clasifico también los otros {{ sim().otros }} de «{{ sim().comercio }}»?
              } @else {
                No hay más movimientos con ese texto
              }
            </h3>
            <p class="muted sub">
              @if (sim().otros > 0) {
                @if (sim().pendientes) { {{ sim().pendientes }} sin clasificar · }
                Pasarán todos a {{ a.category?.name }}, y los que lleguen a partir de ahora irán solos.
              } @else if (sim().generica) {
                Ese texto es demasiado general: lo clasificaría casi todo igual.
              } @else {
                Prueba con una parte más corta del nombre del comercio o del concepto.
              }
            </p>

            @if (sim().ejemplos?.length) {
              <ul class="ex">
                @for (e of sim().ejemplos; track $index) {
                  <li>
                    <span class="ex-t">{{ e.texto }}</span>
                    <span class="ex-m muted">{{ day(e.fecha) }} · {{ e.categoria || 'Pendiente' }}</span>
                    <span class="ex-a">{{ e.importe | eur:'sign' }}</span>
                  </li>
                }
                @if (sim().otros > (sim().ejemplos?.length ?? 0)) {
                  <li class="muted more">y {{ sim().otros - (sim().ejemplos?.length ?? 0) }} más</li>
                }
              </ul>
            }

            <label class="key">
              <span class="hud">Agrupar por este texto (comercio o concepto)</span>
              <input class="input" type="text" autocomplete="off" enterkeyhint="done" spellcheck="false"
                     [value]="clave()" (input)="edit($any($event.target).value)" />
            </label>

            <div class="actions">
              <button type="button" class="btn btn-primary btn-block" [disabled]="!sim().otros || busy()"
                      (click)="answer(sim().clave)">
                Sí, clasificar todos ({{ sim().otros }} más)
              </button>
              <button type="button" class="btn btn-ghost btn-block" (click)="answer(null)">Solo este</button>
            </div>
          </div>
        </div>
      }
    </dialog>
  `,
  styles: [`
    .body { padding-top: 4px; display: grid; gap: 12px; }
    .q { font: 680 21px/1.2 var(--font-display); font-stretch: 112%; letter-spacing: -.015em; overflow-wrap: anywhere; }
    .sub { font-size: 14px; margin-top: -4px; }
    .ex { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: var(--r-card); }
    .ex li { display: grid; grid-template-columns: 1fr auto; gap: 2px 12px; padding: 10px 12px; font-size: 14px; }
    .ex li + li { border-top: 1px solid var(--hairline); }
    .ex-t { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ex-m { grid-column: 1; font-size: 12.5px; }
    .ex-a { grid-row: 1 / span 2; grid-column: 2; align-self: center; font-variant-numeric: tabular-nums; }
    .ex .more { display: block; font-size: 13px; }
    .key { display: grid; gap: 6px; }
    .actions { display: grid; gap: 6px; margin-top: 4px; }
  `],
})
export class ClassifyPromptComponent {
  private flow = inject(ClassifyFlow);
  private api = inject(ApiService);
  private dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  ask = this.flow.pending;
  /** Lo que se muestra: el detectado o el que has escrito tú. */
  private custom = signal<Similar | null>(null);
  sim = computed(() => this.custom() ?? this.ask()?.similar ?? ({ clave: '', comercio: '', otros: 0, bizum: false } as Similar));
  clave = signal('');
  busy = signal(false);
  day = dayLabel;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private seq = 0;

  constructor() {
    effect(() => {
      const a = this.ask();
      untracked(() => {
        const dlg = this.dlg().nativeElement;
        if (a) {
          this.custom.set(null);
          this.clave.set(a.similar.clave);
          this.busy.set(false);
          if (!dlg.open) dlg.showModal();
        } else if (dlg.open) {
          dlg.close();
        }
      });
    });
  }

  /** Cambias el texto: se vuelve a contar (con una pequeña espera para no lanzar una
   *  petición por tecla). */
  edit(value: string) {
    this.clave.set(value);
    clearTimeout(this.timer);
    const a = this.ask();
    if (!a) return;
    this.busy.set(true);
    const n = ++this.seq;
    this.timer = setTimeout(() => {
      this.api.similar(a.txn.id, value).subscribe({
        next: (s) => { if (n === this.seq) { this.custom.set(s); this.busy.set(false); } },
        error: () => { if (n === this.seq) this.busy.set(false); },
      });
    }, 300);
  }

  answer(clave: string | null) {
    const a = this.ask();
    if (!a) return;
    clearTimeout(this.timer);
    this.flow.pending.set(null);
    a.resolve(clave);
  }

  onBackdrop(e: MouseEvent) {
    if (e.target === this.dlg().nativeElement) this.answer(null);
  }
}
