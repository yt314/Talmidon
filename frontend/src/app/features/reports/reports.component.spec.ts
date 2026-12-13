import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AttendanceReport, IncomeReport } from './reports.models';
import { ReportsComponent } from './reports.component';
import { ReportsService } from './reports.service';

const income: IncomeReport = {
  year: 2026,
  month: 3,
  completedLessons: 6,
  totalCharged: 900,
  totalPaid: 600,
  totalOutstanding: 300,
  byStudent: [
    { studentId: 's1', studentName: 'נועה כהן', lessons: 4, charged: 600, paid: 600 },
    { studentId: 's2', studentName: 'איתי, "הקטן"', lessons: 2, charged: 300, paid: 0 },
  ],
};

const attendance: AttendanceReport = {
  year: 2026,
  month: 3,
  completed: 6,
  cancelled: 1,
  noShow: 1,
  hours: 4.5,
  byStudent: [
    {
      studentId: 's1',
      studentName: 'נועה כהן',
      completed: 4,
      cancelled: 1,
      noShow: 0,
      hours: 3,
      missedPercent: 20,
    },
  ],
};

/** דוחות חודשיים: הכנסות ונוכחות, וייצוא שלהם ל-CSV שנפתח נכון ב-Excel. */
describe('ReportsComponent', () => {
  let service: Record<'incomeReport' | 'attendanceReport', ReturnType<typeof vi.fn>>;
  let toast: { add: ReturnType<typeof vi.fn> };
  let component: ReportsComponent;
  let downloads: { name: string; text: Promise<string>; bytes: Promise<ArrayBuffer> }[];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 15));
    service = {
      incomeReport: vi.fn(() => of(income)),
      attendanceReport: vi.fn(() => of(attendance)),
    };
    toast = { add: vi.fn() };

    downloads = [];
    let lastBlob: Blob | undefined;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      lastBlob = blob as Blob;
      return 'blob:report';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push({
        name: this.download,
        text: lastBlob!.text(),
        bytes: lastBlob!.arrayBuffer(),
      });
    });

    TestBed.configureTestingModule({
      imports: [ReportsComponent],
      providers: [
        { provide: ReportsService, useValue: service },
        { provide: MessageService, useValue: toast },
      ],
    });
    component = TestBed.createComponent(ReportsComponent).componentInstance;
    component.ngOnInit();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** השורות של קובץ ה-CSV (פענוח UTF-8 מסיר את ה-BOM שבתחילתו). */
  const csvLines = async (index = 0) => (await downloads[index].text).split('\r\n');

  it('נפתח על החודש הנוכחי, ומבקש את שני הדוחות לחודש שלו (ינואר = 1)', () => {
    expect(service.incomeReport).toHaveBeenCalledWith(2026, 3);
    expect(service.attendanceReport).toHaveBeenCalledWith(2026, 3);
    expect(component['report']()).toEqual(income);
    expect(component['attendance']()).toEqual(attendance);
    expect(component['loading']()).toBe(false);
  });

  it('בחירת חודש אחר טוענת אותו; ניקוי הבחירה לא עושה דבר', () => {
    component.onMonthChange(new Date(2025, 11, 1));
    expect(service.incomeReport).toHaveBeenLastCalledWith(2025, 12);

    component.onMonthChange(null);
    expect(service.incomeReport).toHaveBeenCalledTimes(2);
    expect(component['month']().getMonth()).toBe(11);
  });

  it('דוח שלא נטען מתרוקן, במקום להשאיר את החודש הקודם על המסך', () => {
    service.incomeReport.mockReturnValue(throwError(() => new Error('x')));
    service.attendanceReport.mockReturnValue(throwError(() => new Error('x')));

    component.onMonthChange(new Date(2026, 1, 1));

    expect(component['report']()).toBeNull();
    expect(component['attendance']()).toBeNull();
    expect(component['loading']()).toBe(false);
  });

  it('ייצוא הכנסות: שורה לכל תלמיד עם היתרה, שורת סיכום, ושם קובץ לפי החודש', async () => {
    component.exportCsv();

    expect(downloads[0].name).toBe('דוח-הכנסות-2026-03.csv');
    expect(await csvLines()).toEqual([
      'תלמיד,שיעורים,חויב (₪),שולם (₪),נותר (₪)',
      'נועה כהן,4,600,600,0',
      '"איתי, ""הקטן""",2,300,0,300',
      'סה״כ,6,900,600,300',
    ]);
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
  });

  it('הקובץ מתחיל ב-BOM, כדי ש-Excel יציג עברית ולא ג׳יבריש', async () => {
    component.exportCsv();
    const bytes = new Uint8Array(await downloads[0].bytes);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('ייצוא נוכחות: אחוז החמצה לכל תלמיד ושורת סיכום', async () => {
    component.exportAttendanceCsv();

    expect(downloads[0].name).toBe('נוכחות-2026-03.csv');
    expect(await csvLines()).toEqual([
      'תלמיד,התקיימו,בוטלו,לא הגיע,שעות,אחוז החמצה',
      'נועה כהן,4,1,0,3,20%',
      'סה״כ,6,1,1,4.5,',
    ]);
  });

  it('בלי דוח אין מה לייצא', () => {
    component['report'].set(null);
    component['attendance'].set(null);

    component.exportCsv();
    component.exportAttendanceCsv();

    expect(downloads).toEqual([]);
    expect(toast.add).not.toHaveBeenCalled();
  });
});
