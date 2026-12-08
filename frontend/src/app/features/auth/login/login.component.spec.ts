import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router, ActivatedRoute } from '@angular/router';
import { of, throwError } from 'rxjs';
import { LoginComponent } from './login.component';
import { AuthService } from '../../../core/services/auth.service';

describe('LoginComponent', () => {
  let component: LoginComponent;
  let fixture: ComponentFixture<LoginComponent>;
  let authService: AuthService;
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();

    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        AuthService,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParams: {} },
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should create the redesigned login component', () => {
    expect(component).toBeTruthy();
  });

  it('should toggle password visibility signal', () => {
    expect(component.showPassword()).toBe(false);
    component.showPassword.set(true);
    expect(component.showPassword()).toBe(true);
    component.showPassword.set(false);
    expect(component.showPassword()).toBe(false);
  });

  it('should handle successful login and navigation', () => {
    const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockImplementation(() => Promise.resolve(true));
    vi.spyOn(authService, 'login').mockReturnValue(
      of({
        access_token: 'fake_jwt_token',
        token_type: 'bearer',
        user: {
          id: 1,
          email: 'admin@datapulse.io',
          full_name: 'Principal Architect',
          role: 'admin',
          is_active: true,
          created_at: '2026-11-20T10:00:00Z',
        },
      })
    );

    component.email = 'admin@datapulse.io';
    component.password = 'AdminPass123!';
    component.onSubmit();

    expect(authService.login).toHaveBeenCalledWith({
      email: 'admin@datapulse.io',
      password: 'AdminPass123!',
    });
    expect(navigateSpy).toHaveBeenCalledWith('/overview');
  });

  it('should fill demo email without embedding a default password', () => {
    component.fillDemoCredentials();
    expect(component.email).toBe('admin@datapulse.io');
    expect(component.password).toBe('');
    expect(component.errorMessage()).toBeNull();
  });

  it('should display error message upon authentication failure', () => {
    vi.spyOn(authService, 'login').mockReturnValue(
      throwError(() => ({
        error: { detail: 'Invalid email or password' },
      }))
    );

    component.email = 'wrong@datapulse.io';
    component.password = 'badpass';
    component.onSubmit();

    expect(component.errorMessage()).toBe('Invalid email or password');
  });
});
