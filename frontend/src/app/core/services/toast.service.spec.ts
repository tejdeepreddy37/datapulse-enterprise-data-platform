import { TestBed } from '@angular/core/testing';
import { ToastService } from './toast.service';

describe('ToastService', () => {
  let service: ToastService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ToastService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should add a success toast', () => {
    service.success('Operation succeeded');
    const toasts = service.toasts();
    expect(toasts.length).toBe(1);
    expect(toasts[0].type).toBe('success');
    expect(toasts[0].message).toBe('Operation succeeded');
  });

  it('should add error, info, and warning toasts', () => {
    service.error('Error occurred');
    service.info('Info notice');
    service.warning('Warning notice');

    const toasts = service.toasts();
    expect(toasts.length).toBe(3);
    expect(toasts[0].type).toBe('error');
    expect(toasts[1].type).toBe('info');
    expect(toasts[2].type).toBe('warning');
  });

  it('should dismiss a toast by id', () => {
    service.info('Test removal');
    const toastId = service.toasts()[0].id;
    service.dismiss(toastId);
    expect(service.toasts().length).toBe(0);
  });
});
