import { Component, input, output, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LessonCalendarComponent } from '../../../shared/calendar/lesson-calendar.component';
import { CalendarEventDrop } from '../../../shared/calendar/lesson-calendar.model';
import { AiService } from '../../ai/ai.service';
import { StudentListItem } from '../../students/students.models';
import { StudentsService } from '../../students/students.service';
import { AvailabilityWindow } from '../../teacher/profile/profile.models';
import { TeacherProfileService } from '../../teacher/profile/profile.service';
import { CalendarEventItem } from '../calendar-events.models';
import { CalendarEventsService } from '../calendar-events.service';
import {
  ChangeRequest,
  ChangeRequestStatus,
  ChangeRequestType,
  Lesson,
  LessonStatus,
} from '../lessons.models';
import { LessonsService } from '../lessons.service';
import { AddLessonDialogComponent } from '../add-lesson-dialog/add-lesson-dialog.component';
import { LessonsListComponent } from './lessons-list.component';

@Component({ selector: 'app-lesson-calendar', template: '' })
class CalendarStub {
  readonly events = input<unknown[]>([]);
  readonly businessHours = input<unknown>();
  readonly allDaySlot = input(false);
  readonly selectable = input(false);
  readonly editable = input(false);
  readonly eventClicked = output<unknown>();
  readonly slotSelected = output<unknown>();
  readonly eventDropped = output<unknown>();
  readonly eventResized = output<unknown>();
}

/** "היום" בבדיקות: יום שלישי, 10 במרץ 2026, בצהריים. */
const NOW = new Date(2026, 2, 10, 12, 0);
const at = (day: number, hour: number, minute = 0) => new Date(2026, 2, day, hour, minute);
const iso = (day: number, hour: number, minute = 0) => at(day, hour, minute).toISOString();

const lesson = (id: string, patch: Partial<Lesson>): Lesson => ({
  id,
  studentId: 'kid1',
  studentName: 'נועה',
  startTime: iso(12, 16),
  endTime: iso(12, 17),
  status: LessonStatus.Scheduled,
  origin: 0 as Lesson['origin'],
  homework: null,
  paymentRequired: false,
  amount: 0,
  isPaid: false,
  completedAt: null,
  seriesId: null,
  ...patch,
});

/** אתמול, עבר ועדיין "מתוזמן" — ממתין לסימון. */
const past = lesson('past', { startTime: iso(9, 16), endTime: iso(9, 17) });
/** שיעור קבוע מסדרה, ביום חמישי. */
const thursday = lesson('thu', { seriesId: 's1' });
/** בקשה של הורה לשיעור שחופף לשיעור של יום חמישי. */
const requested = lesson('req', {
  status: LessonStatus.Requested,
  startTime: iso(12, 16, 30),
  endTime: iso(12, 17, 30),
});
/** אותה סדרה, שבוע אחר כך. */
const nextWeek = lesson('next', { seriesId: 's1', startTime: iso(19, 16), endTime: iso(19, 17) });
/** תלמיד אחר. */
const other = lesson('other', {
  studentId: 'kid2',
  studentName: 'איתי',
  startTime: iso(13, 10),
  endTime: iso(13, 11),
});

const change = (id: string, patch: Partial<ChangeRequest>): ChangeRequest => ({
  id,
  lessonId: 'thu',
  studentId: 'kid1',
  studentName: 'נועה',
  parentName: 'רחל',
  type: ChangeRequestType.Reschedule,
  lessonStartTime: iso(12, 16),
  lessonEndTime: iso(12, 17),
  proposedStartTime: iso(13, 18),
  proposedEndTime: iso(13, 19),
  reason: null,
  status: ChangeRequestStatus.Pending,
  createdAt: iso(8, 9),
  ...patch,
});

const reschedule = change('cr1', {});
const cancelNextWeek = change('cr2', {
  type: ChangeRequestType.Cancel,
  lessonId: 'next',
  lessonStartTime: iso(19, 16),
  lessonEndTime: iso(19, 17),
  proposedStartTime: null,
  proposedEndTime: null,
});

const student = (
  id: string,
  fullName: string,
  patch: Partial<StudentListItem> = {},
): StudentListItem => ({
  id,
  fullName,
  gradeLevel: null,
  isActive: true,
  hasLogin: false,
  parentCount: 1,
  defaultPricePerLesson: null,
  defaultDurationMinutes: null,
  accountActivated: false,
  ...patch,
});

const personal: CalendarEventItem = {
  id: 'ev1',
  title: 'רופא שיניים',
  startTime: iso(11, 9),
  endTime: iso(11, 10),
  isAllDay: false,
  notes: null,
};

/** יומן השיעורים של המורה: מה ממתין לה, תשובה לבקשות, גרירה ביומן ועדכוני מועד. */
describe('LessonsListComponent', () => {
  let lessonsApi: Record<string, ReturnType<typeof vi.fn>>;
  let eventsApi: Record<string, ReturnType<typeof vi.fn>>;
  let availability: AvailabilityWindow[];
  let queryParams: Record<string, string>;
  let fixture: ComponentFixture<LessonsListComponent>;
  let component: LessonsListComponent;
  let messages: MessageService;
  let confirmations: Confirmation[];
  let studentsFail: boolean;

  // הרכיב חושף את המצב שלו לתבנית בלבד; הבדיקות קוראות אותו דרך שמות השדות
  const state = () => component as unknown as Record<string, () => unknown>;
  const toasts = () => vi.mocked(messages.add).mock.calls.map(([m]) => m);
  const lastConfirmation = () => confirmations.at(-1)!;

  function create(): void {
    const students$ = new Subject<StudentListItem[]>();
    TestBed.configureTestingModule({
      imports: [LessonsListComponent],
      providers: [
        provideRouter([]),
        MessageService,
        ConfirmationService,
        { provide: LessonsService, useValue: lessonsApi },
        { provide: CalendarEventsService, useValue: eventsApi },
        // התלמידים מגיעים אחרי שהמסך כבר מוצג, כמו מהשרת
        { provide: StudentsService, useValue: { list: () => students$ } },
        {
          provide: TeacherProfileService,
          useValue: {
            getMyProfile: () =>
              of({
                defaultPricePerLesson: 120,
                pricePer45Minutes: null,
                pricePer30Minutes: null,
                defaultDurationMinutes: 60,
              }),
            getAvailability: () => of(availability),
          },
        },
        {
          provide: AiService,
          useValue: { loadAvailability: vi.fn(), lessonPlannerAvailable: signal(false) },
        },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } },
        },
      ],
    });
    // היומן עצמו (FullCalendar) אינו נושא הבדיקה, ואינו נבנה ונהרס כראוי ב-jsdom
    TestBed.overrideComponent(LessonsListComponent, {
      remove: { imports: [LessonCalendarComponent] },
      add: { imports: [CalendarStub] },
    });

    messages = TestBed.inject(MessageService);
    vi.spyOn(messages, 'add');
    confirmations = [];
    vi.spyOn(TestBed.inject(ConfirmationService), 'confirm').mockImplementation((c) => {
      confirmations.push(c);
      return TestBed.inject(ConfirmationService);
    });

    fixture = TestBed.createComponent(LessonsListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    if (studentsFail) {
      students$.error(new Error('x'));
      return;
    }
    students$.next([
      student('kid1', 'נועה', { defaultPricePerLesson: 150 }),
      student('kid2', 'איתי'),
    ]);
    students$.complete();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    availability = [];
    queryParams = {};
    studentsFail = false;
    lessonsApi = {
      list: vi.fn(() => of([past, thursday, requested, nextWeek, other])),
      listChangeRequests: vi.fn(() => of([reschedule, cancelNextWeek])),
      update: vi.fn(() => of({})),
      complete: vi.fn(() => of({})),
      noShow: vi.fn(() => of({})),
      delete: vi.fn(() => of({})),
      cancelSeries: vi.fn(() => of({ cancelledCount: 1 })),
      approveRequest: vi.fn(() => of({})),
      declineRequest: vi.fn(() => of({})),
      approveChangeRequest: vi.fn(() => of({})),
      rejectChangeRequest: vi.fn(() => of({})),
    };
    eventsApi = { list: vi.fn(() => of([personal])), update: vi.fn(() => of({})) };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('רשימת תלמידים שלא נטענה — הודעה, כי בלעדיה טופס השיעור נפתח בלי אף אחד לבחור', () => {
    studentsFail = true;
    create();

    expect(toasts()).toContainEqual(
      expect.objectContaining({
        severity: 'error',
        detail: expect.stringContaining('רשימת התלמידים לא נטענה'),
      }),
    );
  });

  const drop = (refId: string, start: Date, end: Date) =>
    ({ refId, start, end, revert: vi.fn<() => void>() }) satisfies CalendarEventDrop;

  describe('מה ממתין למורה', () => {
    beforeEach(() => create());

    it('טוען שיעורים, בקשות פתוחות, אירועים אישיים ובדיקת זמינות של מתכנן השיעורים', () => {
      expect(lessonsApi['list']).toHaveBeenCalled();
      expect(lessonsApi['listChangeRequests']).toHaveBeenCalledWith(ChangeRequestStatus.Pending);
      expect(eventsApi['list']).toHaveBeenCalled();
      expect(TestBed.inject(AiService).loadAvailability).toHaveBeenCalled();
      expect(state()['loading']()).toBe(false);
    });

    it('סופר יחד בקשות לשיעור חדש ובקשות לשינוי — כמו המונה בלוח המחוונים', () => {
      expect(state()['pendingAnswersCount']()).toBe(3);
    });

    it('שיעור שעבר ועדיין "מתוזמן" ממתין לסימון; שיעורים עתידיים לא', () => {
      expect((state()['pendingToMark']() as Lesson[]).map((l) => l.id)).toEqual(['past']);
    });

    it('"סמני עכשיו" פותח את דיאלוג הסיום על השיעור הראשון, במצב רצף', () => {
      const open = vi.spyOn(component['completeDialog'](), 'open');
      component.markNextPending();
      expect(open).toHaveBeenCalledWith(past, true);
    });

    it('"לבקשה הבאה" פותח את הבקשה שהשיעור שלה הכי קרוב', () => {
      component.openNextPendingRequest();
      // בקשת השיעור (16:30) והבקשה לשינוי (על השיעור של 16:00) באותו יום — השינוי קודם
      expect(state()['showChangeRequestDialog']()).toBe(true);
      expect(state()['selectedChangeRequest']()).toBe(reschedule);
    });

    it('סינון לפי תלמיד משאיר ביומן רק את השיעורים שלו, ואת האירועים האישיים', () => {
      component['studentFilter'].set('kid2');
      const refIds = (state()['calendarEvents']() as { extendedProps: { refId: string } }[]).map(
        (e) => e.extendedProps.refId,
      );
      expect(refIds).toContain('other');
      expect(refIds).toContain('ev1');
      expect(refIds).not.toContain('thu');
      expect(refIds).not.toContain('req');
    });

    it('בלי שעות זמינות היומן לא צובע הכל באפור', () => {
      expect(state()['businessHours']()).toBeUndefined();
    });

    it('הסכום המוצע לשיעור לוקח את המחיר הקבוע של התלמיד לפני מחיר ברירת המחדל', () => {
      expect(component['suggestAmount'](thursday).amount).toBe(150);
      expect(component['suggestAmount'](other).amount).toBe(120);
    });

    it('כפתור מתכנן השיעורים מנווט למסך שלו', () => {
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      component.openLessonPlanner();
      expect(navigate).toHaveBeenCalledWith(['/app/lesson-plan']);
    });
  });

  describe('שעות זמינות', () => {
    it('מוצגות ממוינות לפי יום ושעה, ומסמנות את היומן', () => {
      availability = [
        { dayOfWeek: 3, startTime: '16:00', endTime: '19:00' },
        { dayOfWeek: 0, startTime: '14:00', endTime: '18:00' },
        { dayOfWeek: 0, startTime: '09:00', endTime: '12:00' },
      ];
      create();

      expect(state()['availabilitySummary']()).toEqual([
        'ראשון 09:00–12:00',
        'ראשון 14:00–18:00',
        'רביעי 16:00–19:00',
      ]);
      expect(state()['businessHours']()).toContainEqual({
        daysOfWeek: [3],
        startTime: '16:00',
        endTime: '19:00',
      });
    });
  });

  describe('הגעה מכרטיס תלמיד', () => {
    it('?studentId= פותח את הוספת השיעור עם התלמיד כבר בחור', () => {
      queryParams = { studentId: 'kid2' };
      const open = vi.spyOn(AddLessonDialogComponent.prototype, 'open');
      create();
      expect(open).toHaveBeenCalledWith('kid2');
    });

    it('תלמיד שאינו ברשימה לא פותח כלום', () => {
      queryParams = { studentId: 'someone-else' };
      const open = vi.spyOn(AddLessonDialogComponent.prototype, 'open');
      create();
      expect(open).not.toHaveBeenCalled();
    });
  });

  describe('תשובה לבקשות', () => {
    beforeEach(() => create());

    it('בקשה שחופפת לשיעור קיים מבקשת אישור לפני שמאשרים, ולא שולחת בלעדיו', () => {
      component.approveRequest(requested);

      expect(lessonsApi['approveRequest']).not.toHaveBeenCalled();
      expect(lastConfirmation().message).toContain('נועה');
      expect(lastConfirmation().acceptLabel).toBe('אשר בכל זאת');

      lastConfirmation().accept!();
      expect(lessonsApi['approveRequest']).toHaveBeenCalledWith('req');
      expect(toasts()).toContainEqual({ severity: 'success', summary: 'הבקשה אושרה' });
      expect(state()['busyRequestId']()).toBeNull();
    });

    it('דיאלוג הבקשה מציג את החפיפה עוד לפני הלחיצה', () => {
      component.onEventClicked({ kind: 'request', refId: 'req' });
      expect((state()['requestedLessonConflict']() as Lesson).id).toBe('thu');
    });

    it('דחיית בקשה נשלחת בלי אישור נוסף, והיומן נטען מחדש', () => {
      lessonsApi['list'].mockClear();
      component.onEventClicked({ kind: 'request', refId: 'req' });
      component.lessonDetailDecline();

      expect(state()['showLessonDetailDialog']()).toBe(false);
      expect(lessonsApi['declineRequest']).toHaveBeenCalledWith('req');
      expect(lessonsApi['list']).toHaveBeenCalled();
    });

    it('בקשת שינוי למועד פנוי מאושרת ישר, ומרעננת גם את השיעורים וגם את הבקשות', () => {
      lessonsApi['list'].mockClear();
      lessonsApi['listChangeRequests'].mockClear();
      component.onEventClicked({ kind: 'change-reschedule', refId: 'cr1' });
      expect(state()['changeRequestConflict']()).toBeNull();

      component.changeRequestDetailApprove();

      expect(confirmations).toEqual([]);
      expect(lessonsApi['approveChangeRequest']).toHaveBeenCalledWith('cr1');
      expect(lessonsApi['list']).toHaveBeenCalled();
      expect(lessonsApi['listChangeRequests']).toHaveBeenCalled();
    });

    it('בקשת שינוי למועד תפוס מבקשת אישור', () => {
      const clash = change('cr3', {
        proposedStartTime: iso(13, 10, 30),
        proposedEndTime: iso(13, 11, 30),
      });
      component.approveChangeRequest(clash);

      expect(lessonsApi['approveChangeRequest']).not.toHaveBeenCalled();
      expect(lastConfirmation().message).toContain('איתי');
    });

    it('דחיית בקשת שינוי', () => {
      component.onEventClicked({ kind: 'change-cancel', refId: 'cr2' });
      component.changeRequestDetailReject();
      expect(lessonsApi['rejectChangeRequest']).toHaveBeenCalledWith('cr2');
    });

    it('כשהשרת נכשל — הודעת שגיאה, והכפתור משתחרר', () => {
      lessonsApi['declineRequest'].mockReturnValue(throwError(() => new Error('boom')));
      component.declineRequest(requested);

      expect(toasts()).toContainEqual({
        severity: 'error',
        summary: 'שגיאה',
        detail: 'הדחייה נכשלה.',
      });
      expect(state()['busyRequestId']()).toBeNull();
    });
  });

  describe('גרירה ביומן', () => {
    beforeEach(() => create());

    it('הזזת שיעור מבקשת אישור, כי ההורה מקבל על זה הודעה', () => {
      const move = drop('thu', at(12, 18), at(12, 19));
      component.onEventDropped(move);

      expect(lessonsApi['update']).not.toHaveBeenCalled();
      expect(lastConfirmation().header).toBe('אישור שינוי מועד');
      expect(lastConfirmation().message).toContain('נועה');

      lastConfirmation().accept!();
      expect(lessonsApi['update']).toHaveBeenCalledWith('thu', {
        startTime: at(12, 18).toISOString(),
        endTime: at(12, 19).toISOString(),
      });
      expect(toasts()).toContainEqual({ severity: 'success', summary: 'המועד עודכן' });
      expect(move.revert).not.toHaveBeenCalled();
    });

    it('ביטול באישור מחזיר את השיעור למקומו', () => {
      const move = drop('thu', at(12, 18), at(12, 19));
      component.onEventDropped(move);
      lastConfirmation().reject!();

      expect(move.revert).toHaveBeenCalled();
      expect(lessonsApi['update']).not.toHaveBeenCalled();
    });

    it('שמירה שנכשלה מחזירה את השיעור למקומו ומסבירה', () => {
      lessonsApi['update'].mockReturnValue(throwError(() => new Error('boom')));
      const move = drop('thu', at(12, 18), at(12, 19));
      component.onEventDropped(move);
      lastConfirmation().accept!();

      expect(move.revert).toHaveBeenCalled();
      expect(toasts()).toContainEqual({
        severity: 'error',
        summary: 'שגיאה',
        detail: 'עדכון המועד נכשל.',
      });
    });

    it('מתיחת שיעור מבקשת אישור לשינוי המשך', () => {
      component.onEventResized(drop('thu', at(12, 16), at(12, 17, 30)));
      expect(lastConfirmation().header).toBe('אישור שינוי משך');
    });

    it('אירוע אישי נשמר מיד, בלי שאלה', () => {
      component.onEventDropped(drop('ev1', at(11, 11), at(11, 12)));

      expect(confirmations).toEqual([]);
      expect(eventsApi['update']).toHaveBeenCalledWith('ev1', {
        title: 'רופא שיניים',
        startTime: at(11, 11).toISOString(),
        endTime: at(11, 12).toISOString(),
        isAllDay: false,
        notes: null,
      });
    });

    it('פריט שכבר אינו ביומן חוזר למקומו', () => {
      const move = drop('gone', at(11, 11), at(11, 12));
      component.onEventDropped(move);
      expect(move.revert).toHaveBeenCalled();
    });

    it('לחיצה על בחירת שעות פנויות פותחת הוספת שיעור לאותן שעות', () => {
      const openForSlot = vi.spyOn(component['addLessonDialog'](), 'openForSlot');
      const range = { start: at(15, 10), end: at(15, 11) };
      component.onSlotSelected(range);
      expect(openForSlot).toHaveBeenCalledWith(range);
    });

    it('לחיצה על אירוע אישי פותחת אותו לעריכה', () => {
      const open = vi.spyOn(component['eventDialog'](), 'open');
      component.onEventClicked({ kind: 'personal', refId: 'ev1' });
      expect(open).toHaveBeenCalledWith(personal);
    });
  });

  describe('מדיאלוג פרטי השיעור', () => {
    beforeEach(() => {
      create();
      component.onEventClicked({ kind: 'lesson', refId: 'past' });
    });

    it('"התקיים" מהיר: בלי תשלום ובלי הערה', () => {
      component.quickComplete(past);

      expect(state()['showLessonDetailDialog']()).toBe(false);
      expect(lessonsApi['complete']).toHaveBeenCalledWith('past', {
        completed: true,
        paymentRequired: false,
        amount: 0,
        homework: null,
        noteContent: null,
        noteVisibleToStudent: false,
        noteVisibleToParent: false,
      });
      expect(toasts()).toContainEqual({ severity: 'success', summary: 'השיעור סומן כהתקיים' });
    });

    it('"לא הגיע"', () => {
      component.markNoShow(past);
      expect(lessonsApi['noShow']).toHaveBeenCalledWith('past');
    });

    it('מחיקה', () => {
      component.lessonDetailDelete();
      expect(lessonsApi['delete']).toHaveBeenCalledWith('past');
    });

    it('"סיום שיעור" פותח את דיאלוג הסיום על השיעור הזה', () => {
      const open = vi.spyOn(component['completeDialog'](), 'open');
      component.lessonDetailComplete();
      expect(open).toHaveBeenCalledWith(past);
    });
  });

  describe('עדכון מועד', () => {
    beforeEach(() => create());

    it('נפתח עם המועד הנוכחי של השיעור', () => {
      component.openEditTimeDialog(thursday);
      const value = component['timeForm'].getRawValue();
      expect(value.startTime).toEqual(at(12, 16));
      expect(value.endTime).toEqual(at(12, 17));
      expect(state()['showEditTimeDialog']()).toBe(true);
    });

    it('סיום לפני התחלה לא נשלח', () => {
      component.openEditTimeDialog(thursday);
      component['timeForm'].patchValue({ startTime: at(12, 18), endTime: at(12, 17) });
      component.saveTime();
      expect(lessonsApi['update']).not.toHaveBeenCalled();
    });

    it('מועד פנוי נשמר, והדיאלוג נסגר', () => {
      component.openEditTimeDialog(thursday);
      component['timeForm'].patchValue({
        date: at(16, 0),
        startTime: at(16, 10),
        endTime: at(16, 11),
      });
      component.saveTime();

      expect(lessonsApi['update']).toHaveBeenCalledWith('thu', {
        startTime: at(16, 10).toISOString(),
        endTime: at(16, 11).toISOString(),
      });
      expect(state()['showEditTimeDialog']()).toBe(false);
      expect(state()['savingTime']()).toBe(false);
    });

    it('מועד שחופף לשיעור אחר מבקש אישור קודם', () => {
      component.openEditTimeDialog(thursday);
      component['timeForm'].patchValue({
        date: at(13, 0),
        startTime: at(13, 10),
        endTime: at(13, 11),
      });
      component.saveTime();

      expect(lessonsApi['update']).not.toHaveBeenCalled();
      expect(lastConfirmation().message).toContain('איתי');
      lastConfirmation().accept!();
      expect(lessonsApi['update']).toHaveBeenCalled();
    });

    it('כשהשמירה נכשלת הדיאלוג נשאר פתוח', () => {
      lessonsApi['update'].mockReturnValue(throwError(() => new Error('boom')));
      component.openEditTimeDialog(thursday);
      component['timeForm'].patchValue({
        date: at(16, 0),
        startTime: at(16, 10),
        endTime: at(16, 11),
      });
      component.saveTime();

      expect(state()['showEditTimeDialog']()).toBe(true);
      expect(state()['savingTime']()).toBe(false);
    });
  });

  describe('ביטול סדרה', () => {
    beforeEach(() => {
      create();
      component.onEventClicked({ kind: 'lesson', refId: 'thu' });
      component.openCancelSeriesDialog();
    });

    it('סופר כמה שיעורים עתידיים יימחקו', () => {
      expect(state()['showCancelSeriesDialog']()).toBe(true);
      expect(component['futureOccurrencesOfSeries']()).toBe(2);
    });

    it('שולח את הבחירה אם למחוק גם שיעורים שכבר נקבעו, ומציג את המספר שהשרת מחק', () => {
      component['cancelSeriesDeleteFuture'].set(true);
      lessonsApi['cancelSeries'].mockReturnValue(of({ cancelledCount: 2 }));
      component.confirmCancelSeries();

      expect(lessonsApi['cancelSeries']).toHaveBeenCalledWith('s1', true);
      expect(toasts()).toContainEqual({
        severity: 'success',
        summary: 'הסדרה בוטלה',
        detail: '2 שיעורים עתידיים בוטלו, והמשפחה קיבלה הודעה.',
      });
      expect(state()['showCancelSeriesDialog']()).toBe(false);
    });

    it('בלי מחיקה — מסביר שהשיעורים שכבר נקבעו נשארו', () => {
      lessonsApi['cancelSeries'].mockReturnValue(of({ cancelledCount: 0 }));
      component.confirmCancelSeries();

      expect(lessonsApi['cancelSeries']).toHaveBeenCalledWith('s1', false);
      expect(toasts().at(-1)?.detail).toBe(
        'לא ייווצרו שיעורים חדשים מהסדרה. שיעורים שכבר נקבעו נשארו ביומן.',
      );
    });

    it('שיעור בודד, שאינו מסדרה, לא פותח את הדיאלוג', () => {
      component['showCancelSeriesDialog'].set(false);
      component.onEventClicked({ kind: 'lesson', refId: 'other' });
      component.openCancelSeriesDialog();
      expect(state()['showCancelSeriesDialog']()).toBe(false);
    });
  });
});
