import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { TagModule } from 'primeng/tag';
import { StatCardComponent } from '../../../shared/ui/stat-card.component';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import {
  LESSON_STATUS_LABELS,
  LESSON_STATUS_SEVERITY,
  LessonStatus,
} from '../../lessons/lessons.models';
import { declinedPortalRequests, upcomingPortalLessons } from '../../lessons/portal-lessons.util';
import { StudentLesson } from '../student-portal.models';
import { StudentPortalService } from '../student-portal.service';
import { IsraelDatePipe } from '../../../core/i18n/israel-date.pipe';

@Component({
  selector: 'app-student-dashboard',
  imports: [
    RouterLink,
    ButtonModule,
    CardModule,
    TagModule,
    PageHeaderComponent,
    StatCardComponent,
    IsraelDatePipe,
  ],
  templateUrl: './student-dashboard.component.html',
})
export class StudentDashboardComponent implements OnInit {
  private readonly portalService = inject(StudentPortalService);

  protected readonly statusLabel = (status: LessonStatus): string => LESSON_STATUS_LABELS[status];
  protected readonly statusSeverity = (status: LessonStatus) => LESSON_STATUS_SEVERITY[status];

  protected readonly lessons = signal<StudentLesson[] | null>(null);

  /** שיעורי בית נקבעים רק בסיום שיעור (T5), ולכן קיימים רק על שיעורים שהושלמו — לא על הקרוב. */
  protected readonly recentHomework = computed(() => {
    const lessons = this.lessons();
    if (!lessons) return null;
    return (
      lessons
        .filter((l) => l.status === LessonStatus.Completed && l.homework)
        .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime())[0] ??
      null
    );
  });

  ngOnInit(): void {
    this.portalService.mySchedule().subscribe({
      next: (lessons) => this.lessons.set(lessons),
      error: () => this.lessons.set([]),
    });
  }

  /** לא computed() בכוונה: תלוי בזמן הנוכחי, לא רק בסיגנל lessons — צריך להתעדכן בכל בדיקה, לא רק כשהשיעורים משתנים. */
  protected upcomingLessons(): StudentLesson[] | null {
    const lessons = this.lessons();
    return lessons ? upcomingPortalLessons(lessons) : null;
  }

  /** בקשות שהמורה דחתה ועוד לא עבר מועדן — אחרת הן פשוט נעלמות מהמסך בלי תשובה. */
  protected declinedRequests(): StudentLesson[] {
    return declinedPortalRequests(this.lessons() ?? []);
  }

  protected nextLesson(): StudentLesson | null {
    return this.upcomingLessons()?.[0] ?? null;
  }

  /** מתחת לשעה של השיעור הבא: אם הוא עדיין בקשה, שלא ייראה כאילו הוא סגור. */
  protected nextLessonHint(): string | null {
    const next = this.nextLesson();
    if (next) return next.status === LessonStatus.Requested ? 'ממתין לאישור המורה' : null;
    return this.lessons() === null ? null : 'אין שיעורים קרובים';
  }
}
