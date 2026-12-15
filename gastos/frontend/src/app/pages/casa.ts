import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CasaService, casaError, isRunning, readout } from '../casa.service';
import { IconComponent, IconName } from '../icon';
import { CasaCommand, CasaDevice } from '../models';
import { StoreService, timeAgo } from '../store.service';

export const KIND_ICON: Record<CasaDevice['kind'], IconName> = {
  washer: 'washer', dishwasher: 'dish', tv: 'tv', player: 'music',
};

const ACTION_LABEL: Record<string, string> = {
  start_program: 'Iniciar programa', stop: 'Detener', pause: 'Pausar', resume: 'Reanudar',
  power_on: 'Encender', power_off: 'Apagar', volume_up: 'Volumen +', volume_down: 'Volumen −', mute: 'Silencio',
  set_input: 'Cambiar entrada', channel: 'Canal', play: 'Play', pause_music: 'Pausa', next: 'Siguiente',
  previous: 'Anterior', set_volume: 'Volumen', transfer: 'Cambiar altavoz', play_context: 'Poner lista',
};
const STATUS_LABEL: Record<string, string> = {
  enviando: 'Enviando…', confirmada: 'Hecho', fallida: 'Fallida', no_confirmada: 'Sin confirmar',
};

export interface QuickAction { action: string; label: string; icon: IconName; primary?: boolean; }

/** Acción rápida de cada aparato; en lavadora y lavavajillas parados abre su ficha («open»). */
export function quickAction(d: CasaDevice): QuickAction {
  const s = d.state || {};
  if (d.kind === 'washer' || d.kind === 'dishwasher') {
    if (s.phase === 'en_marcha') return { action: 'pause', label: 'Pausar', icon: 'pause' };
    if (s.phase === 'pausado') return { action: 'resume', label: 'Reanudar', icon: 'play', primary: true };
    return { action: 'open', label: 'Programa', icon: 'chevron' };
  }
  if (d.kind === 'tv') return s.power ? { action: 'power_off', label: 'Apagar', icon: 'power' } : { action: 'power_on', label: 'Encender', icon: 'power' };
  return s.playing ? { action: 'pause_music', label: 'Pausa', icon: 'pause' } : { action: 'play', label: 'Play', icon: 'play', primary: true };
}

/** Casa: todos los aparatos con su estado y una acción rápida por aparato (spec UI-010). */
@Component({
  selector: 'app-casa',
  standalone: true,
  imports: [RouterLink, IconComponent],
  template: `
    <div class="page">
      <header class="page-head">
        <p class="hud">{{ casa.devices().length }} aparatos · En marcha <b>{{ running().length }}</b> · <span class="v">{{ updated() }}</span></p>
        <h1 class="wide">Casa</h1>
      </header>

      @if (casa.status(); as st) {
        @if (!st.activa) {
          <p class="alert warn"><app-icon name="alert" [size]="20" /><span>{{ st.motivo }}</span></p>
        }
      }

      @if (!casa.loaded()) {
        <div class="skeleton" style="height:88px"></div><div class="skeleton" style="height:88px;margin-top:8px"></div>
      } @else if (!casa.devices().length) {
        <div class="empty card card-pad">
          <p class="hud">Sin aparatos</p>
          <p>Conecta la cuenta de tus aparatos en Ajustes para verlos y manejarlos desde aquí.</p>
          <a class="btn btn-primary" routerLink="/ajustes"><app-icon name="link" [size]="20" /> Conectar aparatos</a>
        </div>
      } @else {
        <div class="list">
          @for (d of casa.devices(); track d.id) {
            <div class="item dev" [class.off]="!d.online">
              <a class="item-link" [routerLink]="['/casa', d.id]" [attr.aria-label]="d.name">
                <span class="avatar" [class.muted]="!active(d)" [class.on]="active(d)"><app-icon [name]="icon(d)" [size]="20" [stroke]="1.8" /></span>
                <div class="item-main">
                  <div class="item-title">{{ d.name }}</div>
                  <div class="item-sub">
                    @if (!d.online) { <span class="badge warn">Sin conexión · {{ ago(d.last_seen_at) }}</span> }
                    {{ read(d) }}
                  </div>
                </div>
              </a>
              @if (quick(d); as q) {
                <button class="btn btn-sm" [class.btn-primary]="q.primary" [disabled]="busy() === d.id || !d.online"
                        (click)="run(d, q.action)" [attr.aria-label]="q.label + ' ' + d.name">
                  <app-icon [name]="q.icon" [size]="18" /> {{ busy() === d.id ? '…' : q.label }}
                </button>
              }
            </div>
          }
        </div>

        @if (log().length) {
          <h2>Últimas órdenes</h2>
          <div class="list">
            @for (c of log(); track c.id) {
              <div class="item">
                <div class="item-main">
                  <div class="item-title">{{ c.device_name }} · {{ actionLabel(c.action) }}</div>
                  <div class="item-sub">{{ ago(c.requested_at) }} · {{ c.source }}@if (c.seconds_to_confirm != null) { · {{ c.seconds_to_confirm }} s }</div>
                </div>
                <span class="badge" [class.ok]="c.status === 'confirmada'" [class.danger]="c.status === 'fallida'"
                      [class.warn]="c.status === 'no_confirmada' || c.status === 'enviando'">{{ statusLabel(c.status) }}</span>
              </div>
            }
          </div>
        }
      }
    </div>
  `,
  styles: [`
    .dev { gap: 8px; }
    .dev.off { opacity: .72; }
    .item-link { display: flex; align-items: center; gap: 12px; flex: 1; min-width: 0; color: inherit; text-decoration: none; }
    .avatar.on { color: var(--accent-text); box-shadow: inset 0 0 0 1.5px var(--accent); }
    .empty .btn { margin-top: 12px; }
  `],
})
export class CasaPage {
  casa = inject(CasaService);
  private store = inject(StoreService);
  private router = inject(Router);
  busy = signal<number | null>(null);
  log = signal<CasaCommand[]>([]);
  private now = signal(Date.now());

  running = computed(() => this.casa.devices().filter(isRunning));
  updated = computed(() => (this.now(), this.casa.updatedAt() ? timeAgo(this.casa.updatedAt()!) : 'actualizando…'));

  constructor() {
    this.casa.loadStatus();
    const tick = () => { this.now.set(Date.now()); this.refresh(); };
    tick();
    const stop = this.casa.watch(tick);
    inject(DestroyRef).onDestroy(stop);
  }

  private refresh() {
    this.casa.load(true).catch((e) => this.store.toast(casaError(e)));
    this.casa.history(5).subscribe({ next: (h) => this.log.set(h), error: () => {} });
  }

  icon(d: CasaDevice) { return KIND_ICON[d.kind]; }
  read(d: CasaDevice) { return readout(d); }
  active(d: CasaDevice) { return isRunning(d); }
  ago(iso: string | null) { return timeAgo(iso); }
  actionLabel(a: string) { return ACTION_LABEL[a] ?? a; }
  statusLabel(s: string) { return STATUS_LABEL[s] ?? s; }

  quick(d: CasaDevice) { return quickAction(d); }

  async run(d: CasaDevice, action: string) {
    if (action === 'open') { this.router.navigate(['/casa', d.id]); return; }
    this.busy.set(d.id);
    try {
      const st = await this.casa.send(d.id, action);
      if (st !== 'confirmada') this.store.toast(st === 'no_confirmada' ? 'El aparato no ha confirmado la orden' : 'No se pudo');
    } catch (e) {
      this.store.toast(casaError(e));
    } finally {
      this.busy.set(null);
      this.casa.history(5).subscribe({ next: (h) => this.log.set(h), error: () => {} });
    }
  }
}
