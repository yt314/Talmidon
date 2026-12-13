import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { environment } from '../../../../environments/environment';
import { DataExportService } from './export.service';

/** הורדת קובץ: הנתיב והטווח שנשלחים, ושם הקובץ שנשמר. */
describe('DataExportService', () => {
  let service: DataExportService;
  let http: HttpTestingController;
  let clicked: HTMLAnchorElement[];

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(DataExportService);
    http = TestBed.inject(HttpTestingController);
    clicked = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this);
    });
    URL.createObjectURL = vi.fn(() => 'blob:test');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  function respond(url: string, disposition?: string): void {
    const request = http.expectOne((r) => r.urlWithParams === url);
    request.flush(new Blob(['a,b']), {
      headers: disposition ? { 'Content-Disposition': disposition } : {},
    });
  }

  it('בלי טווח: הנתיב בלי פרמטרים', async () => {
    const done = service.download('students');
    respond(`${environment.apiUrl}/export/students.csv`);
    await done;

    expect(clicked).toHaveLength(1);
  });

  it('טווח מלא נשלח בשני הפרמטרים', async () => {
    const done = service.download('payments', { from: '2025-01-01', to: '2025-12-31' });
    respond(`${environment.apiUrl}/export/payments.csv?from=2025-01-01&to=2025-12-31`);
    await done;
  });

  it('קצה אחד נשלח לבד', async () => {
    const done = service.download('lessons', { to: '2025-06-30' });
    respond(`${environment.apiUrl}/export/lessons.csv?to=2025-06-30`);
    await done;
  });

  it('שם הקובץ נלקח מהשם המקודד בעברית', async () => {
    const done = service.download('payments', { from: '2025-01-01', to: '2025-12-31' });
    respond(
      `${environment.apiUrl}/export/payments.csv?from=2025-01-01&to=2025-12-31`,
      `attachment; filename="talmidon-payments-2025-01-01_2025-12-31.csv"; filename*=UTF-8''${encodeURIComponent('תלמידון - תשלומים - 2025-01-01 עד 2025-12-31.csv')}`,
    );
    await done;

    expect(clicked[0].download).toBe('תלמידון - תשלומים - 2025-01-01 עד 2025-12-31.csv');
  });

  it('בלי כותרת שם — שם סביר לפי הסוג', async () => {
    const done = service.download('lessons');
    respond(`${environment.apiUrl}/export/lessons.csv`);
    await done;

    expect(clicked[0].download).toBe('talmidon-lessons.csv');
  });

  it('כשההורדה נכשלת — ההבטחה נדחית ושום קובץ לא נשמר', async () => {
    const done = service.download('students');
    http
      .expectOne(`${environment.apiUrl}/export/students.csv`)
      .flush(null, { status: 500, statusText: 'Error' });

    await expect(done).rejects.toBeTruthy();
    expect(clicked).toHaveLength(0);
  });
});
