import { EventInput } from 'fullcalendar';
import { CalendarEventExtendedProps } from '../../shared/calendar/lesson-calendar.model';
import { CalendarEventItem } from './calendar-events.models';
import {
  ChangeRequest,
  ChangeRequestType,
  LESSON_STATUS_CLASS,
  Lesson,
  LessonStatus,
  PENDING_CHANGE_CLASS,
} from './lessons.models';

export function lessonToCalendarEvent(lesson: Lesson): EventInput {
  const pending = lesson.status === LessonStatus.Requested;
  const statusClass = LESSON_STATUS_CLASS[lesson.status];
  const extendedProps: CalendarEventExtendedProps = {
    kind: pending ? 'request' : 'lesson',
    refId: lesson.id,
  };
  const recurringPrefix = lesson.seriesId ? '🔁 ' : '';
  return {
    id: `lesson-${lesson.id}`,
    title: pending ? `⏳ ${lesson.studentName}` : `${recurringPrefix}${lesson.studentName}`,
    start: lesson.startTime,
    end: lesson.endTime,
    // ‎className‎ (יחיד, מחרוזת) ולא ‎classNames‎ — האחרון הוא שם מ-v6 שאינו קיים
    // ב-v7, ומכיוון שהוא סתם מפתח לא-מוכר הוא נבלע בשקט והמחלקות לא הגיעו ל-DOM.
    className: [
      statusClass,
      pending ? 'lesson-cal-pending' : '',
      lesson.status === LessonStatus.Cancelled || lesson.status === LessonStatus.NoShow
        ? 'lesson-cal-muted'
        : '',
    ]
      .filter(Boolean)
      .join(' '),
    // רק שיעור מתוזמן ניתן לגרירה למועד אחר או לשינוי משך (גרירת הקצה).
    startEditable: lesson.status === LessonStatus.Scheduled,
    durationEditable: lesson.status === LessonStatus.Scheduled,
    extendedProps,
  };
}

/**
 * בונה את אירועי היומן של המורה: שיעורים רגילים, ובקשות ממתינות (שיעור חדש/שינוי מועד/ביטול) בעיצוב "ממתין
 * לאישור" (מקווקו). בקשת ביטול מוצגת על גבי בלוק השיעור המקורי; בקשת שינוי מועד מוצגת כבלוק-רפאים נוסף במועד
 * המוצע, לצד השיעור המקורי שנשאר במקומו עד לאישור.
 */
/**
 * אירוע אישי (לא שיעור). מסומן חזותית אחרת כדי שלא ייראה כשיעור, וניתן לגרירה —
 * פגישה שנדחתה בשעה היא בדיוק המקרה שבשבילו קיימת הגרירה.
 */
export function personalEventToCalendarEvent(item: CalendarEventItem): EventInput {
  const extendedProps: CalendarEventExtendedProps = { kind: 'personal', refId: item.id };
  return {
    id: `personal-${item.id}`,
    title: `📌 ${item.title}`,
    start: item.startTime,
    end: item.endTime,
    allDay: item.isAllDay,
    className: 'lesson-cal-personal',
    startEditable: true,
    durationEditable: !item.isAllDay,
    extendedProps,
  };
}

export function buildTeacherCalendarEvents(
  lessons: Lesson[],
  pendingChangeRequests: ChangeRequest[],
  personalEvents: CalendarEventItem[] = [],
): EventInput[] {
  const cancelRequestByLessonId = new Map(
    pendingChangeRequests
      .filter((r) => r.type === ChangeRequestType.Cancel)
      .map((r) => [r.lessonId, r] as const),
  );
  const rescheduleRequests = pendingChangeRequests.filter(
    (r) => r.type === ChangeRequestType.Reschedule && r.proposedStartTime && r.proposedEndTime,
  );

  const lessonEvents: EventInput[] = lessons.map((lesson) => {
    const cancelRequest =
      lesson.status === LessonStatus.Scheduled ? cancelRequestByLessonId.get(lesson.id) : undefined;
    if (!cancelRequest) return lessonToCalendarEvent(lesson);

    const extendedProps: CalendarEventExtendedProps = {
      kind: 'change-cancel',
      refId: cancelRequest.id,
    };
    return {
      id: `change-cancel-${cancelRequest.id}`,
      title: `⏳ בקשת ביטול — ${lesson.studentName}`,
      start: lesson.startTime,
      end: lesson.endTime,
      className: `${PENDING_CHANGE_CLASS} lesson-cal-pending`,
      startEditable: false,
      durationEditable: false,
      extendedProps,
    };
  });

  const rescheduleGhosts: EventInput[] = rescheduleRequests.map((request) => {
    const extendedProps: CalendarEventExtendedProps = {
      kind: 'change-reschedule',
      refId: request.id,
    };
    return {
      id: `change-reschedule-${request.id}`,
      title: `⏳ בקשת שינוי מועד — ${request.studentName}`,
      start: request.proposedStartTime!,
      end: request.proposedEndTime!,
      className: `${PENDING_CHANGE_CLASS} lesson-cal-pending`,
      startEditable: false,
      durationEditable: false,
      extendedProps,
    };
  });

  return [
    ...lessonEvents,
    ...rescheduleGhosts,
    ...personalEvents.map(personalEventToCalendarEvent),
  ];
}
