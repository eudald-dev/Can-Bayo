import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService, ImportResult } from '../api.service';

@Component({
  selector: 'app-importar',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="page">
      <h1>Importar extracto (CSV)</h1>
      <p class="sub">La vía 100% gratis: descarga tus movimientos desde tu banco y súbelos aquí.
        Se clasifican solos igual que por API, y lo que no se reconozca irá a
        <a routerLink="/pendientes">Pendientes</a>.</p>

      <div class="how">
        <div class="col">
          <b>🟡 Sabadell</b>
          <small>Banca online → Cuentas → Movimientos → Exportar/Descargar (Excel o CSV).</small>
        </div>
        <div class="col">
          <b>⚫ Revolut</b>
          <small>App o web → cuenta → Extracto (Statement) → formato <b>Excel/CSV</b> → descargar.</small>
        </div>
      </div>

      <div class="form">
        <label>
          <span>¿De qué cuenta es?</span>
          <input #src placeholder="Sabadell, Revolut…" value="Sabadell" />
        </label>
        <label>
          <span>Archivo CSV</span>
          <input #file type="file" accept=".csv,text/csv" (change)="pick(file)" />
        </label>
        <button (click)="upload(src.value)" [disabled]="!selected() || loading()">
          {{ loading() ? 'Importando…' : 'Importar' }}
        </button>
      </div>

      @if (result(); as r) {
        <div class="result ok">
          ✅ <b>{{ r.fuente }}</b>: {{ r.importados }} importado(s)
          @if (r.duplicados > 0) { · {{ r.duplicados }} duplicado(s) omitido(s) }
          @if (r.pendientes > 0) {
            · <a routerLink="/pendientes">{{ r.pendientes }} a clasificar →</a>
          }
          <div class="small">{{ r.total_filas }} fila(s) leídas del archivo.</div>
        </div>
      }
      @if (error()) { <div class="result err">⚠️ {{ error() }}</div> }
    </div>
  `,
  styles: [`
    .sub { color:var(--muted); max-width:640px; }
    .how { display:flex; gap:12px; flex-wrap:wrap; margin:16px 0 24px; }
    .col { flex:1; min-width:240px; background:var(--surface); border:1px solid var(--border);
           border-radius:12px; padding:14px 16px; display:flex; flex-direction:column; gap:6px; }
    .col small { color:var(--muted); }
    .form { display:flex; gap:14px; flex-wrap:wrap; align-items:flex-end; background:var(--surface);
            border:1px solid var(--border); border-radius:12px; padding:18px; }
    label { display:flex; flex-direction:column; gap:6px; font-size:14px; }
    input { padding:9px 10px; border:1px solid var(--border); border-radius:8px; background:var(--bg); color:var(--text); }
    button { padding:10px 18px; border:none; border-radius:10px; background:var(--accent); color:#fff; cursor:pointer; }
    button:disabled { opacity:.5; cursor:default; }
    .result { margin-top:18px; padding:14px 16px; border-radius:12px; }
    .result.ok { background:#e8f5e9; color:#2e7d32; }
    .result.err { background:#ffebee; color:#c62828; }
    .result .small { color:inherit; opacity:.8; font-size:13px; margin-top:4px; }
    a { color:var(--accent); }
  `],
})
export class ImportarPage {
  private api = inject(ApiService);
  selected = signal<File | null>(null);
  loading = signal(false);
  result = signal<ImportResult | null>(null);
  error = signal('');

  pick(input: HTMLInputElement) {
    this.selected.set(input.files?.[0] ?? null);
    this.result.set(null);
    this.error.set('');
  }

  upload(source: string) {
    const f = this.selected();
    if (!f) return;
    this.loading.set(true);
    this.error.set('');
    this.result.set(null);
    this.api.importCsv(source || 'Cuenta', f).subscribe({
      next: (r) => { this.result.set(r); this.loading.set(false); },
      error: (e) => { this.error.set(e?.error?.detail || 'No se pudo leer el archivo.'); this.loading.set(false); },
    });
  }
}
