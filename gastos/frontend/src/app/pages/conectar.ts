import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService, EbAspsp } from '../api.service';
import { Account, Consent } from '../models';
import { EurPipe } from '../eur.pipe';
import { IconComponent } from '../icon';
import { StoreService, longDate, timeAgo } from '../store.service';

@Component({
  selector: 'app-conectar',
  standalone: true,
  imports: [EurPipe, IconComponent, RouterLink],
  template: `
    <div class="page">
      <header class="page-head">
        <p class="hud">{{ accounts().length }} cuenta{{ accounts().length === 1 ? '' : 's' }} · Sync <span class="v">{{ ago(store.lastSync()) }}</span></p>
        <h1 class="wide">Bancos</h1>
      </header>

      @if (ebOk() === false) {
        <div class="alert warn">
          <app-icon name="alert" [size]="20" />
          <div>Falta configurar Enable Banking: <code>ENABLE_APPLICATION_ID</code> y <code>ENABLE_PRIVATE_KEY</code>
            (en Vercel) o <code>ENABLE_PRIVATE_KEY_PATH</code> (en el <code>.env</code> local). Después vuelve a desplegar.</div>
        </div>
      }

      <h2>Tus cuentas</h2>
      @if (accounts().length === 0) {
        <div class="card empty"><span class="readout">0</span><b>Aún no hay cuentas</b><span>Conecta tu banco abajo o importa un extracto CSV.</span></div>
      } @else {
        <div class="list">
          @for (a of accounts(); track a.id) {
            <div class="item">
              <span class="avatar muted"><app-icon [name]="isCsv(a) ? 'file' : 'wallet'" [size]="20" [stroke]="1.8" /></span>
              <div class="item-main">
                <div class="item-title">{{ a.name }}</div>
                <div class="item-sub">{{ isCsv(a) ? 'Importada por CSV' : a.institution_name + ' · ' + ago(a.last_synced_at) }}</div>
              </div>
              @if (isCsv(a)) { <span class="badge">CSV</span> } @else { <span class="amount">{{ a.balance | eur }}</span> }
            </div>
          }
        </div>
        <button class="btn btn-primary btn-block" (click)="sync()" [disabled]="syncing() || !ebOk()">
          <app-icon name="refresh" [size]="20" /> {{ syncing() ? 'Sincronizando…' : 'Sincronizar ahora' }}
        </button>
      }

      @if (consents().length) {
        <h2>Permisos del banco</h2>
        <div class="list">
          @for (c of consents(); track c.requisition_id) {
            <div class="item">
              <div class="item-main">
                <div class="item-title">{{ c.banco }}</div>
                <div class="item-sub">@if (c.caduca) { Caduca el {{ long(c.caduca) }} } @else { Sin fecha de caducidad }</div>
              </div>
              @if (daysLeft(c.caduca); as left) {
                <span class="badge" [class.ok]="left.d > 15" [class.warn]="left.d <= 15 && left.d > 0" [class.danger]="left.d <= 0">
                  {{ left.d > 0 ? left.d + ' d' : 'Caducado' }}
                </span>
              }
            </div>
          }
        </div>
        <p class="lead small">Por ley (PSD2) el permiso dura como máximo ~90 días. Cuando caduque, vuelve a conectar el banco.</p>
      }

      <h2>Conectar un banco</h2>
      <div class="segmented">
        <button [class.active]="country() === 'ES'" (click)="loadBanks('ES')">España</button>
        <button [class.active]="country() === ''" (click)="loadBanks('')">Todos los países</button>
      </div>
      @if (note()) { <div class="alert accent"><app-icon name="alert" [size]="20" /><div>{{ note() }}</div></div> }
      <div class="search">
        <app-icon name="search" [size]="18" />
        <input class="input" type="search" placeholder="Buscar banco (Sabadell, Revolut…)"
               (input)="filter.set($any($event.target).value)" />
      </div>
      @if (error()) { <div class="alert danger"><app-icon name="alert" [size]="20" /><div>{{ error() }}</div></div> }
      @if (loadingBanks()) {
        <div class="skeleton"></div><div class="skeleton"></div>
      } @else if (filtered().length) {
        <div class="list">
          @for (b of filtered(); track b.name + b.country) {
            <button class="item" (click)="connect(b)" [disabled]="connecting()">
              @if (b.logo) { <img class="logo" [src]="b.logo" alt="" width="40" height="40" loading="lazy" decoding="async" /> }
              @else { <span class="avatar muted"><app-icon name="bank" [size]="20" /></span> }
              <div class="item-main">
                <div class="item-title">{{ b.name }}</div>
                <div class="item-sub">{{ b.country }}@if (b.sandbox) { · banco de pruebas }</div>
              </div>
              <app-icon name="chevron" [size]="20" />
            </button>
          }
        </div>
      } @else if (ebOk()) {
        <p class="lead">No hay bancos que coincidan.</p>
      }

      <a class="item card" routerLink="/importar">
        <span class="avatar muted"><app-icon name="upload" [size]="20" [stroke]="1.8" /></span>
        <div class="item-main">
          <div class="item-title">Importar extracto CSV</div>
          <div class="item-sub">Gratis y sin conectar el banco</div>
        </div>
        <app-icon name="chevron" [size]="20" />
      </a>
    </div>
  `,
  styles: [`
    .logo { width:40px; height:40px; border-radius:var(--r-row); object-fit:contain; background:#fff; border:1px solid var(--line); flex-shrink:0; }
    .small { font-size:13px; padding:0 4px; }
    .item.card { border:1px solid var(--line); }
  `],
})
export class ConectarPage {
  private api = inject(ApiService);
  store = inject(StoreService);
  ebOk = signal<boolean | null>(null);
  accounts = signal<Account[]>(this.store.cached('accounts') ?? []);
  consents = signal<Consent[]>(this.store.cached('consents') ?? []);
  banks = signal<EbAspsp[]>([]);
  country = signal<'ES' | ''>('ES');
  filter = signal('');
  note = signal('');
  error = signal('');
  syncing = signal(false);
  connecting = signal(false);
  loadingBanks = signal(false);
  ago = timeAgo;
  long = (iso: string) => longDate(iso.slice(0, 10));

  filtered = computed(() => {
    const f = this.filter().trim().toLowerCase();
    const list = f ? this.banks().filter((b) => b.name.toLowerCase().includes(f)) : this.banks();
    return list.slice(0, 60);
  });

  constructor() {
    effect(() => {
      // Al deslizar para actualizar se sincroniza el banco (StoreService) y se recarga.
      this.store.refreshTick();
      untracked(() => this.loadAccounts());
    });
    this.api.ebStatus().subscribe((s) => {
      this.ebOk.set(s.configured);
      if (s.configured) this.loadBanks('ES', true);
    });
  }

  loadAccounts() {
    this.api.accounts().subscribe((a) => this.accounts.set(this.store.remember('accounts', a)));
    this.api.consents().subscribe((c) =>
      this.consents.set(this.store.remember('consents', c.filter((x) => x.status !== 'manual'))));
  }

  /** Con autoFallback, si no hay bancos de España (típico en Sandbox) muestra todos. */
  loadBanks(country: 'ES' | '', autoFallback = false) {
    this.country.set(country);
    this.note.set('');
    this.error.set('');
    this.loadingBanks.set(true);
    this.api.ebAspsps(country).subscribe({
      next: (list) => {
        if (!list.length && autoFallback && country === 'ES') {
          this.note.set('Tu aplicación de Enable Banking está en modo de pruebas (Sandbox): sus bancos de prueba son de Finlandia. Elige «Mock ASPSP» para probar. Para tus bancos reales necesitarás la aplicación en Producción.');
          this.loadBanks('');
          return;
        }
        this.banks.set(list);
        this.loadingBanks.set(false);
      },
      error: (e) => { this.error.set('No se pudieron cargar los bancos: ' + (e?.error?.detail || 'error de red')); this.loadingBanks.set(false); },
    });
  }

  connect(b: EbAspsp) {
    this.connecting.set(true);
    this.error.set('');
    this.api.ebConnect(b.name, b.country).subscribe({
      next: (r) => {
        window.location.href = r.url; // web del banco para autorizar con tu 2FA
      },
      error: (e) => { this.error.set(e?.error?.detail || 'No se pudo iniciar la conexión.'); this.connecting.set(false); },
    });
  }

  sync() {
    this.syncing.set(true);
    this.store.refreshAll().then(() => this.syncing.set(false));
  }

  isCsv(a: Account) { return a.id.startsWith('csv:'); }

  daysLeft(iso: string | null): { d: number } | null {
    if (!iso) return null;
    return { d: Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000) };
  }
}
