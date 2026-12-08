import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { DataSource, DataSourceCreate, DataSourceUpdate } from '../models/source.model';
import { ModeService } from './mode.service';

@Injectable({
  providedIn: 'root',
})
export class SourceService {
  private readonly http = inject(HttpClient);
  private readonly modeService = inject(ModeService);
  private readonly baseUrl = `${environment.apiUrl}/sources`;

  getSources(skip = 0, limit = 100, isActive?: boolean): Observable<DataSource[]> {
    if (this.modeService.isDemo()) {
      let filtered = this.modeService.demoSources;
      if (isActive !== undefined) {
        filtered = filtered.filter((s) => s.is_active === isActive);
      }
      return of(filtered.slice(skip, skip + limit));
    }

    let params = new HttpParams().set('skip', skip).set('limit', limit);
    if (isActive !== undefined) {
      params = params.set('is_active', isActive);
    }
    return this.http.get<DataSource[]>(this.baseUrl, { params });
  }

  getSource(id: number): Observable<DataSource> {
    if (this.modeService.isDemo()) {
      const found = this.modeService.demoSources.find((s) => s.id === id);
      return of(found || this.modeService.demoSources[0]);
    }
    return this.http.get<DataSource>(`${this.baseUrl}/${id}`);
  }

  createSource(data: DataSourceCreate): Observable<DataSource> {
    if (this.modeService.isDemo()) {
      const created: DataSource = {
        id: Math.max(...this.modeService.demoSources.map((s) => s.id), 100) + 1,
        name: data.name,
        source_type: data.source_type,
        validation_config: data.validation_config || null,
        is_active: true,
        created_at: new Date().toISOString(),
      };
      return of(created);
    }
    return this.http.post<DataSource>(this.baseUrl, data);
  }

  updateSource(id: number, data: DataSourceUpdate): Observable<DataSource> {
    if (this.modeService.isDemo()) {
      const existing = this.modeService.demoSources.find((s) => s.id === id) || this.modeService.demoSources[0];
      const updated: DataSource = {
        ...existing,
        name: data.name ?? existing.name,
        validation_config: data.validation_config !== undefined ? data.validation_config : existing.validation_config,
      };
      return of(updated);
    }
    return this.http.patch<DataSource>(`${this.baseUrl}/${id}`, data);
  }

  activateSource(id: number): Observable<DataSource> {
    if (this.modeService.isDemo()) {
      const existing = this.modeService.demoSources.find((s) => s.id === id) || this.modeService.demoSources[0];
      return of({ ...existing, is_active: true });
    }
    return this.http.patch<DataSource>(`${this.baseUrl}/${id}/activate`, {});
  }

  deactivateSource(id: number): Observable<DataSource> {
    if (this.modeService.isDemo()) {
      const existing = this.modeService.demoSources.find((s) => s.id === id) || this.modeService.demoSources[0];
      return of({ ...existing, is_active: false });
    }
    return this.http.patch<DataSource>(`${this.baseUrl}/${id}/deactivate`, {});
  }
}
