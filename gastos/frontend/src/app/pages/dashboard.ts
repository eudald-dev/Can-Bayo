import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../api.service';
import { Dashboard, Transaction } from '../models';
import { EurPipe } from '../eur.pipe';
import { IconComponent } from '../icon';
import { StoreService, dayLabel, isoDate } from '../store.service';

type Period = 'mes' | 'anterior' | '3m' | 'año' | 'todo';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, EurPipe, IconComponent],
  template: `
    <div class="page">
      <div class="page-head"><h1>Resumen</h1></div>

      <div class="chips" role="tablist">
        @for (p of periods; track p.id) {
          <button class="chip" [class.active]="period() === p.id" (click)="setPeriod(p.id)">{{ p.label }}</button>
        }
      </div>

      @if (data(); as d) {
        <section class="card card-pad hero">
          <div class="hero-label">Has gastado · {{ periodLabel() }}</div>
          <div class="hero-value num">{{ d.total_gastos | eur }}</div>
          <div class="hero-stats">
            <div><span>Ingresos</span><b class="num pos">{{ d.total_ingresos | eur }}</b></div>
            <div><span>Balance</span><b class="num" [class.pos]="d.balance >= 0" [class.neg]="d.balance < 0">{{ d.balance | eur }}</b></div>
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
          <a routerLink="/pendientes" class="alert warn">
            <app-icon name="inbox" [size]="20" />
            <span class="grow"><b>{{ d.pendientes }} sin clasificar.</b> Tócalo para asignarlos en un momento.</span>
            <app-icon name="chevron" [size]="20" />
          </a>
        }

        <h2>¿En qué se va el dinero?</h2>
        @if (d.por_categoria.length === 0) {
          <div class="card empty"><div class="big">🌱</div><b>Sin gastos en este periodo</b>Conecta tu banco o importa un CSV.</div>
        } @else {
          <div class="list">
            @for (c of d.por_categoria; track c.category_name) {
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

        @if (recent().length) {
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
        }
      } @else {
        <div class="skeleton" style="height:180px"></div>
        <div class="skeleton"></div><div class="skeleton"></div>
      }
    </div>
  `,
  styles: [`
    .hero { background:linear-gradient(140deg, #5b54f0, #312a9c); color:#fff; border:none; }
    .hero-label { font-size:14px; opacity:.85; }
    .hero-value { font-size:40px; font-weight:800; letter-spacing:-.03em; margin:2px 0 14px; }
    .hero-stats { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
    .hero-stats div { background:rgba(255,255,255,.14); border-radius:12px; padding:10px 12px; display:flex; flex-direction:column; }
    .hero-stats span { font-size:12px; opacity:.85; }
    .hero-stats b { font-size:17px; }
    .hero .pos, .hero .neg { color:#fff; }
    .mix { display:flex; height:8px; gap:2px; margin-top:14px; border-radius:99px; overflow:hidden; }
    .mix span { min-width:3px; }
    .grow { flex:1; }
    .line { display:flex; justify-content:space-between; gap:8px; margin-bottom:6px; }
  `],
})
export class DashboardPage {
  private api = inject(ApiService);
  private store = inject(StoreService);
  data = signal<Dashboard | null>(null);
  recent = signal<Transaction[]>([]);
  period = signal<Period>('mes');
  day = dayLabel;

  periods: { id: Period; label: string }[] = [
    { id: 'mes', label: 'Este mes' },
    { id: 'anterior', label: 'Mes pasado' },
    { id: '3m', label: '3 meses' },
    { id: 'año', label: 'Este año' },
    { id: 'todo', label: 'Todo' },
  ];

  periodLabel = computed(() => this.periods.find((p) => p.id === this.period())!.label.toLowerCase());

  maxTotal = computed(() => Math.max(1, ...(this.data()?.por_categoria.map((c) => c.total) ?? [])));

  constructor() {
    this.load();
  }

  setPeriod(p: Period) {
    this.period.set(p);
    this.data.set(null);
    this.load();
  }

  private range(): [string?, string?] {
    const now = new Date();
    const y = now.getFullYear(), m = now.getMonth();
    switch (this.period()) {
      case 'mes': return [isoDate(new Date(y, m, 1)), isoDate(now)];
      case 'anterior': return [isoDate(new Date(y, m - 1, 1)), isoDate(new Date(y, m, 0))];
      case '3m': return [isoDate(new Date(y, m - 2, 1)), isoDate(now)];
      case 'año': return [isoDate(new Date(y, 0, 1)), isoDate(now)];
      default: return [];
    }
  }

  load() {
    const [desde, hasta] = this.range();
    this.api.dashboard(desde, hasta).subscribe((d) => this.data.set(d));
    this.api.transactions({ limit: '5' }).subscribe((t) => this.recent.set(t));
    this.store.refreshPending();
  }

  pct(total: number) { return (total / this.maxTotal()) * 100; }
  share(total: number) {
    const g = this.data()?.total_gastos || 0;
    return g ? Math.round((total / g) * 100) : 0;
  }
}
