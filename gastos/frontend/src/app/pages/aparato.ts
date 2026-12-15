import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CasaService, casaError, duration, readout } from '../casa.service';
import { IconComponent } from '../icon';
import { CasaDevice, CommandStatus, Program } from '../models';
import { PanelService } from '../panel.service';
import { StoreService, timeAgo } from '../store.service';
import { KIND_ICON } from './casa';

/** Ficha de un aparato (spec UI-011 a UI-013): programas de lavadora y lavavajillas, mando
 *  de la tele y control de música. Las órdenes con efecto físico piden confirmación (RN-006)
 *  y nunca se dan por hechas hasta que el aparato las refleja (RN-007). */
@Component({
  selector: 'app-aparato',
  standalone: true,
  imports: [RouterLink, IconComponent],
  template: `
    <div class="page">
      <header class="page-head">
        <p class="hud"><a class="link" [routerLink]="panel.active() ? '/panel' : '/casa'">{{ panel.active() ? 'Panel' : 'Casa' }}</a> · <span class="v">{{ seen() }}</span></p>
        <h1 class="wide">{{ d()?.name ?? 'Aparato' }}</h1>
      </header>

      @if (d(); as d) {
        <section class="card card-pad hero" [attr.aria-live]="'polite'">
          <span class="avatar"><app-icon [name]="icon()" [size]="22" [stroke]="1.8" /></span>
          <div>
            <p class="hud">{{ d.online ? 'Estado' : 'Sin conexión · último estado' }}</p>
            <p class="big">{{ read() }}</p>
            @if (cmd(); as c) { <p class="hud">Orden · <b>{{ cmdLabel(c) }}</b></p> }
          </div>
        </section>

        @switch (d.kind) {
          @case ('tv') {
            <h2>Mando</h2>
            <div class="card card-pad stack">
              <button class="btn btn-block" [class.btn-primary]="!d.state.power" [disabled]="busy()" (click)="act(d.state.power ? 'power_off' : 'power_on')">
                <app-icon name="power" [size]="20" /> {{ d.state.power ? 'Apagar' : 'Encender' }}
              </button>
              <div class="pad">
                <button class="btn" [disabled]="busy() || !d.state.power" (click)="act('volume_down')" aria-label="Bajar volumen"><app-icon name="minus" [size]="20" /></button>
                <span class="hud">Vol <b>{{ d.state.volume ?? '—' }}</b></span>
                <button class="btn" [disabled]="busy() || !d.state.power" (click)="act('volume_up')" aria-label="Subir volumen"><app-icon name="plus" [size]="20" /></button>
                <button class="btn" [disabled]="busy() || !d.state.power" (click)="act('channel', { step: -1 })" aria-label="Canal anterior"><app-icon name="back" [size]="20" /></button>
                <span class="hud">Canal <b>{{ d.state.channel ?? '—' }}</b></span>
                <button class="btn" [disabled]="busy() || !d.state.power" (click)="act('channel', { step: 1 })" aria-label="Canal siguiente"><app-icon name="chevron" [size]="20" /></button>
              </div>
              <button class="btn btn-block" [disabled]="busy() || !d.state.power" (click)="act('mute')">
                <app-icon [name]="d.state.muted ? 'volume' : 'mute'" [size]="20" /> {{ d.state.muted ? 'Quitar silencio' : 'Silenciar' }}
              </button>
            </div>
            @if (d.capabilities?.inputs?.length) {
              <h2>Entrada</h2>
              <div class="chips">
                @for (i of d.capabilities!.inputs!; track i) {
                  <button class="chip" [class.active]="d.state.input === i" [disabled]="busy() || !d.state.power" (click)="act('set_input', { input: i })">{{ i }}</button>
                }
              </div>
            }
          }
          @case ('player') {
            <h2>Reproducción</h2>
            <div class="card card-pad stack">
              <div class="pad three">
                <button class="btn" [disabled]="busy()" (click)="act('previous')" aria-label="Anterior"><app-icon name="prev" [size]="20" /></button>
                <button class="btn btn-primary" [disabled]="busy()" (click)="act(d.state.playing ? 'pause_music' : 'play')" [attr.aria-label]="d.state.playing ? 'Pausa' : 'Play'">
                  <app-icon [name]="d.state.playing ? 'pause' : 'play'" [size]="22" />
                </button>
                <button class="btn" [disabled]="busy()" (click)="act('next')" aria-label="Siguiente"><app-icon name="next" [size]="20" /></button>
              </div>
              <label class="field">
                <span class="hud">Volumen · <b>{{ d.state.volume ?? 0 }}</b></span>
                <input type="range" min="0" max="100" step="5" [value]="d.state.volume ?? 0" [disabled]="busy()"
                       (change)="act('set_volume', { level: +$any($event.target).value })" aria-label="Volumen" />
              </label>
            </div>
            @if (d.capabilities?.outputs?.length) {
              <h2>Dónde suena</h2>
              <div class="chips">
                @for (o of d.capabilities!.outputs!; track o.id) {
                  <button class="chip" [class.active]="d.state.output === o.id" [disabled]="busy()" (click)="act('transfer', { output: o.id })">{{ o.name }}</button>
                }
              </div>
            }
            @if (d.capabilities?.playlists?.length) {
              <h2>Listas</h2>
              <div class="list">
                @for (p of d.capabilities!.playlists!; track p.uri) {
                  <button class="item" [disabled]="busy()" (click)="act('play_context', { uri: p.uri, output: d.state.output })">
                    <span class="avatar muted"><app-icon name="music" [size]="18" /></span>
                    <div class="item-main"><div class="item-title">{{ p.name }}</div></div>
                    <app-icon name="play" [size]="18" />
                  </button>
                }
              </div>
            }
          }
          @default {
            @if (running()) {
              <h2>En marcha</h2>
              <div class="card card-pad stack">
                @if (d.state.phase === 'en_marcha') {
                  <button class="btn btn-block" [disabled]="busy()" (click)="act('pause')"><app-icon name="pause" [size]="20" /> Pausar</button>
                }
                @if (d.state.phase === 'pausado') {
                  <button class="btn btn-primary btn-block" [disabled]="busy()" (click)="act('resume')"><app-icon name="play" [size]="20" /> Reanudar</button>
                }
                <button class="btn btn-danger btn-block" [disabled]="busy()" (click)="stop()"><app-icon name="stop" [size]="20" /> Detener</button>
              </div>
            } @else {
              <h2>Programa</h2>
              <div class="chips">
                @for (p of programs(); track p.id) {
                  <button class="chip" [class.active]="program()?.id === p.id" (click)="pick(p)">{{ p.label }}</button>
                }
              </div>
              @if (program(); as p) {
                @for (o of p.options; track o.id) {
                  <p class="hud opt">{{ o.label }}</p>
                  <div class="chips">
                    @for (v of o.values; track v) {
                      <button class="chip" [class.active]="opts()[o.id] === v" (click)="setOpt(o.id, v)">{{ v }}{{ o.unit ?? '' }}</button>
                    }
                  </div>
                }
                @if (d.capabilities?.finish_at) {
                  <label class="field">
                    <span class="hud">Terminar a las (opcional)</span>
                    <input class="input" type="time" [value]="finishAt()" (input)="finishAt.set($any($event.target).value)" />
                  </label>
                }
                @if (blocker(); as b) {
                  <p class="alert warn"><app-icon name="alert" [size]="20" /><span>{{ b }}</span></p>
                }
                <button class="btn btn-primary btn-block start" [disabled]="busy() || !!blocker() || !d.online" (click)="start()">
                  <app-icon name="play" [size]="20" /> Iniciar · {{ p.label }}@if (p.duration_min) { · {{ dur(p.duration_min) }} }
                </button>
              }
            }
          }
        }
      } @else {
        <div class="skeleton" style="height:120px"></div>
      }
    </div>
  `,
  styles: [`
    .hero { display: flex; gap: 14px; align-items: center; }
    .big { font-size: 20px; font-weight: 600; margin: 2px 0; }
    .pad { display: grid; grid-template-columns: 56px 1fr 56px; gap: 8px; align-items: center; text-align: center; }
    .pad.three { grid-template-columns: 1fr 1fr 1fr; }
    .opt { margin: 14px 0 6px; }
    .field { display: grid; gap: 6px; margin-top: 12px; }
    input[type=range] { width: 100%; accent-color: var(--accent); }
    .start { margin-top: 16px; }
    button.item { width: 100%; text-align: left; background: none; border: 0; font: inherit; color: inherit; }
  `],
})
export class AparatoPage {
  private route = inject(ActivatedRoute);
  private id = Number(this.route.snapshot.paramMap.get('id'));
  private casa = inject(CasaService);
  private store = inject(StoreService);
  panel = inject(PanelService);
  d = signal<CasaDevice | null>(null);
  busy = signal(false);
  program = signal<Program | null>(null);
  opts = signal<Record<string, number | string>>({});
  finishAt = signal('');
  cmd = signal<{ status: CommandStatus; at: number } | null>(null);
  private now = signal(Date.now());

  icon = computed(() => KIND_ICON[this.d()?.kind ?? 'washer']);
  read = computed(() => (this.d() ? readout(this.d()!) : ''));
  seen = computed(() => (this.now(), this.d()?.last_seen_at ? timeAgo(this.d()!.last_seen_at) : 'cargando…'));
  programs = computed(() => this.d()?.capabilities?.programs ?? []);
  running = computed(() => ['en_marcha', 'pausado', 'programado'].includes(this.d()?.state.phase ?? ''));
  /** Por qué no se puede iniciar (RN-005). */
  blocker = computed(() => {
    const s = this.d()?.state;
    if (!s) return null;
    if (s.door_open) return 'La puerta está abierta: ciérrala para poder iniciar.';
    if (s.remote_start_allowed === false) return 'Inicio remoto desactivado: actívalo en el propio aparato (botón de inicio remoto) y vuelve aquí.';
    return null;
  });

  constructor() {
    const tick = () => { this.now.set(Date.now()); this.load(); };
    queueMicrotask(tick);
    const stop = this.casa.watch(tick);
    inject(DestroyRef).onDestroy(stop);
  }

  private async load() {
    try {
      const d = await this.casa.detail(this.id);
      this.d.set(d);
      this.casa.patch(d);
      if (!this.program() && d.capabilities?.programs?.length) this.pick(d.capabilities.programs[0]);
    } catch (e) {
      this.store.toast(casaError(e));
    }
  }

  pick(p: Program) {
    this.program.set(p);
    this.opts.set(Object.fromEntries(p.options.map((o) => [o.id, o.default ?? o.values[0]])));
  }

  setOpt(id: string, v: number | string) { this.opts.update((o) => ({ ...o, [id]: v })); }
  dur(min: number) { return duration(min); }

  cmdLabel(c: { status: CommandStatus }) {
    return { enviando: 'enviando…', confirmada: 'hecho', fallida: 'fallida', no_confirmada: 'sin confirmar por el aparato' }[c.status];
  }

  /** Iniciar pide confirmación con un resumen (RN-006). */
  start() {
    const d = this.d(), p = this.program();
    if (!d || !p) return;
    const opts = Object.entries(this.opts()).map(([k, v]) => `${v}${p.options.find((o) => o.id === k)?.unit ?? ''}`).join(' · ');
    const when = this.finishAt() ? ` · termina a las ${this.finishAt()}` : p.duration_min ? ` · ${duration(p.duration_min)}` : '';
    if (!confirm(`${d.name} · ${p.label}${opts ? ' · ' + opts : ''}${when}\n\n¿Iniciar?`)) return;
    this.act('start_program', { program: p.id, options: this.opts(), finish_at: this.finishAt() || null });
  }

  stop() {
    if (!confirm(`¿Detener ${this.d()?.name}? El programa se cancela.`)) return;
    this.act('stop');
  }

  async act(action: string, params: Record<string, unknown> = {}) {
    const d = this.d();
    if (!d) return;
    this.busy.set(true);
    this.cmd.set({ status: 'enviando', at: Date.now() });
    try {
      const st = await this.casa.send(d.id, action, params, this.panel.active() ? 'panel' : 'app');
      this.cmd.set({ status: st, at: Date.now() });
      const fresh = this.casa.devices().find((x) => x.id === d.id);
      if (fresh) this.d.set({ ...d, ...fresh, capabilities: d.capabilities });
    } catch (e) {
      this.cmd.set({ status: 'fallida', at: Date.now() });
      this.store.toast(casaError(e));
    } finally {
      this.busy.set(false);
      this.load();
    }
  }
}
