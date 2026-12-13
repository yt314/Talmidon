import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMatchMedia } from '../../../../testing/match-media';
import {
  BlankPage,
  MessagesIconStub,
  NotificationsBellStub,
  QuickSearchStub,
} from '../../../../testing/shell-stubs';
import { AuthService } from '../../../core/auth/auth.service';
import { QuickSearchComponent } from '../../../shared/ui/quick-search.component';
import { MessagesIconComponent } from '../../messages/messages-icon.component';
import { NotificationsBellComponent } from '../../notifications/notifications-bell/notifications-bell.component';
import { TeacherProfileService } from '../profile/profile.service';
import { ProfileSetupService } from '../profile-setup/profile-setup.service';
import { TeacherShellComponent } from './teacher-shell.component';

const REMINDER = 'הפרופיל הציבורי שלך עדיין לא מלא';

/**
 * המסגרת של אזור המורה: תפריט, השם בסרגל, התנתקות — ותזכורת להשלמת הפרופיל
 * הציבורי, שאינה מופיעה במסך ההקמה עצמו ונסגרת עד הכניסה הבאה.
 */
describe('TeacherShellComponent', () => {
  let profile: { getMyProfile: ReturnType<typeof vi.fn> };
  let auth: { logout: ReturnType<typeof vi.fn> };

  function render() {
    TestBed.configureTestingModule({
      imports: [TeacherShellComponent],
      providers: [
        provideRouter([{ path: '**', component: BlankPage }]),
        MessageService,
        ConfirmationService,
        { provide: AuthService, useValue: auth },
        { provide: TeacherProfileService, useValue: profile },
      ],
    });
    TestBed.overrideComponent(TeacherShellComponent, {
      remove: {
        imports: [MessagesIconComponent, NotificationsBellComponent, QuickSearchComponent],
      },
      add: { imports: [MessagesIconStub, NotificationsBellStub, QuickSearchStub] },
    });
    const fixture = TestBed.createComponent(TeacherShellComponent);
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance,
      setup: TestBed.inject(ProfileSetupService),
      text: () => {
        fixture.detectChanges();
        return fixture.nativeElement.textContent as string;
      },
    };
  }

  beforeEach(() => {
    stubMatchMedia();
    auth = { logout: vi.fn() };
    profile = { getMyProfile: vi.fn(() => of({ fullName: 'שרה לוי' })) };
  });

  it('השם בסרגל מהפרופיל', () => {
    const { component } = render();

    expect(component['fullName']()).toBe('שרה לוי');
  });

  it('הפרופיל לא נטען — האזור עובד בלי שם', () => {
    profile.getMyProfile.mockReturnValue(throwError(() => new Error('x')));
    const { component, fixture } = render();

    expect(component['fullName']()).toBeNull();
    expect(fixture.nativeElement.querySelector('router-outlet')).not.toBeNull();
  });

  it('פרופיל לא מלא — תזכורת עם קישור להשלמה', () => {
    const { setup, text } = render();

    setup.setComplete(false);

    expect(text()).toContain(REMINDER);
    expect(text()).toContain('להשלמת הפרופיל');
  });

  it('פרופיל מלא, או שעוד לא ידוע — בלי תזכורת', () => {
    const { setup, text } = render();
    expect(text()).not.toContain(REMINDER);

    setup.setComplete(true);
    expect(text()).not.toContain(REMINDER);
  });

  it('במסך ההקמה עצמו — בלי תזכורת שמפנה למסך שכבר פתוח', async () => {
    const { setup, text } = render();
    setup.setComplete(false);

    await TestBed.inject(Router).navigateByUrl('/app/setup');
    expect(text()).not.toContain(REMINDER);

    await TestBed.inject(Router).navigateByUrl('/app/dashboard');
    expect(text()).toContain(REMINDER);
  });

  it('סגירת התזכורת מסתירה אותה', () => {
    const { component, setup, text } = render();
    setup.setComplete(false);

    component['dismissSetupBanner']();

    expect(setup.bannerHidden()).toBe(true);
    expect(text()).not.toContain(REMINDER);
  });

  it('התנתקות — מאפסת את מצב הפרופיל, מנתקת ומעבירה למסך הכניסה', () => {
    const { component, setup } = render();
    setup.setComplete(false);
    setup.dismissBanner();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.logout();

    expect(setup.isComplete()).toBeNull();
    expect(setup.bannerHidden()).toBe(false);
    expect(auth.logout).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('ההגדרות בתפריט המשתמשת, והניווט היומיומי בסרגל', () => {
    const { component } = render();

    expect(component['accountMenu'].map((i) => i.routerLink)).toEqual([
      '/app/profile',
      '/app/account',
    ]);
    expect(component['menuItems']).toHaveLength(6);
  });
});
