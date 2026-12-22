import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../api.service';
import { AvisosService } from '../avisos.service';
import { eur } from '../eur.pipe';
import { IconComponent, IconName } from '../icon';
import { InstallService } from '../install.service';
import { Aviso, AvisoPrefs } from '../models';
import { PushService } from '../push.service';
import { StoreService, timeAgo } from '../store.service';

type Tab = 'recibidos' | 'ajustes';

const ICON: Record<Aviso['kind'], IconName> = {
  presupuesto: 'target', saldo_bajo: 'wallet', gasto_grande: 'alert', nuevos: 'inbox',
  resumen_semanal: 'calendar', nomina: 'download', permiso: 'bank', prueba: 'bell',
};

/** Tipos de aviso que se pueden elegir (RF-029), en el orden en que se enseñan. */
const TIPOS: { kind: string; label: string; help: string; unit?: string }[] = [
  { kind: 'saldo_bajo', label: 'Poco dinero', help: 'Cuando tu dinero total baja del umbral. Uno por vez.', unit: '€' },
  { kind: 'gasto_grande', label: 'Gasto grande', help: 'Un pago por encima del importe.', unit: '€' },
  { kind: 'nuevos', label: 'Por clasificar', help: 'Movimientos nuevos sin categoría tras sincronizar.' },
  { kind: 'nomina', label: 'Nómina', help: 'Cuando llega, con tu dinero tras cobrar.' },
  { kind: 'resumen_semanal', label: 'Resumen semanal', help: 'El domingo por la tarde: tu semana frente a una normal.' },
  { kind: 'presupuesto', label: 'Límites', help: 'Al 80 % de un límite y al pasarte.' },
  { kind: 'permiso', label: 'Permiso del banco', help: 'A 7 días de caducar y el último día.' },
];

/** Avisos (UI-017): todo lo que se avisó, llegara o no al móvil, y qué avisos quieres recibir. */
@Component({
  selector: 'app-avisos',
  standalone: true,
  imports: [IconComponent],
  template: `
    <div class="page">
      <header class="page-head">
        <p class="hud">{{ noLeidosAlAbrir() ? noLeidosAlAbrir() + ' sin leer' : 'Todo leído' }}</p>
        <h1 class="wide">Avisos</h1>
      </header>

      <div class="segmented" role="tablist" aria-label="Avisos">
        <button role="tab" [class.active]="tab() === 'recibidos'" [attr.aria-selected]="tab() === 'recibidos'" (click)="setTab('recibidos')">Recibidos</button>
        <button role="tab" [class.active]="tab() === 'ajustes'" [attr.aria-selected]="tab() === 'ajustes'" (click)="setTab('ajustes')">Ajustes</button>
      </div>

      @if (tab() === 'recibidos') {
        @if (lista(); as l) {
          @if (l.length) {
            <div class="list" role="list">
              @for (a of l; track a.id) {
                <button type="button" class="item av" role="listitem" [class.unread]="!a.read_at" (click)="abrir(a)">
                  <span class="avatar ic" [class.hot]="!a.read_at"><app-icon [name]="icon(a)" [size]="20" /></span>
                  <span class="item-main">
                    <span class="item-title">{{ a.title }}</span>
                    @if (a.body) { <span class="item-sub">{{ a.body }}</span> }
                    <span class="when">{{ ago(a.created_at) }}@if (!a.read_at) { · <b>Nuevo</b> }</span>
                  </span>
                  @if (!a.read_at) { <span class="dot" aria-hidden="true"></span> }
                </button>
              }
            </div>
          } @else {
            <div class="card empty">
              <app-icon name="bell" [size]="28" />
              <b>Sin avisos todavía</b>
              <span>Aquí verás todos los avisos, también los que no lleguen al móvil.</span>
            </div>
          }
        } @else {
          <div class="skeleton" style="height:72px"></div><div class="skeleton" style="height:72px"></div>
        }
      } @else {
        <h2>En este dispositivo</h2>
        <div class="card card-pad stack">
          @switch (push.state()) {
            @case ('no-disponible') {
              <div class="alert">
                <app-icon name="bell" [size]="20" />
                <span class="grow">
                  @switch (push.blocker()) {
                    @case ('dev') { <b>Solo en la app compilada.</b> Arráncala con <code>python gastos/arrancar.py --movil</code>. }
                    @case ('https') { <b>Hace falta una conexión segura (HTTPS).</b> Abre la app desde su dirección de Vercel. }
                    @default { <b>Este navegador no admite avisos.</b> En iPhone, instala la app (abajo) y ábrela desde la pantalla de inicio. }
                  }
                  Mientras, los avisos se quedan en Recibidos.
                </span>
              </div>
            }
            @case ('cargando') { <div class="skeleton" style="height:52px"></div> }
            @default {
              <label class="switch">
                <span>Avisos en este móvil<small class="muted">Van cifrados: nadie más que tú los lee.</small></span>
                <input type="checkbox" switch class="toggle" [checked]="push.state() === 'activo'" [disabled]="busy()"
                       (change)="togglePush($any($event.target).checked)" />
              </label>
              @if (push.state() === 'bloqueado') {
                <p class="alert warn"><app-icon name="alert" [size]="20" /><span>Las notificaciones están bloqueadas para esta web. Permítelas en los ajustes del navegador y vuelve aquí.</span></p>
              }
            }
          }
          <button type="button" class="btn btn-sm" (click)="test()" [disabled]="busy()"><app-icon name="bell" [size]="18" /> Enviar un aviso de prueba</button>
        </div>

        <h2>Qué quieres que te avise</h2>
        @if (prefs(); as p) {
          <div class="card card-pad stack">
            @for (t of tipos; track t.kind) {
              <div class="tipo">
                <label class="switch">
                  <span>{{ t.label }}<small class="muted">{{ t.help }}</small></span>
                  <input type="checkbox" switch class="toggle" [checked]="p[t.kind]?.activo" (change)="setActivo(t.kind, $any($event.target).checked)" />
                </label>
                @if (t.unit && p[t.kind]?.activo) {
                  <label class="umbral">
                    <span>{{ t.kind === 'saldo_bajo' ? 'Por debajo de' : 'A partir de' }}</span>
                    <input class="input" inputmode="decimal" [value]="p[t.kind]?.umbral" [attr.aria-label]="t.label + ': umbral en euros'"
                           (change)="setUmbral(t.kind, $any($event.target).value, $event)" />
                    <span class="unit">€</span>
                  </label>
                }
              </div>
            }
          </div>
          <p class="hud foot">Se revisa dos veces al día, con la sincronización de la mañana y de la tarde. Cada aviso sale una sola vez.</p>
        } @else {
          <div class="skeleton" style="height:320px"></div>
        }

        <h2>Instalar la app</h2>
        <div class="card card-pad stack help">
          @if (install.installed()) {
            <p><app-icon name="check" [size]="18" /> Ya la tienes instalada en este dispositivo.</p>
          } @else if (install.canInstall()) {
            <button type="button" class="btn btn-primary" (click)="instalar()"><app-icon name="download" [size]="18" /> Instalar en este dispositivo</button>
          }
          <p><b>Android (Chrome):</b> menú ⋮ → «Instalar aplicación». Después activa los avisos aquí.</p>
          <p><b>iPhone (Safari):</b> Compartir → «Añadir a pantalla de inicio» y abre la app desde ese icono. Los avisos solo funcionan así (iOS 16.4 o posterior).</p>
        </div>
      }
    </div>
  `,
  styles: [`
    .segmented { margin-bottom:4px; }
    .av { width:100%; text-align:left; font:inherit; color:inherit; background:none; border:0; align-items:flex-start; }
    .av .item-main { display:grid; gap:2px; }
    .av .item-title, .av .item-sub { white-space:normal; }
    .av.unread .item-title { font-weight:700; }
    .when { font-size:12.5px; color:var(--faint); } .when b { color:var(--accent-text); font-weight:650; }
    .avatar.ic { background:var(--surface-2); color:var(--muted); } .avatar.ic.hot { background:var(--accent-soft); color:var(--accent-text); }
    .dot { width:9px; height:9px; border-radius:50%; background:var(--accent); flex-shrink:0; margin-top:8px; }
    .empty { display:grid; justify-items:center; gap:6px; padding:28px 20px; text-align:center; color:var(--muted); }
    .empty b { color:var(--text); }
    .tipo { display:grid; gap:8px; }
    .tipo + .tipo { padding-top:12px; border-top:1px solid var(--line); }
    .umbral { display:flex; align-items:center; gap:8px; font-size:14px; color:var(--muted); }
    .umbral .input { width:110px; text-align:right; }
    .help p { margin:0; font-size:14px; line-height:1.45; }
    .foot { padding:0 4px; }
  `],
})
export class AvisosPage {
  private api = inject(ApiService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private store = inject(StoreService);
  private avisos = inject(AvisosService);
  push = inject(PushService);
  install = inject(InstallService);
  tipos = TIPOS;
  tab = signal<Tab>(this.route.snapshot.queryParamMap.get('tab') === 'ajustes' ? 'ajustes' : 'recibidos');
  lista = signal<Aviso[] | null>(null);
  prefs = signal<AvisoPrefs | null>(null);
  busy = signal(false);
  /** Los no leídos al abrir: se marcan leídos en el servidor, pero aquí siguen señalados. */
  noLeidosAlAbrir = computed(() => (this.lista() ?? []).filter((a) => !a.read_at).length);
  ago = timeAgo;

  constructor() {
    effect(() => {
      this.store.refreshTick();
      untracked(() => this.load());
    });
  }

  load() {
    this.api.avisos(50).subscribe({
      next: (r) => { this.lista.set(r.avisos); this.avisos.markAllRead(r.no_leidos > 0); },
      error: () => this.lista.set([]),
    });
    this.api.avisoPrefs().subscribe({ next: (p) => this.prefs.set(p), error: () => {} });
  }

  setTab(t: Tab) {
    this.tab.set(t);
    this.router.navigate([], { queryParams: { tab: t === 'ajustes' ? 'ajustes' : null }, replaceUrl: true });
  }

  icon(a: Aviso): IconName { return ICON[a.kind] ?? 'bell'; }
  abrir(a: Aviso) { this.router.navigateByUrl(a.url || '/'); }

  setActivo(kind: string, activo: boolean) { this.save({ [kind]: { activo } }); }

  setUmbral(kind: string, raw: string, e: Event) {
    // En español el punto separa miles («1.000») y la coma, decimales («12,5»).
    let t = String(raw).trim().replace(/\s|€/g, '');
    if (t.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    const v = t === '' ? NaN : Math.round(Number(t) * 100) / 100;
    if (!Number.isFinite(v) || v < 0) {
      (e.target as HTMLInputElement).value = String(this.prefs()?.[kind]?.umbral ?? '');
      this.store.toast('Escribe una cantidad, p. ej. 50');
      return;
    }
    this.save({ [kind]: { umbral: v } }, `Te aviso ${kind === 'saldo_bajo' ? 'por debajo de' : 'a partir de'} ${eur(v, 'int')}`);
  }

  private save(cambios: Record<string, { activo?: boolean; umbral?: number }>, msg = 'Guardado') {
    this.api.setAvisoPrefs(cambios).subscribe({
      next: (p) => { this.prefs.set(p); this.store.toast(msg); },
      error: () => this.store.toast('No se pudo guardar'),
    });
  }

  async togglePush(on: boolean) {
    this.busy.set(true);
    try {
      if (on) { await this.push.enable(); this.store.toast('Avisos activados en este móvil'); }
      else { await this.push.disable(); this.store.toast('Avisos desactivados en este móvil'); }
    } catch {
      this.store.toast(Notification.permission === 'denied' ? 'Notificaciones bloqueadas en el navegador' : 'No se pudieron activar los avisos');
    } finally {
      this.busy.set(false);
    }
  }

  async test() {
    this.busy.set(true);
    try {
      const r = await this.push.test();
      this.store.toast(r.enviados ? 'Aviso enviado' : 'Guardado en Recibidos (no hay ningún móvil con los avisos activados)');
      this.load();
    } catch {
      this.store.toast('No se pudo enviar el aviso');
    } finally {
      this.busy.set(false);
    }
  }

  async instalar() {
    if (await this.install.install()) this.store.toast('App instalada');
  }
}
