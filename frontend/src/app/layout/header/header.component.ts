import { Component, inject, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, NavigationEnd } from '@angular/router';
import { Subscription, interval, filter } from 'rxjs';
import { HealthService } from '../../core/services/health.service';
import { ThemeService } from '../../core/services/theme.service';
import { ModeService } from '../../core/services/mode.service';
import { AuthService } from '../../core/services/auth.service';
import { DatabaseHealthResponse, HealthResponse } from '../../core/models/health.model';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [CommonModule],
  template: `
    <header class="app-header">
      <div class="header-left">
        <button class="mobile-toggle-btn" (click)="toggleMobileSidebar()" aria-label="Toggle Navigation">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="3" y1="12" x2="21" y2="12"></line>
            <line x1="3" y1="6" x2="21" y2="6"></line>
            <line x1="3" y1="18" x2="21" y2="18"></line>
          </svg>
        </button>

        <nav class="breadcrumb-nav">
          <span class="breadcrumb-item">DataPulse</span>
          <span class="breadcrumb-separator">/</span>
          <span class="breadcrumb-item">Supply Chain Intelligence</span>
          <span class="breadcrumb-separator">/</span>
          <span class="env-badge-dev">DEV</span>
          <span class="breadcrumb-chevron">›</span>
          <span class="breadcrumb-current">{{ currentPage }}</span>
        </nav>
      </div>

      <div class="header-right">
        <!-- Mode Switcher (Demo vs Live) -->
        <button
          class="mode-pill-btn"
          [class.mode-demo]="modeService.isDemo()"
          [class.mode-live]="!modeService.isDemo()"
          (click)="modeService.toggleMode()"
          [title]="modeService.isDemo() ? 'Switch to LIVE MODE (queries real backend & database)' : 'Switch to DEMO MODE (interactive supply chain walkthrough)'"
        >
          <svg *ngIf="modeService.isDemo()" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
            <line x1="12" y1="9" x2="12" y2="13"></line>
            <line x1="12" y1="17" x2="12.01" y2="17"></line>
          </svg>
          <svg *ngIf="!modeService.isDemo()" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline>
          </svg>
          <span class="mode-text">{{ modeService.isDemo() ? 'DEMO MODE' : 'LIVE MODE' }}</span>
        </button>

        <!-- Infrastructure Health Telemetry (Demo Mode) -->
        <div class="health-cluster" *ngIf="modeService.isDemo()">
          <div class="status-pill warning" title="FastAPI endpoint calls simulated deterministically">
            <span class="status-dot dot-warning"></span>
            <span>API: SIMULATED</span>
          </div>
          <div class="status-pill warning" title="Database storage layer simulated safely in-memory">
            <span class="status-dot dot-warning"></span>
            <span>STORAGE: SIMULATED</span>
          </div>
        </div>

        <!-- Infrastructure Health Telemetry (Live Mode) -->
        <div class="health-cluster" *ngIf="!modeService.isDemo()">
          <div
            class="status-pill"
            [class.success]="apiStatus?.status === 'healthy'"
            [class.danger]="apiStatus?.status !== 'healthy'"
            [title]="apiStatus?.status === 'healthy' ? 'FastAPI Core: Operational' : 'FastAPI Core: Unreachable'"
          >
            <span class="status-dot" [class.dot-success]="apiStatus?.status === 'healthy'" [class.dot-danger]="apiStatus?.status !== 'healthy'"></span>
            <span>API: {{ apiStatus?.status === 'healthy' ? 'ONLINE' : 'OFFLINE' }}</span>
          </div>

          <div
            class="status-pill"
            [class.success]="dbStatus?.database === 'connected'"
            [class.danger]="dbStatus?.database !== 'connected'"
            [title]="dbStatus?.database === 'connected' ? 'PostgreSQL: Connected & Ready' : 'PostgreSQL: Unavailable (Persistence Paused)'"
          >
            <span class="status-dot" [class.dot-success]="dbStatus?.database === 'connected'" [class.dot-danger]="dbStatus?.database !== 'connected'"></span>
            <span>STORAGE: {{ dbStatus?.database === 'connected' ? 'CONNECTED' : 'OFFLINE' }}</span>
          </div>
        </div>

        <!-- Theme Switcher -->
        <button
          class="theme-circle-btn"
          (click)="themeService.toggleTheme()"
          [title]="themeService.currentTheme() === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'"
          aria-label="Toggle Theme"
        >
          <svg *ngIf="themeService.currentTheme() === 'light'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
          </svg>
          <svg *ngIf="themeService.currentTheme() === 'dark'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="5"></circle>
            <line x1="12" y1="1" x2="12" y2="3"></line>
            <line x1="12" y1="21" x2="12" y2="23"></line>
            <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
            <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
            <line x1="1" y1="12" x2="3" y2="12"></line>
            <line x1="21" y1="12" x2="23" y2="12"></line>
            <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
            <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
          </svg>
        </button>

        <!-- API Interactive Docs -->
        <a href="/docs" target="_blank" class="docs-btn" title="View OpenAPI Specifications & Interactive Swagger">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
            <polyline points="14 2 14 8 20 8"></polyline>
            <line x1="16" y1="13" x2="8" y2="13"></line>
            <line x1="16" y1="17" x2="8" y2="17"></line>
            <polyline points="10 9 9 9 8 9"></polyline>
          </svg>
          <span>Docs</span>
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
            <polyline points="15 3 21 3 21 9"></polyline>
            <line x1="10" y1="14" x2="21" y2="3"></line>
          </svg>
        </a>

        <!-- User Profile & Session Controls -->
        <div class="user-profile-cluster">
          <div
            class="user-avatar"
            [title]="'Signed in as ' + (authService.currentUser()?.full_name || 'Principal Architect') + ' (' + (authService.currentUser()?.email || 'admin@datapulse.io') + ')'"
          >
            {{ getUserInitials() }}
          </div>
          <div class="user-meta-text">
            <span class="user-name">{{ authService.currentUser()?.full_name || 'Principal Architect' }}</span>
            <span class="user-role">{{ (authService.currentUser()?.role || 'admin') | uppercase }}</span>
          </div>
          <button class="logout-btn" (click)="authService.logout()" title="Sign out of DataPulse">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
              <polyline points="16 17 21 12 16 7"></polyline>
              <line x1="21" y1="12" x2="9" y2="12"></line>
            </svg>
            <span>Exit</span>
          </button>
        </div>
      </div>
    </header>
  `,
  styles: [`
    .app-header {
      height: var(--header-height);
      background-color: var(--bg-surface-glass);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      border-bottom: 1px solid var(--border-subtle);
      box-shadow: 0 1px 12px rgba(180, 205, 230, 0.15);
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 24px;
      position: sticky;
      top: 0;
      z-index: 100;
      transition: background-color 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
    }
    .header-left {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .mobile-toggle-btn {
      display: none;
      background: none;
      border: none;
      cursor: pointer;
      color: var(--text-muted);
      padding: 4px;
    }
    @media (max-width: 768px) {
      .mobile-toggle-btn {
        display: inline-flex;
      }
    }
    .breadcrumb-nav {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
    }
    .breadcrumb-item {
      color: var(--text-muted);
      font-weight: 500;
    }
    .breadcrumb-separator {
      color: var(--border-default);
      font-weight: 400;
    }
    .env-badge-dev {
      font-size: 9px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: var(--radius-xs);
      background: var(--status-success-bg);
      color: var(--status-success-text);
      border: 1px solid var(--status-success-border);
      letter-spacing: 0.05em;
    }
    .breadcrumb-chevron {
      color: var(--text-muted);
      font-size: 13px;
      margin: 0 2px;
    }
    .breadcrumb-current {
      color: var(--text-primary);
      font-weight: 600;
      letter-spacing: -0.01em;
    }
    .header-right {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .health-cluster {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .mode-pill-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 12px;
      border-radius: var(--radius-full);
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.18s cubic-bezier(0.16, 1, 0.3, 1);
      letter-spacing: 0.04em;
    }
    .mode-pill-btn.mode-demo {
      background-color: var(--status-warning-bg);
      border: 1px solid var(--status-warning-border);
      color: var(--status-warning-text);
      box-shadow: 0 1px 3px rgba(245, 158, 11, 0.15);
    }
    .mode-pill-btn.mode-demo:hover {
      opacity: 0.92;
      transform: translateY(-1px);
    }
    .mode-pill-btn.mode-live {
      background-color: var(--status-success-bg);
      border: 1px solid var(--status-success-border);
      color: var(--status-success-text);
      box-shadow: 0 1px 3px rgba(16, 185, 129, 0.15);
    }
    .mode-pill-btn.mode-live:hover {
      opacity: 0.92;
      transform: translateY(-1px);
    }
    .status-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: var(--radius-full);
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.02em;
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
    }
    .status-pill.warning {
      background-color: var(--status-warning-bg);
      border: 1px solid var(--status-warning-border);
      color: var(--status-warning-text);
    }
    .status-pill.success {
      background-color: var(--status-success-bg);
      border: 1px solid var(--status-success-border);
      color: var(--status-success-text);
    }
    .status-pill.danger {
      background-color: var(--status-error-bg);
      border: 1px solid var(--status-error-border);
      color: var(--status-error-text);
    }
    .status-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
    }
    .dot-warning { background-color: #f59e0b; }
    .dot-success { background-color: #10b981; box-shadow: 0 0 6px rgba(16, 185, 129, 0.6); }
    .dot-danger { background-color: #ef4444; }

    .theme-circle-btn {
      width: 32px;
      height: 32px;
      border-radius: var(--radius-full);
      background-color: var(--bg-surface-glass);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      border: 1px solid var(--border-default);
      color: var(--text-secondary);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.18s cubic-bezier(0.16, 1, 0.3, 1);
      box-shadow: var(--shadow-xs);
    }
    .theme-circle-btn:hover {
      background-color: var(--bg-hover);
      color: var(--accent-primary);
      border-color: var(--border-strong);
      transform: translateY(-1px);
    }
    .docs-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 5px 11px;
      background-color: var(--bg-surface-glass);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      border: 1px solid var(--border-default);
      border-radius: var(--radius-sm);
      color: var(--text-secondary);
      font-size: 12px;
      font-weight: 500;
      text-decoration: none;
      transition: all 0.18s cubic-bezier(0.16, 1, 0.3, 1);
      box-shadow: var(--shadow-xs);
    }
    .docs-btn:hover {
      background-color: var(--bg-hover);
      border-color: var(--border-strong);
      color: var(--accent-primary);
      transform: translateY(-1px);
    }
    .user-profile-cluster {
      display: flex;
      align-items: center;
      gap: 8px;
      padding-left: 6px;
      border-left: 1px solid var(--border-default);
    }
    .user-avatar {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: linear-gradient(135deg, rgba(200, 230, 245, 0.95) 0%, rgba(232, 228, 248, 0.95) 100%);
      color: #0369a1;
      border: 1px solid rgba(186, 220, 243, 0.85);
      font-size: 11.5px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      user-select: none;
      box-shadow: var(--shadow-xs);
      cursor: default;
    }
    [data-theme='dark'] .user-avatar {
      background: linear-gradient(135deg, rgba(14, 165, 233, 0.35) 0%, rgba(139, 92, 246, 0.35) 100%);
      color: #38bdf8;
      border-color: rgba(56, 189, 248, 0.4);
    }
    .user-meta-text {
      display: flex;
      flex-direction: column;
      line-height: 1.15;
    }
    @media (max-width: 900px) {
      .user-meta-text {
        display: none;
      }
    }
    .user-name {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-primary);
      white-space: nowrap;
    }
    .user-role {
      font-size: 9.5px;
      font-weight: 700;
      color: var(--text-muted);
      letter-spacing: 0.04em;
    }
    .logout-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 8px;
      background: none;
      border: 1px solid var(--border-default);
      border-radius: var(--radius-xs);
      color: var(--text-secondary);
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .logout-btn:hover {
      background: rgba(239, 68, 68, 0.08);
      border-color: rgba(239, 68, 68, 0.25);
      color: #DC2626;
    }
  `],
})
export class HeaderComponent implements OnInit, OnDestroy {
  readonly healthService = inject(HealthService);
  readonly themeService = inject(ThemeService);
  readonly modeService = inject(ModeService);
  readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);

  apiStatus: HealthResponse | null = null;
  dbStatus: DatabaseHealthResponse | null = null;
  currentGroup = 'Workspace';
  currentPage = 'Overview';

  private healthSub?: Subscription;
  private routerSub?: Subscription;

  getUserInitials(): string {
    const user = this.authService.currentUser();
    if (!user || !user.full_name) return 'PA';
    const parts = user.full_name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  ngOnInit(): void {
    this.checkHealth();
    this.healthSub = interval(30000).subscribe(() => this.checkHealth());

    this.updateBreadcrumbs(this.router.url);
    this.routerSub = this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe((e) => this.updateBreadcrumbs((e as NavigationEnd).urlAfterRedirects));

    this.modeService.mode$.subscribe(() => this.checkHealth());
  }

  ngOnDestroy(): void {
    this.healthSub?.unsubscribe();
    this.routerSub?.unsubscribe();
  }

  toggleMobileSidebar(): void {
    document.body.classList.toggle('sidebar-mobile-open');
  }

  private updateBreadcrumbs(url: string): void {
    const cleanUrl = url.split('?')[0];
    switch (cleanUrl) {
      case '/overview':
      case '/':
        this.currentGroup = 'Workspace';
        this.currentPage = 'Overview';
        break;
      case '/sources':
        this.currentGroup = 'Workspace';
        this.currentPage = 'Data Sources';
        break;
      case '/ingestion':
        this.currentGroup = 'Workspace';
        this.currentPage = 'Ingestion Hub';
        break;
      case '/pipeline':
        this.currentGroup = 'Pipelines & Operations';
        this.currentPage = 'Pipeline Monitor';
        break;
      case '/batches':
        this.currentGroup = 'Pipelines & Operations';
        this.currentPage = 'Pipeline Runs / Batch History';
        break;
      case '/data-quality':
        this.currentGroup = 'Pipelines & Operations';
        this.currentPage = 'Data Quality';
        break;
      case '/bronze':
        this.currentGroup = 'Data Explorer';
        this.currentPage = 'Bronze Records';
        break;
      case '/silver':
        this.currentGroup = 'Data Explorer';
        this.currentPage = 'Silver Records';
        break;
      case '/rejected':
        this.currentGroup = 'Data Explorer';
        this.currentPage = 'Rejected Quarantine';
        break;
      case '/lineage':
        this.currentGroup = 'Data Explorer';
        this.currentPage = 'Record Lineage';
        break;
      case '/gold':
        this.currentGroup = 'Data Explorer';
        this.currentPage = 'Gold Analytics & Engine';
        break;
      default:
        this.currentGroup = 'Workspace';
        this.currentPage = 'Overview';
    }
  }

  private checkHealth(): void {
    // Probe API liveness
    this.healthService.getHealth().subscribe({
      next: (res) => {
        this.apiStatus = res;
        this.cdr.markForCheck();
      },
      error: () => {
        this.apiStatus = null;
        this.cdr.markForCheck();
      },
    });

    // Probe PostgreSQL readiness
    this.healthService.getDatabaseHealth().subscribe({
      next: (res) => {
        this.dbStatus = res;
        this.cdr.markForCheck();
      },
      error: () => {
        this.dbStatus = {
          status: 'unhealthy',
          database: 'disconnected',
          timestamp: new Date().toISOString(),
        };
        this.cdr.markForCheck();
      },
    });
  }
}
