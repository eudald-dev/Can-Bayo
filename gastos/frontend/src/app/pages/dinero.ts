import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../api.service';
import { CuentaDinero, Dinero } from '../models';
import { EurPipe, eur } from '../eur.pipe';
import { IconComponent } from '../icon';
import { LineChartComponent, LineSeries } from '../line-chart';
import { MoneyComponent } from '../money';
import { StoreService, isoDate, timeAgo } from '../store.service';

type Rango = 90 | 180 | 365;
const DAY = 86_400_000;

/** Mi dinero (UI-016, RF-027): el total de todas las cuentas, de dónde sale, cómo ha ido y a
 *  dónde va a fin de mes. Cada cuenta se toca para cambiar su nombre, si cuenta en el total y,
 *  si no está conectada al banco, su saldo de referencia (RN-011). */
@Component({
  selector: 'app-dinero',
  standalone: true,
  imports: [RouterLink, EurPipe, IconComponent, LineChartComponent, MoneyComponent],
  template: `
    <div class="page">
      <header class="page-head">
        <p class="hud">{{ d()?.actualizado ? 'Saldo del banco · ' + ago(d()!.actualizado) : 'Tu dinero' }}</p>
        <h1 class="wide">Mi dinero</h1>
      </header>

      @if (d(); as d) {
        <section class="card hero" aria-label="Dinero total">
          <p class="k">Tienes en total</p>
          <app-money class="n" [value]="d.total" [animate]="true" />
          <p class="sub">{{ resumenCuentas() }}</p>
        </section>

        @for (w of avisos(); track w.text) {
          <a class="alert warn" [routerLink]="w.link">
            <app-icon name="alert" [size]="20" />
            <span class="grow">{{ w.text }}</span>
            <app-icon name="chevron" [size]="18" />
          </a>
        }

        <section>
          <h2>Cuentas</h2>
          <div class="list">
            @for (c of d.cuentas; track c.id) {
              <button type="button" class="item acc" [class.off]="!c.incluida" (click)="toggle(c)" [attr.aria-expanded]="open() === c.id">
                <span class="avatar sq ini">{{ inicial(c) }}</span>
                <div class="item-main">
                  <div class="item-title">{{ c.nombre }} @if (!c.incluida) { <span class="badge">No cuenta</span> }</div>
                  <div class="item-sub">{{ origen(c) }}</div>
                </div>
                <span class="item-end">
                  @if (c.saldo !== null) { <span class="amount">{{ c.saldo | eur }}</span> } @else { <span class="muted">—</span> }
                  @if (c.moneda !== 'EUR' && c.saldo_moneda !== null) { <small class="muted">{{ c.saldo_moneda }} {{ c.moneda }}</small> }
                </span>
              </button>
              @if (open() === c.id) {
                <form class="edit" (submit)="$event.preventDefault(); save(c)">
                  <label class="field">Nombre
                    <input class="input" [value]="form().alias" (input)="patch('alias', $any($event.target).value)" maxlength="40" [placeholder]="c.banco || 'Cuenta'" />
                  </label>
                  <label class="switch"><span>Contar en «Tu dinero»</span>
                    <input type="checkbox" class="toggle" [checked]="form().incluida" (change)="patch('incluida', $any($event.target).checked)" />
                  </label>
                  @if (!c.conectada) {
                    <div class="two">
                      <label class="field">Saldo de referencia (€)
                        <input class="input" inputmode="decimal" [value]="form().saldo" (input)="patch('saldo', $any($event.target).value)" placeholder="0,00" />
                      </label>
                      <label class="field">A día
                        <input class="input" type="date" [max]="hoy" [value]="form().fecha" (input)="patch('fecha', $any($event.target).value)" />
                      </label>
                    </div>
                    <p class="hint">Escribe lo que marca tu banco ese día; la app le suma lo que entre después.</p>
                  } @else {
                    <p class="hint">Conectada al banco: el saldo se actualiza solo al sincronizar.</p>
                  }
                  <div class="row-wrap">
                    <button class="btn btn-primary btn-sm" type="submit" [disabled]="saving()">Guardar</button>
                    <button class="btn btn-ghost btn-sm" type="button" (click)="open.set(null)">Cancelar</button>
                    @if (!c.conectada && c.saldo_referencia !== null) {
                      <button class="btn btn-ghost btn-sm btn-danger" type="button" (click)="clearRef(c)">Quitar saldo</button>
                    }
                  </div>
                </form>
              }
            }
          </div>
        </section>

        <section>
          <h2>Evolución</h2>
          <div class="card card-pad">
            <div class="segmented rng" role="tablist" aria-label="Periodo">
              @for (r of rangos; track r.v) {
                <button role="tab" [class.active]="rango() === r.v" [attr.aria-selected]="rango() === r.v" (click)="rango.set(r.v)">{{ r.label }}</button>
              }
            </div>
            <app-line-chart [series]="serie()" [labels]="etiquetas()" [ticks]="marcas()" [extremes]="true" [height]="180"
                            [aria]="'Dinero total en ' + rangoLabel() + ': de ' + money(serieIni()) + ' a ' + money(d.total)" />
          </div>
        </section>

        <section>
          <h2>Fin de mes</h2>
          <div class="list">
            <div class="item fm">
              <span class="avatar sq ic"><app-icon name="calendar" [size]="20" /></span>
              <div class="item-main">
                <div class="item-title">Gastando como siempre</div>
                <div class="item-sub">Un mes normal aún gasta {{ d.prevision.gasto_restante | eur:'int' }} hasta el día {{ ultimoDia }}</div>
              </div>
              <span class="amount" [class.neg]="d.prevision.fin_mes < 0">{{ d.prevision.fin_mes | eur:'int' }}</span>
            </div>
            @if (d.prevision.ingresos_esperados > 0) {
              <div class="item fm">
                <span class="avatar sq ic pos"><app-icon name="wallet" [size]="20" /></span>
                <div class="item-main">
                  <div class="item-title">Con la nómina</div>
                  <div class="item-sub">Unos {{ d.prevision.ingresos_esperados | eur:'int' }} hacia el día {{ d.prevision.dia_nomina }}</div>
                </div>
                <span class="amount pos">{{ d.prevision.con_nomina | eur:'int' }}</span>
              </div>
            } @else if (d.prevision.nomina_recibida) {
              <p class="hint pad">La nómina de este mes ya ha llegado.</p>
            }
          </div>
        </section>
      } @else if (error()) {
        <div class="alert danger"><app-icon name="alert" [size]="20" /><span class="grow">No se pudo cargar tu dinero. Desliza hacia abajo para reintentar.</span></div>
      } @else {
        <div class="skeleton" style="height:150px"></div><div class="skeleton" style="height:180px"></div><div class="skeleton"></div>
      }
    </div>
  `,
  styles: [`
    section { display:flex; flex-direction:column; gap:12px; }
    .hero { padding:20px; display:grid; gap:6px; }
    .hero .k { font-size:14px; font-weight:550; color:var(--muted); }
    .hero .n { font-size:var(--fs-hero-n); }
    .hero .sub { font-size:14px; color:var(--muted); }
    .acc { text-align:left; border:0; background:none; font:inherit; color:inherit; }
    .acc.off { opacity:.62; }
    .ini { font-weight:700; background:var(--accent-soft); color:var(--accent-text); }
    .ic { background:var(--surface-2); color:var(--muted); } .ic.pos { color:var(--pos); background:var(--pos-soft); }
    .item-end small { display:block; font-size:12px; }
    .edit { display:grid; gap:12px; padding:4px 16px 16px; border-top:1px solid var(--line); }
    .two { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
    .hint { font-size:13px; color:var(--muted); margin:0; }
    .hint.pad { padding:12px 16px; }
    .rng { margin-bottom:14px; }
    .badge { margin-left:6px; vertical-align:2px; }
    .fm .item-title, .fm .item-sub { white-space:normal; }
  `],
})
export class DineroPage {
  private api = inject(ApiService);
  private store = inject(StoreService);
  d = signal<Dinero | null>(this.store.cached<Dinero>('dinero') ?? null);
  error = signal(false);
  open = signal<string | null>(null);
  saving = signal(false);
  form = signal({ alias: '', incluida: true, saldo: '', fecha: '' });
  rango = signal<Rango>(365);
  rangos: { v: Rango; label: string }[] = [{ v: 90, label: '3 meses' }, { v: 180, label: '6 meses' }, { v: 365, label: '12 meses' }];
  hoy = isoDate(new Date());
  ultimoDia = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  ago = timeAgo;

  constructor() {
    effect(() => {
      this.store.refreshTick();
      untracked(() => this.load());
    });
  }

  load() {
    this.api.dinero().subscribe({
      next: (d) => { this.error.set(false); this.d.set(this.store.remember('dinero', d)); },
      error: () => this.error.set(!this.d()),
    });
  }

  private puntos = computed(() => (this.d()?.historia ?? []).slice(-(this.rango() + 1)));
  serie = computed<LineSeries[]>(() => [{ name: 'Dinero total', color: 'var(--accent)', values: this.puntos().map((p) => p.total) }]);
  serieIni = computed(() => this.puntos()[0]?.total ?? 0);
  etiquetas = computed(() => this.puntos().map((p) => fecha(p.dia)));
  rangoLabel = computed(() => this.rangos.find((r) => r.v === this.rango())?.label ?? '');
  /** Una marca por mes (cada 2 o 3 meses en 12 meses, para que quepan en el móvil). */
  marcas = computed(() => {
    const pts = this.puntos();
    const every = this.rango() === 365 ? 3 : this.rango() === 180 ? 2 : 1;
    const out: { i: number; label: string }[] = [];
    let k = 0;
    pts.forEach((p, i) => {
      if (p.dia.endsWith('-01')) {
        if (k % every === 0) out.push({ i, label: new Date(p.dia + 'T12:00').toLocaleDateString('es-ES', { month: 'short' }).replace('.', '') });
        k++;
      }
    });
    return out;
  });

  resumenCuentas = computed(() => {
    const inc = (this.d()?.cuentas ?? []).filter((c) => c.incluida && c.saldo !== null && (c.moneda === 'EUR' || c.saldo !== 0));
    if (!inc.length) return 'Escribe el saldo de tus cuentas para verlo aquí';
    return 'Entre ' + inc.map((c) => `${c.nombre} ${eur(c.saldo!)}`).join(' · ');
  });

  /** Lo que conviene saber: cuentas sin conexión con movimientos viejos, saldos antiguos, monedas sin cambio. */
  avisos = computed(() => {
    const d = this.d();
    if (!d) return [];
    const out: { text: string; link: string }[] = [];
    const now = Date.now();
    for (const c of d.cuentas) {
      if (!c.incluida) continue;
      if (c.fuente === 'sin_saldo') out.push({ text: `${c.nombre}: escribe su saldo para sumarlo a tu dinero.`, link: '/dinero' });
      else if (!c.conectada && c.ultimo_movimiento && now - new Date(c.ultimo_movimiento + 'T12:00').getTime() > 3 * DAY)
        out.push({ text: `Faltan movimientos de ${c.nombre} desde el ${fecha(c.ultimo_movimiento)}: importa el extracto.`, link: '/importar' });
      else if (c.fuente === 'banco' && c.fecha && now - new Date(c.fecha).getTime() > DAY)
        out.push({ text: `El saldo de ${c.nombre} es de ${timeAgo(c.fecha)}: desliza hacia abajo para sincronizar.`, link: '/dinero' });
    }
    if (d.sin_cambio) out.push({ text: `${d.sin_cambio} movimiento(s) en otra moneda aún sin cambio a euros.`, link: '/movimientos' });
    return out;
  });

  origen(c: CuentaDinero): string {
    if (c.fuente === 'banco') return `Del banco · ${timeAgo(c.fecha)}`;
    if (c.fuente === 'manual') return `Saldo escrito el ${fecha(c.fecha_referencia!)} + movimientos`;
    return 'Sin saldo · toca para escribirlo';
  }
  inicial(c: CuentaDinero) { return (c.nombre || '?').trim().charAt(0).toUpperCase(); }
  money(v: number) { return eur(v, 'int'); }

  toggle(c: CuentaDinero) {
    if (this.open() === c.id) { this.open.set(null); return; }
    this.form.set({
      alias: c.alias, incluida: c.incluida,
      saldo: c.saldo_referencia !== null ? String(c.saldo_referencia).replace('.', ',') : '',
      fecha: c.fecha_referencia ?? this.hoy,
    });
    this.open.set(c.id);
  }
  patch<K extends 'alias' | 'incluida' | 'saldo' | 'fecha'>(k: K, v: unknown) { this.form.update((f) => ({ ...f, [k]: v })); }

  save(c: CuentaDinero) {
    const f = this.form();
    const body: Record<string, unknown> = { alias: f.alias.trim(), incluida: f.incluida };
    if (!c.conectada && f.saldo.trim() !== '') {
      const n = Number(f.saldo.replace(/\./g, '').replace(',', '.'));
      if (!Number.isFinite(n)) { this.store.toast('Escribe el saldo como número, p. ej. 35,25'); return; }
      body['saldo_referencia'] = n;
      body['fecha_referencia'] = f.fecha || this.hoy;
    }
    this.send(c.id, body, 'Guardado');
  }
  clearRef(c: CuentaDinero) { this.send(c.id, { saldo_referencia: null }, 'Saldo quitado'); }

  private send(id: string, body: Record<string, unknown>, ok: string) {
    this.saving.set(true);
    this.api.patchCuenta(id, body).subscribe({
      next: (d) => { this.d.set(this.store.remember('dinero', d)); this.saving.set(false); this.open.set(null); this.store.toast(ok); },
      error: (e) => { this.saving.set(false); this.store.toast(e?.error?.detail || 'No se pudo guardar'); },
    });
  }
}

function fecha(iso: string): string {
  return new Date(iso.length <= 10 ? iso + 'T12:00' : iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
}
