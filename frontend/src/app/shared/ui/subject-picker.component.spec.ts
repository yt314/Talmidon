import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SubjectPickerComponent } from './subject-picker.component';

/**
 * בורר תחומי הלימוד בפרופיל המורה: הצעות לחיצות, השלמה אוטומטית, ותחום חופשי ב-Enter.
 * המטרה היא עקביות בין מורות בלי רשימה סגורה, ובלי כפילויות שנבדלות רק באותיות.
 */
describe('SubjectPickerComponent', () => {
  let fixture: ComponentFixture<SubjectPickerComponent>;
  let component: SubjectPickerComponent;

  const suggestions = ['מתמטיקה', 'אנגלית', 'English', 'פיזיקה', 'כימיה', 'היסטוריה'];

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SubjectPickerComponent] });
    fixture = TestBed.createComponent(SubjectPickerComponent);
    fixture.componentRef.setInput('selected', ['אנגלית']);
    fixture.componentRef.setInput('suggestions', suggestions);
    component = fixture.componentInstance;
  });

  const selected = () => component.selected();
  const search = (query: string) => {
    component['filter']({ query });
    return component['filtered']();
  };

  it('ההצעות הלחיצות הן מה שעוד לא נבחר, עד המספר שנקבע', () => {
    expect(component['quickPicks']()).toEqual([
      'מתמטיקה',
      'English',
      'פיזיקה',
      'כימיה',
      'היסטוריה',
    ]);

    fixture.componentRef.setInput('quickPickCount', 2);
    expect(component['quickPicks']()).toEqual(['מתמטיקה', 'English']);
  });

  it('לחיצה על הצעה מוסיפה אותה, והיא יוצאת מההצעות', () => {
    component['add']('פיזיקה');

    expect(selected()).toEqual(['אנגלית', 'פיזיקה']);
    expect(component['quickPicks']()).not.toContain('פיזיקה');
  });

  it('ההשלמה מחפשת חלק מהשם, בלי תלות באותיות גדולות, ובלי מה שכבר נבחר', () => {
    expect(search('  eng ')).toEqual(['English']);
    expect(search('יה')).toEqual(['כימיה', 'היסטוריה']);
    expect(search('אנגל')).toEqual([]);
  });

  it('חיפוש ריק מציג את כל מה שזמין, עד עשרים', () => {
    fixture.componentRef.setInput(
      'suggestions',
      Array.from({ length: 30 }, (_, i) => `תחום ${i}`),
    );
    expect(search('')).toHaveLength(20);
  });

  it('Enter מוסיף גם תחום שאינו ברשימה, בלי לשלוח את הטופס שמסביב', () => {
    component['query'] = '  שחמט  ';
    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });

    component['addTyped'](enter);

    expect(enter.defaultPrevented).toBe(true);
    expect(selected()).toEqual(['אנגלית', 'שחמט']);
    expect(component['query']).toBe('');
  });

  it('תחום שכבר נבחר אינו נוסף שוב, גם באותיות אחרות — אבל השדה מתנקה', () => {
    fixture.componentRef.setInput('selected', ['English']);
    component['query'] = 'english';

    component['addTyped'](new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(selected()).toEqual(['English']);
    expect(component['query']).toBe('');
  });

  it('Enter על שדה ריק אינו מוסיף תגית ריקה', () => {
    component['query'] = '   ';
    component['addTyped'](new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(selected()).toEqual(['אנגלית']);
  });

  it('בחירה מהרשימה הנפתחת מוסיפה את התחום', () => {
    component['pick']({ value: 'כימיה', originalEvent: new Event('click') });
    expect(selected()).toEqual(['אנגלית', 'כימיה']);
  });

  it('לחיצה על תגית מסירה אותה, והיא חוזרת להצעות', () => {
    component['remove']('אנגלית');

    expect(selected()).toEqual([]);
    expect(component['quickPicks']()).toContain('אנגלית');
  });

  it('כל שינוי עובר להורה דרך ה-model', () => {
    const changes = vi.fn();
    fixture.componentInstance.selected.subscribe(changes);

    component['add']('פיזיקה');

    expect(changes).toHaveBeenCalledWith(['אנגלית', 'פיזיקה']);
  });

  it('בתצוגה: התגיות שנבחרו ניתנות להסרה בשם, וההצעות עם הכותרת', () => {
    fixture.componentRef.setInput('suggestLabel', 'נפוצים:');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('[aria-label="הסרת אנגלית"]')).not.toBeNull();
    expect(el.querySelector('.subject-suggest-label')!.textContent).toBe('נפוצים:');

    (el.querySelector('.subject-chip-add') as HTMLButtonElement).click();
    expect(selected()).toEqual(['אנגלית', 'מתמטיקה']);
  });
});
