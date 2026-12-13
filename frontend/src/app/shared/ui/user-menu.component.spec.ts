import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MenuItem } from 'primeng/api';
import { vi } from 'vitest';
import { UserMenuComponent } from './user-menu.component';

/** תפריט המשתמש: ראשי התיבות על הכפתור, שמו הנגיש, והפריטים שבתפריט. */
describe('UserMenuComponent', () => {
  let fixture: ComponentFixture<UserMenuComponent>;
  let component: UserMenuComponent;

  beforeEach(() => {
    fixture = TestBed.createComponent(UserMenuComponent);
    component = fixture.componentInstance;
  });

  const trigger = () =>
    fixture.nativeElement.querySelector('.user-menu-trigger') as HTMLButtonElement;
  const items = (): MenuItem[] => component['items']();

  it('ראשי התיבות של השם על הכפתור, והם גם תחילת שמו הנגיש', () => {
    fixture.componentRef.setInput('name', 'דנה כהן');
    fixture.detectChanges();

    expect(trigger().querySelector('.avatar-circle')!.textContent).toBe('דכ');
    expect(trigger().getAttribute('aria-label')).toBe('דכ · דנה כהן — תפריט משתמש');
    expect(trigger().title).toBe('דנה כהן — תפריט משתמש');
  });

  it('בלי שם: סימן שאלה, ושם כללי', () => {
    fixture.detectChanges();

    expect(trigger().querySelector('.avatar-circle')!.textContent).toBe('?');
    expect(trigger().getAttribute('aria-label')).toBe('? · תפריט משתמש');
  });

  it('בלי קישורים: רק ההתנתקות', () => {
    expect(items().map((i) => i.label ?? '—')).toEqual(['—', 'התנתקות']);
  });

  it('קישורים נוספים מעל ההתנתקות, מופרדים ממנה בקו', () => {
    fixture.componentRef.setInput('links', [
      { label: 'הגדרות חשבון', routerLink: '/teacher/account' },
    ]);

    expect(items().map((i) => (i.separator ? '—' : i.label))).toEqual([
      '—',
      'הגדרות חשבון',
      '—',
      'התנתקות',
    ]);
  });

  it('בחירת ההתנתקות מודיעה למסך', () => {
    const logout = vi.fn();
    component.logout.subscribe(logout);

    items().at(-1)!.command!({});

    expect(logout).toHaveBeenCalled();
  });
});
