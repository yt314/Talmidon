import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StudentNote } from '../student-portal.models';
import { StudentPortalService } from '../student-portal.service';
import { StudentNotesComponent } from './student-notes.component';

const note = (id: string): StudentNote => ({
  id,
  content: `הערה ${id}`,
  createdAt: '2026-03-10T10:00:00Z',
});

/** ההערות שהמורה סימנה כגלויות לתלמיד/ה, ומעבר לתגובה במסך ההודעות. */
describe('StudentNotesComponent', () => {
  let portal: { myNotes: ReturnType<typeof vi.fn> };

  function render() {
    TestBed.configureTestingModule({
      imports: [StudentNotesComponent],
      providers: [provideRouter([]), { provide: StudentPortalService, useValue: portal }],
    });
    const fixture = TestBed.createComponent(StudentNotesComponent);
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance,
      text: () => fixture.nativeElement.textContent as string,
    };
  }

  beforeEach(() => {
    portal = { myNotes: vi.fn(() => of([note('n1'), note('n2')])) };
  });

  it('טוענת את ההערות ומציגה כל אחת עם התאריך שלה', () => {
    const { fixture, text } = render();

    expect(portal.myNotes).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelectorAll('li.note-item').length).toBe(2);
    expect(text()).toContain('הערה n1');
    expect(text()).toContain('הערה n2');
    // התאריך מוצג בשעון ישראל, אז הבדיקה היא על היום בלבד
    expect(text()).toContain('10/03/2026');
  });

  it('בזמן הטעינה — שלד, לא "אין הערות"', () => {
    portal.myNotes.mockReturnValue(of());
    const { component, fixture, text } = render();

    expect(component['loading']()).toBe(true);
    expect(fixture.nativeElement.querySelector('p-skeleton')).not.toBeNull();
    expect(text()).not.toContain('אין הערות עדיין');
  });

  it('בלי הערות — מצב ריק עם הסבר', () => {
    portal.myNotes.mockReturnValue(of([]));
    const { fixture, text } = render();

    expect(text()).toContain('אין הערות עדיין');
    expect(fixture.nativeElement.querySelector('li.note-item')).toBeNull();
  });

  it('שגיאה בטעינה — הטעינה נעצרת, ומוצג המצב הריק', () => {
    portal.myNotes.mockReturnValue(throwError(() => new Error('x')));
    const { component, fixture, text } = render();
    fixture.detectChanges();

    expect(component['loading']()).toBe(false);
    expect(text()).toContain('אין הערות עדיין');
  });

  it('"השב" פותח שיחה במסך ההודעות, עם ההערה שעליה מגיבים', () => {
    const { fixture } = render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    const buttons = fixture.nativeElement.querySelectorAll('li.note-item button');
    (buttons[1] as HTMLButtonElement).click();

    expect(navigate).toHaveBeenCalledWith(['/student/messages'], {
      queryParams: { noteId: 'n2', subject: 'תגובה להערה' },
    });
  });
});
