import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContactRequest, ContactRequestStatus } from './contact-requests.models';
import { ContactRequestsComponent } from './contact-requests.component';
import { ContactRequestsService } from './contact-requests.service';

const request = (
  id: string,
  status: ContactRequestStatus,
  extra: Partial<ContactRequest> = {},
): ContactRequest => ({
  id,
  fullName: 'אמא של דנה',
  phone: '050-1234567',
  email: 'dana.mom@example.com',
  subject: 'מתמטיקה',
  message: 'מחפשת מורה לכיתה ה',
  status,
  createdAt: '2026-03-01T10:00:00Z',
  ...extra,
});

/**
 * תיבת הפניות מהפרופיל הציבורי: כך מגיעים תלמידים חדשים, ולכן אסור שפנייה תיעלם —
 * לא במסנן, לא בעדכון שנכשל, ולא במחיקה בלי אישור.
 */
describe('ContactRequestsComponent', () => {
  let service: Record<'list' | 'updateStatus' | 'delete', ReturnType<typeof vi.fn>>;
  let toast: { add: ReturnType<typeof vi.fn> };
  let confirmed: Confirmation | undefined;
  let navigate: ReturnType<typeof vi.fn>;
  let component: ContactRequestsComponent;

  beforeEach(() => {
    service = {
      list: vi.fn(() =>
        of([
          request('a', ContactRequestStatus.New),
          request('b', ContactRequestStatus.Handled),
          request('c', ContactRequestStatus.Closed),
        ]),
      ),
      updateStatus: vi.fn(() => of(undefined)),
      delete: vi.fn(() => of(undefined)),
    };
    toast = { add: vi.fn() };
    confirmed = undefined;
    navigate = vi.fn(() => Promise.resolve(true));
    TestBed.configureTestingModule({
      imports: [ContactRequestsComponent],
      providers: [
        { provide: ContactRequestsService, useValue: service },
        { provide: MessageService, useValue: toast },
        {
          provide: ConfirmationService,
          useValue: { confirm: (c: Confirmation) => (confirmed = c) },
        },
        { provide: Router, useValue: { navigate } },
      ],
    });
    component = TestBed.createComponent(ContactRequestsComponent).componentInstance;
    component.ngOnInit();
  });

  afterEach(() => vi.restoreAllMocks());

  const ids = () => component['visible']().map((c) => c.id);

  it('נפתח על הפניות החדשות', () => {
    expect(component['loading']()).toBe(false);
    expect(ids()).toEqual(['a']);
  });

  it('המסנן מציג כל מצב, ו"הכול" מציג את כולן', () => {
    component['filter'].set(ContactRequestStatus.Closed);
    expect(ids()).toEqual(['c']);

    component['showAll']();
    expect(ids()).toEqual(['a', 'b', 'c']);
  });

  it('רשימה ריקה בגלל המסנן מובחנת מתיבה ריקה באמת', () => {
    service.list.mockReturnValue(of([request('b', ContactRequestStatus.Handled)]));
    component.ngOnInit();
    expect(component['hiddenByFilter']()).toBe(true);

    service.list.mockReturnValue(of([]));
    component.ngOnInit();
    expect(component['hiddenByFilter']()).toBe(false);
  });

  it('טעינה שנכשלה לא משאירה את המסך בטעינה', () => {
    service.list.mockReturnValue(throwError(() => new Error('x')));
    component.ngOnInit();
    expect(component['loading']()).toBe(false);
  });

  it('סימון "בטיפול" מעביר את הפנייה, והיא יוצאת מהחדשות', () => {
    component['setStatus'](request('a', ContactRequestStatus.New), ContactRequestStatus.Handled);

    expect(service.updateStatus).toHaveBeenCalledWith('a', ContactRequestStatus.Handled);
    expect(ids()).toEqual([]);
    expect(component['all']().find((c) => c.id === 'a')!.status).toBe(ContactRequestStatus.Handled);
  });

  it('עדכון שנכשל משאיר את הפנייה כמו שהייתה, עם הודעה', () => {
    service.updateStatus.mockReturnValue(throwError(() => new Error('x')));

    component['setStatus'](request('a', ContactRequestStatus.New), ContactRequestStatus.Closed);

    expect(ids()).toEqual(['a']);
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });

  it('מחיקה רק אחרי אישור, ואז הפנייה יורדת מהרשימה', () => {
    component['confirmDelete'](request('a', ContactRequestStatus.New));
    expect(service.delete).not.toHaveBeenCalled();
    expect(confirmed!.message).toContain('אמא של דנה');

    confirmed!.accept!();

    expect(service.delete).toHaveBeenCalledWith('a');
    expect(component['all']().map((c) => c.id)).toEqual(['b', 'c']);
  });

  it('מחיקה שנכשלה משאירה את הפנייה, עם הודעה', () => {
    service.delete.mockReturnValue(throwError(() => new Error('x')));
    component['confirmDelete'](request('a', ContactRequestStatus.New));

    confirmed!.accept!();

    expect(component['all']()).toHaveLength(3);
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });

  it('"פתיחה כתלמידה" עוברת לרשימת התלמידות עם הפנייה, כדי שהפרטים ימולאו מעצמם', () => {
    component.openAsStudent(request('a', ContactRequestStatus.New));
    expect(navigate).toHaveBeenCalledWith(['/app/students'], { queryParams: { fromContact: 'a' } });
  });

  it('וואטסאפ נפתח למספר הבינלאומי, עם פתיחה בשם הפונה', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);

    component['openWhatsapp'](request('a', ContactRequestStatus.New));

    const [url, target] = open.mock.calls[0] as [string, string];
    expect(url).toMatch(/^https:\/\/wa\.me\/972501234567\?text=/);
    expect(decodeURIComponent(url)).toContain('שלום אמא של דנה');
    expect(target).toBe('_blank');
  });

  it('מייל נפתח עם הנושא והפנייה המקורית מצוטטת', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);

    component['openEmail'](request('a', ContactRequestStatus.New));

    const [url] = open.mock.calls[0] as [string];
    const decoded = decodeURIComponent(url);
    expect(url).toMatch(/^mailto:dana\.mom@example\.com\?/);
    expect(decoded).toContain('בנוגע לפנייתך בנושא מתמטיקה');
    expect(decoded).toContain('--- הפנייה שלך ---\nמחפשת מורה לכיתה ה');
  });

  it('פנייה בלי נושא — נושא כללי; בלי מייל — לא נפתח דבר', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);

    component['openEmail'](request('a', ContactRequestStatus.New, { subject: null }));
    expect(decodeURIComponent((open.mock.calls[0] as [string])[0])).toContain(
      'בנוגע לפנייתך דרך תלמידון',
    );

    component['openEmail'](request('a', ContactRequestStatus.New, { email: null }));
    expect(open).toHaveBeenCalledTimes(1);
  });
});
