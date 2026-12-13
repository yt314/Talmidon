import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ChangeRequestStatus, LessonStatus } from './lessons.models';
import { LessonsService } from './lessons.service';

const api = `${environment.apiUrl}/lessons`;
const seriesApi = `${environment.apiUrl}/lesson-series`;

describe('LessonsService', () => {
  let service: LessonsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(LessonsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function expectCall(
    call: () => Observable<unknown>,
    method: string,
    url: string,
    body?: unknown,
  ) {
    call().subscribe();
    const req = http.expectOne((r) => r.urlWithParams === url);
    expect(req.request.method).toBe(method);
    if (body !== undefined) expect(req.request.body).toEqual(body);
    req.flush(null);
  }

  describe('list', () => {
    it('בלי סינון מבקש הכול', () => {
      expectCall(() => service.list(), 'GET', api);
    });

    it('שולח את הטווח בזמני ISO ואת הסטטוס כמספר', () => {
      const from = new Date('2026-12-01T00:00:00Z');
      const to = new Date('2026-12-31T00:00:00Z');

      service.list(from, to, LessonStatus.Requested).subscribe();
      const req = http.expectOne((r) => r.url === api);

      expect(req.request.params.get('from')).toBe('2026-12-01T00:00:00.000Z');
      expect(req.request.params.get('to')).toBe('2026-12-31T00:00:00.000Z');
      // ‎Requested‎ הוא 0 — מספר שקרי, ובכל זאת חייב להישלח
      expect(req.request.params.get('status')).toBe('0');
      req.flush([]);
    });
  });

  it('רשימת בקשות השינוי, עם סטטוס ובלעדיו', () => {
    expectCall(() => service.listChangeRequests(), 'GET', `${api}/change-requests`);
    expectCall(
      () => service.listChangeRequests(ChangeRequestStatus.Pending),
      'GET',
      `${api}/change-requests?status=0`,
    );
  });

  it('ביטול סדרה, עם או בלי מחיקת השיעורים העתידיים', () => {
    expectCall(
      () => service.cancelSeries('s1', true),
      'DELETE',
      `${seriesApi}/s1?deleteFutureOccurrences=true`,
    );
    expectCall(
      () => service.cancelSeries('s1', false),
      'DELETE',
      `${seriesApi}/s1?deleteFutureOccurrences=false`,
    );
  });

  it.each([
    [
      'create',
      (s: LessonsService) => s.create({ studentId: 'st' } as never),
      'POST',
      api,
      { studentId: 'st' },
    ],
    [
      'createSeries',
      (s: LessonsService) => s.createSeries({ studentId: 'st' } as never),
      'POST',
      seriesApi,
      { studentId: 'st' },
    ],
    [
      'update',
      (s: LessonsService) => s.update('l1', { startTime: 'a', endTime: 'b' }),
      'PUT',
      `${api}/l1`,
      { startTime: 'a', endTime: 'b' },
    ],
    ['delete', (s: LessonsService) => s.delete('l1'), 'DELETE', `${api}/l1`, undefined],
    [
      'complete',
      (s: LessonsService) => s.complete('l1', { completed: true } as never),
      'POST',
      `${api}/l1/complete`,
      { completed: true },
    ],
    ['noShow', (s: LessonsService) => s.noShow('l1'), 'POST', `${api}/l1/no-show`, {}],
    [
      'approveRequest',
      (s: LessonsService) => s.approveRequest('l1'),
      'POST',
      `${api}/l1/approve`,
      {},
    ],
    [
      'declineRequest',
      (s: LessonsService) => s.declineRequest('l1'),
      'POST',
      `${api}/l1/decline`,
      {},
    ],
    [
      'approveChangeRequest',
      (s: LessonsService) => s.approveChangeRequest('r1'),
      'POST',
      `${api}/change-requests/r1/approve`,
      {},
    ],
    [
      'rejectChangeRequest',
      (s: LessonsService) => s.rejectChangeRequest('r1'),
      'POST',
      `${api}/change-requests/r1/reject`,
      {},
    ],
  ])('%s', (_name, call, method, url, body) => {
    expectCall(() => call(service), method, url, body);
  });
});
