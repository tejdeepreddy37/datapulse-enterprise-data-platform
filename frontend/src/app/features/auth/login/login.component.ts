import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule, ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <div class="auth-viewport">
      <!-- Ambient Ethereal Waves in Background Corners -->
      <div class="ambient-corner-waves" aria-hidden="true">
        <svg class="wave-canvas" viewBox="0 0 1440 900" fill="none" preserveAspectRatio="none">
          <!-- Bottom Left Lavender Wave -->
          <path
            d="M-40 900 C180 840 260 780 440 850 C580 910 650 900 720 900 L-40 900 Z"
            fill="url(#waveGradLeft)"
            opacity="0.85"
          />
          <!-- Bottom Right Lavender Wave -->
          <path
            d="M720 900 C800 870 940 760 1150 820 C1300 860 1420 830 1480 800 L1480 900 L720 900 Z"
            fill="url(#waveGradRight)"
            opacity="0.75"
          />
          <defs>
            <linearGradient id="waveGradLeft" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#E0E7FF" stop-opacity="0.55" />
              <stop offset="100%" stop-color="#EDE9FE" stop-opacity="0.8" />
            </linearGradient>
            <linearGradient id="waveGradRight" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#EDE9FE" stop-opacity="0.65" />
              <stop offset="100%" stop-color="#E0F2FE" stop-opacity="0.5" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      <!-- ============================================================ -->
      <!-- LEFT PANEL (50%): DataPulse Brand & Central Visualization    -->
      <!-- ============================================================ -->
      <section class="panel-left" aria-label="DataPulse Overview">
        <div class="left-container">
          <!-- Top Brand Header -->
          <div class="brand-top-bar">
            <div class="brand-logo-badge">
              <svg width="24" height="24" viewBox="0 0 28 28" fill="none">
                <rect width="28" height="28" rx="7.5" fill="url(#loginBrandGrad)" />
                <path
                  d="M6 15.5L10 11.5L14.5 16L21.5 9"
                  stroke="white"
                  stroke-width="2.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
                <circle cx="21.5" cy="9" r="1.6" fill="white" />
                <defs>
                  <linearGradient id="loginBrandGrad" x1="0" y1="0" x2="28" y2="28" gradientUnits="userSpaceOnUse">
                    <stop stop-color="#2563EB" />
                    <stop offset="1" stop-color="#1D4ED8" />
                  </linearGradient>
                </defs>
              </svg>
            </div>
            <div class="brand-headings">
              <span class="brand-name">DataPulse</span>
              <span class="brand-tagline">Supply Chain Intelligence & Data Integration</span>
            </div>
          </div>

          <!-- Hero Headline & Description -->
          <div class="hero-block">
            <div class="platform-pill">Enterprise Data Platform</div>
            <h1 class="hero-headline">
              <span class="headline-dark">Unify. Validate. Analyze.</span>
              <span class="headline-gradient">Your Supply Chain Data.</span>
            </h1>
            <p class="hero-desc">
              An end-to-end platform to integrate, validate, process, and analyze supply chain data with high quality and full lineage.
            </p>
          </div>

          <!-- Central 3D Dashboard Perspective & Orbital Cards -->
          <div class="visualization-stage">
            <!-- Glowing Cyan/Blue Orbital Ring -->
            <div class="orbital-ring-wrap" aria-hidden="true">
              <svg class="orbital-ring-svg" viewBox="0 0 460 260" fill="none">
                <ellipse
                  cx="230"
                  cy="130"
                  rx="205"
                  ry="95"
                  stroke="url(#ringGlowGrad)"
                  stroke-width="2.2"
                />
                <!-- Subtle Orbit Pulse Node -->
                <circle cx="50" cy="115" r="4" fill="#38BDF8" filter="url(#nodeGlow)" />
                <circle cx="410" cy="145" r="4" fill="#818CF8" filter="url(#nodeGlow)" />
                <defs>
                  <linearGradient id="ringGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#38BDF8" stop-opacity="0.85" />
                    <stop offset="50%" stop-color="#60A5FA" stop-opacity="0.65" />
                    <stop offset="100%" stop-color="#C084FC" stop-opacity="0.8" />
                  </linearGradient>
                  <filter id="nodeGlow" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="3" result="glow" />
                    <feComposite in="SourceGraphic" in2="glow" operator="over" />
                  </filter>
                </defs>
              </svg>
            </div>

            <!-- Central 3D Tilted Dashboard Window -->
            <div class="dashboard-3d-card" aria-hidden="true">
              <!-- Window Header -->
              <div class="mini-window-bar">
                <div class="window-dots">
                  <span class="dot dot-r"></span>
                  <span class="dot dot-y"></span>
                  <span class="dot dot-g"></span>
                </div>
                <div class="window-title">DataPulse Engine v7.4</div>
              </div>

              <!-- Window Inner Workspace -->
              <div class="mini-window-body">
                <!-- Mini Sidebar -->
                <div class="mini-sidebar">
                  <div class="sidebar-item active"></div>
                  <div class="sidebar-item"></div>
                  <div class="sidebar-item"></div>
                  <div class="sidebar-item"></div>
                  <div class="sidebar-item"></div>
                </div>

                <!-- Mini Main View -->
                <div class="mini-main">
                  <!-- Mini Top KPI Bar -->
                  <div class="mini-kpis">
                    <div class="mini-kpi">
                      <span class="kpi-micro-label">YIELD</span>
                      <span class="kpi-micro-val text-emerald">96.6%</span>
                    </div>
                    <div class="mini-kpi">
                      <span class="kpi-micro-label">SILVER</span>
                      <span class="kpi-micro-val text-blue">1,980</span>
                    </div>
                    <div class="mini-kpi">
                      <span class="kpi-micro-label">REJECT</span>
                      <span class="kpi-micro-val text-rose">70</span>
                    </div>
                  </div>

                  <!-- Mini Charts Grid -->
                  <div class="mini-charts-grid">
                    <!-- Bar Chart -->
                    <div class="mini-chart-box">
                      <div class="bar-chart-bars">
                        <div class="bar" style="height: 38%;"></div>
                        <div class="bar" style="height: 65%;"></div>
                        <div class="bar" style="height: 90%;"></div>
                        <div class="bar" style="height: 48%;"></div>
                        <div class="bar" style="height: 78%;"></div>
                      </div>
                    </div>

                    <!-- Donut Chart -->
                    <div class="mini-chart-box flex-center">
                      <svg width="44" height="44" viewBox="0 0 44 44">
                        <circle cx="22" cy="22" r="15" fill="none" stroke="#E2E8F0" stroke-width="5" />
                        <circle
                          cx="22"
                          cy="22"
                          r="15"
                          fill="none"
                          stroke="#2563EB"
                          stroke-width="5"
                          stroke-dasharray="72 25"
                          stroke-dashoffset="15"
                          stroke-linecap="round"
                        />
                        <circle
                          cx="22"
                          cy="22"
                          r="15"
                          fill="none"
                          stroke="#38BDF8"
                          stroke-width="5"
                          stroke-dasharray="20 75"
                          stroke-dashoffset="-58"
                          stroke-linecap="round"
                        />
                      </svg>
                    </div>
                  </div>

                  <!-- Mini Sparkline Area -->
                  <div class="mini-sparkline">
                    <svg viewBox="0 0 160 28" fill="none" preserveAspectRatio="none">
                      <path
                        d="M0 24 Q30 8 60 18 T120 6 T160 14 L160 28 L0 28 Z"
                        fill="url(#sparkGrad)"
                        opacity="0.45"
                      />
                      <path
                        d="M0 24 Q30 8 60 18 T120 6 T160 14"
                        stroke="#8B5CF6"
                        stroke-width="2"
                        fill="none"
                      />
                      <defs>
                        <linearGradient id="sparkGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stop-color="#8B5CF6" />
                          <stop offset="100%" stop-color="#C084FC" stop-opacity="0" />
                        </linearGradient>
                      </defs>
                    </svg>
                  </div>
                </div>
              </div>
            </div>

            <!-- 4 Orbiting Frosted Glass Cards -->
            <!-- Top-Left: Ingest -->
            <div class="orbit-card card-top-left">
              <div class="card-icon text-cyan">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0284C7" stroke-width="2">
                  <ellipse cx="12" cy="5" rx="9" ry="3"></ellipse>
                  <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path>
                  <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path>
                </svg>
              </div>
              <span class="card-name">Ingest</span>
            </div>

            <!-- Top-Right: Validate -->
            <div class="orbit-card card-top-right">
              <div class="card-icon text-purple">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#7C3AED" stroke-width="2">
                  <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
                  <polyline points="2 17 12 22 22 17"></polyline>
                  <polyline points="2 12 12 17 22 12"></polyline>
                </svg>
              </div>
              <span class="card-name">Validate</span>
            </div>

            <!-- Bottom-Left: Process -->
            <div class="orbit-card card-bottom-left">
              <div class="card-icon text-blue">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0284C7" stroke-width="2">
                  <circle cx="12" cy="12" r="3"></circle>
                  <path
                    d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"
                  ></path>
                </svg>
              </div>
              <span class="card-name">Process</span>
            </div>

            <!-- Bottom-Right: Analyze -->
            <div class="orbit-card card-bottom-right">
              <div class="card-icon text-purple">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8B5CF6" stroke-width="2">
                  <line x1="18" y1="20" x2="18" y2="10"></line>
                  <line x1="12" y1="20" x2="12" y2="4"></line>
                  <line x1="6" y1="20" x2="6" y2="14"></line>
                </svg>
              </div>
              <span class="card-name">Analyze</span>
            </div>
          </div>

          <!-- Bottom Capabilities Ribbon -->
          <div class="capabilities-ribbon">
            <div class="cap-col">
              <div class="cap-icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#2563EB" stroke-width="2">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                  <polyline points="9 12 11 14 15 10"></polyline>
                </svg>
              </div>
              <span class="cap-text">High<br />Data Quality</span>
            </div>

            <div class="cap-col">
              <div class="cap-icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#2563EB" stroke-width="2">
                  <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
                  <polyline points="2 17 12 22 22 17"></polyline>
                  <polyline points="2 12 12 17 22 12"></polyline>
                </svg>
              </div>
              <span class="cap-text">Medallion<br /><span class="cap-muted">(Bronze · Silver · Gold)</span></span>
            </div>

            <div class="cap-col">
              <div class="cap-icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#2563EB" stroke-width="2">
                  <circle cx="18" cy="5" r="3"></circle>
                  <circle cx="6" cy="12" r="3"></circle>
                  <circle cx="18" cy="19" r="3"></circle>
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                  <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
                </svg>
              </div>
              <span class="cap-text">Record<br />Lineage</span>
            </div>

            <div class="cap-col">
              <div class="cap-icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#7C3AED" stroke-width="2">
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
                </svg>
              </div>
              <span class="cap-text">Incremental<br />Processing</span>
            </div>
          </div>
        </div>
      </section>

      <!-- ============================================================ -->
      <!-- RIGHT PANEL (50%): Clean Authentication Portal               -->
      <!-- ============================================================ -->
      <section class="panel-right" aria-label="Sign In Portal">
        <div class="right-container">
          <!-- Centered Auth Card Block -->
          <div class="auth-box">
            <!-- Brand Logo Header -->
            <div class="auth-brand-center">
              <div class="auth-logo-badge">
                <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
                  <rect width="28" height="28" rx="7.5" fill="url(#authBadgeGrad)" />
                  <path
                    d="M6 15.5L10 11.5L14.5 16L21.5 9"
                    stroke="white"
                    stroke-width="2.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                  <circle cx="21.5" cy="9" r="1.6" fill="white" />
                  <defs>
                    <linearGradient id="authBadgeGrad" x1="0" y1="0" x2="28" y2="28" gradientUnits="userSpaceOnUse">
                      <stop stop-color="#2563EB" />
                      <stop offset="1" stop-color="#1D4ED8" />
                    </linearGradient>
                  </defs>
                </svg>
              </div>
              <h2 class="auth-brand-title">DataPulse</h2>
              <span class="auth-brand-sub">Enterprise Workspace Access</span>
            </div>

            <!-- Intro Header & Pill -->
            <div class="auth-intro-box">
              <div class="gateway-pill">
                <span class="dot-live"></span>
                <span>ENTERPRISE GATEWAY</span>
              </div>
              <h3 class="auth-heading">Sign in to your workspace</h3>
              <p class="auth-subtext">Access data pipelines, Bronze/Silver storage & Gold analytics</p>
            </div>

            <!-- Error Banner -->
            <div *ngIf="errorMessage()" class="alert-error" role="alert">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="8" x2="12" y2="12"></line>
                <line x1="12" y1="16" x2="12.01" y2="16"></line>
              </svg>
              <span>{{ errorMessage() }}</span>
            </div>

            <!-- Sign In Form -->
            <form (ngSubmit)="onSubmit()" class="auth-form" #loginForm="ngForm">
              <!-- Work Email -->
              <div class="form-group">
                <label for="workEmail" class="form-label">Work Email</label>
                <div class="input-wrap">
                  <span class="input-leading-icon" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                      <polyline points="22,6 12,13 2,6"></polyline>
                    </svg>
                  </span>
                  <input
                    id="workEmail"
                    type="email"
                    name="email"
                    [(ngModel)]="email"
                    required
                    placeholder="admin@datapulse.io"
                    class="form-input"
                    [disabled]="authService.isLoading()"
                  />
                </div>
              </div>

              <!-- Password -->
              <div class="form-group">
                <div class="label-row">
                  <label for="accountPassword" class="form-label">Password</label>
                  <a routerLink="/forgot-password" class="forgot-link">Forgot password?</a>
                </div>
                <div class="input-wrap">
                  <span class="input-leading-icon" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                      <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                    </svg>
                  </span>
                  <input
                    id="accountPassword"
                    [type]="showPassword() ? 'text' : 'password'"
                    name="password"
                    [(ngModel)]="password"
                    required
                    placeholder="••••••••••••"
                    class="form-input"
                    [disabled]="authService.isLoading()"
                  />
                  <button
                    type="button"
                    class="toggle-eye-btn"
                    (click)="showPassword.set(!showPassword())"
                    [title]="showPassword() ? 'Hide password' : 'Show password'"
                    aria-label="Toggle password visibility"
                  >
                    <svg *ngIf="!showPassword()" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                      <circle cx="12" cy="12" r="3"></circle>
                    </svg>
                    <svg *ngIf="showPassword()" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                      <line x1="1" y1="1" x2="23" y2="23"></line>
                    </svg>
                  </button>
                </div>
              </div>

              <!-- Keep Me Signed In -->
              <div class="checkbox-group">
                <label class="custom-checkbox-label">
                  <input
                    type="checkbox"
                    name="remember"
                    [(ngModel)]="rememberMe"
                    class="native-checkbox"
                  />
                  <span class="custom-box">
                    <svg *ngIf="rememberMe" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3.5">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                  </span>
                  <span class="checkbox-text">Keep me signed in for 24 hours</span>
                </label>
              </div>

              <!-- Primary Submit Button -->
              <button
                type="submit"
                class="btn-primary-signin"
                [disabled]="authService.isLoading() || !loginForm.form.valid"
              >
                <span *ngIf="!authService.isLoading()">Sign In to DataPulse &rarr;</span>
                <span *ngIf="authService.isLoading()" class="loading-state">
                  <span class="spinner-circle"></span>
                  <span>Authenticating...</span>
                </span>
              </button>

              <!-- Divider: OR DEMO SANDBOX -->
              <div class="demo-divider">
                <span class="divider-line"></span>
                <span class="divider-text">OR DEMO SANDBOX</span>
                <span class="divider-line"></span>
              </div>

              <!-- Quick Demo Fill Button -->
              <button
                type="button"
                class="btn-demo-credentials"
                (click)="fillDemoCredentials()"
                title="Populate demo email address"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="demo-icon">
                  <circle cx="12" cy="12" r="9" stroke-dasharray="3 3"></circle>
                  <circle cx="12" cy="12" r="3"></circle>
                </svg>
                <span>Fill Demo Email (admin&#64;datapulse.io)</span>
              </button>
            </form>

            <!-- Card Bottom Signup Switcher -->
            <div class="auth-bottom-nav">
              <span class="nav-question">Don't have an account yet?</span>
              <a routerLink="/signup" class="nav-link-cta">Create Account</a>
            </div>
          </div>

          <!-- Bottom Security Footnote -->
          <div class="right-footnote">
            <span>Enterprise End-to-End Encryption • PBKDF2-HMAC-SHA256 • Role-Based Access Control</span>
          </div>
        </div>
      </section>
    </div>
  `,
  styles: [`
    /* ============================================================ */
    /* ROOT VIEWPORT & 50/50 CLEAN SPLIT CONTAINER                  */
    /* ============================================================ */
    :host {
      display: block;
      width: 100vw;
      height: 100vh;
      overflow: hidden;
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    }

    .auth-viewport {
      position: relative;
      width: 100vw;
      height: 100vh;
      display: flex;
      background: #FFFFFF;
      overflow: hidden;
    }

    /* Ambient Waves Background Layer */
    .ambient-corner-waves {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 1;
    }

    .wave-canvas {
      width: 100%;
      height: 100%;
    }

    /* ============================================================ */
    /* LEFT PANEL (50% WIDTH)                                       */
    /* ============================================================ */
    .panel-left {
      flex: 0 0 50%;
      width: 50%;
      height: 100%;
      background: linear-gradient(180deg, #FAFCFF 0%, #F5F9FD 100%);
      position: relative;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
      padding: 36px 48px;
    }

    .left-container {
      width: 100%;
      max-width: 540px;
      height: 100%;
      max-height: 820px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 16px;
    }

    /* Top Brand Bar */
    .brand-top-bar {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .brand-logo-badge {
      display: flex;
      align-items: center;
      justify-content: center;
      filter: drop-shadow(0 4px 10px rgba(37, 99, 235, 0.25));
    }

    .brand-headings {
      display: flex;
      flex-direction: column;
      line-height: 1.15;
    }

    .brand-name {
      font-size: 19px;
      font-weight: 800;
      color: #0F172A;
      letter-spacing: -0.03em;
    }

    .brand-tagline {
      font-size: 11.5px;
      font-weight: 500;
      color: #64748B;
      margin-top: 2px;
    }

    /* Hero Typography */
    .hero-block {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .platform-pill {
      display: inline-flex;
      align-items: center;
      width: fit-content;
      padding: 3.5px 12px;
      background: #EEF2FF;
      border: 1px solid rgba(199, 210, 254, 0.7);
      border-radius: 9999px;
      font-size: 10.5px;
      font-weight: 700;
      color: #4F46E5;
      letter-spacing: 0.02em;
    }

    .hero-headline {
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .headline-dark {
      font-size: 30px;
      font-weight: 800;
      color: #0F172A;
      letter-spacing: -0.03em;
      line-height: 1.15;
    }

    .headline-gradient {
      font-size: 30px;
      font-weight: 800;
      letter-spacing: -0.03em;
      line-height: 1.15;
      background: linear-gradient(135deg, #2563EB 0%, #7C3AED 50%, #9333EA 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }

    .hero-desc {
      margin: 0;
      font-size: 12.5px;
      color: #64748B;
      line-height: 1.45;
      max-width: 460px;
    }

    /* ============================================================ */
    /* CENTRAL 3D DASHBOARD VISUALIZATION & ORBIT                   */
    /* ============================================================ */
    .visualization-stage {
      position: relative;
      width: 100%;
      height: 280px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .orbital-ring-wrap {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 460px;
      height: 260px;
      pointer-events: none;
      z-index: 1;
    }

    .orbital-ring-svg {
      width: 100%;
      height: 100%;
      filter: drop-shadow(0 0 12px rgba(56, 189, 248, 0.45));
    }

    /* Central 3D Tilted Dashboard Card */
    .dashboard-3d-card {
      position: relative;
      z-index: 2;
      width: 290px;
      height: 180px;
      background: #FFFFFF;
      border: 1px solid rgba(203, 213, 225, 0.85);
      border-radius: 12px;
      box-shadow: 
        0 24px 48px -12px rgba(15, 23, 42, 0.22),
        0 8px 20px -4px rgba(37, 99, 235, 0.12);
      transform: perspective(900px) rotateY(-10deg) rotateX(7deg) scale(0.96);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      transition: transform 0.3s ease;
    }

    .mini-window-bar {
      height: 22px;
      background: #0B162C;
      display: flex;
      align-items: center;
      padding: 0 10px;
      gap: 10px;
    }

    .window-dots {
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
    }
    .dot-r { background: #EF4444; }
    .dot-y { background: #F59E0B; }
    .dot-g { background: #10B981; }

    .window-title {
      font-size: 9px;
      color: #94A3B8;
      font-weight: 600;
      letter-spacing: 0.02em;
    }

    .mini-window-body {
      flex: 1;
      display: flex;
      background: #F8FAFC;
    }

    .mini-sidebar {
      width: 32px;
      background: #0F1C36;
      padding: 8px 6px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      border-right: 1px solid rgba(255, 255, 255, 0.05);
    }

    .sidebar-item {
      height: 4px;
      border-radius: 2px;
      background: rgba(255, 255, 255, 0.25);
    }

    .sidebar-item.active {
      background: #3B82F6;
      box-shadow: 0 0 4px #3B82F6;
    }

    .mini-main {
      flex: 1;
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .mini-kpis {
      display: flex;
      gap: 6px;
    }

    .mini-kpi {
      flex: 1;
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 4px;
      padding: 3px 4px;
      display: flex;
      flex-direction: column;
    }

    .kpi-micro-label {
      font-size: 6.5px;
      font-weight: 700;
      color: #64748B;
    }

    .kpi-micro-val {
      font-size: 9px;
      font-weight: 800;
      line-height: 1.1;
    }

    .text-emerald { color: #059669; }
    .text-blue { color: #2563EB; }
    .text-rose { color: #E11D48; }

    .mini-charts-grid {
      display: flex;
      gap: 6px;
      height: 52px;
    }

    .mini-chart-box {
      flex: 1;
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 4px;
      padding: 4px;
    }

    .flex-center {
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .bar-chart-bars {
      display: flex;
      align-items: flex-end;
      justify-content: space-around;
      height: 100%;
      padding-top: 4px;
    }

    .bar {
      width: 6px;
      background: linear-gradient(180deg, #60A5FA 0%, #2563EB 100%);
      border-radius: 2px 2px 0 0;
    }

    .mini-sparkline {
      height: 24px;
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 4px;
      overflow: hidden;
    }

    /* 4 Orbital Frosted Glass Cards */
    .orbit-card {
      position: absolute;
      width: 72px;
      height: 72px;
      background: rgba(255, 255, 255, 0.95);
      backdrop-filter: blur(8px);
      border: 1px solid rgba(226, 232, 240, 0.95);
      border-radius: 14px;
      box-shadow: 
        0 10px 24px -4px rgba(15, 23, 42, 0.08),
        0 4px 10px -2px rgba(37, 99, 235, 0.06);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 5px;
      z-index: 3;
      transition: all 0.2s ease;
    }

    .card-top-left {
      top: 14px;
      left: 18px;
    }

    .card-top-right {
      top: 14px;
      right: 18px;
    }

    .card-bottom-left {
      bottom: 14px;
      left: 6px;
    }

    .card-bottom-right {
      bottom: 14px;
      right: 6px;
    }

    .card-icon {
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .card-name {
      font-size: 11px;
      font-weight: 700;
      color: #0F172A;
      letter-spacing: -0.01em;
    }

    /* Bottom Capabilities Ribbon */
    .capabilities-ribbon {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      padding-top: 18px;
    }

    .cap-col {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 6px;
      flex: 1;
    }

    .cap-icon {
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .cap-text {
      font-size: 11.5px;
      font-weight: 700;
      color: #0F172A;
      line-height: 1.25;
    }

    .cap-muted {
      font-size: 10px;
      font-weight: 500;
      color: #64748B;
    }

    /* ============================================================ */
    /* RIGHT PANEL (50% WIDTH)                                      */
    /* ============================================================ */
    .panel-right {
      flex: 0 0 50%;
      width: 50%;
      height: 100%;
      background: #FFFFFF;
      border-left: 1px solid #F1F5F9;
      position: relative;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
      padding: 36px 48px;
    }

    .right-container {
      width: 100%;
      max-width: 480px;
      height: 100%;
      max-height: 820px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: center;
    }

    .auth-box {
      width: 100%;
      max-width: 400px;
      display: flex;
      flex-direction: column;
      align-items: center;
    }

    /* Top Brand Center */
    .auth-brand-center {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      margin-bottom: 16px;
    }

    .auth-logo-badge {
      display: flex;
      align-items: center;
      justify-content: center;
      filter: drop-shadow(0 4px 10px rgba(37, 99, 235, 0.25));
      margin-bottom: 6px;
    }

    .auth-brand-title {
      font-size: 22px;
      font-weight: 800;
      color: #0F172A;
      margin: 0;
      letter-spacing: -0.03em;
    }

    .auth-brand-sub {
      font-size: 12px;
      color: #64748B;
      font-weight: 500;
      margin-top: 2px;
    }

    /* Intro Block */
    .auth-intro-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      margin-bottom: 18px;
    }

    .gateway-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 2.5px 8.5px;
      background: rgba(37, 99, 235, 0.08);
      border: 1px solid rgba(37, 99, 235, 0.2);
      border-radius: 9999px;
      font-size: 9.5px;
      font-weight: 700;
      color: #2563EB;
      letter-spacing: 0.05em;
      margin-bottom: 8px;
    }

    .dot-live {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #2563EB;
      box-shadow: 0 0 6px rgba(37, 99, 235, 0.6);
    }

    .auth-heading {
      font-size: 19px;
      font-weight: 800;
      color: #0F172A;
      margin: 0;
      letter-spacing: -0.02em;
    }

    .auth-subtext {
      font-size: 12px;
      color: #64748B;
      margin: 4px 0 0 0;
      line-height: 1.35;
    }

    /* Error Alert */
    .alert-error {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 10px;
      background: rgba(239, 68, 68, 0.08);
      border: 1px solid rgba(239, 68, 68, 0.25);
      color: #DC2626;
      padding: 8px 12px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 500;
      margin-bottom: 14px;
      box-sizing: border-box;
    }

    /* Form Fields */
    .auth-form {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 12px;
      box-sizing: border-box;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 4px;
      width: 100%;
    }

    .label-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .form-label {
      font-size: 12px;
      font-weight: 600;
      color: #334155;
    }

    .forgot-link {
      font-size: 11.5px;
      font-weight: 600;
      color: #2563EB;
      text-decoration: none;
    }

    .forgot-link:hover {
      text-decoration: underline;
    }

    .input-wrap {
      position: relative;
      display: flex;
      align-items: center;
      width: 100%;
    }

    .input-leading-icon {
      position: absolute;
      left: 12px;
      color: #94A3B8;
      display: flex;
      align-items: center;
      pointer-events: none;
    }

    .form-input {
      width: 100%;
      height: 40px;
      padding: 0 38px 0 38px;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 8px;
      font-size: 13px;
      color: #0F172A;
      outline: none;
      transition: all 0.18s cubic-bezier(0.16, 1, 0.3, 1);
      box-sizing: border-box;
    }

    .form-input:focus {
      background: #FFFFFF;
      border-color: #2563EB;
      box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.15);
    }

    .toggle-eye-btn {
      position: absolute;
      right: 12px;
      background: none;
      border: none;
      color: #94A3B8;
      cursor: pointer;
      padding: 4px;
      display: flex;
      align-items: center;
    }

    .toggle-eye-btn:hover {
      color: #475569;
    }

    /* Checkbox */
    .checkbox-group {
      display: flex;
      align-items: center;
      margin-top: 2px;
    }

    .custom-checkbox-label {
      display: flex;
      align-items: center;
      gap: 8px;
      cursor: pointer;
      user-select: none;
    }

    .native-checkbox {
      position: absolute;
      opacity: 0;
      width: 0;
      height: 0;
    }

    .custom-box {
      width: 16px;
      height: 16px;
      border: 1px solid #CBD5E1;
      border-radius: 4px;
      background: #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.15s ease;
    }

    .native-checkbox:checked + .custom-box {
      background: #2563EB;
      border-color: #2563EB;
    }

    .checkbox-text {
      font-size: 12px;
      color: #334155;
      font-weight: 500;
    }

    /* Primary Submit Button */
    .btn-primary-signin {
      height: 42px;
      width: 100%;
      background-color: #2563EB;
      color: #FFFFFF;
      border: none;
      border-radius: 8px;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.18s cubic-bezier(0.16, 1, 0.3, 1);
      box-shadow: 0 4px 12px rgba(37, 99, 235, 0.25);
      margin-top: 4px;
      box-sizing: border-box;
    }

    .btn-primary-signin:hover:not(:disabled) {
      background-color: #1D4ED8;
      box-shadow: 0 6px 16px rgba(37, 99, 235, 0.35);
      transform: translateY(-1px);
    }

    .btn-primary-signin:disabled {
      opacity: 0.85;
      background-color: #2563EB;
      cursor: pointer;
    }

    .loading-state {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .spinner-circle {
      width: 14px;
      height: 14px;
      border: 2px solid rgba(255, 255, 255, 0.4);
      border-top-color: #FFFFFF;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    /* Divider */
    .demo-divider {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      margin: 8px 0;
    }

    .divider-line {
      flex: 1;
      height: 1px;
      background: #E2E8F0;
    }

    .divider-text {
      font-size: 9.5px;
      font-weight: 700;
      color: #94A3B8;
      letter-spacing: 0.05em;
    }

    /* Demo Quick Fill Button */
    .btn-demo-credentials {
      height: 38px;
      width: 100%;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 8px;
      color: #1E293B;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      transition: all 0.15s ease;
      box-sizing: border-box;
    }

    .btn-demo-credentials:hover {
      background: #F1F5F9;
      border-color: #CBD5E1;
    }

    .demo-icon {
      color: #64748B;
    }

    /* Bottom Account Link */
    .auth-bottom-nav {
      margin-top: 18px;
      font-size: 12.5px;
      color: #64748B;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .nav-question {
      color: #64748B;
    }

    .nav-link-cta {
      color: #2563EB;
      font-weight: 600;
      text-decoration: none;
    }

    .nav-link-cta:hover {
      text-decoration: underline;
      color: #1D4ED8;
    }

    /* Footnote */
    .right-footnote {
      font-size: 10.5px;
      color: #94A3B8;
      text-align: center;
      letter-spacing: 0.02em;
      white-space: nowrap;
    }

    /* ============================================================ */
    /* RESPONSIVENESS (Fallback for smaller viewports)              */
    /* ============================================================ */
    @media (max-width: 1024px) {
      .auth-viewport {
        flex-direction: column;
        height: auto;
        min-height: 100vh;
        overflow-y: auto;
      }

      .panel-left {
        flex: 1 1 auto;
        width: 100%;
        height: auto;
        padding: 32px 24px;
      }

      .panel-right {
        flex: 1 1 auto;
        width: 100%;
        height: auto;
        padding: 32px 24px;
        border-left: none;
        border-top: 1px solid #E2E8F0;
      }
    }
  `],
})
export class LoginComponent {
  readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  email = '';
  password = '';
  rememberMe = true;
  showPassword = signal<boolean>(false);
  errorMessage = signal<string | null>(null);

  fillDemoCredentials(): void {
    this.email = 'admin@datapulse.io';
    this.password = '';
    this.errorMessage.set(null);
  }

  onSubmit(): void {
    this.errorMessage.set(null);
    this.authService
      .login({ email: this.email, password: this.password })
      .subscribe({
        next: () => {
          const returnUrl = this.route.snapshot.queryParams['returnUrl'] || '/overview';
          this.router.navigateByUrl(returnUrl);
        },
        error: (err) => {
          this.errorMessage.set(
            err.error?.detail || 'Invalid email or password. Please verify your credentials.'
          );
        },
      });
  }
}
