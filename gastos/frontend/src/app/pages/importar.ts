import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService, ImportResult } from '../api.service';
import { IconComponent } from '../icon';
import { StoreService } from '../store.service';

@Component({
  selector: 'app-importar',
  standalone: true,
  imports: [RouterLink, IconComponent],
  template: `
    <div class="page">
      <header class="page-head">
        <p class="hud">Extracto · CSV · XLS · <b>Sabadell</b> · Revolut</p>
        <h1 class="wide">Importar</h1>
      </header>
      <p class="lead">Descarga el extracto desde tu banco y súbelo aquí. Se clasifica solo y lo que no se reconozca irá a Pendientes.</p>

      <h2>¿De qué cuenta es?</h2>
      <div class="segmented">
        @for (s of sources; track s) {
          <button [class.active]="source() === s" (click)="source.set(s)">{{ s }}</button>
        }
      </div>
      @if (source() === 'Otra') {
        <input class="input" placeholder="Nombre de la cuenta" aria-label="Nombre de la cuenta" (input)="custom.set($any($event.target).value)" />
      }

      <label class="drop card" [class.has]="file()">
        <input type="file" accept=".csv,.xls,text/csv,text/plain,application/vnd.ms-excel" (change)="pick($any($event.target))" />
        <app-icon [name]="file() ? 'file' : 'upload'" [size]="28" [stroke]="1.6" />
        @if (file(); as f) {
          <b>{{ f.name }}</b><span class="hud">{{ kb(f.size) }} KB · toca para cambiarlo</span>
        } @else {
          <b>Elegir extracto</b><span>CSV o Excel (.xls) · desde el móvil, Drive o Descargas</span>
        }
      </label>

      <button class="btn btn-primary btn-block" (click)="upload()" [disabled]="!file() || loading()">
        {{ loading() ? 'Importando…' : 'Importar movimientos' }}
      </button>

      @if (result(); as r) {
        <div class="alert ok">
          <app-icon name="check" [size]="20" />
          <div>
            <b>{{ r.importados }} importado(s)</b> de {{ r.fuente }}
            @if (r.duplicados) { · {{ r.duplicados }} ya estaban }
            @if (r.pendientes) { <div><a routerLink="/pendientes">{{ r.pendientes }} por clasificar →</a></div> }
          </div>
        </div>
      }
      @if (error()) { <div class="alert danger"><app-icon name="alert" [size]="20" /><div>{{ error() }}</div></div> }

      <h2>Cómo descargar el extracto</h2>
      <div class="list">
        <details class="item how">
          <summary><span class="avatar mono">BS</span><b>Banco Sabadell</b><app-icon name="chevron" [size]="18" /></summary>
          <p>Banca online → Cuentas → Movimientos → <b>Exportar</b> a Excel. El <b>.xls</b> que descarga se sube tal cual.</p>
        </details>
        <details class="item how">
          <summary><span class="avatar mono">R</span><b>Revolut</b><app-icon name="chevron" [size]="18" /></summary>
          <p>App → cuenta → <b>Extracto</b> → formato <b>CSV</b> (o Excel) → elige el periodo → descargar.</p>
        </details>
      </div>
    </div>
  `,
  styles: [`
    .drop { position:relative; display:flex; flex-direction:column; align-items:center; gap:4px; padding:28px 16px; text-align:center;
            border:1px dashed var(--muted); color:var(--muted); cursor:pointer; transition:border-color var(--dur-ui) var(--ease-out-ui); }
    .drop:active { background:var(--press); }
    .drop.has { border-style:solid; border-color:var(--accent); color:var(--accent-text); }
    .drop:focus-within { outline:2px solid var(--accent); outline-offset:2px; }
    .drop b { color:var(--text); margin-top:6px; word-break:break-all; }
    .drop span { font-size:13px; }
    .drop input { position:absolute; width:1px; height:1px; opacity:0; }
    .how { display:block; }
    .how summary { display:flex; align-items:center; gap:12px; list-style:none; cursor:pointer; min-height:44px; }
    .how summary b { flex:1; }
    .how summary app-icon { color:var(--muted); transition:transform var(--dur-fast) var(--ease-out-ui); }
    .how[open] summary app-icon { transform:rotate(90deg); }
    .how summary::-webkit-details-marker { display:none; }
    .how p { margin:8px 0 4px 52px; color:var(--muted); font-size:14px; }
  `],
})
export class ImportarPage {
  private api = inject(ApiService);
  private store = inject(StoreService);
  sources = ['Sabadell', 'Revolut', 'Otra'];
  source = signal('Sabadell');
  custom = signal('');
  file = signal<File | null>(null);
  loading = signal(false);
  result = signal<ImportResult | null>(null);
  error = signal('');

  kb(size: number) { return (size / 1024).toLocaleString('es-ES', { maximumFractionDigits: 1 }); }

  pick(input: HTMLInputElement) {
    this.file.set(input.files?.[0] ?? null);
    this.result.set(null);
    this.error.set('');
  }

  upload() {
    const f = this.file();
    if (!f) return;
    const name = this.source() === 'Otra' ? this.custom().trim() || 'Cuenta' : this.source();
    this.loading.set(true);
    this.error.set('');
    this.api.importCsv(name, f).subscribe({
      next: (r) => {
        this.result.set(r);
        this.loading.set(false);
        this.file.set(null);
        this.store.invalidate();
        this.store.refreshPending();
        this.store.toast(`${r.importados} movimiento(s) importado(s)`);
      },
      error: (e) => { this.error.set(e?.error?.detail || 'No se pudo leer el archivo.'); this.loading.set(false); },
    });
  }
}
