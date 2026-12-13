import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AdminService } from './admin.service';

const api = `${environment.apiUrl}/admin`;

describe('AdminService', () => {
  let service: AdminService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AdminService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function expectCall(call: Observable<unknown>, method: string, url: string, body?: unknown) {
    call.subscribe();
    const req = http.expectOne((r) => r.urlWithParams === url);
    expect(req.request.method).toBe(method);
    if (body !== undefined) expect(req.request.body).toEqual(body);
    req.flush(null);
  }

  it('רשימת המורות, נעילה ושחרור', () => {
    expectCall(service.listTeachers(), 'GET', `${api}/teachers`);
    expectCall(service.lockTeacher('t1'), 'POST', `${api}/teachers/t1/lock`, {});
    expectCall(service.unlockTeacher('t1'), 'POST', `${api}/teachers/t1/unlock`, {});
  });

  it('הצעות התחומים: רשימה, הוספה והסתרה', () => {
    expectCall(service.listSubjectSuggestions(), 'GET', `${api}/subject-suggestions`);
    expectCall(service.addSubjectSuggestion('גמרא'), 'POST', `${api}/subject-suggestions`, {
      name: 'גמרא',
    });
    expectCall(
      service.hideSubjectSuggestion('גמרא'),
      'DELETE',
      `${api}/subject-suggestions?name=${encodeURIComponent('גמרא')}`,
    );
  });

  it('הודעות מהאתר: רשימה וסימון טיפול', () => {
    expectCall(service.listFeedback(false), 'GET', `${api}/feedback?includeHandled=false`);
    expectCall(
      service.markFeedbackHandled('f1', true),
      'POST',
      `${api}/feedback/f1/handled?handled=true`,
      null,
    );
    expectCall(
      service.markFeedbackHandled('f1', false),
      'POST',
      `${api}/feedback/f1/handled?handled=false`,
      null,
    );
  });

  describe('יומן התקלות', () => {
    it('בלי קוד לחיפוש, מסנן לפי טיפול', () => {
      expectCall(service.listErrors(true, ''), 'GET', `${api}/errors?includeHandled=true`);
      expectCall(service.listErrors(false, '   '), 'GET', `${api}/errors?includeHandled=false`);
    });

    it('קוד לחיפוש, בלי רווחים, במקום סינון הטיפול', () => {
      expectCall(service.listErrors(false, '  ABC123 '), 'GET', `${api}/errors?reference=ABC123`);
    });

    it('מונה התקלות הפתוחות, תקלה אחת וסימון טיפול', () => {
      expectCall(service.openErrorCount(), 'GET', `${api}/errors/open-count`);
      expectCall(service.getError('e1'), 'GET', `${api}/errors/e1`);
      expectCall(
        service.markErrorHandled('e1', true),
        'POST',
        `${api}/errors/e1/handled?handled=true`,
        null,
      );
    });
  });
});
