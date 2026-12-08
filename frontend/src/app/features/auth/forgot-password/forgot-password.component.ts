import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <div class="auth-page">
      <div class="auth-container">
        <!-- Floating Card -->
        <div class="auth-card">
          <!-- Brand Header -->
          <div class="auth-brand">
            <div class="brand-logo">
              <svg width="34" height="34" viewBox="0 0 28 28" fill="none">
                <rect width="28" height="28" rx="8" fill="url(#forgotBrandGrad)" />
                <path d="M6 15.5L10 11.5L14.5 16L21.5 9" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
                <circle cx="21.5" cy="9" r="1.6" fill="white" />
                <defs>
                  <linearGradient id="forgotBrandGrad" x1="0" y1="0" x2="28" y2="28" gradientUnits="userSpaceOnUse">
                    <stop stop-color="#2563EB" />
                    <stop offset="1" stop-color="#1D4ED8" />
                  </linearGradient>
                </defs>
              </svg>
            </div>
            <h1 class="brand-title">DataPulse</h1>
            <p class="brand-subtitle">Supply Chain Intelligence & Data Integration</p>
          </div>

          <!-- Card Intro -->
          <div class="card-intro">
            <div class="badge-pill">
              <span class="dot-online"></span>
              <span>PASSWORD RECOVERY</span>
            </div>
            <h2 class="auth-heading">Reset your password</h2>
            <p class="auth-subtext">Enter your registered work email to receive security reset instructions</p>
          </div>

          <!-- Success Notification -->
          <div *ngIf="isSubmitted()" class="alert-success">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
              <polyline points="22 4 12 14.01 9 11.01"></polyline>
            </svg>
            <div class="alert-text">
              <strong>Recovery Request Dispatched</strong>
              <p>In this local dev environment, SMTP egress is sandboxed. Please contact your workspace administrator or register a new account.</p>
            </div>
          </div>

          <!-- Reset Request Form -->
          <form *ngIf="!isSubmitted()" (ngSubmit)="onSubmit()" class="auth-form" #forgotForm="ngForm">
            <div class="form-group">
              <label for="email" class="form-label">Registered Work Email</label>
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
                  placeholder="admin@datapulse.io"
                  class="form-input"
                />
              </div>
            </div>

            <button
              type="submit"
              class="btn-primary-auth"
              [disabled]="!forgotForm.form.valid"
            >
              Send Security Reset Link
            </button>
          </form>

          <!-- Back to Login Button -->
          <div class="card-footer">
            <a routerLink="/login" class="back-link">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="19" y1="12" x2="5" y2="12"></line>
                <polyline points="12 19 5 12 12 5"></polyline>
              </svg>
              <span>Return to Sign In</span>
            </a>
          </div>
        </div>

        <div class="auth-footnote">
          <span>Enterprise End-to-End Encryption • PBKDF2-HMAC-SHA256 • Role-Based Access Control</span>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .auth-page {
      min-height: 100vh;
      background-color: #F0F5FA;
      background-image: 
        radial-gradient(circle at 12% 18%, rgba(224, 242, 254, 0.75) 0%, transparent 40%),
        radial-gradient(circle at 88% 82%, rgba(237, 233, 254, 0.75) 0%, transparent 40%);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 32px 16px;
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    }

    .auth-container {
      width: 100%;
      max-width: 440px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      align-items: center;
    }

    .auth-card {
      width: 100%;
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 16px;
      padding: 36px 32px;
      box-shadow: 0 12px 32px -4px rgba(15, 23, 42, 0.08), 0 4px 12px -2px rgba(15, 23, 42, 0.04);
      box-sizing: border-box;
    }

    .auth-brand {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      margin-bottom: 24px;
    }

    .brand-logo {
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 12px;
      filter: drop-shadow(0 4px 10px rgba(37, 99, 235, 0.3));
    }

    .brand-title {
      font-size: 22px;
      font-weight: 800;
      color: #0F172A;
      margin: 0;
      letter-spacing: -0.03em;
    }

    .brand-subtitle {
      font-size: 12px;
      color: #64748B;
      font-weight: 500;
      margin: 3px 0 0 0;
    }

    .card-intro {
      text-align: center;
      margin-bottom: 24px;
      border-top: 1px solid #F1F5F9;
      padding-top: 18px;
    }

    .badge-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 10px;
      background: rgba(37, 99, 235, 0.08);
      border: 1px solid rgba(37, 99, 235, 0.2);
      border-radius: 9999px;
      font-size: 10px;
      font-weight: 700;
      color: #2563EB;
      letter-spacing: 0.05em;
      margin-bottom: 10px;
    }

    .dot-online {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #2563EB;
      box-shadow: 0 0 6px rgba(37, 99, 235, 0.6);
    }

    .auth-heading {
      font-size: 17px;
      font-weight: 700;
      color: #0F172A;
      margin: 0 0 4px 0;
      letter-spacing: -0.02em;
    }

    .auth-subtext {
      font-size: 12.5px;
      color: #64748B;
      margin: 0;
      line-height: 1.4;
    }

    .alert-success {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      background: rgba(16, 185, 129, 0.08);
      border: 1px solid rgba(16, 185, 129, 0.25);
      color: #047857;
      padding: 14px;
      border-radius: 8px;
      font-size: 12.5px;
      margin-bottom: 20px;
    }

    .alert-text strong {
      display: block;
      margin-bottom: 3px;
      font-size: 13px;
    }

    .alert-text p {
      margin: 0;
      color: #065F46;
      line-height: 1.4;
      font-size: 12px;
    }

    .auth-form {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .form-label {
      font-size: 12.5px;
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
      height: 42px;
      padding: 0 14px 0 38px;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 8px;
      font-size: 13.5px;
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

    .card-footer {
      margin-top: 24px;
      padding-top: 18px;
      border-top: 1px solid #F1F5F9;
      text-align: center;
    }

    .back-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: #2563EB;
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
      transition: color 0.15s ease;
    }

    .back-link:hover {
      text-decoration: underline;
      color: #1D4ED8;
    }

    .auth-footnote {
      font-size: 11px;
      color: #94A3B8;
      text-align: center;
      letter-spacing: 0.02em;
    }
  `],
})
export class ForgotPasswordComponent {
  email = '';
  isSubmitted = signal<boolean>(false);

  onSubmit(): void {
    if (this.email) {
      this.isSubmitted.set(true);
    }
  }
}
