import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CasaCommand, CasaDevice, CasaProvider, CasaStatus, CommandStatus } from './models';
import { StoreService } from './store.service';

const BASE = '/api/casa';
const POLL_MS = 15_000; // estado de los aparatos mientras la pantalla está visible (spec RNF-009)
const CONFIRM_MS = 10_000; // una orden sin reflejo en 10 s queda «no confirmada» (RN-007)

/** Texto fijo por código de error del backend (spec 05-api). */
const ERRORS: Record<string, string> = {
  remote_start_disabled: 'Inicio remoto desactivado: actívalo en el aparato y vuelve a intentarlo.',
  door_open: 'La puerta está abierta: ciérrala y vuelve a intentarlo.',
  busy: 'Ya hay una orden en curso para este aparato.',
  not_supported: 'Este aparato no admite esa acción.',
  provider_unavailable: 'El fabricante no responde ahora mismo.',
  token_expired: 'Hay que volver a conectar este proveedor (Ajustes → Casa).',
  timeout: 'El fabricante tarda demasiado en responder.',
  casa_inactiva: 'Casa no está activada en esta instalación.',
};

export function casaError(e: unknown): string {
  const d = (e as HttpErrorResponse)?.error?.detail;
  if (d && typeof d === 'object' && 'code' in d) return ERRORS[d.code as string] ?? d.message ?? 'Algo ha fallado';
  if (typeof d === 'string') return d;
  return 'Sin conexión con el servidor';
}

/** Estado de Casa: aparatos (con caché para pintar al instante), órdenes y conexiones. */
@Injectable({ providedIn: 'root' })
export class CasaService {
  private http = inject(HttpClient);
  private store = inject(StoreService);

  devices = signal<CasaDevice[]>(this.store.cached<CasaDevice[]>('casa') ?? []);
  loaded = signal(this.store.cached('casa') !== undefined);
  updatedAt = signal<number | null>(null);
  status = signal<CasaStatus | null>(null);

  async load(refresh = true) {
    try {
      const list = await firstValueFrom(this.http.get<CasaDevice[]>(`${BASE}/devices${refresh ? '?refresh=1' : ''}`));
      this.devices.set(this.store.remember('casa', list));
      this.updatedAt.set(Date.now());
    } finally {
      this.loaded.set(true);
    }
  }

  loadStatus() {
    this.http.get<CasaStatus>(`${BASE}/status`).subscribe({ next: (s) => this.status.set(s), error: () => {} });
  }

  detail(id: number) {
    return firstValueFrom(this.http.get<CasaDevice>(`${BASE}/devices/${id}`));
  }

  /** Sondeo mientras la pantalla está visible; se para solo en segundo plano. Devuelve cómo pararlo. */
  watch(tick: () => void): () => void {
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => { stop(); timer = setInterval(tick, POLL_MS); };
    const stop = () => { if (timer) clearInterval(timer); timer = undefined; };
    const onVis = () => { if (document.visibilityState === 'visible') { tick(); start(); } else stop(); };
    document.addEventListener('visibilitychange', onVis);
    if (document.visibilityState === 'visible') start();
    return () => { stop(); document.removeEventListener('visibilitychange', onVis); };
  }

  /**
   * Envía una orden y espera a que el aparato la refleje (hasta 10 s). Nunca da por hecho el
   * éxito: devuelve el estado real de la orden y deja el aparato actualizado en `devices`.
   */
  async send(id: number, action: string, params: Record<string, unknown> = {}, source = 'app'): Promise<CommandStatus> {
    const res = await firstValueFrom(this.http.post<{ command_id: number; status: CommandStatus; device: CasaDevice }>(
      `${BASE}/devices/${id}/commands`, { action, params, source }));
    this.patch(res.device);
    if (res.status !== 'enviando') return res.status;
    const until = Date.now() + CONFIRM_MS + 1500;
    while (Date.now() < until) {
      await new Promise((r) => setTimeout(r, 1500));
      const d = await this.detail(id);
      this.patch(d);
      const c = d.last_command;
      if (c && c.id === res.command_id && c.status !== 'enviando') return c.status;
    }
    return 'no_confirmada';
  }

  patch(d: CasaDevice) {
    const { capabilities, last_command, ...plain } = d;
    void capabilities; void last_command;
    this.devices.update((list) => {
      const next = list.some((x) => x.id === d.id) ? list.map((x) => (x.id === d.id ? { ...x, ...plain } : x)) : [...list, plain];
      return this.store.remember('casa', next);
    });
  }

  history(limit = 20) {
    return this.http.get<CasaCommand[]>(`${BASE}/history?limit=${limit}`);
  }

  providers() {
    return this.http.get<CasaProvider[]>(`${BASE}/providers`);
  }

  connect(provider: string, body: Record<string, unknown> = {}) {
    return this.http.post<{ status: string; devices: number }>(`${BASE}/providers/${provider}/connect`, body);
  }

  disconnect(provider: string) {
    return this.http.delete(`${BASE}/providers/${provider}`);
  }

  rename(id: number, name: string) {
    return this.http.patch<CasaDevice>(`${BASE}/devices/${id}`, { name });
  }
}

/** Lectura corta del estado de un aparato, en el tono de la app («En marcha · quedan 42 min»). */
export function readout(d: CasaDevice): string {
  const s = d.state || {};
  if (d.kind === 'washer' || d.kind === 'dishwasher') {
    const prog = s.program_label ? ` · ${s.program_label}` : '';
    switch (s.phase) {
      case 'en_marcha': return `En marcha${prog} · quedan ${duration(s.remaining_min)}`;
      case 'pausado': return `En pausa${prog}`;
      case 'programado': return `Programado${prog}${s.finish_at ? ' · termina a las ' + s.finish_at : ''}`;
      case 'terminado': return 'Terminado';
      case 'error': return 'Error en el aparato';
      case 'apagado': return 'Apagado';
      default: return s.door_open ? 'Listo · puerta abierta' : 'Listo';
    }
  }
  if (d.kind === 'tv') {
    if (!s.power) return 'Apagada';
    return `Encendida · ${s.input ?? 'TV'} · vol ${s.volume ?? '—'}${s.muted ? ' · silencio' : ''}`;
  }
  if (s.playing && s.title) return `${s.title} · ${s.artist ?? ''}`.replace(/ · $/, '');
  return s.title ? `En pausa · ${s.title}` : 'Sin música';
}

export function duration(min: number | null | undefined): string {
  if (min == null) return '—';
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}

export function isRunning(d: CasaDevice): boolean {
  const s = d.state || {};
  return ['en_marcha', 'pausado', 'programado'].includes(s.phase ?? '') || !!s.playing || (d.kind === 'tv' && !!s.power);
}
