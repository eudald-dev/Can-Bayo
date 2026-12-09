import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../api.service';
import { Consent, Dashboard, MonthTotal, Transaction } from '../models';
import { EurPipe } from '../eur.pipe';
import { IconComponent } from '../icon';
import { MonthChartComponent, monthName } from '../month-chart';
import { StoreService, dayLabel, isoDate } from '../store.service';

type Period = 'mes' | 'anterior' | '3m' | 'año' | 'todo' | 'sel';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, EurPipe, IconComponent, MonthChartComponent],
  template: `
    <div class="page">
      <div class="page-head"><h1>Resumen</h1></div>

      <div class="chips" role="tablist" aria-label="Periodo">
        @if (period() === 'sel') {
          <!-- El mes elegido en el gráfico va primero, para que se vea sin desplazar -->
          <button class="chip active" (click)="setPeriod('mes')" aria-label="Quitar filtro de mes">
            <span style="text-transform:capitalize">{{ periodLabel() }}</span> <app-icon name="x" [size]="14" />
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
            <section class="card card-pad hero" style="order:1">
              <div class="hero-label">Has gastado · {{ periodLabel() }}</div>
              <div class="hero-value num">{{ d.total_gastos | eur }}</div>
              <div class="hero-stats">
                <div><span>Ingresos</span><b class="num">{{ d.total_ingresos | eur }}</b></div>
                <div><span>Balance</span><b class="num">{{ d.balance >= 0 ? '+' : '' }}{{ d.balance | eur }}</b></div>
              </div>
              @if (d.por_categoria.length) {
                <div class="mix" aria-hidden="true">
                  @for (c of d.por_categoria; track c.category_name) {
                    <span [style.flex-grow]="c.total" [style.background]="c.color"></span>
                  }
                </div>
              }
            </section>

            @if (d.pendientes > 0) {
              <a routerLink="/pendientes" class="alert warn" style="order:2">
                <app-icon name="inbox" [size]="20" />
                <span class="grow"><b>{{ d.pendientes }} sin clasificar.</b> Tócalo para asignarlos en un momento.</span>
                <app-icon name="chevron" [size]="20" />
              </a>
            }
          } @else {
            <div class="skeleton" style="height:190px; order:1"></div>
          }

          @for (c of expiring(); track c.requisition_id) {
            <a routerLink="/conexion" class="alert" [class.danger]="c.days <= 0" [class.warn]="c.days > 0" style="order:2">
              <app-icon name="alert" [size]="20" />
              <span class="grow">
                @if (c.days > 0) { <b>El permiso de {{ c.banco }} caduca en {{ c.days }} día{{ c.days === 1 ? '' : 's' }}.</b> }
                @else { <b>El permiso de {{ c.banco }} ha caducado.</b> }
                Vuelve a conectarlo para seguir recibiendo movimientos.
              </span>
              <app-icon name="chevron" [size]="20" />
            </a>
          }

          @if (months().length) {
            <section style="order:4">
              <h2>Últimos 6 meses
                @if (avg()) { <span class="h2-note">· media {{ avg() | eur }}/mes</span> }
              </h2>
              <div class="card card-pad">
                <app-month-chart [data]="months()" [selected]="selectedMonth()" (selectMonth)="selectMonth($event)" />
              </div>
            </section>
          }

          @if (recent().length) {
            <section style="order:5">
              <h2>Últimos movimientos</h2>
              <div class="list">
                @for (t of recent(); track t.id) {
                  <a class="item" routerLink="/movimientos">
                    <span class="avatar" [class.muted]="!t.category" [style.--c]="t.category?.color">{{ t.category?.emoji || '⏳' }}</span>
                    <div class="item-main">
                      <div class="item-title">{{ t.counterparty || t.description }}</div>
                      <div class="item-sub">{{ day(t.booking_date) }} · {{ t.category?.name || 'Pendiente' }}</div>
                    </div>
                    <span class="amount" [class.pos]="t.amount > 0">{{ t.amount | eur }}</span>
                  </a>
                }
              </div>
            </section>
          }
        </div>

        <section class="cats">
          <h2>¿En qué se va el dinero?</h2>
          @if (!data()) {
            <div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>
          } @else if (data()!.por_categoria.length === 0) {
            <div class="card empty"><div class="big">🌱</div><b>Sin gastos en este periodo</b>Conecta tu banco o importa un CSV.</div>
          } @else {
            <div class="list">
              @for (c of data()!.por_categoria; track c.category_name) {
                <a class="item" [routerLink]="c.category_id ? '/movimientos' : '/pendientes'"
                   [queryParams]="c.category_id ? { cat: c.category_id } : {}">
                  <span class="avatar" [style.--c]="c.color">{{ c.emoji }}</span>
                  <div class="item-main">
                    <div class="line"><span class="item-title">{{ c.category_name }}</span><span class="amount">{{ c.total | eur }}</span></div>
                    <div class="bar"><span [style.width.%]="pct(c.total)" [style.--c]="c.color"></span></div>
                    <div class="item-sub">{{ c.count }} mov. · {{ share(c.total) }}% del gasto</div>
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
    /* Móvil: una columna; el orden lo marca 'order'. Escritorio ancho: dos columnas. */
    .cols, .col-left { display:contents; }
    .cats { order:3; display:flex; flex-direction:column; }
    .hero { background:linear-gradient(140deg, #5b54f0, #312a9c); color:#fff; border:none; }
    .hero-label { font-size:14px; opacity:.85; }
    .hero-value { font-size:clamp(32px, 10.5vw, 46px); font-weight:800; letter-spacing:-.03em; margin:2px 0 14px; line-height:1.1; }
    .hero-stats { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
    .hero-stats div { background:rgba(255,255,255,.14); border-radius:12px; padding:10px 12px; display:flex; flex-direction:column; min-width:0; }
    .hero-stats span { font-size:12px; opacity:.85; }
    .hero-stats b { font-size:clamp(15px, 4.4vw, 18px); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .mix { display:flex; height:12px; gap:2px; padding:2px; margin-top:14px; border-radius:99px; overflow:hidden; background:rgba(255,255,255,.92); }
    .mix span { min-width:3px; border-radius:2px; transition:flex-grow .4s var(--ease); }
    .grow { flex:1; }
    .line { display:flex; justify-content:space-between; gap:8px; margin-bottom:6px; }
    .bar > span { transition:width .45s var(--ease); }
    .h2-note { text-transform:none; letter-spacing:0; font-weight:500; }
    h2 { margin-top:10px; }
    @media (min-width:1100px) {
      .cols { display:grid; grid-template-columns:minmax(0, 1.05fr) minmax(0, 1fr); gap:24px; align-items:start; }
      .col-left { display:flex; flex-direction:column; gap:14px; }
      .cats { order:0; }
      .cats h2:first-child { margin-top:0; }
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

  /** Permisos de banco (PSD2) que caducan en 10 días o menos, o ya caducados. */
  expiring = computed(() =>
    this.consents()
      .filter((c) => c.caduca && c.status !== 'manual')
      .map((c) => ({ ...c, days: Math.ceil((new Date(c.caduca!).getTime() - Date.now()) / 86400000) }))
      .filter((c) => c.days <= 10),
  );
  day = dayLabel;
  private shownKey = '';

  periods: { id: Period; label: string }[] = [
    { id: 'mes', label: 'Este mes' },
    { id: 'anterior', label: 'Mes pasado' },
    { id: '3m', label: '3 meses' },
    { id: 'año', label: 'Este año' },
    { id: 'todo', label: 'Todo' },
  ];

  periodLabel = computed(() => {
    if (this.period() === 'sel' && this.selectedMonth()) return monthName(this.selectedMonth()!);
    return this.periods.find((p) => p.id === this.period())?.label.toLowerCase() ?? '';
  });

  maxTotal = computed(() => Math.max(1, ...(this.data()?.por_categoria.map((c) => c.total) ?? [])));

  /** Media de los meses completos (sin el actual) con algún gasto. */
  avg = computed(() => {
    const full = this.months().slice(0, -1).filter((m) => m.gastos > 0);
    return full.length ? full.reduce((s, m) => s + m.gastos, 0) / full.length : 0;
  });

  constructor() {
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
    const now = new Date();
    const y = now.getFullYear(), m = now.getMonth();
    switch (this.period()) {
      case 'mes': return [isoDate(new Date(y, m, 1)), isoDate(now)];
      case 'anterior': return [isoDate(new Date(y, m - 1, 1)), isoDate(new Date(y, m, 0))];
      case '3m': return [isoDate(new Date(y, m - 2, 1)), isoDate(now)];
      case 'año': return [isoDate(new Date(y, 0, 1)), isoDate(now)];
      case 'sel': {
        const [yy, mm] = this.selectedMonth()!.split('-').map(Number);
        return [isoDate(new Date(yy, mm - 1, 1)), isoDate(new Date(yy, mm, 0))];
      }
      default: return [];
    }
  }

  load() {
    const [desde, hasta] = this.range();
    const key = `dash:${desde}:${hasta}`;
    // Lo último conocido se pinta al instante; los datos frescos llegan detrás.
    const cached = this.store.cached<Dashboard>(key);
    if (cached) this.data.set(cached);
    else if (key !== this.shownKey) this.data.set(null);
    this.shownKey = key;
    this.api.dashboard(desde, hasta).subscribe((d) => this.data.set(this.store.remember(key, d)));
    this.api.transactions({ limit: '5' }).subscribe((t) => this.recent.set(this.store.remember('recent', t)));
    this.api.mensual(6).subscribe((m) => this.months.set(this.store.remember('mensual', m)));
    this.api.consents().subscribe({ next: (c) => this.consents.set(this.store.remember('consents-all', c)), error: () => {} });
  }

  pct(total: number) { return (total / this.maxTotal()) * 100; }
  share(total: number) {
    const g = this.data()?.total_gastos || 0;
    return g ? Math.round((total / g) * 100) : 0;
  }
}
