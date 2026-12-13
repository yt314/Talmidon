import { TestBed } from '@angular/core/testing';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminSubjectSuggestion } from '../admin.models';
import { AdminService } from '../admin.service';
import { AdminSubjectsComponent } from './admin-subjects.component';

const row = (
  name: string,
  extra: Partial<AdminSubjectSuggestion> = {},
): AdminSubjectSuggestion => ({
  name,
  isHidden: false,
  isBuiltIn: false,
  isInUse: false,
  ...extra,
});

/**
 * ההצעות לתחומי לימוד. מה שמורה אחת מקלידה מוצע לכולן, ולכן שגיאת הקלדה מוסתרת כאן;
 * ההסתרה מורידה מההצעות בלבד, ולא מהפרופיל של מורה שכבר בחרה בתחום.
 */
describe('AdminSubjectsComponent', () => {
  let service: Record<
    'listSubjectSuggestions' | 'addSubjectSuggestion' | 'hideSubjectSuggestion',
    ReturnType<typeof vi.fn>
  >;
  let toast: { add: ReturnType<typeof vi.fn> };
  let confirmed: Confirmation | undefined;
  let component: AdminSubjectsComponent;

  beforeEach(() => {
    service = {
      listSubjectSuggestions: vi.fn(() =>
        of([
          row('מתמטיקה', { isBuiltIn: true, isInUse: true }),
          row('מתמטיקא', { isInUse: true }),
          row('אנגלית'),
          row('שחמט', { isHidden: true }),
        ]),
      ),
      addSubjectSuggestion: vi.fn(() => of(undefined)),
      hideSubjectSuggestion: vi.fn(() => of(undefined)),
    };
    toast = { add: vi.fn() };
    confirmed = undefined;
    TestBed.configureTestingModule({
      imports: [AdminSubjectsComponent],
      providers: [
        { provide: AdminService, useValue: service },
        { provide: MessageService, useValue: toast },
        {
          provide: ConfirmationService,
          useValue: { confirm: (c: Confirmation) => (confirmed = c) },
        },
      ],
    });
    component = TestBed.createComponent(AdminSubjectsComponent).componentInstance;
    component.ngOnInit();
  });

  const names = () => component['visible']().map((r) => r.name);

  it('נפתח על ההצעות הפעילות, עם ספירת המוסתרות', () => {
    expect(component['loading']()).toBe(false);
    expect(names()).toEqual(['מתמטיקה', 'מתמטיקא', 'אנגלית']);
    expect(component['hiddenCount']()).toBe(1);
  });

  it('המסנן מציג את המוסתרות, או את כולן', () => {
    component['filter'].set('hidden');
    expect(names()).toEqual(['שחמט']);

    component['filter'].set(null);
    expect(names()).toHaveLength(4);
  });

  it('החיפוש מסנן לפי חלק מהשם, בלי רווחים ובלי תלות באותיות גדולות', () => {
    component['search'].set('  מתמט ');
    expect(names()).toEqual(['מתמטיקה', 'מתמטיקא']);

    service.listSubjectSuggestions.mockReturnValue(of([row('English'), row('Chess')]));
    component.ngOnInit();
    component['search'].set('ENG');
    expect(names()).toEqual(['English']);
  });

  it('הוספה שולחת את השם בלי רווחים, מנקה את השדה וטוענת מחדש', () => {
    component['newName'].set('  היסטוריה ');

    component['add']();

    expect(service.addSubjectSuggestion).toHaveBeenCalledWith('היסטוריה');
    expect(component['newName']()).toBe('');
    expect(component['busy']()).toBeNull();
    expect(service.listSubjectSuggestions).toHaveBeenCalledTimes(2);
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'success', detail: expect.stringContaining('היסטוריה') }),
    );
  });

  it('שם ריק לא נשלח', () => {
    component['newName'].set('   ');
    component['add']();
    expect(service.addSubjectSuggestion).not.toHaveBeenCalled();
  });

  it('הוספה שנכשלה משאירה את השם בשדה, עם ההודעה מהשרת', () => {
    service.addSubjectSuggestion.mockReturnValue(
      throwError(() => ({ error: { message: 'השם ארוך מדי' } })),
    );
    component['newName'].set('היסטוריה');

    component['add']();

    expect(component['newName']()).toBe('היסטוריה');
    expect(component['busy']()).toBeNull();
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', detail: 'השם ארוך מדי' }),
    );
  });

  it('הסתרה רק אחרי אישור; לתחום שמורה כבר בחרה, האישור מסביר שהוא יישאר אצלה', () => {
    component['hide'](row('מתמטיקא', { isInUse: true }));
    expect(confirmed!.message).toContain('יישאר בפרופיל שלה');
    expect(service.hideSubjectSuggestion).not.toHaveBeenCalled();

    confirmed!.accept!();

    expect(service.hideSubjectSuggestion).toHaveBeenCalledWith('מתמטיקא');
    expect(component['busy']()).toBeNull();
    expect(service.listSubjectSuggestions).toHaveBeenCalledTimes(2);
  });

  it('לתחום שאיש לא בחר, האישור הוא שאלה פשוטה', () => {
    component['hide'](row('אנגלית'));
    expect(confirmed!.message).toBe('להסתיר את "אנגלית" מרשימת ההצעות?');
  });

  it('הסתרה שנכשלה משחררת את הכפתור, עם הודעה', () => {
    service.hideSubjectSuggestion.mockReturnValue(throwError(() => new Error('x')));
    component['hide'](row('אנגלית'));

    confirmed!.accept!();

    expect(component['busy']()).toBeNull();
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', detail: 'ההסתרה נכשלה.' }),
    );
  });

  it('שחזור הוא הוספה מחדש של אותו שם', () => {
    component['restore'](row('שחמט', { isHidden: true }));

    expect(service.addSubjectSuggestion).toHaveBeenCalledWith('שחמט');
    expect(component['busy']()).toBeNull();
    expect(service.listSubjectSuggestions).toHaveBeenCalledTimes(2);
  });

  it('שחזור שנכשל — הודעה', () => {
    service.addSubjectSuggestion.mockReturnValue(throwError(() => new Error('x')));
    component['restore'](row('שחמט', { isHidden: true }));
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', detail: 'השחזור נכשל.' }),
    );
  });

  it('טעינה שנכשלה לא משאירה את המסך בטעינה', () => {
    service.listSubjectSuggestions.mockReturnValue(throwError(() => new Error('x')));
    component.ngOnInit();
    expect(component['loading']()).toBe(false);
  });
});
