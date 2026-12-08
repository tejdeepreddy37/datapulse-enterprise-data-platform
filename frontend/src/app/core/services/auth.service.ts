import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { User, LoginCredentials, RegisterData, TokenResponse } from '../models/auth.model';
import { ModeService } from './mode.service';

const TOKEN_KEY = 'datapulse_auth_token';
const USER_KEY = 'datapulse_auth_user';

const DEFAULT_DEMO_USER: User = {
  id: 1,
  email: 'admin@datapulse.io',
  full_name: 'Principal Architect',
  role: 'admin',
  is_active: true,
  created_at: '2026-11-20T10:00:00Z',
};

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly modeService = inject(ModeService);

  private readonly baseUrl = `${environment.apiUrl}/auth`;

  readonly token = signal<string | null>(this.getInitialToken());
  readonly currentUser = signal<User | null>(this.getInitialUser());
  readonly isAuthenticated = computed(() => !!this.currentUser());
  readonly isLoading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  constructor() {
    // If running in Demo Mode and no user is stored, provide the default architect user
    if (!this.currentUser() && this.modeService.isDemo()) {
      this.setDemoUser();
    }
  }

  private getInitialToken(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  }

  private getInitialUser(): User | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  setDemoUser(): void {
    const demoToken = 'mock_demo_jwt_token_datapulse_enterprise_access';
    this.token.set(demoToken);
    this.currentUser.set(DEFAULT_DEMO_USER);
    try {
      localStorage.setItem(TOKEN_KEY, demoToken);
      localStorage.setItem(USER_KEY, JSON.stringify(DEFAULT_DEMO_USER));
    } catch {
      // Storage access gracefully handled
    }
  }

  login(credentials: LoginCredentials): Observable<TokenResponse> {
    this.isLoading.set(true);
    this.error.set(null);

    // If Demo Mode or PostgreSQL is unavailable, support simulated instant authentication
    if (this.modeService.isDemo()) {
      const demoUser: User = {
        ...DEFAULT_DEMO_USER,
        email: credentials.email || DEFAULT_DEMO_USER.email,
        full_name: credentials.email === DEFAULT_DEMO_USER.email ? DEFAULT_DEMO_USER.full_name : 'Pipeline Operator',
      };
      const response: TokenResponse = {
        access_token: 'mock_demo_jwt_token_session',
        token_type: 'bearer',
        user: demoUser,
      };

      this.token.set(response.access_token);
      this.currentUser.set(response.user);
      try {
        localStorage.setItem(TOKEN_KEY, response.access_token);
        localStorage.setItem(USER_KEY, JSON.stringify(response.user));
      } catch {}
      this.isLoading.set(false);
      return of(response);
    }

    // Live Mode authentication against FastAPI backend
    return this.http.post<TokenResponse>(`${this.baseUrl}/login`, credentials).pipe(
      tap((res) => {
        this.token.set(res.access_token);
        this.currentUser.set(res.user);
        try {
          localStorage.setItem(TOKEN_KEY, res.access_token);
          localStorage.setItem(USER_KEY, JSON.stringify(res.user));
        } catch {}
        this.isLoading.set(false);
      }),
      catchError((err) => {
        this.isLoading.set(false);
        const detail = err.error?.detail || 'Authentication failed. Please verify your credentials.';
        this.error.set(detail);
        return throwError(() => err);
      })
    );
  }

  register(data: RegisterData): Observable<TokenResponse> {
    this.isLoading.set(true);
    this.error.set(null);

    if (this.modeService.isDemo()) {
      const newUser: User = {
        id: Math.floor(Math.random() * 1000) + 10,
        email: data.email,
        full_name: data.full_name,
        role: (data.role as 'operator' | 'analyst' | 'admin') || 'operator',
        is_active: true,
        created_at: new Date().toISOString(),
      };
      const response: TokenResponse = {
        access_token: 'mock_demo_jwt_token_session',
        token_type: 'bearer',
        user: newUser,
      };

      this.token.set(response.access_token);
      this.currentUser.set(response.user);
      try {
        localStorage.setItem(TOKEN_KEY, response.access_token);
        localStorage.setItem(USER_KEY, JSON.stringify(response.user));
      } catch {}
      this.isLoading.set(false);
      return of(response);
    }

    return this.http.post<TokenResponse>(`${this.baseUrl}/register`, data).pipe(
      tap((res) => {
        this.token.set(res.access_token);
        this.currentUser.set(res.user);
        try {
          localStorage.setItem(TOKEN_KEY, res.access_token);
          localStorage.setItem(USER_KEY, JSON.stringify(res.user));
        } catch {}
        this.isLoading.set(false);
      }),
      catchError((err) => {
        this.isLoading.set(false);
        const detail = err.error?.detail || 'Registration failed. Please check your information.';
        this.error.set(detail);
        return throwError(() => err);
      })
    );
  }

  logout(): void {
    const token = this.token();
    if (token && !this.modeService.isDemo()) {
      this.http.post(`${this.baseUrl}/logout`, {}).pipe(catchError(() => of(null))).subscribe();
    }

    this.token.set(null);
    this.currentUser.set(null);
    this.error.set(null);
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch {}

    this.router.navigate(['/login']);
  }
}
