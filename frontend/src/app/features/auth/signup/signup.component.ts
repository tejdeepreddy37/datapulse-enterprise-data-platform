import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-signup',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <div class="auth-page">
      <div class="auth-container">
        <!-- Main Enterprise Onboarding Card -->
        <div class="auth-card">
          <!-- Left Capabilities & Workspace Info Rail -->
          <div class="auth-sidebar">
            <div class="sidebar-top">
              <!-- Brand Header -->
              <div class="brand-header">
                <div class="brand-logo">
                  <svg width="34" height="34" viewBox="0 0 28 28" fill="none">
                    <rect width="28" height="28" rx="8" fill="url(#signupBrandGrad)" />
                    <path
                      d="M6 15.5L10 11.5L14.5 16L21.5 9"
                      stroke="white"
                      stroke-width="2.4"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                    <circle cx="21.5" cy="9" r="1.6" fill="white" />
                    <defs>
                      <linearGradient id="signupBrandGrad" x1="0" y1="0" x2="28" y2="28" gradientUnits="userSpaceOnUse">
                        <stop stop-color="#2563EB" />
                        <stop offset="1" stop-color="#1D4ED8" />
                      </linearGradient>
                    </defs>
                  </svg>
                </div>
                <div>
                  <h1 class="brand-title">DataPulse</h1>
                  <p class="brand-subtitle">Supply Chain Intelligence</p>
                </div>
              </div>

              <!-- Value Proposition -->
              <div class="value-prop">
                <div class="badge-pill">
                  <span class="dot-online"></span>
                  <span>ENTERPRISE PLATFORM</span>
                </div>
                <h2 class="value-heading">Data Integration & Quality Governance</h2>
                <p class="value-desc">
                  Join DataPulse to orchestrate high-throughput connectors, enforce zero-tolerance quality gates, and curate Gold analytics.
                </p>
              </div>

              <!-- Feature Highlights List -->
              <div class="feature-list">
                <div class="feature-item">
                  <div class="feature-icon bg-blue-subtle">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#2563EB" stroke-width="2">
                      <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
                      <polyline points="2 17 12 22 22 17"></polyline>
                      <polyline points="2 12 12 17 22 12"></polyline>
                    </svg>
                  </div>
                  <div class="feature-text">
                    <h4>Medallion Progression</h4>
                    <p>Bronze immutable raw lake, Silver typed conformance, and Gold curated business KPIs.</p>
                  </div>
                </div>

                <div class="feature-item">
                  <div class="feature-icon bg-emerald-subtle">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#059669" stroke-width="2">
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                      <polyline points="9 12 11 14 15 10"></polyline>
                    </svg>
                  </div>
                  <div class="feature-text">
                    <h4>Automated Quality Gates</h4>
                    <p>Real-time schema enforcement, boundary validation, and quarantined reject isolation.</p>
                  </div>
                </div>

                <div class="feature-item">
                  <div class="feature-icon bg-purple-subtle">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#7C3AED" stroke-width="2">
                      <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                      <circle cx="8.5" cy="7" r="4"></circle>
                      <line x1="20" y1="8" x2="20" y2="14"></line>
                      <line x1="23" y1="11" x2="17" y2="11"></line>
                    </svg>
                  </div>
                  <div class="feature-text">
                    <h4>Granular Role Boundaries</h4>
                    <p>Tailored workspaces for Operators, Analysts, and Workspace Administrators.</p>
                  </div>
                </div>

                <div class="feature-item">
                  <div class="feature-icon bg-cyan-subtle">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0284C7" stroke-width="2">
                      <circle cx="18" cy="5" r="3"></circle>
                      <circle cx="6" cy="12" r="3"></circle>
                      <circle cx="18" cy="19" r="3"></circle>
                      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
                    </svg>
                  </div>
                  <div class="feature-text">
                    <h4>End-to-End Audit Lineage</h4>
                    <p>Inspect exact batch progression and row-level transformation traces anytime.</p>
                  </div>
                </div>
              </div>
            </div>

            <!-- Sidebar Footer Trust Bar -->
            <div class="sidebar-trust-bar">
              <span class="trust-badge">PostgreSQL 16</span>
              <span class="trust-sep">•</span>
              <span class="trust-badge">PBKDF2-HMAC</span>
              <span class="trust-sep">•</span>
              <span class="trust-badge">Engine: E = V + R</span>
            </div>
          </div>

          <!-- Right Registration Form Workspace -->
          <div class="auth-main">
            <!-- Form Intro Header -->
            <div class="form-intro">
              <div class="badge-pill">
                <span class="dot-online"></span>
                <span>USER ONBOARDING</span>
              </div>
              <h2 class="auth-heading">Create your workspace account</h2>
              <p class="auth-subtext">Register your credentials to collaborate on pipelines and analytics</p>
            </div>

            <!-- Error Alert -->
            <div *ngIf="errorMessage()" class="alert-error">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="8" x2="12" y2="12"></line>
                <line x1="12" y1="16" x2="12.01" y2="16"></line>
              </svg>
              <span>{{ errorMessage() }}</span>
            </div>

            <!-- Registration Form -->
            <form (ngSubmit)="onSubmit()" class="auth-form" #signupForm="ngForm">
              <!-- Grid Row 1: Full Name & Enterprise Email -->
              <div class="form-row-2">
                <!-- Full Name -->
                <div class="form-group">
                  <label for="fullName" class="form-label">Full Name</label>
                  <div class="input-wrap">
                    <span class="input-icon">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                        <circle cx="12" cy="7" r="4"></circle>
                      </svg>
                    </span>
                    <input
                      id="fullName"
                      type="text"
                      name="fullName"
                      [(ngModel)]="fullName"
                      required
                      placeholder="Alex Morgan"
                      class="form-input"
                      [disabled]="authService.isLoading()"
                    />
                  </div>
                </div>

                <!-- Email -->
                <div class="form-group">
                  <label for="email" class="form-label">Enterprise Email</label>
                  <div class="input-wrap">
                    <span class="input-icon">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                        <polyline points="22,6 12,13 2,6"></polyline>
                      </svg>
                    </span>
                    <input
                      id="email"
                      type="email"
                      name="email"
                      [(ngModel)]="email"
                      required
                      placeholder="alex.morgan@company.com"
                      class="form-input"
                      [disabled]="authService.isLoading()"
                    />
                  </div>
                </div>
              </div>

              <!-- Platform Role -->
              <div class="form-group">
                <label for="role" class="form-label">Platform Role & Permission Scope</label>
                <div class="select-wrap">
                  <select
                    id="role"
                    name="role"
                    [(ngModel)]="role"
                    class="form-select"
                    [disabled]="authService.isLoading()"
                  >
                    <option value="operator">Pipeline Operator — Ingestion, Batches & Execution Traces</option>
                    <option value="analyst">Supply Chain Analyst — Data Quality Validation & Curated Gold KPIs</option>
                    <option value="admin">Platform Administrator — Full System & Security Governance</option>
                  </select>
                </div>
              </div>

              <!-- Grid Row 2: Password & Confirm Password -->
              <div class="form-row-2">
                <!-- Password -->
                <div class="form-group">
                  <label for="password" class="form-label">Password</label>
                  <div class="input-wrap">
                    <span class="input-icon">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                        <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                      </svg>
                    </span>
                    <input
                      id="password"
                      [type]="showPassword() ? 'text' : 'password'"
                      name="password"
                      [(ngModel)]="password"
                      required
                      minlength="8"
                      placeholder="••••••••••••"
                      class="form-input"
                      [disabled]="authService.isLoading()"
                    />
                    <button
                      type="button"
                      class="toggle-pwd-btn"
                      (click)="showPassword.set(!showPassword())"
                      title="Toggle password visibility"
                    >
                      <svg *ngIf="!showPassword()" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                        <circle cx="12" cy="12" r="3"></circle>
                      </svg>
                      <svg *ngIf="showPassword()" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                        <line x1="1" y1="1" x2="23" y2="23"></line>
                      </svg>
                    </button>
                  </div>
                </div>

                <!-- Confirm Password -->
                <div class="form-group">
                  <label for="confirmPassword" class="form-label">Confirm Password</label>
                  <div class="input-wrap">
                    <span class="input-icon">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                        <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                      </svg>
                    </span>
                    <input
                      id="confirmPassword"
                      [type]="showPassword() ? 'text' : 'password'"
                      name="confirmPassword"
                      [(ngModel)]="confirmPassword"
                      required
                      placeholder="••••••••••••"
                      class="form-input"
                      [disabled]="authService.isLoading()"
                    />
                  </div>
                </div>
              </div>

              <!-- Security Requirements & Info Bar -->
              <div class="security-checklist">
                <span class="check-item">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#2563EB" stroke-width="2.5">
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                  Min. 8 characters
                </span>
                <span class="check-sep">•</span>
                <span class="check-item">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#2563EB" stroke-width="2.5">
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                  Role-based permissions
                </span>
                <span class="check-sep">•</span>
                <span class="check-item">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#2563EB" stroke-width="2.5">
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                  PBKDF2-HMAC hashed
                </span>
              </div>

              <!-- Submit Button -->
              <button
                type="submit"
                class="btn-primary-auth"
                [disabled]="authService.isLoading() || !signupForm.form.valid"
              >
                <span *ngIf="!authService.isLoading()">Create Enterprise Account →</span>
                <span *ngIf="authService.isLoading()" class="loading-state">
                  <span class="spinner"></span>
                  <span>Creating Account...</span>
                </span>
              </button>
            </form>

            <!-- Card Footer -->
            <div class="card-footer">
              <span>Already have an account?</span>
              <a routerLink="/login" class="login-link">Sign In to DataPulse</a>
            </div>
          </div>
        </div>

        <!-- Global Security Footnote -->
        <div class="auth-footnote">
          <span>Enterprise End-to-End Encryption • PBKDF2-HMAC-SHA256 • Role-Based Access Control • DataPulse v7.4</span>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .auth-page {
      min-height: 100vh;
      background-color: #F0F5FA;
      background-image: 
        radial-gradient(circle at 10% 15%, rgba(224, 242, 254, 0.85) 0%, transparent 45%),
        radial-gradient(circle at 90% 85%, rgba(237, 233, 254, 0.85) 0%, transparent 45%);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 32px 20px;
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      box-sizing: border-box;
    }

    .auth-container {
      width: 100%;
      max-width: 980px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      align-items: center;
    }

    /* Main Multi-Column Card */
    .auth-card {
      width: 100%;
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 20px;
      box-shadow: 0 16px 36px -4px rgba(15, 23, 42, 0.08), 0 4px 14px -2px rgba(15, 23, 42, 0.04);
      display: grid;
      grid-template-columns: 370px 1fr;
      overflow: hidden;
      box-sizing: border-box;
    }

    /* ========================================================== */
    /* LEFT SIDEBAR: VALUE PROPOSITION & CAPABILITIES RAIL        */
    /* ========================================================== */
    .auth-sidebar {
      background: linear-gradient(175deg, #F8FAFC 0%, #F1F5F9 55%, #EFF6FF 100%);
      border-right: 1px solid #E2E8F0;
      padding: 32px 26px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 20px;
      box-sizing: border-box;
    }

    .sidebar-top {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .brand-header {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .brand-logo {
      display: flex;
      align-items: center;
      justify-content: center;
      filter: drop-shadow(0 4px 10px rgba(37, 99, 235, 0.25));
    }

    .brand-title {
      font-size: 20px;
      font-weight: 800;
      color: #0F172A;
      margin: 0;
      letter-spacing: -0.03em;
      line-height: 1.15;
    }

    .brand-subtitle {
      font-size: 11.5px;
      color: #64748B;
      font-weight: 500;
      margin: 2px 0 0 0;
    }

    .value-prop {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .value-heading {
      font-size: 14.5px;
      font-weight: 700;
      color: #0F172A;
      margin: 2px 0 0 0;
      letter-spacing: -0.01em;
      line-height: 1.35;
    }

    .value-desc {
      font-size: 11.5px;
      color: #64748B;
      line-height: 1.45;
      margin: 0;
    }

    .badge-pill {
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
      width: fit-content;
    }

    .dot-online {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #2563EB;
      box-shadow: 0 0 6px rgba(37, 99, 235, 0.6);
    }

    /* Capabilities List */
    .feature-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .feature-item {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      background: #FFFFFF;
      border: 1px solid rgba(226, 232, 240, 0.85);
      border-radius: 10px;
      padding: 10px 12px;
      box-shadow: 0 2px 6px -1px rgba(15, 23, 42, 0.03);
    }

    .feature-icon {
      width: 28px;
      height: 28px;
      border-radius: 7px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .bg-blue-subtle {
      background: rgba(37, 99, 235, 0.08);
    }
    .bg-emerald-subtle {
      background: rgba(5, 150, 105, 0.08);
    }
    .bg-purple-subtle {
      background: rgba(124, 58, 237, 0.08);
    }
    .bg-cyan-subtle {
      background: rgba(2, 132, 199, 0.08);
    }

    .feature-text h4 {
      font-size: 12px;
      font-weight: 700;
      color: #0F172A;
      margin: 0 0 2px 0;
      letter-spacing: -0.01em;
    }

    .feature-text p {
      font-size: 11px;
      color: #64748B;
      line-height: 1.35;
      margin: 0;
    }

    .sidebar-trust-bar {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding-top: 14px;
      border-top: 1px solid #E2E8F0;
      font-size: 10.5px;
      color: #94A3B8;
      font-weight: 600;
    }

    .trust-badge {
      color: #64748B;
    }

    .trust-sep {
      color: #CBD5E1;
    }

    /* ========================================================== */
    /* RIGHT MAIN: REGISTRATION FORM WORKSPACE                   */
    /* ========================================================== */
    .auth-main {
      padding: 34px 38px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      box-sizing: border-box;
    }

    .form-intro {
      margin-bottom: 20px;
    }

    .auth-heading {
      font-size: 18px;
      font-weight: 700;
      color: #0F172A;
      margin: 6px 0 3px 0;
      letter-spacing: -0.02em;
    }

    .auth-subtext {
      font-size: 12.5px;
      color: #64748B;
      margin: 0;
      line-height: 1.4;
    }

    .alert-error {
      display: flex;
      align-items: center;
      gap: 10px;
      background: rgba(239, 68, 68, 0.08);
      border: 1px solid rgba(239, 68, 68, 0.25);
      color: #DC2626;
      padding: 9px 13px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 500;
      margin-bottom: 16px;
    }

    .auth-form {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .form-row-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .form-label {
      font-size: 12px;
      font-weight: 600;
      color: #334155;
    }

    .input-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }

    .input-icon {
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

    .select-wrap {
      position: relative;
    }

    .form-select {
      width: 100%;
      height: 40px;
      padding: 0 12px;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 8px;
      font-size: 12.5px;
      color: #0F172A;
      outline: none;
      transition: all 0.18s ease;
      box-sizing: border-box;
      font-weight: 500;
    }

    .form-select:focus {
      background: #FFFFFF;
      border-color: #2563EB;
      box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.15);
    }

    .toggle-pwd-btn {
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

    .security-checklist {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 7px 10px;
      background: #F8FAFC;
      border: 1px solid #F1F5F9;
      border-radius: 6px;
      font-size: 11px;
      color: #64748B;
      font-weight: 500;
    }

    .check-item {
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .check-sep {
      color: #CBD5E1;
    }

    .btn-primary-auth {
      height: 44px;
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
    }

    .btn-primary-auth:hover:not(:disabled) {
      background-color: #1D4ED8;
      box-shadow: 0 6px 16px rgba(37, 99, 235, 0.35);
      transform: translateY(-1px);
    }

    .btn-primary-auth:disabled {
      opacity: 0.65;
      cursor: not-allowed;
    }

    .loading-state {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .spinner {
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

    .card-footer {
      margin-top: 16px;
      padding-top: 14px;
      border-top: 1px solid #F1F5F9;
      text-align: center;
      font-size: 13px;
      color: #64748B;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
    }

    .login-link {
      color: #2563EB;
      font-weight: 600;
      text-decoration: none;
    }

    .login-link:hover {
      text-decoration: underline;
      color: #1D4ED8;
    }

    .auth-footnote {
      font-size: 11px;
      color: #94A3B8;
      text-align: center;
      letter-spacing: 0.02em;
    }

    @media (max-width: 860px) {
      .auth-card {
        grid-template-columns: 1fr;
      }
      .auth-sidebar {
        border-right: none;
        border-bottom: 1px solid #E2E8F0;
      }
      .form-row-2 {
        grid-template-columns: 1fr;
      }
    }
  `],
})
export class SignupComponent {
  readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  fullName = '';
  email = '';
  role = 'operator';
  password = '';
  confirmPassword = '';
  showPassword = signal<boolean>(false);
  errorMessage = signal<string | null>(null);

  onSubmit(): void {
    this.errorMessage.set(null);

    if (this.password !== this.confirmPassword) {
      this.errorMessage.set('Passwords do not match. Please re-enter.');
      return;
    }

    this.authService
      .register({
        email: this.email,
        password: this.password,
        full_name: this.fullName,
        role: this.role,
      })
      .subscribe({
        next: () => {
          this.router.navigate(['/overview']);
        },
        error: (err) => {
          this.errorMessage.set(
            err.error?.detail || 'Failed to register account. Please check the provided information.'
          );
        },
      });
  }
}
