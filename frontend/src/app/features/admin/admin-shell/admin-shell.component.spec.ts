import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMatchMedia } from '../../../../testing/match-media';
import { AuthService } from '../../../core/auth/auth.service';
import { AdminService } from '../admin.service';
import { AdminShellComponent } from './admin-shell.component';

/**
 * המסגרת של מסכי הניהול: התפריט, ומספר התקלות הפתוחות ליד "תקלות" — כדי שתקלה
 * תיראה בלי להיכנס ליומן ולחפש.
 */
describe('AdminShellComponent', () => {
  let admin: { openErrorCount: ReturnType<typeof vi.fn> };
  let auth: { logout: ReturnType<typeof vi.fn>; currentEmail: ReturnType<typeof signal> };

  function render() {
    TestBed.configureTestingModule({
      imports: [AdminShellComponent],
      providers: [
        provideRouter([]),
        MessageService,
        ConfirmationService,
        { provide: AuthService, useValue: auth },
        { provide: AdminService, useValue: admin },
      ],
    });
    const fixture = TestBed.createComponent(AdminShellComponent);
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance,
      errorsItem: () => fixture.componentInstance['menuItems']().at(-1)!,
    };
  }

  beforeEach(() => {
    stubMatchMedia();
    auth = { logout: vi.fn(), currentEmail: signal('admin@example.com') };
    admin = { openErrorCount: vi.fn(() => of({ open: 3 })) };
  });

  it('תקלות פתוחות — מספר בתג, והשם הנגיש כולל אותו', () => {
    const { errorsItem, fixture } = render();

    expect(errorsItem()).toMatchObject({
      label: 'תקלות 3 פתוחות',
      text: 'תקלות',
      badge: '3',
      routerLink: '/admin/errors',
    });
    expect(fixture.nativeElement.querySelector('p-badge')?.textContent).toContain('3');
  });

  it('בלי תקלות פתוחות — בלי תג', () => {
    admin.openErrorCount.mockReturnValue(of({ open: 0 }));
    const { errorsItem, fixture } = render();

    expect(errorsItem().label).toBe('תקלות');
    expect(errorsItem().badge).toBeUndefined();
    expect(fixture.nativeElement.querySelector('p-badge')).toBeNull();
  });

  it('מספר התקלות לא נטען — התפריט נשאר בלי תג, ובלי הודעת שגיאה', () => {
    admin.openErrorCount.mockReturnValue(throwError(() => new Error('x')));
    const add = vi.spyOn(MessageService.prototype, 'add');
    const { errorsItem } = render();

    expect(errorsItem().badge).toBeUndefined();
    expect(add).not.toHaveBeenCalled();
  });

  it('התפריט מוביל לכל מסכי הניהול, והכיתוב בפריטים בלי המספר', () => {
    const { component, fixture } = render();

    expect(component['menuItems']().map((i) => i.routerLink)).toEqual([
      '/admin/teachers',
      '/admin/subjects',
      '/admin/feedback',
      '/admin/errors',
    ]);
    const labels = [...fixture.nativeElement.querySelectorAll('.p-menubar-item-label')].map(
      (l: Element) => l.textContent,
    );
    expect(labels).toContain('תקלות');
  });

  it('המייל של המנהל בתפריט המשתמש', () => {
    const { component } = render();

    expect(component['email']()).toBe('admin@example.com');
  });

  it('התנתקות — מנתקת ומעבירה למסך הכניסה', () => {
    const { component } = render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.logout();

    expect(auth.logout).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });
});
