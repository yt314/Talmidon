import { Component, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LessonCalendarComponent } from '../../../shared/calendar/lesson-calendar.component';
import { LessonStatus } from '../../lessons/lessons.models';
import { StudentLesson } from '../student-portal.models';
import { StudentPortalService } from '../student-portal.service';
import { StudentLessonsComponent } from './student-lessons.component';

@Component({ selector: 'app-lesson-calendar', template: '' })
class CalendarStub {
  readonly events = input<unknown[]>([]);
  readonly selectable = input(false);
  readonly eventClicked = output<unknown>();
}

const lesson = (id: string, status: LessonStatus): StudentLesson => ({
  id,
  startTime: '2026-03-10T14:00:00Z',
  endTime: '2026-03-10T15:00:00Z',
  status,
  homework: null,
});

/** היומן של התלמידה: השיעורים שלה, פרטי שיעור בלחיצה, ובקשת שיעור מהמורה. */
describe('StudentLessonsComponent', () => {
  let portal: Record<'mySchedule' | 'requestLesson', ReturnType<typeof vi.fn>>;
  let toast: { add: ReturnType<typeof vi.fn> };

  function create(queryParams: Record<string, string> = {}): StudentLessonsComponent {
    TestBed.configureTestingModule({
      imports: [StudentLessonsComponent],
      providers: [
        { provide: MessageService, useValue: toast },
        { provide: StudentPortalService, useValue: portal },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } },
        },
      ],
    });
    // היומן עצמו (FullCalendar) אינו נושא הבדיקה, ואינו נבנה ונהרס כראוי ב-jsdom
    TestBed.overrideComponent(StudentLessonsComponent, {
      remove: { imports: [LessonCalendarComponent] },
      add: { imports: [CalendarStub] },
    });
    const component = TestBed.createComponent(StudentLessonsComponent).componentInstance;
    component.ngOnInit();
    return component;
  }

  beforeEach(() => {
    toast = { add: vi.fn() };
    portal = {
      mySchedule: vi.fn(() =>
        of([lesson('l1', LessonStatus.Scheduled), lesson('l2', LessonStatus.Cancelled)]),
      ),
      requestLesson: vi.fn(() => of({})),
    };
  });

  afterEach(() => vi.useRealTimers());

  it('השיעורים מופיעים ביומן בתווית הסטטוס, ושיעור שבוטל מעומעם', () => {
    const component = create();

    const events = component['calendarEvents']();

    expect(component['loading']()).toBe(false);
    expect(events.map((e) => e.title)).toEqual(['מתוזמן', 'בוטל']);
    expect(events[0].className).not.toContain('lesson-cal-muted');
    expect(events[1].className).toContain('lesson-cal-muted');
    expect(events[0].extendedProps).toEqual({ kind: 'lesson', refId: 'l1' });
  });

  it('טעינה שנכשלה לא משאירה את המסך בטעינה', () => {
    portal.mySchedule.mockReturnValue(throwError(() => new Error('x')));
    const component = create();
    expect(component['loading']()).toBe(false);
    expect(component['lessons']()).toEqual([]);
  });

  it('לחיצה על שיעור פותחת את פרטיו; שיעור שכבר לא ברשימה — כלום', () => {
    const component = create();

    component.onEventClicked({ kind: 'lesson', refId: 'missing' });
    expect(component['showLessonDetailDialog']()).toBe(false);

    component.onEventClicked({ kind: 'lesson', refId: 'l2' });
    expect(component['selectedLesson']()!.id).toBe('l2');
    expect(component['showLessonDetailDialog']()).toBe(true);
  });

  it('טופס הבקשה נפתח על מחר ב-16:00, לשעה', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 10, 9, 30));
    const component = create();

    component.openRequestDialog();

    const { startTime, endTime } = component['requestForm'].getRawValue();
    expect(startTime).toEqual(new Date(2026, 2, 11, 16, 0));
    expect(endTime).toEqual(new Date(2026, 2, 11, 17, 0));
    expect(component['showRequestDialog']()).toBe(true);
  });

  it('הגעה עם ?request=1 פותחת את טופס הבקשה מיד', () => {
    expect(create({ request: '1' })['showRequestDialog']()).toBe(true);
    TestBed.resetTestingModule();
    expect(create()['showRequestDialog']()).toBe(false);
  });

  it('בקשה נשלחת בזמני ISO, וסיבה ריקה כ-null; אחר כך היומן נטען מחדש', () => {
    const component = create();
    component.openRequestDialog();
    const { startTime, endTime } = component['requestForm'].getRawValue();
    component['requestForm'].controls.reason.setValue('   ');

    component.submitRequest();

    expect(portal.requestLesson).toHaveBeenCalledWith({
      startTime: startTime!.toISOString(),
      endTime: endTime!.toISOString(),
      reason: null,
    });
    expect(component['showRequestDialog']()).toBe(false);
    expect(component['savingRequest']()).toBe(false);
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
    expect(portal.mySchedule).toHaveBeenCalledTimes(2);
  });

  it('הסיבה נשלחת בלי רווחים מסביב', () => {
    const component = create();
    component.openRequestDialog();
    component['requestForm'].controls.reason.setValue('  לפני המבחן  ');

    component.submitRequest();

    expect(portal.requestLesson).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'לפני המבחן' }),
    );
  });

  it('סיום לפני ההתחלה אינו נשלח', () => {
    const component = create();
    component.openRequestDialog();
    const { startTime } = component['requestForm'].getRawValue();
    component['requestForm'].controls.endTime.setValue(new Date(startTime!.getTime() - 60_000));

    component.submitRequest();

    expect(portal.requestLesson).not.toHaveBeenCalled();
    expect(component['requestForm'].controls.endTime.touched).toBe(true);
  });

  it('בקשה שנכשלה — הטופס נשאר פתוח, עם ההודעה מהשרת', () => {
    portal.requestLesson.mockReturnValue(
      throwError(() => ({ error: { message: 'המורה לא זמינה בשעה הזו' } })),
    );
    const component = create();
    component.openRequestDialog();

    component.submitRequest();

    expect(component['showRequestDialog']()).toBe(true);
    expect(component['savingRequest']()).toBe(false);
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', detail: 'המורה לא זמינה בשעה הזו' }),
    );
  });
});
