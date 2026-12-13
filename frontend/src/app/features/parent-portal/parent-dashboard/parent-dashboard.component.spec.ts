import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Lesson, LessonStatus } from '../../lessons/lessons.models';
import { OpenCharge } from '../../payments/payments.models';
import { ParentPortalService } from '../parent-portal.service';
import { ParentDashboardComponent } from './parent-dashboard.component';

const NOW = new Date(2026, 2, 10, 12, 0);
const day = (d: number, hour = 16) => new Date(2026, 2, d, hour).toISOString();

const lesson = (
  id: string,
  startTime: string,
  status: LessonStatus,
  studentName = 'נועה',
): Lesson =>
  ({ id, studentId: 's1', studentName, startTime, endTime: startTime, status }) as Lesson;

const charge = (amount: number): OpenCharge => ({
  lessonId: `l${amount}`,
  studentId: 's1',
  studentName: 'נועה',
  lessonStartTime: day(1),
  amount,
});

/**
 * דף הבית של ההורה: כמה ילדים, מתי השיעור הבא, כמה פתוח לתשלום — ובקשות שהמורה דחתה,
 * כדי שלא ייעלמו בשקט.
 */
describe('ParentDashboardComponent', () => {
  let portal: Record<'myChildren' | 'myLessons' | 'myOpenCharges', ReturnType<typeof vi.fn>>;

  function create(): ParentDashboardComponent {
    TestBed.configureTestingModule({
      imports: [ParentDashboardComponent],
      providers: [provideRouter([]), { provide: ParentPortalService, useValue: portal }],
    });
    const component = TestBed.createComponent(ParentDashboardComponent).componentInstance;
    component.ngOnInit();
    return component;
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    portal = {
      myChildren: vi.fn(() =>
        of([
          { id: 's1', fullName: 'נועה' },
          { id: 's2', fullName: 'איתי' },
        ]),
      ),
      myLessons: vi.fn(() =>
        of([
          lesson('past', day(9), LessonStatus.Scheduled),
          lesson('later', day(14), LessonStatus.Scheduled, 'איתי'),
          lesson('next', day(11), LessonStatus.Requested),
          lesson('cancelled', day(12), LessonStatus.Cancelled),
          lesson('declined', day(13), LessonStatus.Declined),
          lesson('declined-past', day(8), LessonStatus.Declined),
        ]),
      ),
      myOpenCharges: vi.fn(() => of([charge(150), charge(120)])),
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('לפני שהנתונים מגיעים — null, כדי שהכרטיסים יציגו טעינה ולא אפס', () => {
    portal.myChildren.mockReturnValue(of());
    portal.myLessons.mockReturnValue(of());
    portal.myOpenCharges.mockReturnValue(of());
    const component = create();

    expect(component['childrenNames']()).toBeNull();
    expect(component['upcomingLessons']()).toBeNull();
    expect(component['openChargesTotal']()).toBeNull();
    expect(component['openChargesCount']()).toBeNull();
  });

  it('שמות הילדים, וסכום החיובים הפתוחים ומספרם', () => {
    const component = create();

    expect(component['childrenNames']()).toBe('נועה, איתי');
    expect(component['openChargesTotal']()).toBe(270);
    expect(component['openChargesCount']()).toBe(2);
  });

  it('השיעורים הקרובים לפי הסדר, כולל בקשה שממתינה, בלי מה שעבר או בוטל', () => {
    const component = create();

    expect(component['upcomingLessons']()!.map((l) => l.id)).toEqual(['next', 'later']);
    expect(component['nextLesson']()!.id).toBe('next');
  });

  it('בקשה שנדחתה מוצגת עד שמועדה עובר', () => {
    const component = create();
    expect(component['declinedRequests']().map((l) => l.id)).toEqual(['declined']);
  });

  it('השיעור הבא מתעדכן עם השעון, גם בלי טעינה מחדש', () => {
    const component = create();
    vi.setSystemTime(new Date(2026, 2, 12));
    expect(component['nextLesson']()!.id).toBe('later');
  });

  it('תקלה בכל אחת מהבקשות מציגה ריק, ולא טעינה אינסופית', () => {
    portal.myChildren.mockReturnValue(throwError(() => new Error('x')));
    portal.myLessons.mockReturnValue(throwError(() => new Error('x')));
    portal.myOpenCharges.mockReturnValue(throwError(() => new Error('x')));
    const component = create();

    expect(component['childrenNames']()).toBe('');
    expect(component['upcomingLessons']()).toEqual([]);
    expect(component['nextLesson']()).toBeNull();
    expect(component['openChargesTotal']()).toBe(0);
    expect(component['openChargesCount']()).toBe(0);
  });

  it('בתצוגה: הבקשה שנדחתה עם כפתור לבקשת מועד אחר, והשיעורים הקרובים', () => {
    const fixture = TestBed.configureTestingModule({
      imports: [ParentDashboardComponent],
      providers: [provideRouter([]), { provide: ParentPortalService, useValue: portal }],
    }).createComponent(ParentDashboardComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.textContent).toContain('בקשות שלא אושרו');
    const requestAgain = [...el.querySelectorAll('a, button')].filter((b) =>
      b.textContent?.includes('בקשת מועד אחר'),
    );
    expect(requestAgain).toHaveLength(1);
    expect(el.textContent).toContain('ממתין לאישור');
    expect(el.textContent).not.toContain('אין שיעורים קרובים מתוזמנים');
  });

  it('בתצוגה: בלי שיעורים — הודעה, ובלי כרטיס בקשות שנדחו', () => {
    portal.myLessons.mockReturnValue(of([]));
    const fixture = TestBed.configureTestingModule({
      imports: [ParentDashboardComponent],
      providers: [provideRouter([]), { provide: ParentPortalService, useValue: portal }],
    }).createComponent(ParentDashboardComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.textContent).toContain('אין שיעורים קרובים מתוזמנים');
    expect(el.textContent).not.toContain('בקשות שלא אושרו');
  });
});
