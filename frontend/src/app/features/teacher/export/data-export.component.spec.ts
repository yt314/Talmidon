import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { vi } from 'vitest';
import { DataExportComponent } from './data-export.component';
import { DataExportService } from './export.service';

/** הורדת הנתונים: כפתור לכל סוג, טווח תאריכים לשיעורים ולתשלומים, מצב טעינה, והודעה כשההורדה נכשלת. */
describe('DataExportComponent', () => {
  let download: ReturnType<typeof vi.fn>;
  let toast: { add: ReturnType<typeof vi.fn> };
  let component: DataExportComponent;

  beforeEach(() => {
    download = vi.fn(() => Promise.resolve());
    toast = { add: vi.fn() };
    TestBed.configureTestingModule({
      imports: [DataExportComponent],
      providers: [
        { provide: DataExportService, useValue: { download } },
        { provide: MessageService, useValue: toast },
      ],
    });
    const fixture = TestBed.createComponent(DataExportComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('כפתור לכל אחד משלושת הקבצים', () => {
    expect(component['items'].map((i) => i.kind)).toEqual(['students', 'lessons', 'payments']);
  });

  it('הכפתור שנלחץ טוען עד שההורדה מסתיימת', async () => {
    let finish!: () => void;
    download.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));

    component['download']('lessons');
    expect(download).toHaveBeenCalledWith('lessons', {});
    expect(component['busy']()).toBe('lessons');

    finish();
    await vi.waitFor(() => expect(component['busy']()).toBeNull());
    expect(toast.add).not.toHaveBeenCalled();
  });

  it('כשההורדה נכשלת: מודיע, ומפסיק לטעון', async () => {
    download.mockReturnValue(Promise.reject(new Error('down')));

    component['download']('payments');

    await vi.waitFor(() => expect(component['busy']()).toBeNull());
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', detail: 'ההורדה נכשלה. נסי שוב.' }),
    );
  });

  it('טווח שנבחר נשלח עם השיעורים ועם התשלומים, אבל לא עם התלמידות', () => {
    component['from'].set(new Date(2025, 0, 1));
    component['to'].set(new Date(2025, 11, 31));

    component['download']('lessons');
    component['download']('payments');
    component['download']('students');

    expect(download).toHaveBeenNthCalledWith(1, 'lessons', {
      from: '2025-01-01',
      to: '2025-12-31',
    });
    expect(download).toHaveBeenNthCalledWith(2, 'payments', {
      from: '2025-01-01',
      to: '2025-12-31',
    });
    expect(download).toHaveBeenNthCalledWith(3, 'students', {});
    expect(component['rangeSummary']()).toBe(
      'שיעורים ותשלומים מ-01/01/2025 עד 31/12/2025, כולל שני הימים.',
    );
  });

  it('קצה אחד בלבד נשלח לבד', () => {
    component['to'].set(new Date(2025, 5, 30));

    component['download']('payments');

    expect(download).toHaveBeenCalledWith('payments', { to: '2025-06-30' });
    expect(component['rangeSummary']()).toBe('שיעורים ותשלומים עד 30/06/2025, כולל.');
  });

  it('"השנה" ו"השנה שעברה" בוחרים שנה קלנדרית שלמה, ו"הכול" מנקה', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 11));
    try {
      component['setYear'](-1);
      expect([component['from'](), component['to']()]).toEqual([
        new Date(2025, 0, 1),
        new Date(2025, 11, 31),
      ]);

      component['setYear'](0);
      expect(component['from']()).toEqual(new Date(2026, 0, 1));

      component['clearRange']();
      expect([component['from'](), component['to']()]).toEqual([null, null]);
      expect(component['rangeSummary']()).toContain('כל השיעורים');
    } finally {
      vi.useRealTimers();
    }
  });

  it('טווח הפוך מסומן כשגיאה, ושיעורים ותשלומים אינם יורדים עד שיתוקן', () => {
    component['from'].set(new Date(2025, 11, 31));
    component['to'].set(new Date(2025, 0, 1));

    component['download']('lessons');
    component['download']('students');

    expect(component['rangeError']()).toBe('תאריך ההתחלה מאוחר מתאריך הסיום.');
    expect(download).toHaveBeenCalledTimes(1);
    expect(download).toHaveBeenCalledWith('students', {});
  });

  it('יום אחד — אותו תאריך בשני הקצוות — הוא טווח תקין', () => {
    component['from'].set(new Date(2025, 2, 5, 0, 0));
    component['to'].set(new Date(2025, 2, 5, 0, 0));

    expect(component['rangeError']()).toBeNull();
  });
});
