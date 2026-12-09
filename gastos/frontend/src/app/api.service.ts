import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  Account,
  Category,
  Consent,
  Dashboard,
  Institution,
  MonthTotal,
  Transaction,
} from './models';

const BASE = '/api';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);

  health() {
    return this.http.get<{ ok: boolean; gocardless_configurado: boolean; base_datos: string }>(
      `${BASE}/health`,
    );
  }

  // Dashboard
  dashboard(desde?: string, hasta?: string): Observable<Dashboard> {
    let q = '';
    const params: string[] = [];
    if (desde) params.push(`desde=${desde}`);
    if (hasta) params.push(`hasta=${hasta}`);
    if (params.length) q = '?' + params.join('&');
    return this.http.get<Dashboard>(`${BASE}/dashboard${q}`);
  }

  mensual(meses = 6): Observable<MonthTotal[]> {
    return this.http.get<MonthTotal[]>(`${BASE}/dashboard/mensual?meses=${meses}`);
  }

  // Transacciones
  transactions(filters: Record<string, string> = {}): Observable<Transaction[]> {
    const q = Object.entries(filters)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('&');
    return this.http.get<Transaction[]>(`${BASE}/transactions${q ? '?' + q : ''}`);
  }

  pendientes(): Observable<Transaction[]> {
    return this.http.get<Transaction[]>(`${BASE}/transactions/pendientes`);
  }

  assign(txnId: number, categoryId: number, learn = true): Observable<Transaction> {
    return this.http.post<Transaction>(`${BASE}/transactions/${txnId}/assign`, {
      category_id: categoryId,
      learn,
    });
  }

  unassign(txnId: number): Observable<Transaction> {
    return this.http.post<Transaction>(`${BASE}/transactions/${txnId}/unassign`, {});
  }

  // Categorías
  categories(): Observable<Category[]> {
    return this.http.get<Category[]>(`${BASE}/categories`);
  }

  createCategory(c: Partial<Category>): Observable<Category> {
    return this.http.post<Category>(`${BASE}/categories`, c);
  }

  deleteCategory(id: number) {
    return this.http.delete(`${BASE}/categories/${id}`);
  }

  // Bancos
  institutions(country = 'ES'): Observable<Institution[]> {
    return this.http.get<Institution[]>(`${BASE}/banks/institutions?country=${country}`);
  }

  connect(institutionId: string, institutionName: string) {
    return this.http.post<{ requisition_id: string; link: string }>(`${BASE}/banks/connect`, {
      institution_id: institutionId,
      institution_name: institutionName,
    });
  }

  callback(requisitionId: string): Observable<Account[]> {
    return this.http.post<Account[]>(`${BASE}/banks/callback/${requisitionId}`, {});
  }

  accounts(): Observable<Account[]> {
    return this.http.get<Account[]>(`${BASE}/banks/accounts`);
  }

  sync() {
    return this.http.post<{ nuevos: number; errores: unknown[] }>(`${BASE}/banks/sync`, {});
  }

  consents(): Observable<Consent[]> {
    return this.http.get<Consent[]>(`${BASE}/banks/consents`);
  }

  // Enable Banking
  ebStatus() {
    return this.http.get<{ configured: boolean; application_id: string }>(`${BASE}/eb/status`);
  }

  ebAspsps(country = 'ES'): Observable<EbAspsp[]> {
    return this.http.get<EbAspsp[]>(`${BASE}/eb/aspsps?country=${country}`);
  }

  ebConnect(aspspName: string, country = 'ES') {
    return this.http.post<{ url: string; authorization_id: string; state: string }>(
      `${BASE}/eb/connect`,
      { aspsp_name: aspspName, country },
    );
  }

  ebCallback(code: string, state = ''): Observable<Account[]> {
    return this.http.post<Account[]>(`${BASE}/eb/callback`, { code, state });
  }

  ebSync() {
    return this.http.post<{ nuevos: number; errores: { account: string; error: string }[]; omitidas?: number }>(`${BASE}/eb/sync`, {});
  }

  // Importar CSV
  importCsv(source: string, file: File): Observable<ImportResult> {
    const fd = new FormData();
    fd.append('source', source);
    fd.append('file', file);
    return this.http.post<ImportResult>(`${BASE}/import/csv`, fd);
  }
}

export interface EbAspsp {
  name: string;
  country: string;
  logo: string;
  sandbox?: boolean;
}

export interface ImportResult {
  fuente: string;
  total_filas: number;
  importados: number;
  duplicados: number;
  pendientes: number;
}
