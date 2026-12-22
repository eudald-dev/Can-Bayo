import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  Account,
  AvisoPrefs,
  Avisos,
  BudgetMode,
  Budgets,
  Category,
  CategoryDetail,
  Consent,
  CuentaPatch,
  Dashboard,
  Dinero,
  MesInforme,
  Institution,
  Matrix,
  Similar,
  MonthTotal,
  Transaction,
} from './models';

const BASE = '/api';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);

  /** Mi dinero (API-015): total, cuentas, evolución y previsión. */
  dinero(): Observable<Dinero> {
    return this.http.get<Dinero>(`${BASE}/dinero`);
  }

  /** Alias, «contar en el total» y saldo de referencia de una cuenta (API-016). */
  patchCuenta(id: string, body: CuentaPatch): Observable<Dinero> {
    return this.http.patch<Dinero>(`${BASE}/dinero/cuentas/${encodeURIComponent(id)}`, body);
  }

  health() {
    return this.http.get<{ ok: boolean; gocardless_configurado: boolean; base_datos: string }>(
      `${BASE}/health`,
    );
  }

  casaStatus() {
    return this.http.get<import('./models').CasaStatus>(`${BASE}/casa/status`);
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

  /** Informe del mes (API-017): días, curvas acumuladas y categorías frente a su media. */
  mes(mes?: string): Observable<MesInforme> {
    return this.http.get<MesInforme>(`${BASE}/dashboard/mes${mes ? '?mes=' + mes : ''}`);
  }

  /** Mes a mes: entradas, salidas y neto de cada categoría en los últimos `meses`. */
  matrix(meses = 6): Observable<Matrix> {
    return this.http.get<Matrix>(`${BASE}/dashboard/matriz?meses=${meses}`);
  }

  /** Todo de una categoría: total, comercios, últimos 6 meses y su límite. */
  categoryDetail(id: number, desde?: string, hasta?: string): Observable<CategoryDetail> {
    const q = [desde && `desde=${desde}`, hasta && `hasta=${hasta}`].filter(Boolean).join('&');
    return this.http.get<CategoryDetail>(`${BASE}/dashboard/categoria/${id}${q ? '?' + q : ''}`);
  }

  // Presupuestos y avisos
  budgets(mes?: string): Observable<Budgets> {
    return this.http.get<Budgets>(`${BASE}/budgets${mes ? '?mes=' + mes : ''}`);
  }

  setBudget(categoryId: number, modo: BudgetMode, valor: number): Observable<Budgets> {
    return this.http.put<Budgets>(`${BASE}/budgets/${categoryId}`, { modo, valor });
  }

  /** Ingresos mensuales de referencia para los límites en %. 0 = la media automática. */
  setBudgetBase(valor: number): Observable<Budgets> {
    return this.http.put<Budgets>(`${BASE}/budgets/base`, { valor });
  }

  pushKey() {
    return this.http.get<{ clave: string; dispositivos: number }>(`${BASE}/push/clave`);
  }

  pushSubscribe(sub: PushSubscriptionJSON) {
    return this.http.post<{ ok: boolean }>(`${BASE}/push/suscribir`, sub);
  }

  pushUnsubscribe(endpoint: string) {
    return this.http.post<{ ok: boolean }>(`${BASE}/push/baja`, { endpoint });
  }

  pushTest() {
    return this.http.post<{ enviados: number }>(`${BASE}/push/prueba`, {});
  }

  /** Centro de avisos (API-018): los últimos y cuántos sin leer. */
  avisos(limit = 50): Observable<Avisos> {
    return this.http.get<Avisos>(`${BASE}/avisos?limit=${limit}`);
  }

  avisosLeidos(ids?: number[]): Observable<{ no_leidos: number }> {
    return this.http.post<{ no_leidos: number }>(`${BASE}/avisos/leidos`, ids ? { ids } : {});
  }

  avisoPrefs(): Observable<AvisoPrefs> {
    return this.http.get<AvisoPrefs>(`${BASE}/avisos/preferencias`);
  }

  setAvisoPrefs(cambios: Record<string, { activo?: boolean; umbral?: number }>): Observable<AvisoPrefs> {
    return this.http.put<AvisoPrefs>(`${BASE}/avisos/preferencias`, cambios);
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

  /** Cuántos movimientos más hay de su comercio. */
  similar(txnId: number, clave?: string): Observable<Similar> {
    const q = clave !== undefined ? `?clave=${encodeURIComponent(clave)}` : '';
    return this.http.get<Similar>(`${BASE}/transactions/${txnId}/similares${q}`);
  }

  /** Todo lo de un comercio a una categoría (ya clasificado o no) y lo aprende. */
  moveMerchant(clave: string, categoryId: number, opts: { aprender?: boolean; solo_pendientes?: boolean } = {}) {
    return this.http.post<{ cambiados: number; comercio: string }>(`${BASE}/transactions/mover-comercio`, {
      clave, category_id: categoryId, ...opts,
    });
  }

  /** Cuántos movimientos contienen un texto (para clasificar los resultados de una búsqueda). */
  matches(texto: string) {
    return this.http.get<{ clave: string; total: number; pendientes: number; generica: boolean }>(
      `${BASE}/transactions/coincidencias?texto=${encodeURIComponent(texto)}`);
  }

  /** Fecha desde la que se guardan movimientos y cuántos hay antes de `desde`. */
  dataStart(desde?: string) {
    return this.http.get<{ desde: string | null; anteriores: number }>(
      `${BASE}/transactions/inicio${desde ? '?desde=' + desde : ''}`);
  }

  /** Guarda solo desde esa fecha: borra lo anterior (no se puede deshacer). */
  setDataStart(desde: string | null) {
    return this.http.put<{ desde: string | null; borrados: number }>(`${BASE}/transactions/inicio`, { desde });
  }

  /** Borra un movimiento (no vuelve al sincronizar). Devuelve lo necesario para deshacerlo. */
  deleteTxn(txnId: number) {
    return this.http.delete<{ ok: boolean; account_id: string; external_id: string }>(`${BASE}/transactions/${txnId}`);
  }

  restoreTxn(ref: { account_id: string; external_id: string }) {
    return this.http.post<{ ok: boolean }>(`${BASE}/transactions/restaurar`, ref);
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
