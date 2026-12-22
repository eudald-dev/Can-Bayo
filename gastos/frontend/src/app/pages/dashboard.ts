import { CatIconComponent } from '../cat-icon';
import { merchantName, initial } from '../merchant';
import { Component, afterRenderEffect, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../api.service';
import { Budgets, Consent, Dashboard, DashboardCategory, Dinero, MesInforme, MonthTotal, Transaction } from '../models';
import { CalendarHeatmapComponent } from '../calendar-heatmap';
import { DaySheetComponent } from '../day-sheet';
import { LineChartComponent, LineSeries } from '../line-chart';
import { BudgetMeterComponent } from '../budget-meter';
import { EurPipe, eur } from '../eur.pipe';
import { IconComponent } from '../icon';
import { MoneyComponent } from '../money';
import { MonthChartComponent } from '../month-chart';
import { DonutChartComponent } from '../donut-chart';
import { PERIODS, Period, periodLabel, periodRange, prevLabel } from '../period';
import { splashDone } from '../splash';
import { StoreService, dayLabel, isoDate, longDate, monogram, monthName, timeAgo } from '../store.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CatIconComponent, DonutChartComponent, RouterLink, EurPipe, BudgetMeterComponent, IconComponent, MoneyComponent, MonthChartComponent,
            LineChartComponent, CalendarHeatmapComponent, DaySheetComponent],
  template: `
    <div class="page">
      <header class="page-head">
        <p class="hud">{{ today }}</p>
        <h1 class="wide">Resumen</h1>
      </header>

      <!-- Qué periodo ves: un mes (con flechas) o el año -->
      <div class="toolbar">
        <div class="segmented view" role="tablist" aria-label="Vista">
          <button role="tab" [class.active]="view() === 'mes'" [attr.aria-selected]="view() === 'mes'" (click)="setView('mes')">Mes</button>
          <button role="tab" [class.active]="view() === 'año'" [attr.aria-selected]="view() === 'año'" (click)="setView('año')">Año</button>
        </div>
        <div class="mnav" [attr.aria-label]="'Periodo: ' + navLabel()">
          <button class="icon-btn" (click)="step(-1)" aria-label="Anterior"><app-icon name="back" [size]="20" /></button>
          <label class="mlabel">
            <span class="cap">{{ navLabel() }}</span>
            @if (view() === 'mes') {
              <input type="month" [value]="month()" [max]="currentMonth" (change)="goMonth($any($event.target).value)" aria-label="Elegir mes" />
            }
          </label>
          <button class="icon-btn" (click)="step(1)" [disabled]="atEnd()" aria-label="Siguiente"><app-icon name="chevron" [size]="20" /></button>
        </div>
      </div>

      @for (k of [navLabel() + view()]; track k) {
      <div class="cols" [class.from-left]="dir() < 0" [class.from-right]="dir() > 0">
        <div class="col-left">
          <!-- Tu dinero (RF-027): el total de todas las cuentas, siempre a la vista -->
          @if (dinero(); as dn) {
            <a class="card mc" routerLink="/dinero" [attr.aria-label]="'Tu dinero: ' + money(dn.total) + '. Abrir Mi dinero'">
              <span class="mc-k">Tu dinero <small>{{ dn.actualizado ? ago(dn.actualizado) : '' }}</small></span>
              <app-money class="mc-n" [value]="dn.total" [animate]="true" />
              <span class="mc-acc">
                @for (c of cuentasDinero(); track c.id) { <span>{{ c.nombre }} <b>{{ c.saldo | eur }}</b></span> }
              </span>
            </a>
          }
          @if (data(); as d) {
            <section class="card hero" aria-label="Gasto del periodo. Desliza para cambiar de mes"
                     (touchstart)="swipeStart($event)" (touchend)="swipeEnd($event)">
              <p class="hero-k">Gastado · <span class="cap">{{ periodLabel() }}</span></p>
              <app-money class="hero-n" [value]="d.total_gastos" [animate]="true" />
              @if (pace(); as p) {
                <p class="delta" [class.up]="p.diff > 3" [class.down]="p.diff < -3">
                  @if (p.diff > 3) { <span aria-hidden="true">▲</span> {{ p.diff }} % más que un mes normal a día {{ p.day }} }
                  @else if (p.diff < -3) { <span aria-hidden="true">▼</span> {{ -p.diff }} % menos que un mes normal a día {{ p.day }} }
                  @else { En línea con un mes normal a día {{ p.day }} }
                </p>
              } @else if (prevDiff(); as pd) {
                <p class="delta" [class.up]="pd.pct > 3" [class.down]="pd.pct < -3">
                  @if (pd.pct > 3) { <span aria-hidden="true">▲</span> }
                  @else if (pd.pct < -3) { <span aria-hidden="true">▼</span> }
                  {{ pd.diff | eur:'sign-int' }} ({{ pd.pct > 0 ? '+' : pd.pct < 0 ? '−' : '' }}{{ pd.pct < 0 ? -pd.pct : pd.pct }} %) frente al {{ prevName() }}
                </p>
              }

              @if (curva(); as cv) {
                <app-line-chart class="curve" [series]="cv.series" [labels]="cv.labels" [ticks]="cv.ticks" [marker]="cv.marker"
                                [height]="140" [aria]="cv.aria" />
                @if (cv.fin !== null) { <p class="fore">Si sigues como un mes normal, acabarás el mes en <b>{{ cv.fin | eur:'int' }}</b>.</p> }
              }

              <dl class="stats">
                <div><dt>Ingresos</dt><dd class="num pos">{{ d.total_ingresos | eur:'sign' }}</dd></div>
                <div><dt>Balance</dt><dd class="num" [class.pos]="d.balance > 0" [class.neg]="d.balance < 0">{{ d.balance | eur:'sign' }}</dd></div>
              </dl>
            </section>

            @if (d.pendientes > 0) {
              <a routerLink="/pendientes" class="pend card">
                <span class="pend-n">{{ d.pendientes }}</span>
                <span class="grow"><b>Por clasificar</b><small>Revísalos en un minuto</small></span>
                <span class="btn btn-sm btn-primary">Revisar</span>
              </a>
            }
          } @else {
            <div class="skeleton" style="height:236px"></div>
          }

          <!-- Todas las categorías del periodo: anillo + lista -->
          <section class="cats">
            <h2>Gasto por categoría</h2>
            @if (!data()) {
              <div class="skeleton" style="height:300px"></div>
            } @else if (data()!.por_categoria.length === 0) {
              <div class="card empty">
                <span class="readout">0 €</span>
                <b>Sin gastos en este periodo</b>
                <span>Conecta tu banco o importa un extracto.</span>
                <a class="btn btn-sm" routerLink="/conexion">Ir a Bancos</a>
              </div>
            } @else {
              <div class="card donut-card">
                <app-donut-chart [data]="data()!.por_categoria" [label]="'Gastado'" (openCategory)="openCat($event)" />
              </div>
              <div class="list">
                @for (c of data()!.por_categoria; track c.category_name) {
                  <a class="item cat" [routerLink]="c.category_id ? ['/categoria', c.category_id] : '/pendientes'"
                     [queryParams]="c.category_id ? catParams() : {}">
                    <app-cat-icon [name]="c.category_name" [color]="c.color" />
                    <div class="item-main">
                      <div class="line"><span class="item-title">{{ c.category_name }}</span><span class="amount">{{ c.total | eur }}</span></div>
                      <div class="bar"><span [style.--v]="c.total / maxTotal()" [style.--c]="c.color"></span></div>
                      <div class="item-sub">
                        {{ share(c.total) }} % · {{ c.count }} mov.
                        @if (vsMedia(c); as vm) { · <span [class.neg]="vm > 0" [class.pos]="vm < 0">{{ vm | eur:'sign-int' }} {{ vm > 0 ? 'sobre' : 'bajo' }} tu media</span> }
                        @else if (catDelta(c); as cd) { · <span [class.neg]="cd > 0" [class.pos]="cd < 0">{{ cd | eur:'sign-int' }}</span> vs {{ prevName() }} }
                        {{ mixed(c) }}
                      </div>
                    </div>
                  </a>
                }
              </div>
              @if (mediaNote(); as mn) { <p class="hud foot">{{ mn }}</p> }
            }
          </section>

          <!-- Calendario del mes (RF-028): tocar un día abre sus movimientos -->
          @if (informe(); as inf) {
            <section>
              <h2>Día a día <span class="note">Toca un día</span></h2>
              <div class="card card-pad">
                <app-calendar-heatmap [mes]="inf.mes" [dias]="inf.dias" [hoy]="inf.hoy" [selected]="diaSel()" (pick)="openDay($event)" />
              </div>
            </section>
          }

          @if (data()?.comercios?.length) {
            <section>
              <h2>Dónde más</h2>
              <div class="list">
                @for (m of data()!.comercios; track m.clave) {
                  <a class="item cat" [routerLink]="m.category_id ? ['/categoria', m.category_id] : '/pendientes'"
                     [queryParams]="m.category_id ? catParams() : {}">
                    <app-cat-icon [name]="m.category_name" [color]="m.color" />
                    <div class="item-main">
                      <div class="line"><span class="item-title">{{ m.nombre }}</span><span class="amount">{{ m.total | eur }}</span></div>
                      <div class="bar"><span [style.--v]="m.total / maxMerchant()" [style.--c]="m.color"></span></div>
                      <div class="item-sub">{{ m.count }} mov. · {{ m.category_name }}</div>
                    </div>
                  </a>
                }
              </div>
            </section>
          }
        </div>

        <div class="col-right">
          @if (data()?.por_categoria_ingresos?.length) {
            <section>
              <h2>De dónde entra</h2>
              <div class="list">
                @for (c of data()!.por_categoria_ingresos; track c.category_name) {
                  <a class="item cat" [routerLink]="c.category_id ? ['/categoria', c.category_id] : '/pendientes'"
                     [queryParams]="c.category_id ? catParams() : {}">
                    <app-cat-icon [name]="c.category_name" [color]="c.color" />
                    <div class="item-main">
                      <div class="line"><span class="item-title">{{ c.category_name }}</span><span class="amount pos">{{ c.total | eur:'sign' }}</span></div>
                      <div class="item-sub">{{ c.count }} mov. · {{ share(c.total, true) }} %</div>
                    </div>
                  </a>
                }
              </div>
            </section>
          }

          @if (isCurrentMonth() && budgets(); as b) {
            <section>
              <h2>Límites del mes</h2>
              @if (limited().length) {
                <div class="list">
                  @for (i of limited(); track i.category_id) {
                    <a class="item lim" [routerLink]="['/categoria', i.category_id]">
                      <app-cat-icon [name]="i.name" [color]="i.color" />
                      <div class="item-main">
                        <div class="item-title">{{ i.name }}</div>
                        <app-budget-meter [item]="i" [dia]="b.dia" [dias]="b.dias" />
                      </div>
                    </a>
                  }
                </div>
                <p class="hud foot">La marca indica lo que tocaría llevar a día {{ b.dia }}. <a class="link" routerLink="/presupuestos">Editar</a></p>
              } @else {
                <div class="list">
                  <a class="item" routerLink="/presupuestos">
                    <span class="avatar ic"><app-icon name="target" [size]="20" /></span>
                    <div class="item-main"><div class="item-title">Crear límites mensuales</div><div class="item-sub">Te aviso al 80 % y al pasarte</div></div>
                    <app-icon name="chevron" [size]="18" />
                  </a>
                </div>
              }
            </section>
          }

          @for (c of expiring(); track c.requisition_id) {
            <a routerLink="/conexion" class="alert" [class.danger]="c.days <= 0" [class.warn]="c.days > 0">
              <app-icon name="alert" [size]="20" />
              <span class="grow">
                @if (c.days > 0) { <b>El permiso de {{ c.banco }} caduca en {{ c.days }} día{{ c.days === 1 ? '' : 's' }}.</b> }
                @else { <b>El permiso de {{ c.banco }} ha caducado.</b> }
                Vuelve a conectarlo para seguir recibiendo movimientos.
              </span>
              <app-icon name="chevron" [size]="20" />
            </a>
          }

          @defer (on viewport; prefetch on idle) {
            @if (months().length) {
              <section>
                <h2>Últimos 6 meses <span class="note">Toca un mes para verlo</span></h2>
                <div class="card card-pad chart-card">
                  <app-month-chart [data]="months()" [avg]="avg()" [selected]="view() === 'mes' ? month() : null" (selectMonth)="goMonth($event)" />
                </div>
              </section>
            }
          } @placeholder {
            <div class="skeleton" style="height:236px"></div>
          }
          <div class="list">
            <a class="item" routerLink="/evolucion">
              <span class="avatar ic"><app-icon name="calendar" [size]="20" /></span>
              <div class="item-main"><div class="item-title">Evolución mes a mes</div><div class="item-sub">Cada categoría, en gráfico y en cifras</div></div>
              <app-icon name="chevron" [size]="18" />
            </a>
          </div>

          @if (recent().length) {
            <section>
              <h2>Últimos movimientos <a class="link" routerLink="/movimientos">Ver todos</a></h2>
              <div class="list">
                @for (t of recent(); track t.id) {
                  <a class="item" routerLink="/movimientos">
                    @if (t.category) { <app-cat-icon [name]="t.category.name" [color]="t.category.color" /> }
                    @else { <span class="avatar pending">{{ ini(t) }}</span> }
                    <div class="item-main">
                      <div class="item-title">{{ name(t) }}</div>
                      <div class="item-sub">{{ day(t.booking_date) }} · {{ t.category?.name || 'Sin clasificar' }}</div>
                    </div>
                    <span class="amount" [class.pos]="t.amount > 0">{{ t.amount | eur:'sign' }}</span>
                  </a>
                }
              </div>
            </section>
          }
        </div>
      </div>
      }
      <app-day-sheet #daySheet (closed)="diaSel.set(null)" />
    </div>
  `,
  styles: [`
    .cols, .col-left, .col-right { display:flex; flex-direction:column; gap:14px; }
    .toolbar { display:flex; align-items:center; justify-content:space-between; gap:10px; }
    .view { width:132px; flex-shrink:0; }
    .mnav { display:flex; align-items:center; gap:2px; background:var(--surface); border-radius:14px; box-shadow:var(--shadow-card); padding:2px; min-width:0; }
    .mnav .icon-btn { width:38px; height:38px; color:var(--text); }
    .mnav .icon-btn:disabled { opacity:.3; }
    .mlabel { position:relative; min-width:112px; text-align:center; font-weight:650; font-size:15px; white-space:nowrap; }
    .mlabel input { position:absolute; inset:0; opacity:0; width:100%; cursor:pointer; }
    .donut-card { padding:20px 16px; }
    .mc { display:grid; gap:4px; padding:16px 18px; color:inherit; text-decoration:none; }
    .mc-k { font-size:14px; font-weight:550; color:var(--muted); } .mc-k small { float:right; font-size:12px; font-weight:500; }
    .mc-n { font-size:34px; }
    .mc-acc { display:flex; flex-wrap:wrap; gap:2px 14px; font-size:13px; color:var(--muted); } .mc-acc b { color:var(--text); font-weight:600; }
    .cap { text-transform:capitalize; }
    .hero { padding:20px 20px 18px; display:grid; gap:10px; }
    .hero-k { font-size:14px; font-weight:550; color:var(--muted); }
    .hero-n { font-size:var(--fs-hero-n); margin:0 0 2px; }
    .delta { font-size:14px; font-weight:550; color:var(--muted); }
    .delta.up { color:var(--neg); }
    .delta.down { color:var(--pos); }
    .delta span { font-size:10px; vertical-align:1px; margin-right:2px; }
    .curve { margin-top:4px; }
    .fore { font-size:13px; color:var(--muted); } .fore b { color:var(--text); font-weight:650; }
    .stats { display:grid; grid-template-columns:1fr 1fr; gap:12px; margin:8px 0 0; padding-top:14px; border-top:1px solid var(--line); }
    .stats div { min-width:0; }
    .stats dt { font-size:13px; color:var(--muted); font-weight:500; }
    .stats dd { margin:2px 0 0; font-size:clamp(18px, 5.2vw, 22px); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .pend { display:flex; align-items:center; gap:14px; padding:14px 14px 14px 16px; }
    .pend-n { width:40px; height:40px; border-radius:50%; display:grid; place-items:center; flex-shrink:0;
              background:var(--warn-soft); color:var(--warn); font-weight:700; font-variant-numeric:tabular-nums; }
    .pend b { display:block; font-weight:600; font-size:15px; }
    .pend small { display:block; font-size:13px; color:var(--muted); }
    .avatar.ic { background:var(--accent-soft); color:var(--accent-text); }
    .foot { padding:0 4px; }
    .chart-card { padding:16px 14px 12px; }
    .line { display:flex; justify-content:space-between; gap:8px; margin-bottom:8px; }
    .line .item-title { font-weight:550; }
    .cat .item-sub { margin-top:6px; white-space:normal; font-size:12.5px; }
    h2 .link { font-size:14px; }
    section { display:flex; flex-direction:column; gap:12px; }
    @media (min-width:1100px) {
      .cols { display:grid; grid-template-columns:minmax(0, 1.05fr) minmax(0, 1fr); gap:28px; align-items:start; }
      .col-right { position:sticky; top:24px; }
    }
  `],
})
export class DashboardPage {
  private api = inject(ApiService);
  private router = inject(Router);
  private store = inject(StoreService);
  /** Lo que ves: un mes concreto («YYYY-MM») o un año entero. */
  view = signal<'mes' | 'año'>('mes');
  readonly currentMonth = isoDate(new Date()).slice(0, 7);
  month = signal(this.currentMonth);
  year = signal(new Date().getFullYear());
  /** Periodo equivalente para el resto de la app (detalle de categoría, comparaciones). */
  period = computed<Period>(() => this.view() === 'año' ? 'año' : this.month() === this.currentMonth ? 'mes' : 'sel');
  selectedMonth = computed(() => (this.view() === 'mes' && this.month() !== this.currentMonth ? this.month() : null));
  isCurrentMonth = computed(() => this.view() === 'mes' && this.month() === this.currentMonth);
  data = signal<Dashboard | null>(null);
  recent = signal<Transaction[]>(this.store.cached('recent') ?? []);
  dinero = signal<Dinero | null>(this.store.cached<Dinero>('dinero') ?? null);
  /** Cuentas que suman, sin los bolsillos vacíos en otra moneda. */
  cuentasDinero = computed(() => (this.dinero()?.cuentas ?? [])
    .filter((c) => c.incluida && c.saldo !== null && (c.moneda === 'EUR' || c.saldo !== 0)));
  ago = timeAgo;
  money = (v: number) => eur(v);
  months = signal<MonthTotal[]>(this.store.cached('mensual') ?? []);
  consents = signal<Consent[]>(this.store.cached('consents-all') ?? []);
  today = longDate();
  day = dayLabel;
  mono = monogram;
  name = merchantName;
  ini = (t: Transaction) => initial(merchantName(t));
  private shownKey = '';

  /** Permisos de banco (PSD2) que caducan en 10 días o menos, o ya caducados. */
  expiring = computed(() =>
    this.consents()
      .filter((c) => c.caduca && c.status !== 'manual')
      .map((c) => ({ ...c, days: Math.ceil((new Date(c.caduca!).getTime() - Date.now()) / 86400000) }))
      .filter((c) => c.days <= 10),
  );

  periods = PERIODS;
  periodLabel = computed(() => this.view() === 'año' ? String(this.year()) : periodLabel(this.period(), this.selectedMonth()));
  budgets = signal<Budgets | null>(this.store.cached<Budgets>('budgets') ?? null);
  /** Los límites puestos, los más apurados primero (máx. 5; el resto en Presupuestos). */
  limited = computed(() => (this.budgets()?.items ?? []).filter((i) => i.limite).slice(0, 5));
  maxMerchant = computed(() => Math.max(1, ...(this.data()?.comercios?.map((m) => m.total) ?? [])));
  /** Al entrar en una categoría se lleva el periodo que estás viendo. */
  catParams = computed(() => this.view() === 'año'
    ? (this.year() === new Date().getFullYear() ? { p: 'año' } : { p: 'todo' })
    : { p: this.period(), mes: this.selectedMonth() ?? undefined });

  maxTotal = computed(() => Math.max(1, ...(this.data()?.por_categoria.map((c) => c.total) ?? [])));
  maxIn = computed(() => Math.max(1, ...(this.data()?.por_categoria_ingresos?.map((c) => c.total) ?? [])));

  /** Media de los meses completos (sin el actual) con algún gasto. */
  avg = computed(() => {
    const full = this.months().slice(0, -1).filter((m) => m.gastos > 0);
    return full.length ? full.reduce((s, m) => s + m.gastos, 0) / full.length : 0;
  });

  /** Informe del mes que ves (API-017): curva, calendario y categorías frente a su media. */
  informe = signal<MesInforme | null>(this.store.cached<MesInforme>(`mes:${this.currentMonth}`) ?? null);
  diaSel = signal<number | null>(null);
  private daySheet = viewChild<DaySheetComponent>('daySheet');

  /** Ritmo del mes en curso frente a un mes normal a día de hoy (las dos curvas del informe). */
  pace = computed(() => {
    const inf = this.informe();
    if (!this.isCurrentMonth() || !inf?.hoy || inf.mes !== this.month()) return null;
    const h = inf.acumulado.length - 1;
    const normal = inf.acumulado_normal[h];
    if (h < 0 || !normal) return null;
    return { day: inf.hoy, diff: Math.round(((inf.acumulado[h] - normal) / normal) * 100) };
  });

  /** Curva del mes (UI-003): este mes, su previsión discontinua, un mes normal y el anterior. */
  curva = computed(() => {
    const inf = this.informe();
    if (!inf || this.view() !== 'mes' || inf.mes !== this.month() || !inf.acumulado.length) return null;
    const n = inf.dias_mes;
    const pad = (v: number[]) => Array.from({ length: n }, (_, i) => v[i] ?? null);
    const series: LineSeries[] = [{ name: inf.hoy ? 'Este mes' : 'Gastado', values: pad(inf.acumulado), color: 'var(--accent)', width: 2.5 }];
    let fin: number | null = null;
    if (inf.hoy) {
      const h = inf.acumulado.length - 1, base = inf.acumulado[h], normal = inf.acumulado_normal;
      // Lo que queda, como lo que suele gastarse desde hoy hasta fin de mes (o al ritmo de este mes).
      const proj = Array.from({ length: n }, (_, i) => i < h ? null
        : Math.round((normal.length ? base + Math.max(0, normal[i] - normal[h]) : (base / (h + 1)) * (i + 1)) * 100) / 100);
      if (h < n - 1) { series.push({ name: 'Previsión', values: proj, color: 'var(--accent)', dashed: true }); fin = proj[n - 1]; }
    }
    if (inf.acumulado_normal.length) series.push({ name: 'Mes normal', values: pad(inf.acumulado_normal), color: 'var(--faint)', width: 2 });
    if (inf.acumulado_anterior.some((v) => v > 0)) {
      series.push({ name: inf.hoy ? 'Mes pasado' : 'Mes anterior', values: pad(inf.acumulado_anterior), color: 'var(--muted)', width: 1.25 });
    }
    const mon = monthName(inf.mes, false);
    const total = inf.acumulado[inf.acumulado.length - 1];
    const normalFin = inf.acumulado_normal[n - 1];
    return {
      series, fin,
      labels: Array.from({ length: n }, (_, i) => `${i + 1} ${mon}`),
      ticks: [0, 9, 19, n - 1].map((i) => ({ i, label: String(i + 1) })),
      marker: inf.hoy ? inf.hoy - 1 : null,
      aria: `Gasto acumulado de ${monthName(inf.mes)}: ${eur(total, 'int')}` + (normalFin ? `; un mes normal acaba en ${eur(normalFin, 'int')}` : ''),
    };
  });

  /** «+34 € sobre tu media» de cada categoría, solo en la vista de un mes con historial. */
  private medias = computed(() => {
    const inf = this.informe();
    if (!inf || this.view() !== 'mes' || inf.mes !== this.month() || !inf.meses_normal) return null;
    return new Map(inf.categorias.map((c) => [c.category_id, c.diferencia]));
  });
  vsMedia(c: DashboardCategory): number | null {
    const d = c.category_id == null ? undefined : this.medias()?.get(c.category_id);
    return d !== undefined && Math.abs(d) >= 1 ? d : null;
  }
  mediaNote = computed(() => {
    const inf = this.informe();
    if (!this.medias() || !inf) return null;
    const n = inf.meses_normal;
    return `Tu media: ${n === 1 ? 'el mes anterior' : `los ${n} meses anteriores`}${inf.hoy ? ` hasta el día ${inf.hoy}` : ''}.`;
  });

  openDay(dia: number) {
    const inf = this.informe();
    const d = inf?.dias[dia - 1];
    if (!inf || !d) return;
    this.diaSel.set(dia);
    this.daySheet()?.open(`${inf.mes}-${this.pad(dia)}`, d);
  }

  constructor() {
    // Lo último conocido (también de la sesión anterior) se pinta al instante.
    const [desde, hasta] = this.range();
    this.data.set(this.store.cached<Dashboard>(`dash:${desde}:${hasta}`) ?? null);
    // Carga inicial y cada vez que se pide refrescar (deslizar hacia abajo / botón).
    effect(() => {
      this.store.refreshTick();
      untracked(() => this.load());
    });
    // En cuanto hay datos pintados (de caché o del servidor), fuera la pantalla de arranque (UI-018).
    afterRenderEffect(() => { if (this.data()) splashDone(); });
  }

  navLabel = computed(() => this.view() === 'año'
    ? String(this.year())
    : `${monthName(this.month())} ${this.month().slice(0, 4)}`);
  atEnd = computed(() => this.view() === 'año' ? this.year() >= new Date().getFullYear() : this.month() >= this.currentMonth);
  prevName = computed(() => this.view() === 'año' ? 'año anterior' : this.isCurrentMonth() ? 'mes pasado' : 'mes anterior');

  /** Un mes cerrado (o el año): cuánto más o menos que el periodo anterior. */
  prevDiff = computed(() => {
    const d = this.data();
    const prev = d?.total_gastos_anterior;
    if (!d || prev == null || prev <= 0) return null;
    return { diff: d.total_gastos - prev, pct: Math.round(((d.total_gastos - prev) / prev) * 100) };
  });

  /** Hacia dónde se ha movido el periodo (para que el contenido entre deslizando). */
  dir = signal(0);
  private touch: { x: number; y: number } | null = null;

  setView(v: 'mes' | 'año') { this.dir.set(0); this.view.set(v); this.load(); }

  /** Deslizar la tarjeta principal: a la derecha, mes anterior; a la izquierda, el siguiente. */
  swipeStart(e: TouchEvent) {
    // Recorrer la curva con el dedo la lee; no cambia de mes.
    if ((e.target as HTMLElement).closest('app-line-chart')) { this.touch = null; return; }
    const t = e.touches[0]; this.touch = { x: t.clientX, y: t.clientY };
  }
  swipeEnd(e: TouchEvent) {
    const s = this.touch; this.touch = null;
    const t = e.changedTouches[0];
    if (!s || !t) return;
    const dx = t.clientX - s.x, dy = t.clientY - s.y;
    if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
    if (dx < 0 && this.atEnd()) return;
    this.store.haptic();
    this.step(dx < 0 ? 1 : -1);
  }

  step(dir: number) {
    this.dir.set(dir);
    if (this.view() === 'año') this.year.update((y) => y + dir);
    else {
      const [y, m] = this.month().split('-').map(Number);
      const d = new Date(y, m - 1 + dir, 1);
      this.month.set(isoDate(d).slice(0, 7));
    }
    this.load();
  }

  goMonth(mes: string) {
    if (!mes || mes > this.currentMonth) return;
    this.dir.set(mes < this.month() ? -1 : mes > this.month() ? 1 : 0);
    this.view.set('mes');
    this.month.set(mes);
    this.load();
  }

  openCat(id: number) { this.router.navigate(['/categoria', id], { queryParams: this.catParams() }); }

  catDelta(c: DashboardCategory): number | null {
    if (c.anterior == null || c.category_id == null) return null;
    const diff = c.total - c.anterior;
    return Math.abs(diff) >= 1 ? diff : null;
  }

  /** «· Sale 3.000 € · Entra 3.500 €» si la categoría mueve dinero en los dos sentidos. */
  mixed(c: DashboardCategory): string {
    const e = c.entradas ?? 0, o = c.salidas ?? 0;
    return e && o && Math.min(e, o) >= 0.1 * Math.max(e, o) ? ` · Sale ${eur(o, 'int')} · Entra ${eur(e, 'int')}` : '';
  }

  private range(): [string?, string?] {
    if (this.view() === 'año') {
      const y = this.year();
      return y === new Date().getFullYear() ? [`${y}-01-01`, isoDate(new Date())] : [`${y}-01-01`, `${y}-12-31`];
    }
    return periodRange(this.period(), this.selectedMonth());
  }

  /** « · Sale 3.000 € · Entra 3.500 €» si la categoría mueve dinero en los dos sentidos
   *  (p. ej. juego), y « · +34 € frente al mes pasado» si hay con qué comparar. */
  detail(c: DashboardCategory, ingreso: boolean): string {
    let out = '';
    const e = c.entradas ?? 0, o = c.salidas ?? 0;
    if (e && o && Math.min(e, o) >= 0.1 * Math.max(e, o)) out += ` · Sale ${eur(o, 'int')} · Entra ${eur(e, 'int')}`;
    if (!ingreso && c.anterior != null && c.category_id != null) {
      const diff = c.total - c.anterior;
      if (Math.abs(diff) >= 1) out += ` · ${eur(diff, 'sign-int')} vs ${prevLabel(this.period())}`;
    }
    return out;
  }

  load() {
    const [desde, hasta] = this.range();
    const key = `dash:${desde}:${hasta}`;
    const cached = this.store.cached<Dashboard>(key);
    if (cached) this.data.set(cached);
    else if (key !== this.shownKey && this.shownKey) this.data.set(null);
    this.shownKey = key;
    this.api.dashboard(desde, hasta).subscribe((d) => {
      if (key === this.shownKey) this.data.set(this.store.remember(key, d));
    });
    if (this.view() === 'mes') {
      const mes = this.month(), mk = `mes:${mes}`;
      const ci = this.store.cached<MesInforme>(mk);
      if (ci || this.informe()?.mes !== mes) this.informe.set(ci ?? null);
      this.api.mes(mes).subscribe({
        next: (r) => { if (this.view() === 'mes' && this.month() === mes) this.informe.set(this.store.remember(mk, r)); },
        error: () => {},
      });
    } else {
      this.informe.set(null);
    }
    this.api.transactions({ limit: '5' }).subscribe((t) => this.recent.set(this.store.remember('recent', t)));
    this.api.dinero().subscribe({ next: (dn) => this.dinero.set(this.store.remember('dinero', dn)), error: () => {} });
    this.api.mensual(6).subscribe((m) => this.months.set(this.store.remember('mensual', m)));
    this.api.budgets().subscribe({ next: (b) => this.budgets.set(this.store.remember('budgets', b)), error: () => {} });
    this.api.consents().subscribe({ next: (c) => this.consents.set(this.store.remember('consents-all', c)), error: () => {} });
  }

  share(total: number, ingreso = false) {
    const d = this.data();
    const g = (ingreso ? d?.total_ingresos : d?.total_gastos) || 0;
    return g ? Math.round((total / g) * 100) : 0;
  }
  pad(n: number) { return String(n).padStart(2, '0'); }
}
