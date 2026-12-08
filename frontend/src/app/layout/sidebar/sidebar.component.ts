import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

interface NavItem {
  label: string;
  path: string;
  icon: string;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    <aside class="app-sidebar">
      <!-- Brand Area -->
      <div class="sidebar-brand">
        <div class="brand-logo">
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
            <rect width="28" height="28" rx="8" fill="url(#brandGrad)" />
            <path d="M6 15.5L10 11.5L14.5 16L21.5 9" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
            <circle cx="21.5" cy="9" r="1.6" fill="white" />
            <defs>
              <linearGradient id="brandGrad" x1="0" y1="0" x2="28" y2="28" gradientUnits="userSpaceOnUse">
                <stop stop-color="#2563EB" />
                <stop offset="1" stop-color="#1D4ED8" />
              </linearGradient>
            </defs>
          </svg>
        </div>
        <div class="brand-text">
          <span class="brand-name">DataPulse</span>
          <span class="brand-sub">Data Integration & Quality</span>
        </div>
      </div>

      <!-- Workspace Context (Dark Architectural Panel) -->
      <div class="workspace-context">
        <div class="workspace-header">
          <span class="workspace-icon">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
              <polyline points="2 17 12 22 22 17"></polyline>
              <polyline points="2 12 12 17 22 12"></polyline>
            </svg>
          </span>
          <span class="workspace-title">Supply Chain Intelligence</span>
          <span class="env-badge-dev">DEV</span>
        </div>
        <div class="workspace-meta">
          <span class="workspace-schema font-mono">dev_sc_db</span>
        </div>
      </div>

      <!-- Navigation Groups -->
      <div class="sidebar-nav">
        <div *ngFor="let group of navGroups" class="nav-group">
          <div class="group-title">{{ group.title }}</div>
          <nav class="group-items">
            <a
              *ngFor="let item of group.items"
              [routerLink]="item.path"
              routerLinkActive="active"
              class="nav-link"
              (click)="closeMobileSidebar()"
            >
              <span class="nav-icon" [innerHTML]="sanitizeIcon(item.icon)"></span>
              <span class="nav-text">{{ item.label }}</span>
            </a>
          </nav>
        </div>
      </div>

      <!-- Sidebar Footer -->
      <div class="sidebar-footer">
        <div class="footer-badge">
          <span class="pulse-indicator"></span>
          <span>Engine Active</span>
        </div>
        <div class="version-tag">M1 – M6</div>
      </div>
    </aside>
  `,
  styles: [`
    .app-sidebar {
      width: var(--sidebar-width);
      height: 100vh;
      background-color: #0B162C;
      border-right: 1px solid #1E2D4A;
      box-shadow: 4px 0 24px rgba(11, 22, 44, 0.25);
      display: flex;
      flex-direction: column;
      position: sticky;
      top: 0;
      z-index: 150;
      flex-shrink: 0;
      color: #94A3B8;
      transition: background-color 0.2s ease, border-color 0.2s ease;
    }
    .sidebar-brand {
      height: 64px;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 0 18px;
      border-bottom: 1px solid #1E2D4A;
    }
    .brand-logo {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      filter: drop-shadow(0 2px 6px rgba(37, 99, 235, 0.4));
    }
    .brand-text {
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .brand-name {
      font-size: 16px;
      font-weight: 700;
      color: #FFFFFF;
      letter-spacing: -0.025em;
      line-height: 1.2;
    }
    .brand-sub {
      font-size: 10.5px;
      color: #94A3B8;
      font-weight: 500;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-top: 2px;
    }
    .workspace-context {
      margin: 14px 14px 10px 14px;
      padding: 10px 12px;
      background: #172642;
      border: 1px solid #1E2D4A;
      border-radius: var(--radius-md);
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .workspace-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .workspace-icon {
      color: #38BDF8;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .workspace-title {
      font-size: 11.5px;
      font-weight: 600;
      color: #FFFFFF;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex: 1;
    }
    .env-badge-dev {
      font-size: 9px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: var(--radius-xs);
      background: rgba(16, 185, 129, 0.18);
      color: #34D399;
      border: 1px solid rgba(16, 185, 129, 0.35);
      letter-spacing: 0.05em;
      flex-shrink: 0;
    }
    .workspace-meta {
      display: flex;
      align-items: center;
      padding-left: 23px;
    }
    .workspace-schema {
      font-size: 10.5px;
      color: #94A3B8;
    }
    .sidebar-nav {
      flex: 1;
      padding: 10px 10px 14px 10px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .group-title {
      font-size: 10px;
      font-weight: 700;
      color: #64748B;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      padding: 4px 10px;
    }
    .group-items {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .nav-link {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 9px 12px;
      border-radius: var(--radius-sm);
      color: #94A3B8;
      font-size: 13px;
      font-weight: 500;
      text-decoration: none;
      transition: all 0.16s ease;
      position: relative;
      border: 1px solid transparent;
    }
    .nav-link:hover {
      background-color: rgba(255, 255, 255, 0.07);
      color: #FFFFFF;
    }
    .nav-link.active {
      background: rgba(37, 99, 235, 0.22);
      color: #FFFFFF;
      border-color: rgba(37, 99, 235, 0.45);
      box-shadow: 0 2px 8px rgba(37, 99, 235, 0.25);
      font-weight: 600;
    }
    .nav-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 16px;
      height: 16px;
      color: inherit;
      flex-shrink: 0;
    }
    .sidebar-footer {
      padding: 14px 18px;
      border-top: 1px solid #1E2D4A;
      display: flex;
      align-items: center;
      justify-content: space-between;
      background-color: #070E1E;
      font-size: 11px;
    }
    .footer-badge {
      display: flex;
      align-items: center;
      gap: 7px;
      font-weight: 500;
      color: #94A3B8;
    }
    .pulse-indicator {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background-color: #10B981;
      box-shadow: 0 0 8px rgba(16, 185, 129, 0.7);
    }
    .version-tag {
      color: #64748B;
      font-family: 'JetBrains Mono', monospace;
      font-size: 10.5px;
      font-weight: 500;
    }
  `],
})
export class SidebarComponent {
  private sanitizer = inject(DomSanitizer);

  sanitizeIcon(svg: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(svg);
  }

  readonly navGroups: NavGroup[] = [
    {
      title: 'WORKSPACE',
      items: [
        {
          label: 'Overview',
          path: '/overview',
          icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>',
        },
        {
          label: 'Data Sources',
          path: '/sources',
          icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path></svg>',
        },
        {
          label: 'Ingestion Hub',
          path: '/ingestion',
          icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>',
        },
      ],
    },
    {
      title: 'PIPELINES & OPERATIONS',
      items: [
        {
          label: 'Pipeline Monitor',
          path: '/pipeline',
          icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="6" cy="6" r="3"></circle><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="12" r="3"></circle><line x1="8.5" y1="7.5" x2="15.5" y2="10.5"></line><line x1="8.5" y1="16.5" x2="15.5" y2="13.5"></line></svg>',
        },
        {
          label: 'Pipeline Runs / Batch History',
          path: '/batches',
          icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>',
        },
        {
          label: 'Data Quality',
          path: '/data-quality',
          icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><polyline points="9 12 11 14 15 10"></polyline></svg>',
        },
      ],
    },
    {
      title: 'DATA EXPLORER',
      items: [
        {
          label: 'Bronze Records',
          path: '/bronze',
          icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path></svg>',
        },
        {
          label: 'Silver Records',
          path: '/silver',
          icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>',
        },
        {
          label: 'Rejected Quarantine',
          path: '/rejected',
          icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
        },
        {
          label: 'Record Lineage',
          path: '/lineage',
          icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="6" y1="3" x2="6" y2="15"></line><circle cx="18" cy="6" r="3"></circle><circle cx="6" cy="18" r="3"></circle><path d="M18 9a9 9 0 0 1-9 9"></path></svg>',
        },
        {
          label: 'Gold Analytics & Engine',
          path: '/gold',
          icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="7"></circle><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"></polyline></svg>',
        },
      ],
    },
  ];

  closeMobileSidebar(): void {
    document.body.classList.remove('sidebar-mobile-open');
  }
}
