import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { HealthResponse, DatabaseHealthResponse } from '../models/health.model';
import { ModeService } from './mode.service';

@Injectable({
  providedIn: 'root',
})
export class HealthService {
  private readonly http = inject(HttpClient);
  private readonly modeService = inject(ModeService);
  private readonly healthUrl = environment.healthUrl;
  private readonly apiUrl = environment.apiUrl;

  getHealth(): Observable<HealthResponse> {
    if (this.modeService.isDemo()) {
      return of({
        status: 'healthy',
        app_name: 'DataPulse Engine (Demo)',
        environment: 'development',
        version: '0.1.0',
        timestamp: '2026-11-15T10:00:00Z',
      });
    }
    return this.http.get<HealthResponse>(this.healthUrl);
  }

  getDatabaseHealth(): Observable<DatabaseHealthResponse> {
    if (this.modeService.isDemo()) {
      return of({
        status: 'healthy',
        database: 'connected',
        timestamp: '2026-11-15T10:00:00Z',
      });
    }
    return this.http.get<DatabaseHealthResponse>(`${this.apiUrl}/health/database`);
  }
}
