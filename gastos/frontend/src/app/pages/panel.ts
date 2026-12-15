import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CasaService, casaError, isRunning, readout } from '../casa.service';
import { IconComponent } from '../icon';
import { CasaDevice } from '../models';
import { PanelService } from '../panel.service';
import { StoreService } from '../store.service';
import { KIND_ICON, quickAction } from './casa';

type WakeLock = { release(): Promise<void> };

/** Modo panel para la tablet (spec UI-014): Casa a pantalla completa, botones grandes, reloj y
 *  pantalla siempre encendida mientras está abierta. */
@Component({
  selector: 'app-panel',
  standalone: true,
  imports: [RouterLink, IconComponent],
  template: `
    <div class="panel">
      <header>
        <div>
          <p class="hud">{{ date() }}@if (running()) { · {{ running() }} en marcha }</p>
          <p class="clock num">{{ time() }}</p>
        </div>
        <button class="btn btn-ghost btn-sm" (click)="exit()">Salir</button>
      </header>

      @if (!casa.devices().length) {
        <p class="alert"><app-icon name="home" [size]="20" /><span>Sin aparatos todavía. Sal del modo panel y conéctalos en Ajustes → Casa.</span></p>
      }

      <div class="grid">
        @for (d of casa.devices(); track d.id) {
          <div class="card tile" [class.on]="on(d)" [class.off]="!d.online">
            <a class="tile-main" [routerLink]="['/casa', d.id]">
              <app-icon [name]="icon(d)" [size]="30" [stroke]="1.6" />
              <span class="name">{{ d.name }}</span>
              <span class="hud">{{ d.online ? read(d) : 'Sin conexión' }}</span>
            </a>
            @if (quick(d); as q) {
              <button class="btn btn-block" [class.btn-primary]="q.primary" [disabled]="busy() === d.id || !d.online" (click)="run(d, q.action)">
                <app-icon [name]="q.icon" [size]="22" /> {{ busy() === d.id ? '…' : q.label }}
              </button>
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    .panel { min-height: 100dvh; padding: max(20px, env(safe-area-inset-top)) 20px 24px; display: grid; align-content: start; gap: 18px; }
    header { display: flex; justify-content: space-between; align-items: flex-start; }
    .clock { font-size: 56px; font-weight: 600; line-height: 1; margin-top: 4px; }
    .grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
    .tile { padding: 18px; display: grid; gap: 14px; }
    .tile.on { box-shadow: inset 0 0 0 2px var(--accent); }
    .tile.off { opacity: .7; }
    .tile-main { display: grid; gap: 6px; color: inherit; text-decoration: none; min-height: 96px; }
    .name { font-size: 20px; font-weight: 600; }
    .tile .btn { min-height: 64px; font-size: 18px; }
  `],
})
export class PanelPage {
  casa = inject(CasaService);
  private panel = inject(PanelService);
  private store = inject(StoreService);
  private router = inject(Router);
  busy = signal<number | null>(null);
  private now = signal(new Date());
  private lock: WakeLock | null = null;

  time = computed(() => this.now().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }));
  date = computed(() => this.now().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }));
  running = computed(() => this.casa.devices().filter(isRunning).length);

  constructor() {
    const tick = () => this.casa.load(true).catch((e) => this.store.toast(casaError(e)));
    tick();
    const stopWatch = this.casa.watch(tick);
    const clock = setInterval(() => this.now.set(new Date()), 15_000);
    const onVis = () => { if (document.visibilityState === 'visible') this.keepAwake(); };
    document.addEventListener('visibilitychange', onVis);
    this.keepAwake();
    inject(DestroyRef).onDestroy(() => {
      stopWatch(); clearInterval(clock);
      document.removeEventListener('visibilitychange', onVis);
      this.lock?.release().catch(() => {});
    });
  }

  /** Pantalla siempre encendida (Screen Wake Lock). El navegador la suelta al ocultar la página. */
  private async keepAwake() {
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<WakeLock> } }).wakeLock;
      if (wl) this.lock = await wl.request('screen');
    } catch { /* sin permiso o sin soporte: la tablet se apagará según sus ajustes */ }
  }

  icon(d: CasaDevice) { return KIND_ICON[d.kind]; }
  read(d: CasaDevice) { return readout(d); }
  on(d: CasaDevice) { return isRunning(d); }
  quick(d: CasaDevice) { return quickAction(d); }

  async run(d: CasaDevice, action: string) {
    if (action === 'open') { this.router.navigate(['/casa', d.id]); return; }
    this.busy.set(d.id);
    try {
      const st = await this.casa.send(d.id, action, {}, 'panel');
      if (st !== 'confirmada') this.store.toast(st === 'no_confirmada' ? 'El aparato no ha confirmado la orden' : 'No se pudo');
    } catch (e) {
      this.store.toast(casaError(e));
    } finally {
      this.busy.set(null);
    }
  }

  async exit() {
    const pin = prompt('PIN del modo panel');
    if (pin === null) return;
    if (!(await this.panel.check(pin.trim()))) { this.store.toast('PIN incorrecto'); return; }
    this.panel.disable();
    this.router.navigate(['/ajustes']);
  }
}
