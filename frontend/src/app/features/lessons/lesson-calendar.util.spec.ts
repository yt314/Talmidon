import { CalendarEventItem } from './calendar-events.models';
import {
  buildTeacherCalendarEvents,
  lessonToCalendarEvent,
  personalEventToCalendarEvent,
} from './lesson-calendar.util';
import {
  ChangeRequest,
  ChangeRequestStatus,
  ChangeRequestType,
  Lesson,
  LessonOrigin,
  LessonStatus,
} from './lessons.models';

function lesson(overrides: Partial<Lesson> = {}): Lesson {
  return {
    id: 'l1',
    studentId: 's1',
    studentName: 'דוד',
    startTime: '2026-12-10T10:00:00Z',
    endTime: '2026-12-10T11:00:00Z',
    status: LessonStatus.Scheduled,
    origin: LessonOrigin.Teacher,
    homework: null,
    paymentRequired: false,
    amount: 0,
    isPaid: false,
    completedAt: null,
    seriesId: null,
    ...overrides,
  };
}

function changeRequest(overrides: Partial<ChangeRequest> = {}): ChangeRequest {
  return {
    id: 'r1',
    lessonId: 'l1',
    studentId: 's1',
    studentName: 'דוד',
    parentName: 'אבא של דוד',
    type: ChangeRequestType.Cancel,
    lessonStartTime: '2026-12-10T10:00:00Z',
    lessonEndTime: '2026-12-10T11:00:00Z',
    proposedStartTime: null,
    proposedEndTime: null,
    reason: null,
    status: ChangeRequestStatus.Pending,
    createdAt: '2026-12-09T10:00:00Z',
    ...overrides,
  };
}

function personal(overrides: Partial<CalendarEventItem> = {}): CalendarEventItem {
  return {
    id: 'p1',
    title: 'רופא שיניים',
    startTime: '2026-12-10T14:00:00Z',
    endTime: '2026-12-10T15:00:00Z',
    isAllDay: false,
    notes: null,
    ...overrides,
  };
}

describe('lessonToCalendarEvent', () => {
  it('שיעור מתוזמן מוצג בשם התלמיד, וניתן להזזה ולשינוי משך', () => {
    const event = lessonToCalendarEvent(lesson());

    expect(event).toMatchObject({
      id: 'lesson-l1',
      title: 'דוד',
      start: '2026-12-10T10:00:00Z',
      end: '2026-12-10T11:00:00Z',
      className: 'lesson-cal-scheduled',
      startEditable: true,
      durationEditable: true,
      extendedProps: { kind: 'lesson', refId: 'l1' },
    });
  });

  it('שיעור מתוך סדרה מסומן', () => {
    expect(lessonToCalendarEvent(lesson({ seriesId: 'series-1' })).title).toBe('🔁 דוד');
  });

  it('שיעור מבוקש מוצג כבקשה ממתינה שאי אפשר לגרור', () => {
    const event = lessonToCalendarEvent(
      lesson({ status: LessonStatus.Requested, seriesId: 'series-1' }),
    );

    expect(event.title).toBe('⏳ דוד');
    expect(event.className).toBe('lesson-cal-requested lesson-cal-pending');
    expect(event.startEditable).toBe(false);
    expect(event.durationEditable).toBe(false);
    expect(event.extendedProps).toEqual({ kind: 'request', refId: 'l1' });
  });

  it.each([
    [LessonStatus.Cancelled, 'lesson-cal-cancelled lesson-cal-muted'],
    [LessonStatus.NoShow, 'lesson-cal-noshow lesson-cal-muted'],
    [LessonStatus.Completed, 'lesson-cal-completed'],
    [LessonStatus.Declined, 'lesson-cal-declined'],
  ])('סטטוס %s מקבל את המחלקות "%s" ונשאר במקומו', (status, className) => {
    const event = lessonToCalendarEvent(lesson({ status }));

    expect(event.className).toBe(className);
    expect(event.startEditable).toBe(false);
    expect(event.durationEditable).toBe(false);
  });
});

describe('personalEventToCalendarEvent', () => {
  it('אירוע אישי מסומן בנעץ, וניתן להזזה ולשינוי משך', () => {
    expect(personalEventToCalendarEvent(personal())).toEqual({
      id: 'personal-p1',
      title: '📌 רופא שיניים',
      start: '2026-12-10T14:00:00Z',
      end: '2026-12-10T15:00:00Z',
      allDay: false,
      className: 'lesson-cal-personal',
      startEditable: true,
      durationEditable: true,
      extendedProps: { kind: 'personal', refId: 'p1' },
    });
  });

  it('אירוע של יום שלם עובר ליום אחר, אבל אורכו אינו משתנה', () => {
    const event = personalEventToCalendarEvent(personal({ isAllDay: true }));

    expect(event.allDay).toBe(true);
    expect(event.startEditable).toBe(true);
    expect(event.durationEditable).toBe(false);
  });
});

describe('buildTeacherCalendarEvents', () => {
  it('הסדר: השיעורים, אחריהם המועדים המוצעים, ואחריהם האירועים האישיים', () => {
    const events = buildTeacherCalendarEvents(
      [lesson()],
      [
        changeRequest({
          id: 'r2',
          type: ChangeRequestType.Reschedule,
          proposedStartTime: '2026-12-11T10:00:00Z',
          proposedEndTime: '2026-12-11T11:00:00Z',
        }),
      ],
      [personal()],
    );

    expect(events.map((e) => e.id)).toEqual(['lesson-l1', 'change-reschedule-r2', 'personal-p1']);
  });

  it('בלי אירועים אישיים כברירת מחדל', () => {
    expect(buildTeacherCalendarEvents([lesson()], []).map((e) => e.id)).toEqual(['lesson-l1']);
  });

  it('בקשת ביטול מוצגת על בלוק השיעור עצמו', () => {
    const [event] = buildTeacherCalendarEvents([lesson()], [changeRequest()]);

    expect(event).toEqual({
      id: 'change-cancel-r1',
      title: '⏳ בקשת ביטול — דוד',
      start: '2026-12-10T10:00:00Z',
      end: '2026-12-10T11:00:00Z',
      className: 'lesson-cal-requested lesson-cal-pending',
      startEditable: false,
      durationEditable: false,
      extendedProps: { kind: 'change-cancel', refId: 'r1' },
    });
  });

  it('בקשת ביטול לשיעור שכבר אינו מתוזמן אינה מוצגת', () => {
    const [event] = buildTeacherCalendarEvents(
      [lesson({ status: LessonStatus.Cancelled })],
      [changeRequest()],
    );

    expect(event.id).toBe('lesson-l1');
  });

  it('בקשת ביטול לשיעור אחד אינה נוגעת בשאר', () => {
    const events = buildTeacherCalendarEvents(
      [lesson(), lesson({ id: 'l2', studentName: 'שרה' })],
      [changeRequest()],
    );

    expect(events.map((e) => e.id)).toEqual(['change-cancel-r1', 'lesson-l2']);
  });

  it('בקשת שינוי מועד מוסיפה בלוק במועד המוצע, והשיעור המקורי נשאר במקומו', () => {
    const events = buildTeacherCalendarEvents(
      [lesson()],
      [
        changeRequest({
          id: 'r2',
          type: ChangeRequestType.Reschedule,
          proposedStartTime: '2026-12-11T10:00:00Z',
          proposedEndTime: '2026-12-11T11:30:00Z',
        }),
      ],
    );

    expect(events).toHaveLength(2);
    expect(events[0].id).toBe('lesson-l1');
    expect(events[1]).toEqual({
      id: 'change-reschedule-r2',
      title: '⏳ בקשת שינוי מועד — דוד',
      start: '2026-12-11T10:00:00Z',
      end: '2026-12-11T11:30:00Z',
      className: 'lesson-cal-requested lesson-cal-pending',
      startEditable: false,
      durationEditable: false,
      extendedProps: { kind: 'change-reschedule', refId: 'r2' },
    });
  });

  it('בקשת שינוי מועד בלי מועד מוצע שלם אינה מוצגת', () => {
    const events = buildTeacherCalendarEvents(
      [lesson()],
      [
        changeRequest({
          id: 'r2',
          type: ChangeRequestType.Reschedule,
          proposedStartTime: '2026-12-11T10:00:00Z',
        }),
        changeRequest({
          id: 'r3',
          type: ChangeRequestType.Reschedule,
          proposedEndTime: '2026-12-11T11:00:00Z',
        }),
      ],
    );

    expect(events.map((e) => e.id)).toEqual(['lesson-l1']);
  });
});
