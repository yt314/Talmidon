import { Component, input, output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LessonCalendarComponent } from '../../../shared/calendar/lesson-calendar.component';
import {
  ChangeRequest,
  ChangeRequestStatus,
  ChangeRequestType,
  Lesson,
  LessonStatus,
} from '../../lessons/lessons.models';
import { ParentPortalService } from '../parent-portal.service';
import { ParentLessonsComponent } from './parent-lessons.component';

@Component({ selector: 'app-lesson-calendar', template: '' })
class CalendarStub {
  readonly events = input<unknown[]>([]);
  readonly selectable = input(false);
  readonly eventClicked = output<unknown>();
}

const at = (day: number, hour: number) => new Date(2026, 2, day, hour);
const lesson = {
  id: 'l1',
  studentId: 'kid1',
  studentName: 'נועה',
  startTime: at(10, 16).toISOString(),
  endTime: at(10, 17).toISOString(),
  status: LessonStatus.Scheduled,
} as Lesson;

const failure = () => throwError(() => ({ error: { message: 'השרת סירב' } }));

/** יומן ההורה: בקשת שיעור חדש, ובקשת ביטול או שינוי מועד לשיעור קיים. */
describe('ParentLessonsComponent', () => {
  let portal: Record<
    'myChildren' | 'myLessons' | 'requestLesson' | 'requestChange' | 'myChangeRequests',
    ReturnType<typeof vi.fn>
  >;

  function create(queryParams: Record<string, string> = {}): ParentLessonsComponent {
    TestBed.configureTestingModule({
      imports: [ParentLessonsComponent],
      providers: [
        MessageService,
        { provide: ParentPortalService, useValue: portal },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } },
        },
      ],
    });
    // היומן עצמו (FullCalendar) אינו נושא הבדיקה, ואינו נבנה ונהרס כראוי ב-jsdom
    TestBed.overrideComponent(ParentLessonsComponent, {
      remove: { imports: [LessonCalendarComponent] },
      add: { imports: [CalendarStub] },
    });
    fixture = TestBed.createComponent(ParentLessonsComponent);
    const component = fixture.componentInstance;
    component.ngOnInit();
    return component;
  }

  let fixture: ComponentFixture<ParentLessonsComponent>;
  const text = (): string => {
    fixture.detectChanges();
    return document.body.textContent ?? '';
  };
  const toasts = () =>
    vi.spyOn(TestBed.inject(MessageService), 'add').mockImplementation(() => undefined);

  beforeEach(() => {
    portal = {
      myChildren: vi.fn(() => of([{ id: 'kid1', fullName: 'נועה' }])),
      myLessons: vi.fn(() => of([lesson])),
      requestLesson: vi.fn(() => of({})),
      requestChange: vi.fn(() => of({})),
      myChangeRequests: vi.fn(() => of([])),
    };
  });

  it('רשימת ילדים שלא נטענה — הודעה, ו?request=1 לא פותח טופס בלי ילד לבחור', () => {
    portal.myChildren.mockReturnValue(throwError(() => new Error('x')));
    const component = create({ request: '1' });
    const add = vi.spyOn(TestBed.inject(MessageService), 'add');

    // ההודעה נשלחת בזמן ngOnInit, לפני שאפשר לרגל אחרי השירות — לכן בודקים שוב בטעינה חוזרת
    component.ngOnInit();

    expect(component['showRequestDialog']()).toBe(false);
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        detail: expect.stringContaining('רשימת הילדים לא נטענה'),
      }),
    );
  });

  it('הגעה עם ?request=1 פותחת את טופס הבקשה, אחרי שהילדים נטענו', () => {
    const component = create({ request: '1' });
    expect(component['showRequestDialog']()).toBe(true);
  });

  it('בקשת שיעור חדש נשלחת עם הסיבה, וסיבה ריקה כ-null', () => {
    const component = create();
    component.openRequestDialog();
    component['requestForm'].patchValue({
      studentId: 'kid1',
      startTime: at(12, 16),
      endTime: at(12, 17),
    });

    component.submitRequest();

    expect(portal.requestLesson).toHaveBeenCalledWith({
      studentId: 'kid1',
      startTime: at(12, 16).toISOString(),
      endTime: at(12, 17).toISOString(),
      reason: null,
    });
  });

  it('בקשת ביטול נשלחת בלי מועד מוצע', () => {
    const component = create();
    component.openCancelDialog(lesson);
    component['changeForm'].patchValue({ reason: 'מחלה' });

    component.submitChangeRequest();

    expect(portal.requestChange).toHaveBeenCalledWith('l1', {
      type: ChangeRequestType.Cancel,
      proposedStartTime: null,
      proposedEndTime: null,
      reason: 'מחלה',
    });
  });

  it('בקשת שינוי מועד בלי מועד חדש — לא נשלחת', () => {
    const component = create();
    component.openRescheduleDialog(lesson);

    component.submitChangeRequest();

    expect(portal.requestChange).not.toHaveBeenCalled();
    expect(component['changeForm'].controls.proposedStartTime.hasError('required')).toBe(true);
  });

  it('בקשת שינוי מועד שבה הסיום לפני ההתחלה — לא נשלחת', () => {
    const component = create();
    component.openRescheduleDialog(lesson);
    component['changeForm'].patchValue({
      proposedStartTime: at(11, 17),
      proposedEndTime: at(11, 16),
    });

    component.submitChangeRequest();

    expect(portal.requestChange).not.toHaveBeenCalled();
    expect(component['changeForm'].controls.proposedEndTime.hasError('dateRange')).toBe(true);
  });

  it('בקשת שינוי מועד תקינה נשלחת עם המועד החדש', () => {
    const component = create();
    component.openRescheduleDialog(lesson);
    component['changeForm'].patchValue({
      proposedStartTime: at(11, 16),
      proposedEndTime: at(11, 17),
    });

    component.submitChangeRequest();

    expect(portal.requestChange).toHaveBeenCalledWith(
      'l1',
      expect.objectContaining({
        type: ChangeRequestType.Reschedule,
        proposedStartTime: at(11, 16).toISOString(),
      }),
    );
  });

  it('מציגה בקשות ממתינות ובקשות שהשיעור שלהן עוד לפנינו — לא היסטוריה', () => {
    const request = (id: string, status: ChangeRequestStatus, daysFromNow: number) =>
      ({
        id,
        status,
        lessonStartTime: new Date(Date.now() + daysFromNow * 86_400_000).toISOString(),
      }) as ChangeRequest;
    portal.myChangeRequests = vi.fn(() =>
      of([
        request('pending-past', ChangeRequestStatus.Pending, -3),
        request('approved-future', ChangeRequestStatus.Approved, 3),
        request('rejected-past', ChangeRequestStatus.Rejected, -3),
      ]),
    );
    const component = create();

    expect(component['relevantChangeRequests']().map((r) => r.id)).toEqual([
      'pending-past',
      'approved-future',
    ]);
  });

  it('אחרי אישור שינוי מועד לא מוצג "מועד מוצע" — השיעור כבר זז אליו', () => {
    const component = create();
    const reschedule = {
      type: ChangeRequestType.Reschedule,
      proposedStartTime: at(11, 16).toISOString(),
    } as ChangeRequest;

    expect(
      component['showsProposedTime']({ ...reschedule, status: ChangeRequestStatus.Pending }),
    ).toBe(true);
    expect(
      component['showsProposedTime']({ ...reschedule, status: ChangeRequestStatus.Approved }),
    ).toBe(false);
  });

  it('לחיצה על שיעור ביומן פותחת את פרטיו; מזהה לא מוכר — כלום', () => {
    const component = create();

    component.onEventClicked({ refId: 'unknown' } as never);
    expect(component['showLessonDetailDialog']()).toBe(false);

    component.onEventClicked({ refId: 'l1' } as never);
    expect(component['selectedLesson']()).toEqual(lesson);
    expect(component['showLessonDetailDialog']()).toBe(true);
    expect(text()).toContain('פרטי שיעור');
    expect(text()).toContain('מתוזמן');
  });

  it('מפרטי השיעור — בקשת ביטול או שינוי מועד לאותו שיעור', () => {
    const component = create();
    component.onEventClicked({ refId: 'l1' } as never);

    component.lessonDetailCancel();
    expect(component['showLessonDetailDialog']()).toBe(false);
    expect(component['changeRequestType']()).toBe(ChangeRequestType.Cancel);
    expect(component['changingLessonId']()).toBe('l1');

    component.lessonDetailReschedule();
    expect(component['changeRequestType']()).toBe(ChangeRequestType.Reschedule);
    expect(component['showChangeDialog']()).toBe(true);
  });

  it('בלי שיעור נבחר — הכפתורים בפרטי השיעור לא פותחים כלום', () => {
    const component = create();

    component.lessonDetailCancel();
    component.lessonDetailReschedule();

    expect(component['showChangeDialog']()).toBe(false);
  });

  it('טופס בקשת שיעור חסר — מסומן ולא נשלח', () => {
    const component = create();
    component.openRequestDialog();

    component.submitRequest();

    expect(portal.requestLesson).not.toHaveBeenCalled();
    expect(component['requestForm'].controls.startTime.touched).toBe(true);
  });

  it('בקשת שיעור שנשלחה — הטופס נסגר, הודעה, והיומן נטען מחדש', () => {
    const component = create();
    const add = toasts();
    component.openRequestDialog();
    component['requestForm'].patchValue({
      studentId: 'kid1',
      startTime: at(12, 16),
      endTime: at(12, 17),
      reason: 'לפני מבחן',
    });
    portal.myLessons.mockClear();

    component.submitRequest();

    expect(component['showRequestDialog']()).toBe(false);
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ summary: 'הבקשה נשלחה למורה' }));
    expect(portal.myLessons).toHaveBeenCalled();
  });

  it('בקשת שיעור נכשלה — ההודעה מהשרת, והטופס נשאר פתוח', () => {
    portal.requestLesson.mockReturnValue(failure());
    const component = create();
    const add = toasts();
    component.openRequestDialog();
    component['requestForm'].patchValue({
      studentId: 'kid1',
      startTime: at(12, 16),
      endTime: at(12, 17),
    });

    component.submitRequest();

    expect(component['showRequestDialog']()).toBe(true);
    expect(component['savingRequest']()).toBe(false);
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ detail: 'השרת סירב' }));
  });

  it('בקשת שינוי שנשלחה — החלון נסגר ורשימת הבקשות מתרעננת', () => {
    const component = create();
    toasts();
    component.openCancelDialog(lesson);
    portal.myChangeRequests.mockClear();

    component.submitChangeRequest();

    expect(component['showChangeDialog']()).toBe(false);
    expect(portal.myChangeRequests).toHaveBeenCalled();
  });

  it('בקשת שינוי נכשלה — ההודעה מהשרת', () => {
    portal.requestChange.mockReturnValue(failure());
    const component = create();
    const add = toasts();
    component.openCancelDialog(lesson);

    component.submitChangeRequest();

    expect(component['savingChange']()).toBe(false);
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ detail: 'השרת סירב' }));
  });

  it('בקשת שינוי בלי שיעור — לא נשלחת', () => {
    const component = create();

    component.submitChangeRequest();

    expect(portal.requestChange).not.toHaveBeenCalled();
  });

  it('סיבה ארוכה מדי — לא נשלחת', () => {
    const component = create();
    component.openCancelDialog(lesson);
    component['changeForm'].patchValue({ reason: 'א'.repeat(1001) });

    component.submitChangeRequest();

    expect(portal.requestChange).not.toHaveBeenCalled();
  });

  it('בחירת ילד/ה טוענת מחדש את השיעורים שלו/ה', () => {
    const component = create();

    component['selectedChildId'].set('kid1');
    component.onChildChange();

    expect(portal.myLessons).toHaveBeenLastCalledWith('kid1');
  });

  it('השיעורים והבקשות לא נטענו — הטעינה נעצרת והרשימה ריקה', () => {
    portal.myLessons.mockReturnValue(failure());
    portal.myChangeRequests.mockReturnValue(failure());
    const component = create();

    expect(component['loading']()).toBe(false);
    expect(component['changeRequests']()).toEqual([]);
  });

  it('בקשה ממתינה מוצגת עם סוגה, מצבה והמועד המוצע', () => {
    portal.myChangeRequests.mockReturnValue(
      of([
        {
          id: 'r1',
          lessonId: 'l1',
          studentId: 'kid1',
          studentName: 'נועה',
          parentName: 'רחל',
          type: ChangeRequestType.Reschedule,
          lessonStartTime: at(10, 16).toISOString(),
          lessonEndTime: at(10, 17).toISOString(),
          proposedStartTime: at(11, 16).toISOString(),
          proposedEndTime: at(11, 17).toISOString(),
          reason: 'חוג',
          status: ChangeRequestStatus.Pending,
          createdAt: at(1, 10).toISOString(),
        } satisfies ChangeRequest,
      ]),
    );
    const component = create();

    expect(component['calendarEvents']()).toHaveLength(1);
    const page = text();
    expect(page).toContain('שינוי מועד · נועה');
    expect(page).toContain('ממתין לתשובת המורה');
    expect(page).toContain('ביקש/ה רחל');
    expect(page).toContain('חוג');
  });
});
