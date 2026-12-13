import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LessonStatus } from '../../lessons/lessons.models';
import { StudentLesson } from '../student-portal.models';
import { StudentPortalService } from '../student-portal.service';
import { StudentDashboardComponent } from './student-dashboard.component';

const NOW = new Date(2026, 2, 10, 12, 0);
const day = (d: number, hour = 16) => new Date(2026, 2, d, hour).toISOString();

const lesson = (
  id: string,
  startTime: string,
  status: LessonStatus,
  homework: string | null = null,
): StudentLesson => ({ id, startTime, endTime: startTime, status, homework });

/**
 * המסך הראשי של התלמידה: מתי השיעור הבא, מה שיעורי הבית האחרונים, היומן הקרוב —
 * ובקשות שהמורה דחתה, כדי שלא ייעלמו בשקט.
 */
describe('StudentDashboardComponent', () => {
  let portal: { mySchedule: ReturnType<typeof vi.fn> };

  function render() {
    TestBed.configureTestingModule({
      imports: [StudentDashboardComponent],
      providers: [provideRouter([]), { provide: StudentPortalService, useValue: portal }],
    });
    const fixture = TestBed.createComponent(StudentDashboardComponent);
    fixture.detectChanges();
    return { component: fixture.componentInstance, text: () => fixture.nativeElement.textContent };
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    portal = { mySchedule: vi.fn(() => of([])) };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('לפני שהיומן מגיע — "טוען", ולא "אין שיעורים קרובים"', () => {
    portal.mySchedule.mockReturnValue(of());
    const { component, text } = render();

    expect(text()).toContain('טוען...');
    expect(text()).not.toContain('אין שיעורים קרובים');
    expect(component['nextLessonHint']()).toBeNull();
  });

  it('השיעור הבא הוא הקרוב ביותר שעוד לא עבר, וזה שעבר לא מוצג ביומן', () => {
    portal.mySchedule.mockReturnValue(
      of([
        lesson('later', day(14), LessonStatus.Scheduled),
        lesson('past', day(9), LessonStatus.Scheduled),
        lesson('next', day(11), LessonStatus.Scheduled),
        lesson('cancelled', day(12), LessonStatus.Cancelled),
      ]),
    );
    const { component, text } = render();

    expect(component['nextLesson']()?.id).toBe('next');
    expect(component['upcomingLessons']()!.map((l) => l.id)).toEqual(['next', 'later']);
    expect(component['nextLessonHint']()).toBeNull();
    // השעה מוצגת בשעון ישראל, ולכן נבדק רק התאריך
    expect(text()).toContain('11/03');
    expect(text()).toContain('14/03');
    expect(text()).not.toContain('09/03');
    expect(text()).toContain('מתוזמן');
  });

  it('שיעור הבא שהוא עדיין בקשה — "ממתין לאישור המורה", שלא ייראה כאילו נסגר', () => {
    portal.mySchedule.mockReturnValue(of([lesson('req', day(11), LessonStatus.Requested)]));
    const { component, text } = render();

    expect(component['nextLessonHint']()).toBe('ממתין לאישור המורה');
    expect(text()).toContain('ממתין לאישור המורה');
  });

  it('בלי שיעורים קרובים — אומרת את זה, גם בכרטיס וגם ביומן', () => {
    portal.mySchedule.mockReturnValue(of([lesson('past', day(9), LessonStatus.Completed)]));
    const { component, text } = render();

    expect(component['nextLesson']()).toBeNull();
    expect(component['nextLessonHint']()).toBe('אין שיעורים קרובים');
    expect(text()).toContain('אין שיעורים קרובים.');
  });

  it('שגיאה בטעינת היומן — מסך ריק ולא טעינה אינסופית', () => {
    portal.mySchedule.mockReturnValue(throwError(() => new Error('x')));
    const { component, text } = render();

    expect(component['upcomingLessons']()).toEqual([]);
    expect(text()).not.toContain('טוען...');
    expect(text()).toContain('אין שיעורים קרובים.');
  });

  it('שיעורי הבית מהשיעור האחרון שהתקיים ושיש בו שיעורי בית', () => {
    portal.mySchedule.mockReturnValue(
      of([
        lesson('old', day(2), LessonStatus.Completed, 'עמוד 12'),
        lesson('newest-without', day(8), LessonStatus.Completed),
        lesson('recent', day(5), LessonStatus.Completed, 'תרגילים 1-5'),
        lesson('scheduled', day(9), LessonStatus.Scheduled, 'לא אמור להופיע'),
      ]),
    );
    const { component, text } = render();

    expect(component['recentHomework']()?.id).toBe('recent');
    expect(text()).toContain('שיעורי בית אחרונים');
    expect(text()).toContain('תרגילים 1-5');
  });

  it('בלי שיעורי בית — הכרטיס לא מוצג בכלל', () => {
    portal.mySchedule.mockReturnValue(of([lesson('done', day(5), LessonStatus.Completed)]));
    const { component, text } = render();

    expect(component['recentHomework']()).toBeNull();
    expect(text()).not.toContain('שיעורי בית אחרונים');
  });

  it('בקשה שנדחתה ועוד לא עבר מועדה מוצגת, עם קיצור לבקשת מועד אחר', () => {
    portal.mySchedule.mockReturnValue(
      of([
        lesson('declined', day(13), LessonStatus.Declined),
        lesson('declined-past', day(8), LessonStatus.Declined),
      ]),
    );
    const { component, text } = render();

    expect(component['declinedRequests']().map((l) => l.id)).toEqual(['declined']);
    expect(text()).toContain('בקשות שלא אושרו');
    expect(text()).toContain('בקשת מועד אחר');
  });

  it('בלי בקשות שנדחו — הכרטיס לא מוצג', () => {
    portal.mySchedule.mockReturnValue(of([lesson('next', day(11), LessonStatus.Scheduled)]));
    const { text } = render();

    expect(text()).not.toContain('בקשות שלא אושרו');
  });
});
