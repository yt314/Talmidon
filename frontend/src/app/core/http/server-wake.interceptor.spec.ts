import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serverWakeInterceptor } from './server-wake.interceptor';
import { ServerWakeService } from './server-wake.service';

/** ההודעה "השרת מתעורר": נדלקת רק אחרי ארבע שניות בלי תשובה, ונכבית כשהבקשה נגמרת בכל דרך. */
describe('serverWakeInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let wake: ServerWakeService;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([serverWakeInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    wake = TestBed.inject(ServerWakeService);
  });

  afterEach(() => {
    backend.verify();
    vi.useRealTimers();
  });

  it('בקשה שחוזרת מהר — ההודעה לא מופיעה, גם לא אחר כך', () => {
    http.get('/api/x').subscribe();
    vi.advanceTimersByTime(1000);
    backend.expectOne('/api/x').flush({});

    vi.advanceTimersByTime(10_000);

    expect(wake.waking()).toBe(false);
  });

  it('נדלקת בדיוק אחרי ארבע שניות, ונכבית כשהתשובה מגיעה', () => {
    http.get('/api/x').subscribe();

    vi.advanceTimersByTime(3999);
    expect(wake.waking()).toBe(false);

    vi.advanceTimersByTime(1);
    expect(wake.waking()).toBe(true);

    backend.expectOne('/api/x').flush({});
    expect(wake.waking()).toBe(false);
  });

  it('בקשה איטית שנכשלה — ההודעה נכבית, ולא נשארת תלויה על המסך', () => {
    http.get('/api/x').subscribe({ error: () => undefined });
    vi.advanceTimersByTime(5000);

    backend.expectOne('/api/x').flush('down', { status: 502, statusText: 'Bad Gateway' });

    expect(wake.waking()).toBe(false);
  });

  it('בקשה שבוטלה (מעבר מסך) — ההודעה נכבית', () => {
    const sub = http.get('/api/x').subscribe();
    vi.advanceTimersByTime(5000);
    const req = backend.expectOne('/api/x');

    sub.unsubscribe();

    expect(req.cancelled).toBe(true);
    expect(wake.waking()).toBe(false);
  });

  it('שתי בקשות איטיות במקביל — ההודעה נשארת עד שגם השנייה חוזרת', () => {
    http.get('/api/a').subscribe();
    http.get('/api/b').subscribe();
    vi.advanceTimersByTime(4000);
    expect(wake.waking()).toBe(true);

    backend.expectOne('/api/a').flush({});
    expect(wake.waking()).toBe(true);

    backend.expectOne('/api/b').flush({});
    expect(wake.waking()).toBe(false);
  });

  it('בקשה מהירה לצד איטית אינה מכבה את ההודעה של האיטית', () => {
    http.get('/api/slow').subscribe();
    vi.advanceTimersByTime(3000);
    http.get('/api/fast').subscribe();
    vi.advanceTimersByTime(1000);
    expect(wake.waking()).toBe(true);

    backend.expectOne('/api/fast').flush({});
    expect(wake.waking()).toBe(true);

    backend.expectOne('/api/slow').flush({});
    expect(wake.waking()).toBe(false);
  });
});
