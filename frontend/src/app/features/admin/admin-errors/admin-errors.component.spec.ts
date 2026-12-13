import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminError, AdminErrorDetail } from '../admin.models';
import { AdminService } from '../admin.service';
import { AdminErrorsComponent } from './admin-errors.component';

const error = (id: string, extra: Partial<AdminError> = {}): AdminError => ({
  id,
  reference: `ERR-${id}`,
  occurredAt: '2026-03-01T10:00:00Z',
  source: 'request',
  kind: 'NullReferenceException',
  message: 'Object reference not set',
  path: '/api/lessons',
  method: 'GET',
  userEmail: 'teacher@example.com',
  isHandled: false,
  ...extra,
});

const detail = (id: string, extra: Partial<AdminErrorDetail> = {}): AdminErrorDetail => ({
  ...error(id),
  detail: 'at Talmidon.Api.LessonsController.Get()',
  tenantId: 't1',
  ...extra,
});

/** יומן התקלות: מגיעים לתקלה לפי הקוד שהמשתמשת ראתה, פותחים את פרטיה ומעתיקים אותם. */
describe('AdminErrorsComponent', () => {
  let service: Record<'listErrors' | 'getError' | 'markErrorHandled', ReturnType<typeof vi.fn>>;
  let toast: { add: ReturnType<typeof vi.fn> };
  let component: AdminErrorsComponent;

  beforeEach(() => {
    service = {
      listErrors: vi.fn(() => of([error('a'), error('b')])),
      getError: vi.fn((id: string) => of(detail(id))),
      markErrorHandled: vi.fn(() => of(undefined)),
    };
    toast = { add: vi.fn() };
    TestBed.configureTestingModule({
      imports: [AdminErrorsComponent],
      providers: [
        { provide: AdminService, useValue: service },
        { provide: MessageService, useValue: toast },
      ],
    });
    component = TestBed.createComponent(AdminErrorsComponent).componentInstance;
    component.ngOnInit();
  });

  afterEach(() => vi.restoreAllMocks());

  it('נפתח על התקלות שלא טופלו, בלי חיפוש', () => {
    expect(service.listErrors).toHaveBeenCalledWith(false, '');
    expect(component['rows']().map((r) => r.id)).toEqual(['a', 'b']);
    expect(component['loading']()).toBe(false);
  });

  it('החיפוש והמתג "כולל שטופלו" נשלחים לשרת, וניקוי החיפוש טוען מחדש', () => {
    component['includeHandled'] = true;
    component['search'] = 'ERR-a';
    component['load']();
    expect(service.listErrors).toHaveBeenLastCalledWith(true, 'ERR-a');

    component['clearSearch']();
    expect(component['search']).toBe('');
    expect(service.listErrors).toHaveBeenLastCalledWith(true, '');
  });

  it('טעינה שנכשלה — הודעה, ולא טעינה אינסופית', () => {
    service.listErrors.mockReturnValue(throwError(() => new Error('x')));
    component['load']();
    expect(component['loading']()).toBe(false);
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', detail: 'טעינת התקלות נכשלה.' }),
    );
  });

  it('פתיחת תקלה טוענת את עקבת המחסנית; לחיצה שנייה סוגרת', () => {
    component['toggle'](error('a'));
    expect(component['openId']()).toBe('a');
    expect(component['openDetail']()!.detail).toContain('LessonsController');

    component['toggle'](error('a'));
    expect(component['openId']()).toBeNull();
    expect(component['openDetail']()).toBeNull();
  });

  it('מעבר לתקלה אחרת מנקה את הפרטים הקודמים עד שהחדשים מגיעים', () => {
    component['toggle'](error('a'));
    const pending = new Subject<AdminErrorDetail>();
    service.getError.mockReturnValue(pending);

    component['toggle'](error('b'));
    expect(component['openId']()).toBe('b');
    expect(component['openDetail']()).toBeNull();

    pending.next(detail('b'));
    expect(component['openDetail']()!.id).toBe('b');
  });

  it('פרטים שלא נטענו — הודעה', () => {
    service.getError.mockReturnValue(throwError(() => new Error('x')));
    component['toggle'](error('a'));
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ detail: 'טעינת פרטי התקלה נכשלה.' }),
    );
  });

  it('טעינה מחדש סוגרת את התקלה הפתוחה', () => {
    component['toggle'](error('a'));
    component['load']();
    expect(component['openId']()).toBeNull();
  });

  it('סימון "טופלה" נשמר והרשימה נטענת מחדש; כישלון מודיע', () => {
    component['setHandled'](error('a'), true);
    expect(service.markErrorHandled).toHaveBeenCalledWith('a', true);
    expect(service.listErrors).toHaveBeenCalledTimes(2);

    service.markErrorHandled.mockReturnValue(throwError(() => new Error('x')));
    component['setHandled'](error('a'), false);
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ detail: 'העדכון נכשל.' }));
  });

  describe('העתקה', () => {
    let writeText: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      writeText = vi.fn(() => Promise.resolve());
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    });

    it('כל הפרטים בעותק אחד, ועקבת המחסנית אחרי שורה ריקה', async () => {
      component['copy'](detail('a'));
      await Promise.resolve();

      expect(writeText).toHaveBeenCalledWith(
        [
          'קוד תקלה: ERR-a',
          'מתי: 2026-03-01T10:00:00Z',
          'מה: NullReferenceException — Object reference not set',
          'איפה: GET /api/lessons',
          'מי: teacher@example.com',
          '',
          'at Talmidon.Api.LessonsController.Get()',
        ].join('\n'),
      );
      expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
    });

    it('תקלה של משימת רקע — בלי שורת "מי" ובלי רווחים מיותרים ב"איפה"', () => {
      component['copy'](
        detail('a', { method: null, path: 'LessonReminderJob', userEmail: null, detail: null }),
      );

      const text = writeText.mock.calls[0][0] as string;
      expect(text.split('\n')).toContain('איפה: LessonReminderJob');
      expect(text).not.toContain('מי:');
      expect(text.split('\n')).toHaveLength(4);
    });

    it('בלי שיטה ובלי נתיב — בלי שורת "איפה" ריקה', () => {
      component['copy'](detail('a', { method: null, path: null }));

      expect(writeText.mock.calls[0][0]).not.toContain('איפה');
    });

    it('העתקה שנחסמה — הסבר איך להעתיק ידנית', async () => {
      writeText.mockReturnValue(Promise.reject(new Error('denied')));

      component['copy'](detail('a'));
      await vi.waitFor(() => expect(toast.add).toHaveBeenCalled());

      expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }));
    });
  });
});
