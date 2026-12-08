import { Routes } from '@angular/router';
import { MainLayoutComponent } from './layout/main-layout/main-layout.component';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { SourcesComponent } from './features/sources/sources.component';
import { IngestionComponent } from './features/ingestion/ingestion.component';
import { BatchesComponent } from './features/batches/batches.component';
import { BronzeComponent } from './features/bronze/bronze.component';
import { DataQualityComponent } from './features/data-quality/data-quality.component';
import { SilverComponent } from './features/silver/silver.component';
import { RejectedComponent } from './features/rejected/rejected.component';
import { PipelineMonitorComponent } from './features/pipeline-monitor/pipeline-monitor.component';
import { LineageComponent } from './features/lineage/lineage.component';
import { LoginComponent } from './features/auth/login/login.component';
import { SignupComponent } from './features/auth/signup/signup.component';
import { ForgotPasswordComponent } from './features/auth/forgot-password/forgot-password.component';
import { authGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    component: LoginComponent,
    title: 'DataPulse | Secure Sign In',
  },
  {
    path: 'signup',
    component: SignupComponent,
    title: 'DataPulse | Enterprise Registration',
  },
  {
    path: 'forgot-password',
    component: ForgotPasswordComponent,
    title: 'DataPulse | Password Recovery',
  },
  {
    path: '',
    component: MainLayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'overview', pathMatch: 'full' },
      {
        path: 'overview',
        component: DashboardComponent,
        title: 'DataPulse | Overview & Telemetry',
      },
      {
        path: 'sources',
        component: SourcesComponent,
        title: 'DataPulse | Data Sources',
      },
      {
        path: 'ingestion',
        component: IngestionComponent,
        title: 'DataPulse | Ingestion Hub',
      },
      {
        path: 'pipeline',
        component: PipelineMonitorComponent,
        title: 'DataPulse | Pipeline Monitor & Topology',
      },
      {
        path: 'batches',
        component: BatchesComponent,
        title: 'DataPulse | Batch History',
      },
      {
        path: 'data-quality',
        component: DataQualityComponent,
        title: 'DataPulse | Data Quality & Validation',
      },
      {
        path: 'bronze',
        component: BronzeComponent,
        title: 'DataPulse | Bronze Explorer',
      },
      {
        path: 'silver',
        component: SilverComponent,
        title: 'DataPulse | Silver Records',
      },
      {
        path: 'rejected',
        component: RejectedComponent,
        title: 'DataPulse | Rejected Quarantine',
      },
      {
        path: 'lineage',
        component: LineageComponent,
        title: 'DataPulse | Record Lineage & Audit',
      },
      {
        path: 'gold',
        loadComponent: () =>
          import('./features/gold/gold.component').then((m) => m.GoldComponent),
        title: 'DataPulse | Gold Layer & Curated Analytics',
      },
    ],
  },
  {
    path: '**',
    redirectTo: 'overview',
  },
];
