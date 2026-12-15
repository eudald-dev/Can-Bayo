import { Component, computed, input } from '@angular/core';

/** Icono de trazo por tipo de categoría, elegido por el nombre (las categorías son tuyas y
 *  se pueden renombrar: si no reconoce ninguna palabra, pinta la inicial). */
type Glyph =
  | 'cart' | 'food' | 'bus' | 'fuel' | 'home' | 'phone' | 'repeat' | 'bag' | 'health' | 'ticket'
  | 'cash' | 'percent' | 'income' | 'transfer' | 'gift' | 'paw' | 'book' | 'plane' | 'car' | 'sport'
  | 'shield' | 'kid' | 'game' | 'coffee' | 'drink' | 'smoke' | 'laptop' | 'gov' | 'scissors' | 'refund' | 'trend' | 'sofa' | 'scooter' | 'dice' | 'dots';

const RULES: [RegExp, Glyph][] = [
  [/entre mis|mis cuentas|propi/, 'transfer'],
  [/ahorro|inversi/, 'trend'],
  [/reembolso|devoluci/, 'refund'],
  [/fiesta|noche|discot|copas/, 'drink'],
  [/tabaco|estanco|vape/, 'smoke'],
  [/tecnolog|software|digital|apps?\b/, 'laptop'],
  [/impuesto|tasa|hacienda|tribut/, 'gov'],
  [/belleza|peluq|barber|est[eé]tica/, 'scissors'],
  [/domicilio|delivery/, 'scooter'],
  [/salud|farmac|m[eé]dic/, 'health'],
  [/apuesta|juego|casino/, 'dice'],
  [/^otros?$|varios|otras/, 'dots'],
  [/hogar|muebl|decora/, 'sofa'],
  [/super|mercado|aliment|compra semanal/, 'cart'],
  [/caf[eé]/, 'coffee'],
  [/restaur|bar|comida|cena|delivery|glovo/, 'food'],
  [/combust|gasolin|carbur/, 'fuel'],
  [/coche|parking|aparca|taller|peaje/, 'car'],
  [/transport|metro|bus|taxi|tren/, 'bus'],
  [/viaje|vuelo|hotel|vacacion/, 'plane'],
  [/vivienda|alquiler|hipoteca|suministro|luz|agua|hogar|casa/, 'home'],
  [/tel[eé]f|m[oó]vil|internet|fibra/, 'phone'],
  [/suscrip|recurrent|cuota/, 'repeat'],
  [/ropa|compras|shopping|moda/, 'bag'],
  [/salud|farmac|m[eé]dic|dentist|[oó]ptic/, 'health'],
  [/deporte|gimnas|gym|fitness/, 'sport'],
  [/seguro/, 'shield'],
  [/ni[nñ]o|hijo|colegio|guarder/, 'kid'],
  [/juego|apuesta|casino|gaming/, 'game'],
  [/libro|formaci|curso|educa|estudio/, 'book'],
  [/mascota|veterin|perro|gato/, 'paw'],
  [/regalo|donaci/, 'gift'],
  [/ocio|cultura|cine|concierto|entrada/, 'ticket'],
  [/cajero|efectivo/, 'cash'],
  [/comisi|inter[eé]s|banco/, 'percent'],
  [/n[oó]mina|ingreso|salario|sueldo/, 'income'],
  [/transfer|traspaso|bizum/, 'transfer'],
];

export function glyphFor(name: string): Glyph | null {
  const n = (name || '').toLocaleLowerCase('es');
  return RULES.find(([re]) => re.test(n))?.[1] ?? null;
}

@Component({
  selector: 'app-cat-icon',
  standalone: true,
  host: { class: 'cat-icon', '[style.--c]': 'color() || null', '[class.sm]': 'small()', 'aria-hidden': 'true' },
  template: `
    @if (glyph(); as g) {
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        @switch (g) {
          @case ('cart') { <circle cx="9" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/><path d="M2.5 3h2.6l2.4 11.4a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 1.9-1.5L21.5 8H6.2"/> }
          @case ('food') { <path d="M7 2v8a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V2M9 12v10M17 22V2c-2.2 1.2-3.5 3.6-3.5 6.5V14h3.5"/> }
          @case ('coffee') { <path d="M17 8h1.5a3.5 3.5 0 0 1 0 7H17"/><path d="M3 8h14v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5z"/><path d="M7 2v2M11 2v2"/> }
          @case ('bus') { <rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 18v3M16 18v3M8 14.5h.01M16 14.5h.01"/> }
          @case ('fuel') { <path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M3 21h13M4 10h11"/><path d="M15 8h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V8.5L19 5"/> }
          @case ('car') { <path d="M5 17h14M3 17v-4.5L5.5 6.5A2 2 0 0 1 7.3 5.3h9.4a2 2 0 0 1 1.8 1.2L21 12.5V17"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/> }
          @case ('plane') { <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/> }
          @case ('home') { <path d="m3 10.5 9-7.5 9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/> }
          @case ('phone') { <rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/> }
          @case ('repeat') { <path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/> }
          @case ('bag') { <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/> }
          @case ('health') { <path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z"/><path d="M12 9v6M9 12h6"/> }
          @case ('sport') { <path d="M6.5 6.5h11M6.5 17.5h11M3 9.5v5M21 9.5v5M6.5 4v16M17.5 4v16"/> }
          @case ('shield') { <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/> }
          @case ('kid') { <circle cx="12" cy="7" r="4"/><path d="M5.5 21a6.5 6.5 0 0 1 13 0"/> }
          @case ('game') { <rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4M8 10v4M15 11h.01M18 13h.01"/> }
          @case ('book') { <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/> }
          @case ('paw') { <circle cx="11" cy="4.5" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="4.5" cy="9" r="2"/><path d="M9 12.5c-1.6 1.3-4 3.7-4 6A2.5 2.5 0 0 0 7.5 21c1.5 0 2.5-1 4.5-1s3 1 4.5 1a2.5 2.5 0 0 0 2.5-2.5c0-2.3-2.4-4.7-4-6-1.7-1.4-4.3-1.4-6 0z"/> }
          @case ('gift') { <rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/> }
          @case ('ticket') { <path d="M3 9a3 3 0 0 0 0 6v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3a3 3 0 0 1 0-6V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2z"/><path d="M13 5v2M13 11v2M13 17v2"/> }
          @case ('cash') { <rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/> }
          @case ('percent') { <path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/> }
          @case ('income') { <path d="M12 19V5M5 12l7-7 7 7"/> }
          @case ('drink') { <path d="M8 22h8M12 15v7M4 3h16l-8 12z"/><path d="M7.5 8h9"/> }
          @case ('smoke') { <rect x="2" y="14" width="16" height="4" rx="1"/><path d="M18 14v4M21 14v4M17 2c0 2 2 2 2 4s-2 2-2 4M21 3c0 1.5 1.5 1.5 1.5 3"/> }
          @case ('laptop') { <rect x="4" y="4" width="16" height="11" rx="2"/><path d="M2 20h20"/> }
          @case ('gov') { <path d="M3 21h18M5 18v-7M10 18v-7M14 18v-7M19 18v-7M12 3l9 5H3z"/> }
          @case ('scissors') { <circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/> }
          @case ('refund') { <path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/> }
          @case ('scooter') { <circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M9 17h6l2-7h3M14 6h3l3 11"/><path d="M4 11h6l2 3"/> }
          @case ('dice') { <rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01" stroke-width="2.6"/> }
          @case ('dots') { <path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3"/> }
          @case ('sofa') { <path d="M4 11V8a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v3"/><path d="M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2zM5 18v2M19 18v2"/> }
          @case ('trend') { <path d="m3 17 6-6 4 4 8-8"/><path d="M14 7h7v7"/> }
          @case ('transfer') { <path d="M7 16H3m0 0 3-3m-3 3 3 3M17 8h4m0 0-3-3m3 3-3 3"/><path d="M3 8h10M21 16H11"/> }
        }
      </svg>
    } @else {
      <span>{{ initial() }}</span>
    }
  `,
  styles: [`
    :host { width:40px; height:40px; flex-shrink:0; border-radius:12px; display:grid; place-items:center;
            background:var(--c, var(--muted)); color:#fff; font:700 16px/1 var(--font-text);
            box-shadow:inset 0 -1px 0 rgb(0 0 0 / .12), inset 0 1px 0 rgb(255 255 255 / .18); }
    :host(.sm) { width:26px; height:26px; border-radius:8px; font-size:12px; }
    svg { width:21px; height:21px; }
    :host(.sm) svg { width:15px; height:15px; }
  `],
})
export class CatIconComponent {
  name = input('');
  color = input<string | null | undefined>('');
  small = input(false);
  glyph = computed(() => glyphFor(this.name()));
  initial = computed(() => (this.name().match(/\p{L}|\p{N}/u)?.[0] ?? '·').toUpperCase());
}
