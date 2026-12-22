import { CatIconComponent } from '../cat-icon';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../api.service';
import { Matrix, MatrixRow, MonthFlow } from '../models';
import { EurPipe, eur } from '../eur.pipe';
import { FlowChartComponent } from '../flow-chart';
import { StackedBarsComponent } from '../stacked-bars';
import { IconComponent } from '../icon';
import { StoreService, monthName } from '../store.service';

type View = 'grafico' | 'tabla';

/** Mes a mes: qué entra y qué sale de cada categoría cada mes.
 *  Gráfico = una fila por categoría con sus barras (lo que entra sube, lo que sale cuelga);
 *  Tabla = las cifras exactas (neto de cada mes) con los totales del mes. Sin traspasos. */
@Component({
  selector: 'app-evolucion',
  standalone: true,
  imports: [CatIconComponent, RouterLink, EurPipe, FlowChartComponent, IconComponent, StackedBarsComponent],
  template: `
    <div class="page">
      <header class="page-head">
        <p class="hud">{{ rangeLabel() }} · Sin traspasos</p>
        <h1 class="wide">Mes a mes</h1>
      </header>

      <div class="tools">
        <div class="segmented" role="radiogroup" aria-label="Vista">
          <button role="radio" [attr.aria-checked]="view() === 'grafico'" [class.active]="view() === 'grafico'" (click)="setView('grafico')">Gráfico</button>
          <button role="radio" [attr.aria-checked]="view() === 'tabla'" [class.active]="view() === 'tabla'" (click)="setView('tabla')">Cifras</button>
        </div>
        <div class="segmented" role="radiogroup" aria-label="Meses">
          @for (n of [6, 12]; track n) {
            <button role="radio" [attr.aria-checked]="meses() === n" [class.active]="meses() === n" (click)="setMeses(n)">{{ n }} meses</button>
          }
        </div>
      </div>

      @if (m(); as m) {
        <section>
          <h2>En qué se va cada mes <span class="note">Toca un mes para leerlo</span></h2>
          <div class="card card-pad">
            <app-stacked-bars [data]="m" [selected]="sel()" (select)="toggle($event)" />
          </div>
        </section>

        <h2>Entradas y salidas</h2>
        <section class="card card-pad">
          <app-flow-chart [data]="balance()" inLabel="Ingresos" outLabel="Gastos" netLabel="Balance" [netAlways]="true"
                          [selected]="sel()" (selectMonth)="toggle($event)" />
        </section>

        @if (view() === 'grafico') {
          @for (g of groups(); track g.title) {
            <section>
              <h2>{{ g.title }}</h2>
              <div class="list">
                @for (r of g.rows; track r.category_id) {
                  <a class="item row" [routerLink]="r.category_id ? ['/categoria', r.category_id] : '/pendientes'">
                    <app-cat-icon [name]="r.name" [color]="r.color" />
                    <div class="item-main">
                      <div class="line">
                        <span class="item-title">{{ r.name }}</span>
                        <span class="amount" [class.pos]="r.neto > 0">{{ r.neto | eur:'sign-int' }}</span>
                      </div>
                      <app-flow-chart mini [data]="r.valores" [color]="r.color" />
                      <div class="item-sub hud">
                        Media {{ r.media | eur:'sign-int' }}/mes
                        @if (mixed(r)) { · Sale {{ r.salidas | eur:'int' }} · Entra {{ r.entradas | eur:'int' }} }
                      </div>
                    </div>
                  </a>
                }
              </div>
            </section>
          }
        } @else {
          <div class="wrap" role="region" aria-label="Neto de cada categoría por mes" tabindex="0">
            <table>
              <thead>
                <tr>
                  <th scope="col" class="cat">Categoría</th>
                  @for (k of m.meses; track k) { <th scope="col" [class.on]="k === sel()">{{ short(k) }}</th> }
                  <th scope="col">Total</th>
                </tr>
              </thead>
              <tbody>
                @for (r of m.filas; track r.category_id) {
                  <tr>
                    <th scope="row" class="cat">
                      <a [routerLink]="r.category_id ? ['/categoria', r.category_id] : '/pendientes'">{{ r.name }}</a>
                    </th>
                    @for (v of r.valores; track v.mes) {
                      <td [style.--c]="r.color" [style.--a]="tint(r, v)" [class.on]="v.mes === sel()"
                          [attr.title]="cellTitle(r, v)">{{ v.neto ? money(v.neto) : '·' }}</td>
                    }
                    <td class="tot">{{ money(r.neto) }}</td>
                  </tr>
                }
              </tbody>
              <tfoot>
                <tr><th scope="row" class="cat">Ingresos</th>
                  @for (t of m.totales; track t.mes) { <td>{{ money(t.ingresos) }}</td> }<td class="tot">{{ money(sum('ingresos')) }}</td></tr>
                <tr><th scope="row" class="cat">Gastos</th>
                  @for (t of m.totales; track t.mes) { <td>{{ money(-t.gastos) }}</td> }<td class="tot">{{ money(-sum('gastos')) }}</td></tr>
                <tr class="bal"><th scope="row" class="cat">Balance</th>
                  @for (t of m.totales; track t.mes) { <td>{{ money(t.balance) }}</td> }<td class="tot">{{ money(sum('balance')) }}</td></tr>
              </tfoot>
            </table>
          </div>
          <p class="hud">Neto de cada mes: + entra, − sale. El color, más intenso cuanto más se mueve en esa categoría.</p>
        }
      } @else if (error()) {
        <div class="alert danger" role="alert">
          <app-icon name="alert" [size]="20" />
          <span class="grow"><b>No se pudo cargar.</b> Si acabas de actualizar la app, reinicia el servidor
            (<code>python gastos/arrancar.py</code>) para que tenga las funciones nuevas.</span>
        </div>
      } @else {
        <div class="skeleton" style="height:220px"></div>
        <div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>
      }
    </div>
  `,
  styles: [`
    .tools { display:flex; flex-wrap:wrap; gap:8px; }
    .tools .segmented { flex:1 1 180px; }
    section { display:flex; flex-direction:column; gap:12px; }
    .row { align-items:flex-start; padding-top:12px; padding-bottom:12px; }
    .row .item-main { display:grid; gap:6px; }
    .row .item-sub { white-space:normal; }
    .line { display:flex; justify-content:space-between; gap:8px; }
    .wrap { overflow-x:auto; border:1px solid var(--line); border-radius:var(--r-card); background:var(--surface); }
    table { border-collapse:separate; border-spacing:0; width:100%; font-size:13px; font-variant-numeric:tabular-nums; }
    th, td { padding:9px 10px; text-align:right; white-space:nowrap; border-bottom:1px solid var(--hairline); }
    thead th { font:600 12.5px/1.2 var(--font-text); color:var(--muted); }
    thead th.on, td.on { box-shadow:inset 0 -2px 0 var(--accent); }
    .cat { position:sticky; left:0; z-index:1; text-align:left; background:var(--surface); max-width:46vw;
           overflow:hidden; text-overflow:ellipsis; font-weight:560; }
    .cat a { color:inherit; text-decoration:none; }
    td { background:color-mix(in srgb, var(--c, transparent) calc(var(--a, 0) * 42%), transparent); }
    .tot { font-weight:650; background:none; }
    tfoot th, tfoot td { border-bottom:0; border-top:1px solid var(--line); font-weight:600; }
    tfoot .bal td, tfoot .bal th { font-weight:700; }
  `],
})
export class EvolucionPage {
  private api = inject(ApiService);
  private store = inject(StoreService);
  view = signal<View>(this.store.cached<View>('mm:view') ?? 'grafico');
  meses = signal(this.store.cached<number>('mm:n') ?? 12);
  m = signal<Matrix | null>(null);
  sel = signal<string | null>(null);
  error = signal(false);

  constructor() {
    effect(() => {
      this.store.refreshTick();
      untracked(() => this.load());
    });
  }

  /** Totales del mes como entradas (ingresos) y salidas (gastos): el balance de cada mes. */
  balance = computed<MonthFlow[]>(() =>
    (this.m()?.totales ?? []).map((t) => ({ mes: t.mes, entradas: t.ingresos, salidas: t.gastos, neto: t.balance, count: 0 })));

  groups = computed(() => {
    const rows = this.m()?.filas ?? [];
    return [
      { title: 'Lo que entra', rows: rows.filter((r) => r.kind === 'ingreso') },
      { title: 'Lo que sale', rows: rows.filter((r) => r.kind !== 'ingreso') },
    ].filter((g) => g.rows.length);
  });

  rangeLabel = computed(() => {
    const k = this.m()?.meses ?? [];
    return k.length ? `${monthName(k[0], false)} ${k[0].slice(0, 4)} – ${monthName(k.at(-1)!, false)} ${k.at(-1)!.slice(0, 4)}` : '';
  });

  load() {
    const key = `mm:${this.meses()}`;
    const cached = this.store.cached<Matrix>(key);
    this.m.set(cached ?? null);
    this.error.set(false);
    this.api.matrix(this.meses()).subscribe({
      next: (m) => { if (key === `mm:${this.meses()}`) this.m.set(this.store.remember(key, m)); },
      error: () => this.error.set(true),
    });
  }

  toggle(mes: string) { this.sel.set(mes === this.sel() ? null : mes); }
  setView(v: View) { this.view.set(this.store.remember('mm:view', v)); }
  setMeses(n: number) {
    this.meses.set(this.store.remember('mm:n', n));
    this.sel.set(null);
    this.load();
  }

  /** Una categoría con entradas y salidas de verdad (no unas devoluciones sueltas). */
  mixed(r: MatrixRow) { return Math.min(r.entradas, r.salidas) >= 0.1 * Math.max(r.entradas, r.salidas); }
  /** Intensidad de la celda: lo que se mueve ese mes frente al mes más movido de la fila. */
  tint(r: MatrixRow, v: MonthFlow) {
    const max = Math.max(...r.valores.map((x) => Math.abs(x.neto)), 0.01);
    return v.neto ? (0.12 + 0.88 * Math.abs(v.neto) / max).toFixed(3) : 0;
  }
  cellTitle(r: MatrixRow, v: MonthFlow) {
    return `${r.name} · ${monthName(v.mes)}: entra ${eur(v.entradas)}, sale ${eur(v.salidas)} (${v.count} mov.)`;
  }
  sum(k: 'ingresos' | 'gastos' | 'balance') { return (this.m()?.totales ?? []).reduce((s, t) => s + t[k], 0); }
  /** Sin céntimos, salvo lo que no llega a 1 € (si no, unos céntimos se leerían «−0 €»). */
  money(v: number) { return eur(v, Math.abs(v) < 1 ? 'sign' : 'sign-int'); }
  short(mes: string) { return monthName(mes, false); }
}
