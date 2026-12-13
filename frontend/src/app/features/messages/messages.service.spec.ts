import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { MessagesService } from './messages.service';

const base = `${environment.apiUrl}/messages`;

describe('MessagesService', () => {
  let service: MessagesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(MessagesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function expectCall(call: Observable<unknown>, method: string, url: string, body?: unknown) {
    call.subscribe();
    const req = http.expectOne(url);
    expect(req.request.method).toBe(method);
    if (body !== undefined) expect(req.request.body).toEqual(body);
    req.flush(null);
  }

  describe('הצד של המורה', () => {
    it('התיבה כוללת שיחות סגורות, אלא אם ביקשו אחרת', () => {
      expectCall(service.inbox(), 'GET', `${base}?includeClosed=true`);
      expectCall(service.inbox(false), 'GET', `${base}?includeClosed=false`);
    });

    it('מונה ההודעות שלא נקראו, הנמענים ושיחה אחת', () => {
      expectCall(service.teacherUnreadCount(), 'GET', `${base}/unread-count`);
      expectCall(service.recipients(), 'GET', `${base}/recipients`);
      expectCall(service.thread('t1'), 'GET', `${base}/t1`);
    });

    it('פתיחת שיחה ותשובה בה', () => {
      const request = {
        studentId: 's1',
        counterpartRole: 1,
        counterpartId: 'p1',
        subject: 'שיעורי בית',
        body: 'שלום',
      };
      expectCall(service.startThread(request), 'POST', base, request);
      expectCall(service.teacherReply('t1', 'תודה'), 'POST', `${base}/t1/reply`, { body: 'תודה' });
    });

    it('סגירת שיחה ופתיחתה מחדש', () => {
      expectCall(service.setClosed('t1', true), 'POST', `${base}/t1/close`, {});
      expectCall(service.setClosed('t1', false), 'POST', `${base}/t1/reopen`, {});
    });
  });

  describe('הצד של התלמידה וההורה', () => {
    it('השיחות שלהם, המונה ושיחה אחת', () => {
      expectCall(service.myThreads(), 'GET', `${base}/mine`);
      expectCall(service.myUnreadCount(), 'GET', `${base}/mine/unread-count`);
      expectCall(service.myThread('t1'), 'GET', `${base}/mine/t1`);
    });

    it('פתיחת שיחה ותשובה בה', () => {
      const request = {
        studentId: null,
        relatedNoteId: 'n1',
        subject: 'שאלה',
        body: 'מה עם השיעור?',
      };
      expectCall(service.startMyThread(request), 'POST', `${base}/mine`, request);
      expectCall(service.myReply('t1', 'תודה'), 'POST', `${base}/mine/t1/reply`, { body: 'תודה' });
    });
  });
});
