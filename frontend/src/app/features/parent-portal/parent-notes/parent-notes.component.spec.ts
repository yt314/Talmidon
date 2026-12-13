import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ParentNote } from '../parent-portal.models';
import { ParentPortalService } from '../parent-portal.service';
import { ParentNotesComponent } from './parent-notes.component';

const note = (id: string, studentId: string, studentName: string): ParentNote => ({
  id,
  studentId,
  studentName,
  content: `הערה ${id}`,
  createdAt: '2026-03-10T14:00:00Z',
});

/** ההערות שהמורה סימנה כגלויות להורים: סינון לפי ילד, ומעבר לתגובה במסך ההודעות. */
describe('ParentNotesComponent', () => {
  let portal: Record<'myChildren' | 'myNotes', ReturnType<typeof vi.fn>>;

  function render() {
    TestBed.configureTestingModule({
      imports: [ParentNotesComponent],
      providers: [provideRouter([]), { provide: ParentPortalService, useValue: portal }],
    });
    const fixture = TestBed.createComponent(ParentNotesComponent);
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance,
      text: () => fixture.nativeElement.textContent as string,
    };
  }

  beforeEach(() => {
    portal = {
      myChildren: vi.fn(() => of([{ id: 's1', fullName: 'נועה' }])),
      myNotes: vi.fn(() => of([note('n1', 's1', 'נועה')])),
    };
  });

  it('טוענת את ההערות של כל הילדים ומציגה אותן', () => {
    const { text } = render();

    expect(portal.myNotes).toHaveBeenCalledWith(null);
    expect(text()).toContain('הערה n1');
    expect(text()).toContain('נועה');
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
    const { text } = render();

    expect(text()).toContain('אין הערות עדיין');
  });

  it('שגיאה בטעינה — הטעינה נעצרת', () => {
    portal.myNotes.mockReturnValue(throwError(() => new Error('x')));
    const { component } = render();

    expect(component['loading']()).toBe(false);
  });

  it('בחירת ילד/ה אינה מוצגת כשיש ילד/ה אחד/ת בלבד', () => {
    const { fixture } = render();

    expect(fixture.nativeElement.querySelector('#child-filter')).toBeNull();
  });

  it('עם כמה ילדים — אפשר לסנן, וההערות נטענות מחדש לילד/ה שנבחר/ה', () => {
    portal.myChildren.mockReturnValue(
      of([
        { id: 's1', fullName: 'נועה' },
        { id: 's2', fullName: 'איתי' },
      ]),
    );
    const { component, fixture } = render();
    expect(fixture.nativeElement.querySelector('p-select')).not.toBeNull();

    component['selectedChildId'].set('s2');
    component.onChildChange();

    expect(portal.myNotes).toHaveBeenLastCalledWith('s2');
  });

  it('רשימת הילדים לא נטענה — ההערות עדיין מוצגות', () => {
    portal.myChildren.mockReturnValue(throwError(() => new Error('x')));
    const { component, text } = render();

    expect(component['children']()).toEqual([]);
    expect(text()).toContain('הערה n1');
  });

  it('"השב" פותח שיחה במסך ההודעות, עם ההערה והילד/ה שאליו/ה היא שייכת', () => {
    const { component } = render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component['reply'](note('n1', 's1', 'נועה'));

    expect(navigate).toHaveBeenCalledWith(['/parent/messages'], {
      queryParams: { noteId: 'n1', studentId: 's1', subject: 'תגובה להערה' },
    });
  });
});
