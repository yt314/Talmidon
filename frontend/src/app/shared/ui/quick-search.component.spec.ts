import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StudentsService } from '../../features/students/students.service';
import { QuickSearchComponent } from './quick-search.component';

/** החיפוש המהיר (Ctrl+K): תלמידות ומסכים, ניווט במקלדת, ופתיחה ב-Enter. */
describe('QuickSearchComponent', () => {
  let list: ReturnType<typeof vi.fn>;
  let navigateByUrl: ReturnType<typeof vi.fn>;
  let component: QuickSearchComponent;

  const students = [
    { id: 's1', fullName: 'נועה כהן', gradeLevel: "ה'" },
    { id: 's2', fullName: 'איתי לוי', gradeLevel: null },
  ];

  beforeEach(() => {
    vi.useFakeTimers();
    list = vi.fn(() => of(students));
    TestBed.configureTestingModule({
      imports: [QuickSearchComponent],
      providers: [provideRouter([]), { provide: StudentsService, useValue: { list } }],
    });
    navigateByUrl = vi
      .spyOn(TestBed.inject(Router), 'navigateByUrl')
      .mockResolvedValue(true) as unknown as ReturnType<typeof vi.fn>;
    component = TestBed.createComponent(QuickSearchComponent).componentInstance;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.querySelectorAll('.p-dialog-mask').forEach((e) => e.remove());
  });

  const key = (k: string) => {
    const event = new KeyboardEvent('keydown', { key: k, cancelable: true });
    component['onKey'](event);
    return event;
  };

  const search = (term: string) => {
    component['term'].set(term);
    TestBed.tick();
  };

  it('Ctrl+K פותח את החלון מכל מסך, וגם Cmd+K במק', () => {
    const ctrl = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true });
    document.dispatchEvent(ctrl);
    expect(component['visible']()).toBe(true);
    expect(ctrl.defaultPrevented).toBe(true);

    component['visible'].set(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'K', metaKey: true }));
    expect(component['visible']()).toBe(true);
  });

  it('מקש K לבד אינו פותח', () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k' }));
    expect(component['visible']()).toBe(false);
  });

  it('התלמידות נטענות רק בפתיחה הראשונה, ולא בכל פתיחה', () => {
    expect(list).not.toHaveBeenCalled();

    component['open']();
    component['open']();

    expect(list).toHaveBeenCalledTimes(1);
  });

  it('טעינה שנכשלה תנוסה שוב בפתיחה הבאה, והמסכים זמינים בינתיים', () => {
    list.mockReturnValueOnce(throwError(() => new Error('x')));
    component['open']();
    expect(component['results']().length).toBeGreaterThan(0);

    component['open']();

    expect(list).toHaveBeenCalledTimes(2);
  });

  it('בלי חיפוש: קודם המסכים, ועד שמונה תוצאות', () => {
    component['open']();

    const results = component['results']();
    expect(results[0].path).toBe('/app/dashboard');
    expect(results).toHaveLength(8);
  });

  it('חיפוש מוצא תלמידה, ומציג אותה לפני מסכים', () => {
    component['open']();
    search('נועה');

    expect(component['results']()).toEqual([
      expect.objectContaining({
        label: 'נועה כהן',
        hint: "ה'",
        path: '/app/students/s1',
        initials: expect.any(String),
      }),
    ]);
  });

  it('כשגם תלמידה וגם מסכים מתאימים, התלמידה ראשונה', () => {
    component['open']();
    search('ת');

    const labels = component['results']().map((r) => r.label);
    expect(labels[0]).toBe('איתי לוי');
    expect(labels).toContain('תשלומים');
  });

  it('חיפוש מוצא מסך גם לפי מילה נרדפת', () => {
    component['open']();
    search('גבייה');

    expect(component['results']().map((r) => r.path)).toEqual(['/app/payments']);
  });

  it('חיצים זזים בין התוצאות ומסתובבים בקצוות', () => {
    component['open']();
    const count = component['results']().length;

    const down = key('ArrowDown');
    expect(component['active']()).toBe(1);
    expect(down.defaultPrevented).toBe(true);

    key('ArrowUp');
    key('ArrowUp');
    expect(component['active']()).toBe(count - 1);
  });

  it('הקלדה מחזירה את הסימון לתוצאה הראשונה', () => {
    component['open']();
    key('ArrowDown');
    key('ArrowDown');

    search('ת');

    expect(component['active']()).toBe(0);
  });

  it('Enter פותח את התוצאה המסומנת וסוגר את החלון', () => {
    component['open']();
    search('איתי');

    key('Enter');

    expect(navigateByUrl).toHaveBeenCalledWith('/app/students/s2');
    expect(component['visible']()).toBe(false);
  });

  it('Enter בלי תוצאות לא עושה דבר', () => {
    component['open']();
    search('אין-כזה');

    key('Enter');

    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(component['visible']()).toBe(true);
  });

  it('Esc סוגר', () => {
    component['open']();
    key('Escape');
    expect(component['visible']()).toBe(false);
  });

  it('פתיחה מחדש מתחילה מחיפוש ריק', () => {
    component['open']();
    search('נועה');
    component['visible'].set(false);

    component['open']();

    expect(component['term']()).toBe('');
  });
});
