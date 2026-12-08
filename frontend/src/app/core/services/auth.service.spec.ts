import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { ModeService } from './mode.service';

describe('AuthService', () => {
  let service: AuthService;
  let httpTesting: HttpTestingController;
  let routerSpy: { navigate: ReturnType<typeof vi.fn> };
  let modeService: ModeService;

  beforeEach(() => {
    localStorage.clear();
    routerSpy = { navigate: vi.fn() };

    TestBed.configureTestingModule({
      providers: [
        AuthService,
        ModeService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: routerSpy },
      ],
    });

    service = TestBed.inject(AuthService);
    httpTesting = TestBed.inject(HttpTestingController);
    modeService = TestBed.inject(ModeService);
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.clear();
  });

  it('should be created and have initial state', () => {
    expect(service).toBeTruthy();
  });

  it('should authenticate user and store token in demo mode', async () => {
    modeService.setMode('demo');
    const res = await firstValueFrom(
      service.login({ email: 'admin@datapulse.io', password: 'AdminPass123!' })
    );
    expect(res.access_token).toBeTruthy();
    expect(res.user.email).toBe('admin@datapulse.io');
    expect(service.isAuthenticated()).toBe(true);
  });

  it('should register user and update authentication signal in demo mode', async () => {
    modeService.setMode('demo');
    const res = await firstValueFrom(
      service.register({
        email: 'analyst@datapulse.io',
        password: 'ValidPassword123!',
        full_name: 'Lead Analyst',
        role: 'analyst',
      })
    );
    expect(res.access_token).toBeTruthy();
    expect(res.user.email).toBe('analyst@datapulse.io');
    expect(service.isAuthenticated()).toBe(true);
  });

  it('should clear session and navigate to /login on logout', () => {
    modeService.setMode('demo');
    service.setDemoUser();
    expect(service.isAuthenticated()).toBe(true);

    service.logout();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.currentUser()).toBeNull();
    expect(routerSpy.navigate).toHaveBeenCalledWith(['/login']);
  });
});
