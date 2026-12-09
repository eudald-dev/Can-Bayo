import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../api.service';
import { Budgets, Consent, Dashboard, DashboardCategory, MonthTotal, Transaction } from '../models';
import { BudgetMeterComponent } from '../budget-meter';
import { EurPipe, eur } from '../eur.pipe';
import { IconComponent } from '../icon';
import { MoneyComponent } from '../money';
import { MonthChartComponent } from '../month-chart';
import { PERIODS, Period, periodLabel, periodRange, prevLabel } from '../period';
import { StoreService, dayLabel, isoDate, longDate, monogram } from '../store.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, EurPipe, BudgetMeterComponent, IconComponent, MoneyComponent, MonthChartComponent],
  template: `
    <div class="page">
      <header class="page-head">
        <p class="hud">{{ today }}</p>
        <h1 class="wide">Resumen</h1>
      </header>

      <div class="chips" role="tablist" aria-label="Periodo">
        @if (period() === 'sel') {
          <!-- El mes elegido en el gráfico va primero, para que se vea sin desplazar -->
          <button class="chip active" (click)="setPeriod('mes')" aria-label="Quitar filtro de mes">
            <span class="cap">{{ periodLabel() }}</span> <app-icon name="x" [size]="14" />
          </button>
        }
        @for (p of periods; track p.id) {
          <button class="chip" role="tab" [class.active]="period() === p.id" [attr.aria-selected]="period() === p.id"
                  (click)="setPeriod(p.id)">{{ p.label }}</button>
        }
      </div>

      <div class="cols">
        <div class="col-left">
          @if (data(); as d) {
            <!-- Escena: la cifra del periodo es la protagonista (siempre en grafito) -->
            <section class="card scene hero" aria-label="Gasto del periodo">
              <p class="hud">Gasto · <span class="cap">{{ periodLabel() }}</span></p>
              <app-money class="hero-n" [value]="d.total_gastos" />

              @if (pace(); as p) {
                <div class="ruler" aria-hidden="true">
                  <span class="proj" [style.--v]="p.projPos"></span>
                  <span class="fill" [style.--v]="p.fill"></span>
                  @if (p.avg) { <span class="tick" [style.left.%]="p.avgPos * 100"></span> }
                </div>
                <p class="hud ruler-legend">
                  <span>Día {{ pad(p.day) }} / {{ p.days }}</span>
                  <span>Previsión <b>{{ p.proj | eur:'int' }}</b></span>
                  @if (p.avg) { <span>Media {{ p.avg | eur:'int' }}</span> }
                </p>
                <p class="verdict">{{ p.verdict }}</p>
              }

              <dl class="stats">
                <div><dt class="hud">Ingresos</dt><dd class="num">{{ d.total_ingresos | eur:'sign' }}</dd></div>
                <div><dt class="hud">Balance</dt><dd class="num">{{ d.balance | eur:'sign' }}</dd></div>
              </dl>

              @if (d.por_categoria.length) {
                <div class="mix" aria-hidden="true">
                  @for (c of d.por_categoria; track c.category_name) {
                    <span [style.flex-grow]="c.total" [style.background]="c.color"></span>
                  }
                </div>
              }
            </section>

            @if (d.pendientes > 0) {
              <a routerLink="/pendientes" class="alert warn pend">
                <span class="pend-n num">{{ d.pendientes }}</span>
                <span class="grow"><b>Sin clasificar.</b> Un toque cada uno y la app aprende el comercio.</span>
                <app-icon name="chevron" [size]="20" />
              </a>
            }

            <!-- Límites del mes: medidores con la marca de lo que tocaría llevar hoy -->
            @if (period() === 'mes' && budgets(); as b) {
              <section>
                <h2>Límites del mes</h2>
                @if (limited().length) {
                  <div class="list">
                    @for (i of limited(); track i.category_id) {
                      <a class="item lim" [routerLink]="['/categoria', i.category_id]">
                        <span class="avatar" [style.--c]="i.color">{{ i.emoji }}</span>
                        <div class="item-main">
                          <div class="item-title">{{ i.name }}</div>
                          <app-budget-meter [item]="i" [dia]="b.dia" [dias]="b.dias" />
                        </div>
                      </a>
                    }
                  </div>
                  <p class="hud">La marca es lo que tocaría llevar a día {{ pad(b.dia) }} · <a class="link" routerLink="/presupuestos">Editar límites</a></p>
                } @else {
                  <a class="alert" routerLink="/presupuestos">
                    <app-icon name="target" [size]="20" />
                    <span class="grow"><b>Ponte límites al mes.</b> En euros o en % de tus ingresos; te aviso al llegar al 80 % y al pasarte.</span>
                    <app-icon name="chevron" [size]="20" />
                  </a>
                }
              </section>
            }
          } @else {
            <div class="skeleton" style="height:268px"></div>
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

          <!-- El gráfico se carga y se pinta cuando llega a la pantalla -->
          @defer (on viewport; prefetch on idle) {
            @if (months().length) {
              <section>
                <h2>Últimos 6 meses</h2>
                <div class="card card-pad chart-card">
                  <app-month-chart [data]="months()" [avg]="avg()" [selected]="selectedMonth()" (selectMonth)="selectMonth($event)" />
                </div>
              </section>
            }
          } @placeholder {
            <div class="skeleton" style="height:236px"></div>
          }
          <a class="alert" routerLink="/evolucion">
            <app-icon name="calendar" [size]="20" />
            <span class="grow"><b>Mes a mes.</b> Lo que entra y sale de cada categoría cada mes, en gráfico y en cifras.</span>
            <app-icon name="chevron" [size]="20" />
          </a>

          @if (recent().length) {
            <section>
              <h2>Últimos movimientos</h2>
              <div class="list">
                @for (t of recent(); track t.id) {
                  <a class="item" routerLink="/movimientos">
                    @if (t.category) { <span class="avatar" [style.--c]="t.category.color">{{ t.category.emoji }}</span> }
                    @else { <span class="avatar mono pending">{{ mono(t.counterparty || t.description) }}</span> }
                    <div class="item-main">
                      <div class="item-title">{{ t.counterparty || t.description || 'Movimiento' }}</div>
                      <div class="item-sub">{{ day(t.booking_date) }} · {{ t.category?.name || 'Pendiente' }}</div>
                    </div>
                    <span class="amount" [class.pos]="t.amount > 0">{{ t.amount | eur:'sign' }}</span>
                  </a>
                }
              </div>
            </section>
          }
        </div>

        <section class="cats">
          <h2>En qué se va</h2>
          @if (!data()) {
            <div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>
          } @else if (data()!.por_categoria.length === 0) {
            <div class="card empty">
              <span class="readout">0,00 €</span>
              <b>Sin gastos en este periodo</b>
              <span>Conecta tu banco o importa un extracto.</span>
              <a class="btn btn-sm" routerLink="/conexion">Ir a Bancos</a>
            </div>
          } @else {
            <div class="list">
              @for (c of data()!.por_categoria; track c.category_name) {
                <a class="item cat" [routerLink]="c.category_id ? ['/categoria', c.category_id] : '/pendientes'"
                   [queryParams]="c.category_id ? catParams() : {}">
                  <span class="avatar" [style.--c]="c.color">{{ c.emoji }}</span>
                  <div class="item-main">
                    <div class="line"><span class="item-title">{{ c.category_name }}</span><span class="amount">{{ c.total | eur }}</span></div>
                    <div class="bar"><span [style.--v]="c.total / maxTotal()" [style.--c]="c.color"></span></div>
                    <div class="item-sub hud">{{ c.count }} mov · {{ share(c.total) }} %{{ detail(c, false) }}</div>
                  </div>
                </a>
              }
            </div>
          }

          @if (data()?.comercios?.length) {
            <h2>Dónde más</h2>
            <div class="list">
              @for (m of data()!.comercios; track m.clave) {
                <a class="item cat" [routerLink]="m.category_id ? ['/categoria', m.category_id] : '/pendientes'"
                   [queryParams]="m.category_id ? catParams() : {}">
                  <span class="avatar" [style.--c]="m.color">{{ m.emoji }}</span>
                  <div class="item-main">
                    <div class="line"><span class="item-title">{{ m.nombre }}</span><span class="amount">{{ m.total | eur }}</span></div>
                    <div class="bar"><span [style.--v]="m.total / maxMerchant()"></span></div>
                    <div class="item-sub hud">{{ m.count }} mov · {{ m.category_name }}</div>
                  </div>
                </a>
              }
            </div>
          }

          @if (data()?.por_categoria_ingresos?.length) {
            <h2>De dónde entra</h2>
            <div class="list">
              @for (c of data()!.por_categoria_ingresos; track c.category_name) {
                <a class="item cat" [routerLink]="c.category_id ? ['/categoria', c.category_id] : '/pendientes'"
                   [queryParams]="c.category_id ? catParams() : {}">
                  <span class="avatar" [style.--c]="c.color">{{ c.emoji }}</span>
                  <div class="item-main">
                    <div class="line"><span class="item-title">{{ c.category_name }}</span><span class="amount pos">{{ c.total | eur:'sign' }}</span></div>
                    <div class="bar"><span [style.--v]="c.total / maxIn()" [style.--c]="c.color"></span></div>
                    <div class="item-sub hud">{{ c.count }} mov · {{ share(c.total, true) }} %{{ detail(c, true) }}</div>
                  </div>
                </a>
              }
            </div>
          }
        </section>
      </div>
    </div>
  `,
  styles: [`
    .cols, .col-left { display:flex; flex-direction:column; gap:16px; }
    .cap { text-transform:capitalize; }
    .hero { padding:18px 18px 16px; display:grid; gap:12px; }
    .hero-n { font-size:var(--fs-hero-n); margin:2px 0 4px; }
    .ruler { position:relative; height:10px; background:var(--surface-2); }
    .ruler > span { position:absolute; inset:0; transform-origin:left; transform:scaleX(var(--v,0)); transition:transform var(--dur-reveal) var(--ease-out); }
    .ruler .proj { background:repeating-linear-gradient(90deg, color-mix(in srgb, var(--accent) 40%, transparent) 0 2px, transparent 2px 5px); }
    .ruler .fill { background:var(--accent); }
    .ruler .tick { inset:-4px auto -4px 0; width:1px; transform:none; background:var(--text); }
    .ruler-legend { display:flex; flex-wrap:wrap; gap:4px 14px; }
    .verdict { font-size:15px; }
    .stats { display:grid; grid-template-columns:1fr 1fr; gap:12px; margin:4px 0 0; }
    .stats div { border-top:1px solid var(--line); padding-top:10px; min-width:0; }
    .stats dd { margin:4px 0 0; font-size:clamp(17px, 5vw, 21px); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .mix { display:flex; height:6px; gap:2px; }
    .mix span { min-width:3px; }
    .pend { align-items:center; }
    .pend-n { font-size:28px; line-height:1; color:var(--accent-text); }
    .chart-card { padding:16px 14px 12px; }
    .line { display:flex; justify-content:space-between; gap:8px; margin-bottom:7px; }
    .cat .item-sub { margin-top:6px; font-size:10.5px; white-space:normal; }
    h2 { margin-top:6px; }
    section { display:flex; flex-direction:column; gap:12px; }
    @media (min-width:1100px) {
      .cols { display:grid; grid-template-columns:minmax(0, 1.05fr) minmax(0, 1fr); gap:28px; align-items:start; }
      .cats { position:sticky; top:24px; }
    }
  `],
})
export class DashboardPage {
  private api = inject(ApiService);
  private store = inject(StoreService);
  period = signal<Period>('mes');
  selectedMonth = signal<string | null>(null);
  data = signal<Dashboard | null>(null);
  recent = signal<Transaction[]>(this.store.cached('recent') ?? []);
  months = signal<MonthTotal[]>(this.store.cached('mensual') ?? []);
  consents = signal<Consent[]>(this.store.cached('consents-all') ?? []);
  today = longDate();
  day = dayLabel;
  mono = monogram;
  private shownKey = '';

  /** Permisos de banco (PSD2) que caducan en 10 días o menos, o ya caducados. */
  expiring = computed(() =>
    this.consents()
      .filter((c) => c.caduca && c.status !== 'manual')
      .map((c) => ({ ...c, days: Math.ceil((new Date(c.caduca!).getTime() - Date.now()) / 86400000) }))
      .filter((c) => c.days <= 10),
  );

  periods = PERIODS;
  periodLabel = computed(() => periodLabel(this.period(), this.selectedMonth()));
  budgets = signal<Budgets | null>(this.store.cached<Budgets>('budgets') ?? null);
  /** Los límites puestos, los más apurados primero (máx. 5; el resto en Presupuestos). */
  limited = computed(() => (this.budgets()?.items ?? []).filter((i) => i.limite).slice(0, 5));
  maxMerchant = computed(() => Math.max(1, ...(this.data()?.comercios?.map((m) => m.total) ?? [])));
  /** Al entrar en una categoría se lleva el periodo que estás viendo. */
  catParams = computed(() => ({ p: this.period(), mes: this.selectedMonth() ?? undefined }));

  maxTotal = computed(() => Math.max(1, ...(this.data()?.por_categoria.map((c) => c.total) ?? [])));
  maxIn = computed(() => Math.max(1, ...(this.data()?.por_categoria_ingresos?.map((c) => c.total) ?? [])));

  /** Media de los meses completos (sin el actual) con algún gasto. */
  avg = computed(() => {
    const full = this.months().slice(0, -1).filter((m) => m.gastos > 0);
    return full.length ? full.reduce((s, m) => s + m.gastos, 0) / full.length : 0;
  });

  /** Ritmo del mes en curso: lo gastado, la previsión a fin de mes y la comparación con lo que
   *  sueles llevar gastado a estas alturas (media × día / días del mes). */
  pace = computed(() => {
    const d = this.data();
    if (this.period() !== 'mes' || !d) return null;
    const now = new Date();
    const day = now.getDate();
    const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const avg = this.avg();
    const spent = d.total_gastos;
    const proj = (spent / day) * days;
    const expected = (avg * day) / days;
    const scale = Math.max(proj, avg, 1) * 1.06;
    let verdict = 'Aún no hay meses completos con los que comparar.';
    if (expected > 0) {
      const diff = Math.round(((spent - expected) / expected) * 100);
      verdict = Math.abs(diff) <= 3
        ? 'Vas en línea con lo que sueles gastar a estas alturas.'
        : `Vas un ${Math.abs(diff)} % ${diff < 0 ? 'por debajo' : 'por encima'} de lo que sueles llevar gastado a día ${day}.`;
    }
    return { day, days, avg, proj, verdict, fill: spent / scale, projPos: proj / scale, avgPos: avg / scale };
  });

  constructor() {
    // Lo último conocido (también de la sesión anterior) se pinta al instante.
    const [desde, hasta] = this.range();
    this.data.set(this.store.cached<Dashboard>(`dash:${desde}:${hasta}`) ?? null);
    // Carga inicial y cada vez que se pide refrescar (deslizar hacia abajo / botón).
    effect(() => {
      this.store.refreshTick();
      untracked(() => this.load());
    });
  }

  setPeriod(p: Period) {
    this.period.set(p);
    if (p !== 'sel') this.selectedMonth.set(null);
    this.load();
  }

  selectMonth(mes: string) {
    const current = isoDate(new Date()).slice(0, 7);
    if (mes === current || mes === this.selectedMonth()) return this.setPeriod('mes');
    this.selectedMonth.set(mes);
    this.setPeriod('sel');
  }

  private range(): [string?, string?] {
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
    this.api.transactions({ limit: '5' }).subscribe((t) => this.recent.set(this.store.remember('recent', t)));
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
