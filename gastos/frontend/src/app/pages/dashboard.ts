import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../api.service';
import { Dashboard } from '../models';
import { EurPipe } from '../eur.pipe';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, EurPipe],
  template: `
    <div class="page">
      <div class="page-head">
        <h1>Resumen</h1>
        <div class="range">
          <input type="date" [value]="desde()" (change)="setDesde($any($event.target).value)" />
          <span>→</span>
          <input type="date" [value]="hasta()" (change)="setHasta($any($event.target).value)" />
        </div>
      </div>

      @if (data(); as d) {
        <div class="cards">
          <div class="card gastos">
            <span class="label">Gastos</span>
            <span class="value">{{ d.total_gastos | eur }}</span>
          </div>
          <div class="card ingresos">
            <span class="label">Ingresos</span>
            <span class="value">{{ d.total_ingresos | eur }}</span>
          </div>
          <div class="card balance" [class.neg]="d.balance < 0">
            <span class="label">Balance</span>
            <span class="value">{{ d.balance | eur }}</span>
          </div>
        </div>

        @if (d.pendientes > 0) {
          <a routerLink="/pendientes" class="alert">
            ⏳ Tienes <b>{{ d.pendientes }}</b> movimiento(s) sin clasificar — revísalos
          </a>
        }

        <h2>¿En qué se va el dinero?</h2>
        @if (d.por_categoria.length === 0) {
          <p class="empty">Aún no hay movimientos en este periodo.</p>
        }
        <div class="bars">
          @for (c of d.por_categoria; track c.category_name) {
            <div class="bar-row">
              <div class="bar-label">{{ c.emoji }} {{ c.category_name }}</div>
              <div class="bar-track">
                <div class="bar-fill" [style.width.%]="pct(c.total)" [style.background]="c.color"></div>
              </div>
              <div class="bar-value">{{ c.total | eur }}</div>
            </div>
          }
        </div>
      } @else {
        <p class="empty">Cargando…</p>
      }
    </div>
  `,
  styles: [`
    .page-head { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; }
    .range { display:flex; align-items:center; gap:8px; }
    .range input { padding:6px 8px; border:1px solid var(--border); border-radius:8px; background:var(--surface); color:var(--text); }
    .cards { display:grid; grid-template-columns:repeat(3,1fr); gap:16px; margin:16px 0 24px; }
    @media (max-width:640px){ .cards{ grid-template-columns:1fr; } }
    .card { padding:18px; border-radius:16px; background:var(--surface); border:1px solid var(--border); display:flex; flex-direction:column; gap:6px; }
    .card .label { font-size:13px; color:var(--muted); text-transform:uppercase; letter-spacing:.04em; }
    .card .value { font-size:26px; font-weight:700; }
    .card.gastos .value { color:#e53935; }
    .card.ingresos .value { color:#2e7d32; }
    .card.balance .value { color:#1565c0; }
    .card.balance.neg .value { color:#e53935; }
    .alert { display:block; background:#fff3cd; color:#7a5c00; padding:12px 16px; border-radius:12px; margin-bottom:20px; text-decoration:none; border:1px solid #ffe08a; }
    .bars { display:flex; flex-direction:column; gap:10px; }
    .bar-row { display:grid; grid-template-columns:200px 1fr 110px; align-items:center; gap:12px; }
    @media (max-width:640px){ .bar-row{ grid-template-columns:130px 1fr 90px; } }
    .bar-label { font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .bar-track { background:var(--border); border-radius:6px; height:14px; overflow:hidden; }
    .bar-fill { height:100%; border-radius:6px; min-width:2px; transition:width .3s; }
    .bar-value { text-align:right; font-variant-numeric:tabular-nums; font-size:14px; }
    .empty { color:var(--muted); }
  `],
})
export class DashboardPage {
  private api = inject(ApiService);
  data = signal<Dashboard | null>(null);

  private firstOfMonth(): string {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
  }
  private todayStr(): string {
    return new Date().toISOString().slice(0, 10);
  }

  desde = signal(this.firstOfMonth());
  hasta = signal(this.todayStr());

  maxTotal = computed(() => {
    const d = this.data();
    if (!d || d.por_categoria.length === 0) return 1;
    return Math.max(...d.por_categoria.map((c) => c.total), 1);
  });

  constructor() {
    this.load();
  }

  pct(total: number): number {
    return (total / this.maxTotal()) * 100;
  }

  setDesde(v: string) { this.desde.set(v); this.load(); }
  setHasta(v: string) { this.hasta.set(v); this.load(); }

  load() {
    this.api.dashboard(this.desde(), this.hasta()).subscribe((d) => this.data.set(d));
  }
}
