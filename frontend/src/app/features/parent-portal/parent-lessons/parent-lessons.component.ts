import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TagModule } from 'primeng/tag';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import { extractErrorMessage } from '../../../core/http/extract-error-message';
import { fieldError, isInvalid } from '../../../core/forms/validation-messages';
import { endAfterStartValidator } from '../../../core/forms/validators';
import { CalendarEventExtendedProps } from '../../../shared/calendar/lesson-calendar.model';
import { LessonCalendarComponent } from '../../../shared/calendar/lesson-calendar.component';
import { lessonToCalendarEvent } from '../../lessons/lesson-calendar.util';
import {
  CHANGE_REQUEST_STATUS_LABELS,
  CHANGE_REQUEST_STATUS_SEVERITY,
  CHANGE_REQUEST_TYPE_LABELS,
  LESSON_STATUS_LABELS,
  LESSON_STATUS_SEVERITY,
  ChangeRequest,
  ChangeRequestStatus,
  ChangeRequestType,
  Lesson,
  LessonStatus,
} from '../../lessons/lessons.models';
import { MyChild } from '../parent-portal.models';
import { ParentPortalService } from '../parent-portal.service';
import { IsraelDatePipe } from '../../../core/i18n/israel-date.pipe';
import { RestoreFocusOnCloseDirective } from '../../../shared/a11y/restore-focus.directive';

@Component({
  selector: 'app-parent-lessons',
  imports: [
    ReactiveFormsModule,
    FormsModule,
    ButtonModule,
    DatePickerModule,
    DialogModule,
    InputTextModule,
    SelectModule,
    TagModule,
    LessonCalendarComponent,
    PageHeaderComponent,
    IsraelDatePipe,
    RestoreFocusOnCloseDirective,
  ],
  templateUrl: './parent-lessons.component.html',
})
export class ParentLessonsComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly portalService = inject(ParentPortalService);
  private readonly route = inject(ActivatedRoute);
  private readonly messageService = inject(MessageService);

  protected readonly LessonStatus = LessonStatus;
  protected readonly ChangeRequestType = ChangeRequestType;
  protected readonly ChangeRequestStatus = ChangeRequestStatus;
  protected readonly statusLabel = (status: LessonStatus): string => LESSON_STATUS_LABELS[status];
  protected readonly statusSeverity = (status: LessonStatus) => LESSON_STATUS_SEVERITY[status];
  protected readonly changeTypeLabel = (type: ChangeRequestType): string =>
    CHANGE_REQUEST_TYPE_LABELS[type];
  protected readonly changeStatusLabel = (status: ChangeRequestStatus): string =>
    CHANGE_REQUEST_STATUS_LABELS[status];
  protected readonly changeStatusSeverity = (status: ChangeRequestStatus) =>
    CHANGE_REQUEST_STATUS_SEVERITY[status];

  protected readonly children = signal<MyChild[]>([]);
  protected readonly selectedChildId = signal<string | null>(null);
  protected readonly lessons = signal<Lesson[]>([]);
  protected readonly loading = signal(true);
  protected readonly changeRequests = signal<ChangeRequest[]>([]);

  /**
   * האם להציג גם את המועד המוצע לצד המועד הנוכחי. אחרי אישור של שינוי מועד
   * השיעור כבר זז אל המוצע, ושני הערכים זהים — החץ היה מציג "23/09 ← 23/09".
   */
  protected showsProposedTime(request: ChangeRequest): boolean {
    return (
      request.type === ChangeRequestType.Reschedule &&
      request.proposedStartTime != null &&
      request.status !== ChangeRequestStatus.Approved
    );
  }

  /**
   * הבקשות ששווה עדיין להציג: כאלה שממתינות לתשובה, וכאלה שנענו והשיעור שלהן
   * עוד לפנינו. אחרי שהמועד עבר הבקשה היא היסטוריה, ואין סיבה שתעמיס על המסך.
   *
   * לא computed() בכוונה: תלוי בזמן הנוכחי, לא רק בסיגנל.
   */
  protected relevantChangeRequests(): ChangeRequest[] {
    const now = Date.now();
    return this.changeRequests().filter(
      (r) =>
        r.status === ChangeRequestStatus.Pending || new Date(r.lessonStartTime).getTime() >= now,
    );
  }

  protected readonly calendarEvents = computed(() => this.lessons().map(lessonToCalendarEvent));

  protected readonly showLessonDetailDialog = signal(false);
  protected readonly selectedLesson = signal<Lesson | null>(null);

  protected readonly showRequestDialog = signal(false);
  protected readonly savingRequest = signal(false);

  protected readonly showChangeDialog = signal(false);
  protected readonly changeRequestType = signal<ChangeRequestType>(ChangeRequestType.Cancel);
  protected readonly changingLessonId = signal<string | null>(null);
  protected readonly savingChange = signal(false);
  protected readonly fieldError = fieldError;
  protected readonly isInvalid = isInvalid;

  protected readonly requestForm = this.fb.nonNullable.group(
    {
      studentId: ['', [Validators.required]],
      startTime: this.fb.control<Date | null>(null, Validators.required),
      endTime: this.fb.control<Date | null>(null, Validators.required),
      reason: ['', [Validators.maxLength(1000)]],
    },
    { validators: endAfterStartValidator('startTime', 'endTime') },
  );

  protected readonly changeForm = this.fb.nonNullable.group({
    proposedStartTime: this.fb.control<Date | null>(null),
    proposedEndTime: this.fb.control<Date | null>(null),
    reason: ['', [Validators.maxLength(1000)]],
  });

  ngOnInit(): void {
    this.portalService.myChildren().subscribe({
      next: (children) => {
        this.children.set(children);
        // הגעה מ"בקש שיעור" שבמסך הבית. נפתח רק אחרי שהילדים נטענו, כי הטופס
        // נפתח על הילד/ה שנבחר/ה — לפני כן הוא היה נפתח ריק.
        if (this.route.snapshot.queryParamMap.get('request') === '1') this.openRequestDialog();
      },
      // בלי ההודעה, "בקש שיעור" היה נפתח בלי ילד לבחור, ובלי הסבר
      error: (err) =>
        this.messageService.add({
          severity: 'error',
          summary: 'שגיאה',
          detail: extractErrorMessage(err, 'רשימת הילדים לא נטענה, ולכן אי אפשר לבקש שיעור כרגע.'),
        }),
    });
    this.load();
  }

  onChildChange(): void {
    this.load();
  }

  onEventClicked(props: CalendarEventExtendedProps): void {
    const lesson = this.lessons().find((l) => l.id === props.refId);
    if (!lesson) return;
    this.selectedLesson.set(lesson);
    this.showLessonDetailDialog.set(true);
  }

  lessonDetailReschedule(): void {
    const lesson = this.selectedLesson();
    if (!lesson) return;
    this.showLessonDetailDialog.set(false);
    this.openRescheduleDialog(lesson);
  }

  lessonDetailCancel(): void {
    const lesson = this.selectedLesson();
    if (!lesson) return;
    this.showLessonDetailDialog.set(false);
    this.openCancelDialog(lesson);
  }

  openRequestDialog(): void {
    this.requestForm.reset({
      studentId: this.selectedChildId() ?? '',
      startTime: null,
      endTime: null,
      reason: '',
    });
    this.showRequestDialog.set(true);
  }

  submitRequest(): void {
    if (this.requestForm.invalid) {
      this.requestForm.markAllAsTouched();
      return;
    }
    const raw = this.requestForm.getRawValue();
    this.savingRequest.set(true);
    this.portalService
      .requestLesson({
        studentId: raw.studentId,
        startTime: raw.startTime!.toISOString(),
        endTime: raw.endTime!.toISOString(),
        reason: raw.reason || null,
      })
      .subscribe({
        next: () => {
          this.savingRequest.set(false);
          this.showRequestDialog.set(false);
          this.messageService.add({ severity: 'success', summary: 'הבקשה נשלחה למורה' });
          this.load();
        },
        error: (err) => {
          this.savingRequest.set(false);
          this.messageService.add({
            severity: 'error',
            summary: 'שגיאה',
            detail: extractErrorMessage(err, 'שליחת הבקשה נכשלה.'),
          });
        },
      });
  }

  openCancelDialog(lesson: Lesson): void {
    this.openChangeDialog(lesson, ChangeRequestType.Cancel);
  }

  openRescheduleDialog(lesson: Lesson): void {
    this.openChangeDialog(lesson, ChangeRequestType.Reschedule);
  }

  private openChangeDialog(lesson: Lesson, type: ChangeRequestType): void {
    this.changeRequestType.set(type);
    this.changingLessonId.set(lesson.id);
    this.changeForm.reset({ proposedStartTime: null, proposedEndTime: null, reason: '' });
    this.showChangeDialog.set(true);
  }

  submitChangeRequest(): void {
    const lessonId = this.changingLessonId();
    if (!lessonId) return;
    const type = this.changeRequestType();
    const raw = this.changeForm.getRawValue();

    if (this.changeForm.invalid) {
      this.changeForm.markAllAsTouched();
      return;
    }

    if (type === ChangeRequestType.Reschedule && !this.proposedTimeIsValid()) return;

    this.savingChange.set(true);
    this.portalService
      .requestChange(lessonId, {
        type,
        proposedStartTime: raw.proposedStartTime?.toISOString() ?? null,
        proposedEndTime: raw.proposedEndTime?.toISOString() ?? null,
        reason: raw.reason || null,
      })
      .subscribe({
        next: () => {
          this.savingChange.set(false);
          this.showChangeDialog.set(false);
          this.messageService.add({ severity: 'success', summary: 'הבקשה נשלחה למורה' });
          this.loadChangeRequests();
        },
        error: (err) => {
          this.savingChange.set(false);
          this.messageService.add({
            severity: 'error',
            summary: 'שגיאה',
            detail: extractErrorMessage(err, 'שליחת הבקשה נכשלה.'),
          });
        },
      });
  }

  /**
   * בבקשת שינוי מועד חובה מועד חדש, ושעת הסיום אחרי ההתחלה. בבקשת ביטול השדות לא מוצגים,
   * ולכן הבדיקה כאן ולא כ-validator של הטופס.
   */
  private proposedTimeIsValid(): boolean {
    const start = this.changeForm.controls.proposedStartTime;
    const end = this.changeForm.controls.proposedEndTime;
    start.markAsTouched();
    end.markAsTouched();
    if (!start.value) start.setErrors({ required: true });
    if (!end.value) end.setErrors({ required: true });
    if (start.value && end.value && end.value <= start.value) end.setErrors({ dateRange: true });
    return start.valid && end.valid;
  }

  private load(): void {
    this.loading.set(true);
    this.portalService.myLessons(this.selectedChildId()).subscribe({
      next: (lessons) => {
        this.lessons.set(lessons);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
    this.loadChangeRequests();
  }

  private loadChangeRequests(): void {
    this.portalService.myChangeRequests().subscribe({
      next: (requests) => this.changeRequests.set(requests),
      error: () => this.changeRequests.set([]),
    });
  }
}
