import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { environment } from '../../../environments/environment';
import { ChangeRequestType } from '../lessons/lessons.models';
import { ParentPortalService } from './parent-portal.service';

const api = environment.apiUrl;

/** הכתובות שפורטל ההורה פונה אליהן. השרת מסנן לפי ההורה המחובר, לא לפי מזהה בכתובת. */
describe('ParentPortalService', () => {
  let service: ParentPortalService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ParentPortalService);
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

  it('הילדים שלי', () => {
    expectCall(() => service.myChildren(), 'GET', `${api}/students/mine`);
  });

  it('השיעורים — של כל הילדים, או של ילד/ה אחד/ת', () => {
    expectCall(() => service.myLessons(), 'GET', `${api}/lessons/mine`);
    expectCall(() => service.myLessons(null), 'GET', `${api}/lessons/mine`);
    expectCall(() => service.myLessons('s1'), 'GET', `${api}/lessons/mine?studentId=s1`);
  });

  it('ההערות — של כל הילדים, או של ילד/ה אחד/ת', () => {
    expectCall(() => service.myNotes(), 'GET', `${api}/notes/mine`);
    expectCall(() => service.myNotes('s1'), 'GET', `${api}/notes/mine?studentId=s1`);
  });

  it('בקשת שיעור חדש', () => {
    const request = {
      studentId: 's1',
      startTime: '2026-03-12T14:00:00.000Z',
      endTime: '2026-03-12T15:00:00.000Z',
      reason: null,
    };
    expectCall(() => service.requestLesson(request), 'POST', `${api}/lessons/requests`, request);
  });

  it('בקשת ביטול או שינוי מועד לשיעור', () => {
    const request = { type: ChangeRequestType.Cancel, reason: 'מחלה' };
    expectCall(
      () => service.requestChange('l1', request),
      'POST',
      `${api}/lessons/l1/change-requests`,
      request,
    );
  });

  it('הבקשות שלי', () => {
    expectCall(() => service.myChangeRequests(), 'GET', `${api}/lessons/my-change-requests`);
  });

  it('החיובים הפתוחים וההיסטוריה', () => {
    expectCall(() => service.myOpenCharges(), 'GET', `${api}/payments/mine/open-charges`);
    expectCall(() => service.myPayments(), 'GET', `${api}/payments/mine`);
  });
});
