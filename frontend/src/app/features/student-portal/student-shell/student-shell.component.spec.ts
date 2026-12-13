import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMatchMedia } from '../../../../testing/match-media';
import { MessagesIconStub } from '../../../../testing/shell-stubs';
import { AuthService } from '../../../core/auth/auth.service';
import { Gender } from '../../../core/models/gender';
import { MessagesIconComponent } from '../../messages/messages-icon.component';
import { StudentPortalService } from '../student-portal.service';
import { StudentShellComponent } from './student-shell.component';

/** המסגרת של פורטל התלמיד/ה: תפריט, השם בסרגל, והתנתקות. */
describe('StudentShellComponent', () => {
  let portal: { myProfile: ReturnType<typeof vi.fn> };
  let auth: { logout: ReturnType<typeof vi.fn> };

  function render() {
    TestBed.configureTestingModule({
      imports: [StudentShellComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: AuthService, useValue: auth },
        { provide: StudentPortalService, useValue: portal },
      ],
    });
    TestBed.overrideComponent(StudentShellComponent, {
      remove: { imports: [MessagesIconComponent] },
      add: { imports: [MessagesIconStub] },
    });
    const fixture = TestBed.createComponent(StudentShellComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => {
    stubMatchMedia();
    auth = { logout: vi.fn() };
    portal = { myProfile: vi.fn(() => of({ fullName: 'נועה לוי', gender: Gender.Female })) };
  });

  it.each([
    [Gender.Female, 'תלמידה'],
    [Gender.Male, 'תלמיד'],
    [null, 'תלמיד/ה'],
  ])('מגדר %s — "%s" מתחת לשם', (gender, label) => {
    portal.myProfile.mockReturnValue(of({ fullName: 'נועה לוי', gender }));
    const component = render();

    expect(component['fullName']()).toBe('נועה לוי');
    expect(component['roleLabel']()).toBe(label);
  });

  it('הפרופיל לא נטען — הפורטל עובד בלי שם', () => {
    portal.myProfile.mockReturnValue(throwError(() => new Error('x')));
    const component = render();

    expect(component['fullName']()).toBeNull();
    expect(component['roleLabel']()).toBe('תלמיד/ה');
  });

  it('התפריט כולל את המשחקים, ולא תשלומים', () => {
    const component = render();
    const links = component['menuItems'].map((i) => i.routerLink);

    expect(links).toContain('/student/games');
    expect(links.some((l) => String(l).includes('payments'))).toBe(false);
  });

  it('התנתקות — מנתקת ומעבירה למסך הכניסה', () => {
    const component = render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.logout();

    expect(auth.logout).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });
});
