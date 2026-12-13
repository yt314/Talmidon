import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { environment } from '../../../environments/environment';
import { BetaNoticeComponent } from './beta-notice.component';

/**
 * תג "בהרצה" וטופס הרעיונות והתקלות. פתוח גם למי שלא מחובר, פרטי קשר לא חובה,
 * וכתובת הדף נשלחת עם ההודעה.
 */
describe('BetaNoticeComponent', () => {
  let http: HttpTestingController;
  let component: BetaNoticeComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [BetaNoticeComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    component = TestBed.createComponent(BetaNoticeComponent).componentInstance;
  });

  afterEach(() => http.verify());

  const url = `${environment.apiUrl}/public/feedback`;

  it('פתיחה מנקה אישור ושגיאה מהפעם הקודמת', () => {
    component['sent'].set(true);
    component['error'].set('קודם');

    component['open']();

    expect(component['visible']).toBe(true);
    expect(component['sent']()).toBe(false);
    expect(component['error']()).toBeNull();
  });

  it('הודעה ריקה או רווחים בלבד — לא נשלחת', () => {
    component['message'] = '   ';

    component['send']();

    http.expectNone(url);
  });

  it('נשלחת עם כתובת הדף; פרטי קשר ריקים נשלחים כ-null', () => {
    component['message'] = '  הכפתור לא עובד  ';
    component['contactInfo'] = '  ';

    component['send']();

    const req = http.expectOne(url);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      message: 'הכפתור לא עובד',
      contactInfo: null,
      pageUrl: document.location.href,
    });
    expect(component['sending']()).toBe(true);
    req.flush(null);

    expect(component['sent']()).toBe(true);
    expect(component['sending']()).toBe(false);
    expect(component['message']).toBe('');
  });

  it('פרטי קשר נשלחים כשהם מולאו', () => {
    component['message'] = 'רעיון';
    component['contactInfo'] = ' 050-1234567 ';

    component['send']();

    expect(http.expectOne(url).request.body.contactInfo).toBe('050-1234567');
  });

  it('שליחה שנכשלה — הודעת שגיאה, וההודעה שנכתבה נשארת', () => {
    component['message'] = 'רעיון';

    component['send']();
    http.expectOne(url).flush(null, { status: 500, statusText: 'Server Error' });

    expect(component['error']()).toBe('שליחת ההודעה נכשלה. נסו שוב בעוד רגע.');
    expect(component['sending']()).toBe(false);
    expect(component['message']).toBe('רעיון');
  });
});
