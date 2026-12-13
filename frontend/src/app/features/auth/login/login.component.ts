import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';
import { AuthLayoutComponent } from '../../../shared/ui/auth-layout.component';
import { AuthService } from '../../../core/auth/auth.service';
import { extractErrorMessage } from '../../../core/http/extract-error-message';
import { fieldError, isInvalid } from '../../../core/forms/validation-messages';

/** תואם להודעה המדויקת שמחזיר AuthController.Login כשהחשבון קיים אך המייל טרם אומת. */
const EMAIL_NOT_CONFIRMED_MESSAGE = 'יש לאמת את כתובת המייל לפני התחברות.';

@Component({
  selector: 'app-login',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    InputTextModule,
    PasswordModule,
    ButtonModule,
    MessageModule,
    AuthLayoutComponent,
  ],
  templateUrl: './login.component.html',
})
export class LoginComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly confirmed = signal(false);
  /** Arrived from a confirmation link that is no longer valid. */
  protected readonly confirmFailed = signal(false);
  protected readonly passwordChanged = signal(false);
  /** הגיעה לכאן אחרי התנתקות אוטומטית — מסך התחברות בלי הסבר נראה כמו תקלה. */
  protected readonly timedOut = signal(false);
  /** ההפעלה פקעה באמצע עבודה — להבדיל מניתוק אוטומטי אחרי חוסר פעילות. */
  protected readonly sessionExpired = signal(false);
  protected readonly unconfirmedEmail = signal<string | null>(null);
  protected readonly resending = signal(false);
  protected readonly resendDone = signal(false);
  protected readonly fieldError = fieldError;
  protected readonly isInvalid = isInvalid;

  protected readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  ngOnInit(): void {
    if (this.route.snapshot.queryParamMap.get('confirmed') === '1') {
      this.confirmed.set(true);
    }
    if (this.route.snapshot.queryParamMap.get('confirmed') === '0') {
      this.confirmFailed.set(true);
    }
    if (this.route.snapshot.queryParamMap.get('passwordChanged') === '1') {
      this.passwordChanged.set(true);
    }
    if (this.route.snapshot.queryParamMap.get('timeout') === '1') {
      this.timedOut.set(true);
    }
    if (this.route.snapshot.queryParamMap.get('expired') === '1') {
      this.sessionExpired.set(true);
    }
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    this.unconfirmedEmail.set(null);
    this.resendDone.set(false);
    const { email, password } = this.form.getRawValue();
    this.auth.login({ email, password }).subscribe({
      next: () => this.router.navigateByUrl(this.destination()),
      error: (err) => {
        const message = extractErrorMessage(err, 'ההתחברות נכשלה. נסה שוב.');
        this.error.set(message);
        if (message === EMAIL_NOT_CONFIRMED_MESSAGE) {
          this.unconfirmedEmail.set(email);
        }
        this.loading.set(false);
      },
    });
  }

  /**
   * לאן ללכת אחרי התחברות: היעד שממנו הגיעה, ואם אין — עמוד הבית לפי התפקיד.
   *
   * היעד מתקבל ככתובת יחסית בלבד. returnUrl שמצביע החוצה הוא הדרך הקלאסית להשתמש
   * במסך התחברות אמיתי כדי להעביר מישהי לאתר אחר בדיוק אחרי שהזינה סיסמה.
   */
  private destination(): string {
    const requested = this.route.snapshot.queryParamMap.get('returnUrl');
    const isInternal = requested?.startsWith('/') && !requested.startsWith('//');
    return isInternal ? requested! : this.auth.homePath();
  }

  resendConfirmation(): void {
    // After a failed sign-in we know the address. After a dead confirmation
    // link we do not, so the one she is typing into the form is the address.
    const email = this.unconfirmedEmail() ?? this.form.controls.email.value?.trim();
    if (!email || this.form.controls.email.invalid) {
      this.form.controls.email.markAsTouched();
      this.error.set('יש להזין את כתובת המייל כדי לשלוח קישור חדש.');
      return;
    }
    this.resending.set(true);
    this.auth.resendConfirmation(email).subscribe({
      next: () => {
        this.resending.set(false);
        this.resendDone.set(true);
      },
      error: () => {
        // תגובה גנרית תמיד מוצגת גם בכשל, כדי לא לחשוף אם המייל קיים במערכת
        this.resending.set(false);
        this.resendDone.set(true);
      },
    });
  }
}
