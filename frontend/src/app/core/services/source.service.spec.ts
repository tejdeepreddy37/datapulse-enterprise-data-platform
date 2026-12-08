import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { SourceService } from './source.service';
import { ModeService } from './mode.service';
import { DataSource } from '../models/source.model';

describe('SourceService', () => {
  let service: SourceService;
  let modeService: ModeService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        SourceService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(SourceService);
    modeService = TestBed.inject(ModeService);
    modeService.setMode('live');
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should fetch sources with query parameters', () => {
    const mockSources: DataSource[] = [
      {
        id: 1,
        name: 'CSV Source',
        source_type: 'csv',
        validation_config: null,
        is_active: true,
        created_at: '2026-11-15T10:00:00Z',
      },
    ];

    service.getSources(0, 10, true).subscribe((data) => {
      expect(data.length).toBe(1);
      expect(data[0].name).toBe('CSV Source');
    });

    const req = httpTesting.expectOne('/api/v1/sources?skip=0&limit=10&is_active=true');
    expect(req.request.method).toBe('GET');
    req.flush(mockSources);
  });

  it('should create a new source', () => {
    const newSource = { name: 'REST Source', source_type: 'rest' as const };
    const mockCreated: DataSource = {
      id: 2,
      name: 'REST Source',
      source_type: 'rest',
      validation_config: null,
      is_active: true,
      created_at: '2026-11-15T10:00:00Z',
    };

    service.createSource(newSource).subscribe((res) => {
      expect(res.id).toBe(2);
      expect(res.name).toBe('REST Source');
    });

    const req = httpTesting.expectOne('/api/v1/sources');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(newSource);
    req.flush(mockCreated);
  });

  it('should activate and deactivate source', () => {
    const mockRes: DataSource = {
      id: 1,
      name: 'Test',
      source_type: 'csv',
      validation_config: null,
      is_active: true,
      created_at: '2026-11-15T10:00:00Z',
    };

    service.activateSource(1).subscribe((res) => {
      expect(res.is_active).toBe(true);
    });

    const reqAct = httpTesting.expectOne('/api/v1/sources/1/activate');
    expect(reqAct.request.method).toBe('PATCH');
    reqAct.flush(mockRes);

    service.deactivateSource(1).subscribe((res) => {
      expect(res.is_active).toBe(false);
    });

    const reqDeact = httpTesting.expectOne('/api/v1/sources/1/deactivate');
    expect(reqDeact.request.method).toBe('PATCH');
    reqDeact.flush({ ...mockRes, is_active: false });
  });

  it('should return demo sources without http call when in demo mode', () => {
    modeService.setMode('demo');
    service.getSources().subscribe((sources) => {
      expect(sources.length).toBeGreaterThan(0);
      expect(sources[0].name).toBe('SAP ERP Inventory Stream');
    });
    httpTesting.expectNone('/api/v1/sources');
  });
});
