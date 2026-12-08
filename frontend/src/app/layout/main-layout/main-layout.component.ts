import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HeaderComponent } from '../header/header.component';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { ToastContainerComponent } from '../../shared/components/toast-container/toast-container.component';

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    HeaderComponent,
    SidebarComponent,
    ToastContainerComponent,
  ],
  template: `
    <div class="layout-root">
      <app-sidebar></app-sidebar>
      <div class="layout-main">
        <app-header></app-header>
        <main class="layout-content">
          <router-outlet></router-outlet>
        </main>
      </div>
      <app-toast-container></app-toast-container>
    </div>
  `,
  styles: [`
    .layout-root {
      display: flex;
      min-height: 100vh;
      width: 100%;
      background-color: var(--bg-app);
    }
    .layout-main {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-width: 0;
      background-color: var(--bg-app);
    }
    .layout-content {
      flex: 1;
      padding: 20px 24px 40px;
      max-width: 1600px;
      width: 100%;
      margin: 0 auto;
    }
    @media (max-width: 768px) {
      .layout-content {
        padding: 16px 16px 32px;
      }
    }
  `],
})
export class MainLayoutComponent {}
