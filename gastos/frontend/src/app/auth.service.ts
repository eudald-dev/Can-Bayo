import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, of, tap } from 'rxjs';

const TOKEN_KEY = 'gastos_token';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);

  token = signal<string | null>(localStorage.getItem(TOKEN_KEY));
  authRequired = signal<boolean | null>(null);

  /** Comprueba (una sola vez) si el backend exige contraseña. */
  ensureStatus(): Observable<boolean> {
    if (this.authRequired() !== null) return of(this.authRequired()!);
    return this.http.get<{ auth_required: boolean }>('/api/auth/status').pipe(
      tap((s) => this.authRequired.set(s.auth_required)),
    ) as unknown as Observable<boolean>;
  }

  login(password: string): Observable<{ token: string }> {
    return this.http.post<{ token: string }>('/api/auth/login', { password }).pipe(
      tap((r) => {
        localStorage.setItem(TOKEN_KEY, r.token);
        this.token.set(r.token);
      }),
    );
  }

  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    this.token.set(null);
  }

  /** ¿Puede ver las páginas protegidas? */
  hasAccess(): boolean {
    return this.authRequired() === false || !!this.token();
  }
}
