import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubResizeObserver } from '../../../../testing/resize-observer';
import { OpenCharge, Payment } from '../../payments/payments.models';
import { ParentPortalService } from '../parent-portal.service';
import { ParentPaymentsComponent } from './parent-payments.component';

const charge = (lessonId: string, amount: number, studentName = 'נועה'): OpenCharge => ({
  lessonId,
  studentId: 's1',
  studentName,
  lessonStartTime: '2026-03-10T14:00:00Z',
  amount,
});

const payment = (id: string, amount: number, method: string | null): Payment => ({
  id,
  parentId: 'p1',
  parentName: 'רחל',
  amount,
  paidDate: '2026-03-15',
  method,
  note: null,
  lessonCount: 2,
  confirmationSentAt: null,
});

/** התשלומים של ההורה: מה פתוח לתשלום וכמה בסך הכול, ומה כבר שולם. */
describe('ParentPaymentsComponent', () => {
  let portal: Record<'myOpenCharges' | 'myPayments', ReturnType<typeof vi.fn>>;

  function render() {
    TestBed.configureTestingModule({
      imports: [ParentPaymentsComponent],
      providers: [{ provide: ParentPortalService, useValue: portal }],
    });
    const fixture = TestBed.createComponent(ParentPaymentsComponent);
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance,
      text: () => {
        fixture.detectChanges();
        return fixture.nativeElement.textContent as string;
      },
    };
  }

  beforeEach(() => {
    stubResizeObserver();
    portal = {
      myOpenCharges: vi.fn(() => of([charge('l1', 120), charge('l2', 150, 'איתי')])),
      myPayments: vi.fn(() => of([payment('pay1', 300, 'העברה'), payment('pay2', 120, null)])),
    };
  });

  afterEach(() => vi.unstubAllGlobals());

  it('החיובים הפתוחים, וסכומם הכולל מעל הטבלה', () => {
    const { component, text } = render();

    expect(component['openChargesTotal']()).toBe(270);
    expect(text()).toContain('סה"כ פתוח לתשלום: 270 ₪');
    expect(text()).toContain('איתי');
    expect(text()).toContain('150 ₪');
  });

  it('בלי חיובים פתוחים — הודעה, ובלי שורת סכום של 0', () => {
    portal.myOpenCharges.mockReturnValue(of([]));
    const { component, text } = render();

    expect(component['openChargesTotal']()).toBe(0);
    expect(text()).toContain('אין חיובים פתוחים כרגע.');
    expect(text()).not.toContain('סה"כ פתוח לתשלום');
  });

  it('בזמן הטעינה — בלי שורת סכום', () => {
    portal.myOpenCharges.mockReturnValue(of());
    const { component, text } = render();

    expect(component['openChargesLoading']()).toBe(true);
    expect(text()).not.toContain('סה"כ פתוח לתשלום');
  });

  it('היסטוריית התשלומים נטענת, ואמצעי חסר מוצג כמקף', () => {
    const { component, fixture } = render();

    expect(component['payments']().map((p) => p.id)).toEqual(['pay1', 'pay2']);
    expect(component['paymentsLoading']()).toBe(false);

    const tab = [...fixture.nativeElement.querySelectorAll('p-tab')].find((t: Element) =>
      t.textContent?.includes('היסטוריית תשלומים'),
    ) as HTMLElement;
    tab.click();
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('300 ₪');
    expect(text).toContain('העברה');
    expect(text).toContain('—');
  });

  it('שגיאות בטעינה — שתי הטבלאות מפסיקות להיטען', () => {
    portal.myOpenCharges.mockReturnValue(throwError(() => new Error('x')));
    portal.myPayments.mockReturnValue(throwError(() => new Error('x')));
    const { component } = render();

    expect(component['openChargesLoading']()).toBe(false);
    expect(component['paymentsLoading']()).toBe(false);
    expect(component['openCharges']()).toEqual([]);
  });
});
