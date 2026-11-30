import { Component, inject, signal } from '@angular/core';
import { ApiService } from '../api.service';
import { Category } from '../models';

@Component({
  selector: 'app-ajustes',
  standalone: true,
  imports: [],
  template: `
    <div class="page">
      <h1>Categorías</h1>
      <p class="sub">Edita las categorías en las que repartes tus gastos.</p>

      <div class="grid">
        @for (c of categories(); track c.id) {
          <div class="chip" [style.borderColor]="c.color">
            <span>{{ c.emoji }} {{ c.name }}</span>
            @if (!c.kind.includes('ingreso')) { <small>gasto</small> } @else { <small>ingreso</small> }
            <button (click)="remove(c)" title="Eliminar">✕</button>
          </div>
        }
      </div>

      <h2>Nueva categoría</h2>
      <div class="form">
        <input #emoji placeholder="🙂" maxlength="2" class="emoji" />
        <input #name placeholder="Nombre" class="name" />
        <input #color type="color" value="#888888" />
        <select #kind>
          <option value="gasto">Gasto</option>
          <option value="ingreso">Ingreso</option>
        </select>
        <button class="add" (click)="add(name.value, emoji.value, color.value, kind.value); name.value=''; emoji.value='';">
          Añadir
        </button>
      </div>
    </div>
  `,
  styles: [`
    .sub { color:var(--muted); }
    .grid { display:flex; flex-wrap:wrap; gap:8px; margin:12px 0 24px; }
    .chip { display:flex; align-items:center; gap:8px; padding:8px 12px; border:2px solid var(--border);
            border-radius:999px; background:var(--surface); }
    .chip small { color:var(--muted); font-size:11px; }
    .chip button { border:none; background:none; color:var(--muted); cursor:pointer; font-size:14px; }
    .form { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
    .form input, .form select { padding:9px 10px; border:1px solid var(--border); border-radius:8px; background:var(--surface); color:var(--text); }
    .emoji { width:52px; text-align:center; } .name { min-width:200px; }
    .add { border:none; background:var(--accent); color:#fff; padding:9px 16px; border-radius:8px; cursor:pointer; }
  `],
})
export class AjustesPage {
  private api = inject(ApiService);
  categories = signal<Category[]>([]);

  constructor() { this.load(); }

  load() { this.api.categories().subscribe((c) => this.categories.set(c)); }

  add(name: string, emoji: string, color: string, kind: string) {
    if (!name.trim()) return;
    this.api.createCategory({ name: name.trim(), emoji, color, kind: kind as Category['kind'] })
      .subscribe({ next: () => this.load(), error: (e) => alert(e?.error?.detail || 'Error') });
  }

  remove(c: Category) {
    if (!confirm(`¿Eliminar "${c.name}"? Sus movimientos volverán a pendientes.`)) return;
    this.api.deleteCategory(c.id).subscribe({ next: () => this.load(), error: (e) => alert(e?.error?.detail || 'Error') });
  }
}
