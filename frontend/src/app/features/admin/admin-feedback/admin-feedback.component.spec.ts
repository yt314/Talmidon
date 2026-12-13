import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AdminSiteFeedback } from '../admin.models';
import { AdminService } from '../admin.service';
import { AdminFeedbackComponent } from './admin-feedback.component';

const row = (id: string, extra: Partial<AdminSiteFeedback> = {}): AdminSiteFeedback => ({
  id,
  message: 'רעיון',
  contactInfo: null,
  pageUrl: '/teacher',
  isHandled: false,
  createdAt: '2026-12-01T10:00:00Z',
  ...extra,
});

/** ההודעות מרצועת ההרצה: נפתח על מה שלא טופל, וסימון טיפול מרענן את הרשימה. */
describe('AdminFeedbackComponent', () => {
  let service: Record<'listFeedback' | 'markFeedbackHandled', ReturnType<typeof vi.fn>>;
  let toast: { add: ReturnType<typeof vi.fn> };
  let component: AdminFeedbackComponent;

  beforeEach(() => {
    service = {
      listFeedback: vi.fn(() => of([row('a'), row('b')])),
      markFeedbackHandled: vi.fn(() => of(undefined)),
    };
    toast = { add: vi.fn() };
    TestBed.configureTestingModule({
      imports: [AdminFeedbackComponent],
      providers: [
        { provide: AdminService, useValue: service },
        { provide: MessageService, useValue: toast },
      ],
    });
    component = TestBed.createComponent(AdminFeedbackComponent).componentInstance;
    component.ngOnInit();
  });

  it('נפתח על ההודעות שלא טופלו', () => {
    expect(service.listFeedback).toHaveBeenCalledWith(false);
    expect(component['rows']().map((r) => r.id)).toEqual(['a', 'b']);
    expect(component['loading']()).toBe(false);
  });

  it('אפשר להציג גם את מה שכבר טופל', () => {
    component['includeHandled'] = true;
    component['load']();

    expect(service.listFeedback).toHaveBeenLastCalledWith(true);
  });

  it('כשהטעינה נכשלת: מודיע, ומפסיק להציג טעינה', () => {
    service.listFeedback.mockReturnValue(throwError(() => new Error('down')));

    component['load']();

    expect(component['loading']()).toBe(false);
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', detail: 'טעינת ההודעות נכשלה.' }),
    );
  });

  it.each([true, false])('סימון כטופל (%s) נשמר ומרענן את הרשימה', (handled) => {
    service.listFeedback.mockClear();

    component['setHandled'](row('a'), handled);

    expect(service.markFeedbackHandled).toHaveBeenCalledWith('a', handled);
    expect(service.listFeedback).toHaveBeenCalledTimes(1);
  });

  it('כשהסימון נכשל: מודיע, ואינו מרענן', () => {
    service.markFeedbackHandled.mockReturnValue(throwError(() => new Error('down')));
    service.listFeedback.mockClear();

    component['setHandled'](row('a'), true);

    expect(service.listFeedback).not.toHaveBeenCalled();
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', detail: 'העדכון נכשל.' }),
    );
  });
});
