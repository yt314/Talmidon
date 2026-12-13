import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiService } from './ai.service';
import { LessonPlanComponent } from './lesson-plan.component';

/**
 * בניית מערך שיעור: טופס קצר, המתנה עם מונה שניות, ומערך לעריכה, להעתקה ולהורדה. כשהספק
 * נכשל, השגיאה נשארת על המסך — כולל מה שהספק עצמו אמר, מאחורי "פרטים".
 */
describe('LessonPlanComponent', () => {
  let ai: {
    lessonPlannerAvailable: ReturnType<typeof signal<boolean>>;
    provider: ReturnType<typeof signal<string>>;
    loadAvailability: ReturnType<typeof vi.fn>;
    buildLessonPlan: ReturnType<typeof vi.fn>;
  };
  let toast: { add: ReturnType<typeof vi.fn> };
  let component: LessonPlanComponent;

  beforeEach(() => {
    vi.useFakeTimers();
    toast = { add: vi.fn() };
    ai = {
      lessonPlannerAvailable: signal(true),
      provider: signal('Gemini'),
      loadAvailability: vi.fn(),
      buildLessonPlan: vi.fn(() => of({ plan: 'פתיחה, הקניה, תרגול' })),
    };
    TestBed.configureTestingModule({
      imports: [LessonPlanComponent],
      providers: [
        { provide: AiService, useValue: ai },
        { provide: MessageService, useValue: toast },
      ],
    });
    component = TestBed.createComponent(LessonPlanComponent).componentInstance;
    component.ngOnInit();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const fill = () =>
    component['form'].setValue({
      subject: ' מתמטיקה ',
      topic: ' שברים ',
      durationMinutes: 45,
      gradeLevel: '  ',
      notes: '',
    });

  it('בודק בטעינה אם התכונה זמינה', () => {
    expect(ai.loadAvailability).toHaveBeenCalled();
    expect(component['available']()).toBe(true);
  });

  it('שולח את הטופס מנוקה מרווחים, ושדות ריקים כ-null', () => {
    fill();

    component['build']();

    expect(ai.buildLessonPlan).toHaveBeenCalledWith({
      subject: 'מתמטיקה',
      topic: 'שברים',
      durationMinutes: 45,
      gradeLevel: null,
      notes: null,
    });
    expect(component['plan']()).toBe('פתיחה, הקניה, תרגול');
    expect(component['building']()).toBe(false);
  });

  it('טופס חסר לא נשלח, והשגיאות מוצגות', () => {
    component['build']();

    expect(ai.buildLessonPlan).not.toHaveBeenCalled();
    expect(component['form'].controls.topic.touched).toBe(true);
  });

  it('אורך שיעור מחוץ לטווח אינו נשלח', () => {
    fill();
    component['form'].controls.durationMinutes.setValue(5);

    component['build']();

    expect(ai.buildLessonPlan).not.toHaveBeenCalled();
  });

  it('בזמן ההמתנה המונה סופר שניות, ונעצר כשהמערך מגיע', () => {
    const response = new Subject<{ plan: string }>();
    ai.buildLessonPlan.mockReturnValue(response);
    fill();

    component['build']();
    vi.advanceTimersByTime(3_000);
    expect(component['building']()).toBe(true);
    expect(component['elapsed']()).toBe(3);

    response.next({ plan: 'מערך' });
    vi.advanceTimersByTime(5_000);
    expect(component['elapsed']()).toBe(3);
    expect(component['building']()).toBe(false);
  });

  it('כישלון נשאר על המסך, עם מה שהספק אמר', () => {
    ai.buildLessonPlan.mockReturnValue(
      throwError(() => ({
        error: {
          message: 'השירות של Gemini עמוס כרגע.',
          detail: 'gemini-2.5-flash: HTTP 503 overloaded',
        },
      })),
    );
    fill();

    component['build']();

    expect(component['error']()).toBe('השירות של Gemini עמוס כרגע.');
    expect(component['errorDetail']()).toBe('gemini-2.5-flash: HTTP 503 overloaded');
    expect(component['building']()).toBe(false);
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });

  it('ניסיון חדש מנקה את השגיאה הקודמת', () => {
    ai.buildLessonPlan.mockReturnValueOnce(throwError(() => ({ error: { message: 'נכשל' } })));
    fill();
    component['build']();

    component['build']();

    expect(component['error']()).toBeNull();
    expect(component['plan']()).toBe('פתיחה, הקניה, תרגול');
  });

  it('"התחלה מחדש" מנקה את המערך ואת השגיאה', () => {
    fill();
    component['build']();

    component['reset']();

    expect(component['plan']()).toBe('');
    expect(component['error']()).toBeNull();
  });

  it('העתקה ללוח, ואם נחסמה — הסבר איך להעתיק ידנית', async () => {
    const writeText = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    fill();
    component['build']();

    component['copy']();
    await vi.runAllTimersAsync();
    expect(writeText).toHaveBeenCalledWith('פתיחה, הקניה, תרגול');
    expect(toast.add).toHaveBeenLastCalledWith(expect.objectContaining({ severity: 'success' }));

    component['copy']();
    await vi.runAllTimersAsync();
    expect(toast.add).toHaveBeenLastCalledWith(expect.objectContaining({ severity: 'warn' }));
  });

  it('הורדה כקובץ טקסט בשם הנושא', () => {
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const created = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:plan');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    fill();
    component['build']();

    component['download']();

    expect(created).toHaveBeenCalled();
    const link = click.mock.instances[0] as unknown as HTMLAnchorElement;
    expect(link.download).toBe('מערך-שיעור-שברים.txt');
  });

  it('בלי מערך אין מה להעתיק או להוריד', () => {
    const created = vi.spyOn(URL, 'createObjectURL');

    component['copy']();
    component['download']();

    expect(created).not.toHaveBeenCalled();
    expect(toast.add).not.toHaveBeenCalled();
  });
});
