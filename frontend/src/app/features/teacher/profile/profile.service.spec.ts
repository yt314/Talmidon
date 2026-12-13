import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { AuthService } from '../../../core/auth/auth.service';
import { TeacherProfile } from './profile.models';
import { TeacherProfileService } from './profile.service';

const api = `${environment.apiUrl}/teachers/me`;

describe('TeacherProfileService', () => {
  let service: TeacherProfileService;
  let http: HttpTestingController;
  const email = signal<string | null>('dana@example.com');

  const profile = (name: string) => ({ fullName: name }) as unknown as TeacherProfile;

  beforeEach(() => {
    email.set('dana@example.com');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { currentEmail: email } },
      ],
    });
    service = TestBed.inject(TeacherProfileService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  describe('getMyProfile', () => {
    it('בקשה אחת, כמה מקומות שיבקשו באותו דף', () => {
      const seen: TeacherProfile[] = [];

      service.getMyProfile().subscribe((p) => seen.push(p));
      service.getMyProfile().subscribe((p) => seen.push(p));
      http.expectOne(api).flush(profile('דנה'));
      service.getMyProfile().subscribe((p) => seen.push(p));

      expect(seen.map((p) => p.fullName)).toEqual(['דנה', 'דנה', 'דנה']);
    });

    it('לחשבון אחר נשלחת בקשה חדשה', () => {
      service.getMyProfile().subscribe();
      http.expectOne(api).flush(profile('דנה'));

      email.set('rivka@example.com');
      let name = '';
      service.getMyProfile().subscribe((p) => (name = p.fullName));
      http.expectOne(api).flush(profile('רבקה'));

      expect(name).toBe('רבקה');
    });

    it('כישלון אינו נשמר, והקריאה הבאה מנסה שוב', () => {
      let failed = false;
      service.getMyProfile().subscribe({ error: () => (failed = true) });
      http.expectOne(api).flush('down', { status: 503, statusText: 'Service Unavailable' });
      expect(failed).toBe(true);

      let name = '';
      service.getMyProfile().subscribe((p) => (name = p.fullName));
      http.expectOne(api).flush(profile('דנה'));

      expect(name).toBe('דנה');
    });
  });

  /** כל שינוי בפרופיל מפיל את העותק השמור, והבקשה הבאה הולכת לשרת. */
  describe('שינויים מפילים את העותק השמור', () => {
    beforeEach(() => {
      service.getMyProfile().subscribe();
      http.expectOne(api).flush(profile('דנה'));
    });

    function expectRefetch(): void {
      service.getMyProfile().subscribe();
      http.expectOne(api).flush(profile('דנה'));
    }

    it('אחרי שמירת הפרופיל', () => {
      const request = { fullName: 'דנה כהן' } as never;
      service.updateMyProfile(request).subscribe();
      const req = http.expectOne(api);
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toBe(request);
      req.flush(null);

      expectRefetch();
    });

    it('אחרי שמירת התחומים', () => {
      service.setSubjects(['מתמטיקה', 'פיזיקה']).subscribe();
      const req = http.expectOne(`${api}/subjects`);
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ names: ['מתמטיקה', 'פיזיקה'] });
      req.flush([]);

      expectRefetch();
    });

    it('אחרי העלאת תמונה, שנשלחת כטופס עם שם קובץ', () => {
      service.uploadPhoto(new Blob(['x'], { type: 'image/jpeg' })).subscribe();
      const req = http.expectOne(`${api}/photo`);
      expect(req.request.method).toBe('POST');
      const file = (req.request.body as FormData).get('file') as File;
      expect(file.name).toBe('profile.jpg');
      req.flush({ photoVersion: 2 });

      expectRefetch();
    });

    it('אחרי הסרת התמונה', () => {
      service.deletePhoto().subscribe();
      const req = http.expectOne(`${api}/photo`);
      expect(req.request.method).toBe('DELETE');
      req.flush(null);

      expectRefetch();
    });

    it('אבל לא כשהשמירה נכשלת', () => {
      service.updateMyProfile({} as never).subscribe({ error: () => undefined });
      http.expectOne(api).flush('bad', { status: 400, statusText: 'Bad Request' });

      service.getMyProfile().subscribe();
      http.expectNone(api);
    });
  });

  it('קורא את הצעות התחומים', () => {
    service.subjectSuggestions().subscribe();
    http.expectOne(`${environment.apiUrl}/teachers/subject-suggestions`).flush([]);
  });

  it('קורא ושומר את שעות הזמינות', () => {
    service.getAvailability().subscribe();
    http.expectOne(`${api}/availability`).flush([]);

    const windows = [{ dayOfWeek: 0, startTime: '16:00', endTime: '19:00' }] as never;
    service.updateAvailability(windows).subscribe();
    const req = http.expectOne(`${api}/availability`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ windows });
    req.flush(null);
  });
});
