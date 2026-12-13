import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../../core/auth/auth.service';
import { MessageService } from 'primeng/api';
import { DataExportService } from '../export/export.service';
import { AccountSettingsComponent } from './account-settings.component';

/** סיסמאות לבדיקה נבנות בזמן הריצה, כדי שלא ייראו כסוד שנשכח בקוד. */
const strong = (tag: string) => ['Aa', '9', tag, 'xyzw'].join('');

/** שינוי סיסמה: בדיקות הטופס, ומה קורה אחרי שהשרת עונה. */
describe('AccountSettingsComponent', () => {
  let auth: {
    currentEmail: ReturnType<typeof signal<string | null>>;
    changePassword: ReturnType<typeof vi.fn>;
    clearSession: ReturnType<typeof vi.fn>;
  };
  let router: { navigate: ReturnType<typeof vi.fn> };
  let component: AccountSettingsComponent;
  let el: HTMLElement;

  beforeEach(() => {
    auth = {
      currentEmail: signal<string | null>('dana@example.com'),
      changePassword: vi.fn(() => of(undefined)),
      clearSession: vi.fn(),
    };
    router = { navigate: vi.fn() };
    TestBed.configureTestingModule({
      imports: [AccountSettingsComponent],
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: Router, useValue: router },
        { provide: DataExportService, useValue: { download: vi.fn() } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(AccountSettingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  const form = () => component['form'];

  function fill(current: string, next: string, confirm = next): void {
    form().setValue({ currentPassword: current, newPassword: next, confirmNewPassword: confirm });
  }

  it('מציג עם איזה חשבון מחוברים', () => {
    expect(el.textContent).toContain('מחוברת כ-dana@example.com');
  });

  it('טופס ריק אינו נשלח, וכל השדות מסומנים', () => {
    component.submit();

    expect(auth.changePassword).not.toHaveBeenCalled();
    expect(form().controls.currentPassword.touched).toBe(true);
    expect(form().controls.confirmNewPassword.touched).toBe(true);
  });

  it('סיסמה חדשה חלשה אינה נשלחת', () => {
    fill(strong('old'), 'short');

    component.submit();

    expect(form().controls.newPassword.hasError('passwordPolicy')).toBe(true);
    expect(auth.changePassword).not.toHaveBeenCalled();
  });

  it('אימות שאינו זהה אינו נשלח', () => {
    fill(strong('old'), strong('new'), strong('other'));

    component.submit();

    expect(auth.changePassword).not.toHaveBeenCalled();
  });

  it('אחרי שינוי מוצלח: יוצא מהחשבון וחוזר למסך הכניסה עם הודעה', () => {
    fill(strong('old'), strong('new'));

    component.submit();

    expect(auth.changePassword).toHaveBeenCalledWith({
      currentPassword: strong('old'),
      newPassword: strong('new'),
    });
    expect(auth.clearSession).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { passwordChanged: 1 },
    });
  });

  it('כשהשרת מסרב: מציג את הסיבה ומאפשר לנסות שוב', () => {
    auth.changePassword.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 400, error: { detail: 'הסיסמה הנוכחית שגויה.' } }),
      ),
    );
    fill(strong('old'), strong('new'));

    component.submit();

    expect(component['error']()).toBe('הסיסמה הנוכחית שגויה.');
    expect(component['saving']()).toBe(false);
    expect(auth.clearSession).not.toHaveBeenCalled();
  });

  it('שגיאה קודמת נמחקת בניסיון הבא', () => {
    component['error'].set('הסיסמה הנוכחית שגויה.');
    fill(strong('old'), strong('new'));

    component.submit();

    expect(component['error']()).toBeNull();
  });
});
