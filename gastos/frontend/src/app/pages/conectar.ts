import { Component, inject, signal } from '@angular/core';
import { ApiService } from '../api.service';
import { Account, Consent, Institution } from '../models';
import { EurPipe } from '../eur.pipe';

@Component({
  selector: 'app-conectar',
  standalone: true,
  imports: [EurPipe],
  template: `
    <div class="page">
      <h1>Conectar banco</h1>

      @if (!gocardlessOk()) {
        <div class="warn">
          ⚠️ Aún no has configurado las claves de GoCardless en el backend
          (<code>GOCARDLESS_SECRET_ID</code> / <code>GOCARDLESS_SECRET_KEY</code> en el
          <code>.env</code>). Puedes probar igualmente el <b>Banco de pruebas</b> una vez las pongas.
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
        <p class="sub">Por ley el permiso caduca y hay que volver a autorizar cada ~90 días.</p>
        <ul class="consents">
          @for (c of consents(); track c.requisition_id) {
            <li>
              <b>{{ c.banco }}</b> — estado {{ c.status }}
              @if (c.caduca) { · caduca el {{ c.caduca.slice(0,10) }} }
            </li>
          }
        </ul>
      }

      <h2>Añadir un banco</h2>
      <input class="search" placeholder="Buscar banco (Sabadell, Revolut…)"
             (input)="filter.set($any($event.target).value)" />
      <div class="banks">
        @for (i of filtered(); track i.id) {
          <button class="bank" (click)="connect(i)">
            @if (i.logo) { <img [src]="i.logo" alt="" /> }
            <span>{{ i.name }}</span>
          </button>
        }
      </div>
    </div>
  `,
  styles: [`
    .warn { background:#fff3cd; color:#7a5c00; padding:12px 16px; border-radius:12px; border:1px solid #ffe08a; margin-bottom:16px; }
    .warn code { background:#00000010; padding:1px 4px; border-radius:4px; }
    .sub { color:var(--muted); }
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
    .bank img { width:28px; height:28px; object-fit:contain; border-radius:6px; }
  `],
})
export class ConectarPage {
  private api = inject(ApiService);
  gocardlessOk = signal(false);
  accounts = signal<Account[]>([]);
  consents = signal<Consent[]>([]);
  institutions = signal<Institution[]>([]);
  filter = signal('');
  syncing = signal(false);
  syncMsg = signal('');

  filtered = () => {
    const f = this.filter().toLowerCase();
    const list = this.institutions();
    if (!f) return list.slice(0, 30);
    return list.filter((i) => i.name.toLowerCase().includes(f)).slice(0, 30);
  };

  constructor() {
    this.api.health().subscribe((h) => this.gocardlessOk.set(h.gocardless_configurado));
    this.api.accounts().subscribe((a) => this.accounts.set(a));
    this.api.consents().subscribe((c) => this.consents.set(c));
    this.api.institutions().subscribe({
      next: (i) => this.institutions.set(i),
      error: () => this.institutions.set([]),
    });
  }

  connect(i: Institution) {
    this.api.connect(i.id, i.name).subscribe((r) => {
      localStorage.setItem('requisition_id', r.requisition_id);
      window.location.href = r.link; // redirige a la web del banco para autorizar
    });
  }

  sync() {
    this.syncing.set(true);
    this.syncMsg.set('');
    this.api.sync().subscribe({
      next: (r) => {
        this.syncMsg.set(`${r.nuevos} movimiento(s) nuevo(s).`);
        this.syncing.set(false);
        this.api.accounts().subscribe((a) => this.accounts.set(a));
      },
      error: () => { this.syncMsg.set('Error al sincronizar.'); this.syncing.set(false); },
    });
  }
}
