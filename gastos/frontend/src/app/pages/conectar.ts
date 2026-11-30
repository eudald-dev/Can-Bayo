import { Component, inject, signal } from '@angular/core';
import { ApiService, EbAspsp } from '../api.service';
import { Account, Consent } from '../models';
import { EurPipe } from '../eur.pipe';

@Component({
  selector: 'app-conectar',
  standalone: true,
  imports: [EurPipe],
  template: `
    <div class="page">
      <h1>Conectar banco</h1>
      <p class="sub">Vía <b>Enable Banking</b> (gratis para uso personal). Autorizas en tu banco con
        tu 2FA y la app lee tus movimientos. El permiso caduca cada ~90 días (es ley PSD2).</p>

      @if (!ebOk()) {
        <div class="warn">
          ⚠️ El backend aún no tiene configurado Enable Banking
          (<code>ENABLE_APPLICATION_ID</code> y <code>ENABLE_PRIVATE_KEY_PATH</code> en el
          <code>.env</code>). Añádelos y reinicia el backend.
        </div>
      }

      <h2>Cuentas conectadas</h2>
      @if (accounts().length === 0) { <p class="empty">Todavía no hay ninguna cuenta.</p> }
      <div class="accs">
        @for (a of accounts(); track a.id) {
          <div class="acc">
            <div>
              <div class="an">{{ a.name }} · {{ a.institution_name }}</div>
              <div class="ai">{{ a.iban }}</div>
            </div>
            <div class="ab">{{ a.balance | eur }}</div>
          </div>
        }
      </div>
      @if (accounts().length > 0) {
        <button class="sync" (click)="sync()" [disabled]="syncing()">
          {{ syncing() ? 'Sincronizando…' : '🔄 Sincronizar movimientos' }}
        </button>
        @if (syncMsg()) { <span class="syncmsg">{{ syncMsg() }}</span> }
      }

      @if (consents().length > 0) {
        <h2>Consentimientos (PSD2)</h2>
        <ul class="consents">
          @for (c of consents(); track c.requisition_id) {
            <li><b>{{ c.banco }}</b> — {{ c.status }}
              @if (c.caduca) { · caduca el {{ c.caduca.slice(0,10) }} }
            </li>
          }
        </ul>
      }

      <h2>Añadir un banco</h2>
      @if (loadError()) { <div class="warn">{{ loadError() }}</div> }
      <input class="search" placeholder="Buscar banco (Sabadell, Revolut, Mock…)"
             (input)="filter.set($any($event.target).value)" />
      <div class="banks">
        @for (i of filtered(); track i.name) {
          <button class="bank" (click)="connect(i)" [disabled]="connecting()">
            @if (i.logo) { <img [src]="i.logo" alt="" /> }
            <span>{{ i.name }}</span>
          </button>
        }
      </div>
      @if (banks().length === 0 && ebOk() && !loadError()) {
        <p class="empty">Cargando bancos…</p>
      }
    </div>
  `,
  styles: [`
    .sub { color:var(--muted); max-width:680px; }
    .warn { background:#fff3cd; color:#7a5c00; padding:12px 16px; border-radius:12px; border:1px solid #ffe08a; margin:12px 0; }
    .warn code { background:#00000010; padding:1px 4px; border-radius:4px; }
    .empty { color:var(--muted); }
    .accs { display:flex; flex-direction:column; gap:8px; margin:10px 0; }
    .acc { display:flex; justify-content:space-between; align-items:center; background:var(--surface);
           border:1px solid var(--border); border-radius:12px; padding:14px 16px; }
    .an { font-weight:600; } .ai { color:var(--muted); font-size:13px; }
    .ab { font-weight:700; font-variant-numeric:tabular-nums; }
    .sync { margin-top:8px; padding:10px 16px; border:none; border-radius:10px; background:var(--accent); color:#fff; cursor:pointer; }
    .syncmsg { margin-left:12px; color:var(--muted); }
    .consents { line-height:1.8; }
    .search { width:100%; max-width:420px; padding:10px 12px; border:1px solid var(--border); border-radius:10px;
              background:var(--surface); color:var(--text); margin:8px 0 16px; }
    .banks { display:grid; grid-template-columns:repeat(auto-fill,minmax(200px,1fr)); gap:10px; }
    .bank { display:flex; align-items:center; gap:10px; padding:12px 14px; border:1px solid var(--border);
            border-radius:12px; background:var(--surface); color:var(--text); cursor:pointer; text-align:left; }
    .bank:hover { border-color:var(--accent); }
    .bank:disabled { opacity:.5; }
    .bank img { width:28px; height:28px; object-fit:contain; border-radius:6px; }
  `],
})
export class ConectarPage {
  private api = inject(ApiService);
  ebOk = signal(false);
  accounts = signal<Account[]>([]);
  consents = signal<Consent[]>([]);
  banks = signal<EbAspsp[]>([]);
  filter = signal('');
  syncing = signal(false);
  syncMsg = signal('');
  connecting = signal(false);
  loadError = signal('');

  filtered = () => {
    const f = this.filter().toLowerCase();
    const list = this.banks();
    if (!f) return list.slice(0, 40);
    return list.filter((i) => i.name.toLowerCase().includes(f)).slice(0, 40);
  };

  constructor() {
    this.api.accounts().subscribe((a) => this.accounts.set(a));
    this.api.consents().subscribe((c) => this.consents.set(c));
    this.api.ebStatus().subscribe((s) => {
      this.ebOk.set(s.configured);
      if (s.configured) {
        this.api.ebAspsps().subscribe({
          next: (list) => this.banks.set(list),
          error: (e) => this.loadError.set('No se pudieron cargar los bancos: ' + (e?.error?.detail || '')),
        });
      }
    });
  }

  connect(i: EbAspsp) {
    this.connecting.set(true);
    this.api.ebConnect(i.name, i.country).subscribe({
      next: (r) => {
        localStorage.setItem('eb_state', r.state);
        window.location.href = r.url; // a la web del banco para autorizar
      },
      error: (e) => { this.loadError.set(e?.error?.detail || 'No se pudo iniciar la conexión.'); this.connecting.set(false); },
    });
  }

  sync() {
    this.syncing.set(true);
    this.syncMsg.set('');
    this.api.ebSync().subscribe({
      next: (r) => {
        this.syncMsg.set(`${r.nuevos} movimiento(s) nuevo(s).`);
        this.syncing.set(false);
        this.api.accounts().subscribe((a) => this.accounts.set(a));
      },
      error: () => { this.syncMsg.set('Error al sincronizar.'); this.syncing.set(false); },
    });
  }
}
