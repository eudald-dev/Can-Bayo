import { CatIconComponent } from '../cat-icon';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { ApiService } from '../api.service';
import { BudgetItem, BudgetMode, Budgets } from '../models';
import { BudgetMeterComponent } from '../budget-meter';
import { EurPipe, eur } from '../eur.pipe';
import { IconComponent } from '../icon';
import { MoneyComponent } from '../money';
import { PushService } from '../push.service';
import { StoreService, monthName } from '../store.service';

/** Límites mensuales por categoría (en euros o en % de los ingresos) y avisos al móvil u
 *  ordenador al llegar al 80 % y al pasarse. */
@Component({
  selector: 'app-presupuestos',
  standalone: true,
  imports: [NgTemplateOutlet, CatIconComponent, RouterLink, EurPipe, BudgetMeterComponent, IconComponent, MoneyComponent],
  template: `
    <div class="page">
      <header class="page-head">
        <p class="hud">@if (b(); as b) { <span class="cap">{{ month(b.mes) }}</span> · día {{ b.dia }} de {{ b.dias }} }</p>
        <h1 class="wide">Presupuestos</h1>
        <p class="lead">Ponle un límite al mes a lo que quieras vigilar, en euros o en % de lo que ingresas. Te aviso al llegar al 80 % y al pasarte.</p>
      </header>

      @if (b(); as b) {
        @if (b.total_limite > 0) {
          <section class="card card-pad sum" aria-label="Total presupuestado">
            <p class="hud">Presupuestado · {{ pctOf(b.total_limite) }} % de tus ingresos</p>
            <app-money class="sum-n" [value]="b.total_limite" />
            <app-budget-meter [item]="total()!" [dia]="b.dia" [dias]="b.dias" />
          </section>
        }

        <h2>Avisos</h2>
        <div class="card card-pad stack">
          @switch (push.state()) {
            @case ('no-disponible') {
              <div class="alert">
                <app-icon name="bell" [size]="20" />
                <span class="grow">
                  @switch (push.blocker()) {
                    @case ('dev') { <b>Solo en la app compilada.</b> Arráncala con <code>python gastos/arrancar.py --movil</code> y ábrela en <code>http://localhost:8000</code>. }
                    @case ('https') { <b>Hace falta una conexión segura.</b> En este ordenador abre <code>http://localhost:8000</code>; en el móvil, la app tiene que ir por HTTPS (p. ej. con Tailscale). }
                    @default { <b>Este navegador no admite avisos.</b> En iPhone, añade la app a la pantalla de inicio (Compartir → Añadir a pantalla de inicio) y ábrela desde ahí. }
                  }
                  Mientras, los límites se ven aquí y en el Resumen.
                </span>
              </div>
            }
            @case ('cargando') { <div class="skeleton" style="height:52px"></div> }
            @default {
              <label class="switch">
                <span>Avisos en este dispositivo<small class="muted">Al 80 % de un límite y al pasarte. Van cifrados: nadie más los lee.</small></span>
                <input type="checkbox" switch class="toggle" [checked]="push.state() === 'activo'" [disabled]="busy()"
                       (change)="togglePush($any($event.target).checked)" />
              </label>
              @if (push.state() === 'bloqueado') {
                <p class="alert warn"><app-icon name="alert" [size]="20" /><span>Las notificaciones están bloqueadas para esta web. Permítelas en los ajustes del navegador y vuelve aquí.</span></p>
              }
              @if (push.state() === 'activo') {
                <button type="button" class="btn btn-sm" (click)="test()" [disabled]="busy()"><app-icon name="bell" [size]="18" /> Enviar un aviso de prueba</button>
              }
            }
          }
        </div>

        <h2>Base para los %</h2>
        <div class="card card-pad stack">
          <p>Tus ingresos de referencia: <b class="num">{{ b.base | eur:'int' }}</b> al mes
            <span class="muted">· {{ b.base_fija ? 'fijados por ti' : 'media de ' + baseMonths() }}</span></p>
          <div class="unit-in">
            <input class="input" inputmode="decimal" [placeholder]="'Media ' + eur(b.base_auto, 'int')" [value]="b.base_fija || ''"
                   aria-label="Ingresos mensuales de referencia" (change)="setBase($any($event.target).value)" />
            <span class="unit">€/mes</span>
          </div>
          @if (b.base_fija) { <button type="button" class="link" (click)="setBase('0')">Usar la media automática ({{ b.base_auto | eur:'int' }})</button> }
        </div>

        <ng-template #limRow let-i>
            <div class="item lim" [id]="'lim-' + i.category_id" [class.focus]="i.category_id === focus()">
              <app-cat-icon [name]="i.name" [color]="i.color" />
              <div class="item-main stack">
                <div class="line">
                  <a class="item-title" [routerLink]="['/categoria', i.category_id]">{{ i.name }}</a>
                  <span class="hud">Media {{ i.media | eur:'int' }}</span>
                </div>
                <div class="ctl">
                  <div class="segmented" role="radiogroup" [attr.aria-label]="'Límite de ' + i.name">
                    <button role="radio" [attr.aria-checked]="!i.modo" [class.active]="!i.modo" (click)="setMode(i, '')">Sin límite</button>
                    <button role="radio" [attr.aria-checked]="i.modo === 'eur'" [class.active]="i.modo === 'eur'" (click)="setMode(i, 'eur')">€</button>
                    <button role="radio" [attr.aria-checked]="i.modo === 'pct'" [class.active]="i.modo === 'pct'" (click)="setMode(i, 'pct')">%</button>
                  </div>
                  @if (i.modo) {
                    <div class="unit-in">
                      <input class="input" inputmode="decimal" [value]="i.valor" [attr.aria-label]="(i.modo === 'eur' ? 'Euros al mes para ' : 'Porcentaje de tus ingresos para ') + i.name"
                             (change)="setValue(i, $any($event.target).value)" />
                      <span class="unit">{{ i.modo === 'eur' ? '€' : '%' }}</span>
                    </div>
                  }
                </div>
                @if (i.limite) {
                  <p class="hud">{{ i.modo === 'pct' ? '= ' + eur(i.limite, 'int') + ' al mes' : pctOf(i.limite) + ' % de tus ingresos' }}</p>
                  <app-budget-meter [item]="i" [dia]="b.dia" [dias]="b.dias" />
                } @else if (i.modo === 'pct' && !b.base) {
                  <p class="hud">Sin ingresos de referencia: fija la base arriba.</p>
                }
              </div>
            </div>
        </ng-template>

        <h2>Límites por categoría</h2>
        <div class="list">
          @for (i of used(b); track i.category_id) {
            <ng-container *ngTemplateOutlet="limRow; context: { $implicit: i }" />
          }
        </div>
        @if (unused(b).length) {
          <details class="more-cats" [open]="focusHidden(b)">
            <summary>Otras {{ unused(b).length }} categorías sin gasto habitual <app-icon name="chevron" [size]="16" /></summary>
            <div class="list">
              @for (i of unused(b); track i.category_id) {
                <ng-container *ngTemplateOutlet="limRow; context: { $implicit: i }" />
              }
            </div>
          </details>
        }
        <p class="hud">La marca vertical de cada barra es lo que tocaría llevar gastado a día {{ b.dia }}.</p>
      } @else if (error()) {
        <div class="alert danger" role="alert">
          <app-icon name="alert" [size]="20" />
          <span class="grow"><b>No se pudo cargar.</b> Si acabas de actualizar la app, reinicia el servidor
            (<code>python gastos/arrancar.py</code>) para que tenga las funciones nuevas.</span>
        </div>
      } @else {
        <div class="skeleton" style="height:120px"></div><div class="skeleton"></div><div class="skeleton"></div>
      }
    </div>
  `,
  styles: [`
    .more-cats { margin-top:2px; }
    .more-cats summary { list-style:none; display:flex; align-items:center; gap:6px; padding:8px 6px; cursor:pointer;
                         font-size:14px; font-weight:600; color:var(--accent-text); }
    .more-cats summary::-webkit-details-marker { display:none; }
    .more-cats summary app-icon { transition:transform var(--dur-fast) var(--ease-out-ui); }
    .more-cats[open] summary app-icon { transform:rotate(90deg); }
    .more-cats .list { animation: rise var(--dur-base) var(--ease-out) both; }
    .cap { text-transform:capitalize; }
    .sum { display:grid; gap:10px; }
    .sum-n { font-size:clamp(40px, 12vw, 56px); }
    .lim { align-items:flex-start; padding-top:14px; padding-bottom:14px; }
    .lim.focus { box-shadow:inset 3px 0 0 var(--accent); }
    .line { display:flex; justify-content:space-between; align-items:baseline; gap:8px; }
    .line a { color:inherit; text-decoration:none; }
    .ctl { display:flex; flex-wrap:wrap; gap:8px; }
    .ctl .segmented { flex:1 1 210px; }
    .unit-in { position:relative; }
    .ctl .unit-in { flex:1 1 120px; }
    .unit-in .input { padding-right:56px; font-variant-numeric:tabular-nums; }
    .unit { position:absolute; right:14px; top:50%; transform:translateY(-50%); color:var(--muted); font-size:14px; pointer-events:none; }
    .switch small { display:block; font-size:13px; }
  `],
})
export class PresupuestosPage {
  private api = inject(ApiService);
  private store = inject(StoreService);
  private route = inject(ActivatedRoute);
  push = inject(PushService);
  b = signal<Budgets | null>(this.store.cached<Budgets>('budgets') ?? null);
  busy = signal(false);
  error = signal(false);
  focus = signal<number | null>(Number(this.route.snapshot.queryParamMap.get('cat')) || null);
  eur = eur;

  /** El total presupuestado, como un límite más (para el mismo medidor). */
  total = computed<BudgetItem | null>(() => {
    const b = this.b();
    if (!b?.total_limite) return null;
    const pct = b.total_gastado / b.total_limite;
    return {
      category_id: 0, name: 'Total', emoji: '', color: '', modo: 'eur', valor: b.total_limite,
      limite: b.total_limite, gastado: b.total_gastado, pct, prevision: (b.total_gastado / b.dia) * b.dias,
      nivel: pct >= 1 ? 'pasado' : pct >= 0.8 ? 'aviso' : 'ok', media: 0,
    };
  });
  baseMonths = computed(() => {
    const m = this.b()?.meses_base ?? [];
    return m.length ? `${monthName(m[0], false)}–${monthName(m.at(-1)!, false)}` : 'los 3 últimos meses';
  });

  constructor() {
    effect(() => {
      this.store.refreshTick();
      untracked(() => this.load());
    });
  }

  load() {
    this.error.set(false);
    this.api.budgets().subscribe({
      next: (b) => {
        this.b.set(this.store.remember('budgets', b));
        const f = this.focus();
        if (f) requestAnimationFrame(() => document.getElementById('lim-' + f)?.scrollIntoView({ block: 'center' }));
      },
      error: () => this.error.set(true),
    });
  }

  private saved(b: Budgets, msg = 'Límite guardado') {
    this.store.invalidate();
    this.b.set(this.store.remember('budgets', b));
    this.store.toast(msg);
  }

  /** Al elegir € o %, se propone algo razonable a partir de lo que sueles gastar. */
  setMode(i: BudgetItem, modo: BudgetMode) {
    if (modo === i.modo) return;
    const base = this.b()?.base || 0;
    let valor = 0;
    if (modo === 'eur') valor = Math.max(10, Math.ceil((i.media || i.gastado || 50) / 10) * 10);
    if (modo === 'pct') valor = base ? Math.max(1, Math.round(((i.media || i.gastado || 50) / base) * 100)) : 5;
    this.api.setBudget(i.category_id, modo, valor).subscribe({
      next: (b) => this.saved(b, modo ? 'Límite propuesto según tu media. Ajústalo si quieres.' : 'Límite quitado'),
      error: (e) => this.store.toast(e?.error?.detail || 'No se pudo guardar'),
    });
  }

  setValue(i: BudgetItem, raw: string) {
    const v = this.parse(raw);
    if (v === null || (i.modo === 'pct' && v > 100)) {
      this.store.toast(i.modo === 'pct' ? 'Un porcentaje va de 0 a 100' : 'Escribe una cantidad, p. ej. 200');
      this.load();
      return;
    }
    this.api.setBudget(i.category_id, v > 0 ? i.modo : '', v).subscribe({
      next: (b) => this.saved(b, v > 0 ? 'Límite guardado' : 'Límite quitado'),
      error: (e) => this.store.toast(e?.error?.detail || 'No se pudo guardar'),
    });
  }

  setBase(raw: string) {
    const v = this.parse(raw || '0');
    if (v === null) { this.store.toast('Escribe una cantidad, p. ej. 2.100'); return; }
    this.api.setBudgetBase(v).subscribe({
      next: (b) => this.saved(b, v ? 'Base fijada' : 'Base automática'),
      error: () => this.store.toast('No se pudo guardar'),
    });
  }

  async togglePush(on: boolean) {
    this.busy.set(true);
    try {
      if (on) { await this.push.enable(); this.store.toast('Avisos activados'); }
      else { await this.push.disable(); this.store.toast('Avisos desactivados'); }
    } catch {
      this.store.toast(Notification.permission === 'denied' ? 'Notificaciones bloqueadas en el navegador' : 'No se pudieron activar los avisos');
    } finally {
      this.busy.set(false);
    }
  }

  async test() {
    this.busy.set(true);
    try {
      const r = await this.push.test();
      this.store.toast(r.enviados ? 'Aviso enviado' : 'No se pudo enviar: vuelve a activar los avisos');
    } catch {
      this.store.toast('No se pudo enviar el aviso');
    } finally {
      this.busy.set(false);
    }
  }

  /** «1.234,5» o «1234.5» → 1234.5 */
  private parse(raw: string): number | null {
    let t = raw.trim().replace(/\s|€|%/g, '');
    // En español el punto separa miles: «1.234» son 1234; la coma, decimales.
    if (t.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    const n = t === '' ? NaN : Number(t);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
  }

  /** Las que gastas (o ya tienen límite) arriba; el resto, plegado para no hacer la lista eterna. */
  used(b: Budgets) { return b.items.filter((i) => i.media > 0 || !!i.modo); }
  unused(b: Budgets) { return b.items.filter((i) => !(i.media > 0 || !!i.modo)); }
  focusHidden(b: Budgets) { return this.unused(b).some((i) => i.category_id === this.focus()); }

  pctOf(v: number) {
    const base = this.b()?.base || 0;
    return base ? Math.round((v / base) * 100) : 0;
  }
  month(mes: string) { return monthName(mes); }
  pad(n: number) { return String(n).padStart(2, '0'); }
}
