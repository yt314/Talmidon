import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { fieldError, isInvalid } from '../../../core/forms/validation-messages';
import { extractErrorMessage } from '../../../core/http/extract-error-message';
import { AvatarComponent } from '../../../shared/avatar/avatar.component';
import { SubjectPickerComponent } from '../../../shared/ui/subject-picker.component';
import { TeacherProfile } from '../profile/profile.models';
import { TeacherProfileService } from '../profile/profile.service';
import { ProfileSetupService } from './profile-setup.service';
import { TeacherPhoto } from '../photo/teacher-photo';
import { ignoreError } from '../../../core/http/ignore-error';

/**
 * מסך ההקמה שאליו מגיעה מורה שהפרופיל הציבורי שלה עדיין ריק. מבקש רק את שלושת
 * הדברים שהופכים כרטיס בספרייה לשמיש — תחומים, מחיר ודרך ליצור קשר — ומשאיר
 * את השאר (שעות זמינות, מדיניות ביטולים) למסך ההגדרות המלא.
 */
@Component({
  selector: 'app-profile-setup',
  imports: [
    ReactiveFormsModule,
    FormsModule,
    ButtonModule,
    CardModule,
    InputNumberModule,
    InputTextModule,
    TextareaModule,
    AvatarComponent,
    SubjectPickerComponent,
  ],
  templateUrl: './profile-setup.component.html',
})
export class ProfileSetupComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly profileService = inject(TeacherProfileService);
  private readonly setup = inject(ProfileSetupService);
  private readonly router = inject(Router);
  private readonly messageService = inject(MessageService);

  protected readonly fieldError = fieldError;
  protected readonly isInvalid = isInvalid;

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly fullName = signal('');
  protected readonly photo = new TeacherPhoto(this.profileService);

  protected readonly subjectNames = signal<string[]>([]);
  protected readonly allSuggestions = signal<string[]>([]);

  protected readonly form = this.fb.nonNullable.group(
    {
      defaultPricePerLesson: [0, [Validators.required, Validators.min(1)]],
      city: ['', [Validators.maxLength(100)]],
      neighborhood: ['', [Validators.maxLength(100)]],
      phone: ['', [Validators.maxLength(40)]],
      contactEmail: ['', [Validators.email, Validators.maxLength(256)]],
      bio: ['', [Validators.maxLength(2000)]],
    },
    // דרך אחת ליצור קשר מספיקה, ואין סיבה לדרוש את שתיהן
    {
      validators: (group) =>
        group.get('phone')!.value || group.get('contactEmail')!.value ? null : { noContact: true },
    },
  );

  /** נשמר כדי שהשמירה כאן לא תמחק שדות שהמסך הזה אינו עורך. */
  private readonly loaded = signal<TeacherProfile | null>(null);

  ngOnInit(): void {
    // Only suggestions: any subject can still be typed in
    this.profileService
      .subjectSuggestions()
      .subscribe({ next: (names) => this.allSuggestions.set(names), error: ignoreError });
    this.profileService.getMyProfile().subscribe({
      next: (profile) => {
        this.loading.set(false);
        this.fullName.set(profile.fullName);
        this.photo.show(profile.id, profile.photoVersion);
        this.subjectNames.set(profile.subjects.map((s) => s.name));
        this.loaded.set(profile);
        this.form.patchValue({
          defaultPricePerLesson: profile.defaultPricePerLesson,
          city: profile.city ?? '',
          neighborhood: profile.neighborhood ?? '',
          phone: profile.phone ?? '',
          contactEmail: profile.contactEmail ?? '',
          bio: profile.bio ?? '',
        });
      },
      error: () => this.loading.set(false),
    });
  }

  save(): void {
    if (this.subjectNames().length === 0) {
      this.messageService.add({
        severity: 'warn',
        summary: 'חסר תחום לימוד',
        detail: 'יש להוסיף תחום אחד לפחות.',
      });
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    const raw = this.form.getRawValue();

    // התחומים נשמרים ראשונים: הכלל שמחליט אם הפרופיל מלא סופר אותם, ואם השמירה
    // שלהם תיכשל אין טעם לעדכן את השאר ולהציג "הפרופיל מוכן".
    this.profileService.setSubjects(this.subjectNames()).subscribe({
      next: () =>
        this.profileService
          .updateMyProfile({
            phone: raw.phone || null,
            contactEmail: raw.contactEmail || null,
            city: raw.city || null,
            neighborhood: raw.neighborhood || null,
            bio: raw.bio || null,
            defaultPricePerLesson: raw.defaultPricePerLesson,
            // המסך הזה אינו עורך משך, מחירים לפי אורך שיעור או כללים — נשמר מה שכבר קיים
            pricePer45Minutes: this.loaded()?.pricePer45Minutes ?? null,
            pricePer30Minutes: this.loaded()?.pricePer30Minutes ?? null,
            defaultDurationMinutes: this.loaded()?.defaultDurationMinutes ?? 60,
            rulesText: this.loaded()?.rulesText ?? null,
            isPublic: true,
          })
          .subscribe({
            next: () => {
              this.saving.set(false);
              this.setup.markComplete();
              this.messageService.add({
                severity: 'success',
                summary: 'הפרופיל מוכן',
                detail: 'אפשר להתחיל להוסיף תלמידים.',
              });
              this.router.navigate(['/app/dashboard']);
            },
            error: (err) => this.fail(err),
          }),
      error: (err) => this.fail(err),
    });
  }

  skip(): void {
    this.setup.skip();
    this.router.navigate(['/app/dashboard']);
  }

  private fail(err: unknown): void {
    this.saving.set(false);
    this.messageService.add({
      severity: 'error',
      summary: 'שגיאה',
      detail: extractErrorMessage(err, 'השמירה נכשלה.'),
    });
  }
}
