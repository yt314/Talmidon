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
import { ParentsService } from '../../parents/parents.service';
import { ParentPortalService } from '../parent-portal.service';
import { ParentShellComponent } from './parent-shell.component';

/** המסגרת של פורטל ההורה: תפריט, שם ההורה ותיאור הקשר לילדים, והתנתקות. */
describe('ParentShellComponent', () => {
  let parents: { myProfile: ReturnType<typeof vi.fn> };
  let portal: { myChildren: ReturnType<typeof vi.fn> };
  let auth: { logout: ReturnType<typeof vi.fn> };

  function render() {
    TestBed.configureTestingModule({
      imports: [ParentShellComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: AuthService, useValue: auth },
        { provide: ParentsService, useValue: parents },
        { provide: ParentPortalService, useValue: portal },
      ],
    });
    TestBed.overrideComponent(ParentShellComponent, {
      remove: { imports: [MessagesIconComponent] },
      add: { imports: [MessagesIconStub] },
    });
    const fixture = TestBed.createComponent(ParentShellComponent);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance };
  }

  beforeEach(() => {
    stubMatchMedia();
    auth = { logout: vi.fn() };
    parents = { myProfile: vi.fn(() => of({ fullName: 'רותי כהן', gender: Gender.Female })) };
    portal = {
      myChildren: vi.fn(() =>
        of([
          { id: 's1', fullName: 'רותם' },
          { id: 's2', fullName: 'איתי' },
        ]),
      ),
    };
  });

  it('השם בסרגל, ומתחתיו "אמא של" ושמות הילדים', () => {
    const { component } = render();

    expect(component['fullName']()).toBe('רותי כהן');
    expect(component['roleLabel']()).toBe('אמא של רותם, איתי');
  });

  it('אב — "אבא של"', () => {
    parents.myProfile.mockReturnValue(of({ fullName: 'דוד', gender: Gender.Male }));
    const { component } = render();

    expect(component['roleLabel']()).toBe('אבא של רותם, איתי');
  });

  it('בלי מגדר ובלי ילדים — "הורה" בלבד', () => {
    parents.myProfile.mockReturnValue(of({ fullName: 'הורה', gender: null }));
    portal.myChildren.mockReturnValue(of([]));
    const { component } = render();

    expect(component['roleLabel']()).toBe('הורה');
  });

  it('הפרופיל והילדים לא נטענו — הפורטל עובד, בלי שם ועם "הורה"', () => {
    parents.myProfile.mockReturnValue(throwError(() => new Error('x')));
    portal.myChildren.mockReturnValue(throwError(() => new Error('x')));
    const { component, fixture } = render();

    expect(component['fullName']()).toBeNull();
    expect(component['roleLabel']()).toBe('הורה');
    expect(fixture.nativeElement.querySelector('router-outlet')).not.toBeNull();
  });

  it('התפריט מוביל לכל מסכי הפורטל', () => {
    const { component } = render();

    expect(component['menuItems'].map((i) => i.routerLink)).toEqual([
      '/parent/dashboard',
      '/parent/lessons',
      '/parent/notes',
      '/parent/messages',
      '/parent/resources',
      '/parent/payments',
    ]);
  });

  it('התנתקות — מנתקת ומעבירה למסך הכניסה', () => {
    const { component } = render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.logout();

    expect(auth.logout).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });
});
