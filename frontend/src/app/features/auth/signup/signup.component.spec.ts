import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { SignupComponent } from './signup.component';
import { AuthService } from '../../../core/services/auth.service';

describe('SignupComponent — Enterprise Registration', () => {
  let component: SignupComponent;
  let fixture: ComponentFixture<SignupComponent>;
  let authService: AuthService;
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [SignupComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        AuthService,
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SignupComponent);
    component = fixture.componentInstance;
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    fixture.detectChanges();
  });

  it('should create signup component successfully', () => {
    expect(component).toBeTruthy();
    expect(component.role).toBe('operator');
    expect(component.showPassword()).toBe(false);
  });

  it('should toggle password visibility signal', () => {
    expect(component.showPassword()).toBe(false);
    component.showPassword.set(true);
    expect(component.showPassword()).toBe(true);
  });

  it('should reject submission if passwords do not match', () => {
    component.fullName = 'Jane Doe';
    component.email = 'jane@enterprise.com';
    component.password = 'password123';
    component.confirmPassword = 'password456';

    component.onSubmit();

    expect(component.errorMessage()).toBe('Passwords do not match. Please re-enter.');
  });

  it('should call authService.register and navigate to overview on success', () => {
    const registerSpy = vi.spyOn(authService, 'register').mockReturnValue(
      of({
        access_token: 'fake_jwt_token',
        token_type: 'bearer',
        user: {
          id: 1,
          email: 'jane@enterprise.com',
          full_name: 'Jane Doe',
          role: 'operator',
          is_active: true,
          created_at: '2026-11-26T00:00:00Z',
        },
      })
    );
    const navSpy = vi.spyOn(router, 'navigate');

    component.fullName = 'Jane Doe';
    component.email = 'jane@enterprise.com';
    component.password = 'Secret123!';
    component.confirmPassword = 'Secret123!';

    component.onSubmit();

    expect(registerSpy).toHaveBeenCalledWith({
      email: 'jane@enterprise.com',
      password: 'Secret123!',
      full_name: 'Jane Doe',
      role: 'operator',
    });
    expect(navSpy).toHaveBeenCalledWith(['/overview']);
  });

  it('should display error message when registration fails', () => {
    vi.spyOn(authService, 'register').mockReturnValue(
      throwError(() => ({ error: { detail: 'Email already registered' } }))
    );

    component.fullName = 'Jane Doe';
    component.email = 'existing@enterprise.com';
    component.password = 'Secret123!';
    component.confirmPassword = 'Secret123!';

    component.onSubmit();

    expect(component.errorMessage()).toBe('Email already registered');
  });
});
