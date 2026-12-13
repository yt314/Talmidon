import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StudentGamesComponent } from './games.component';

/**
 * מסך המשחקים של התלמידה: סבב של דקה, נקודות עם בונוס על רצף, ושיא אישי שנשמר
 * בדפדפן לכל משחק ולכל רמה. השעון מזויף, כך שדקה עוברת ברגע.
 */
describe('StudentGamesComponent', () => {
  let component: StudentGamesComponent;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [StudentGamesComponent] });
    const fixture = TestBed.createComponent(StudentGamesComponent);
    fixture.detectChanges();
    component = fixture.componentInstance;
  });

  afterEach(() => {
    component.ngOnDestroy();
    vi.useRealTimers();
    localStorage.clear();
  });

  const answerMath = (correct: boolean) => {
    const q = component['mathQuestion']()!;
    const right = q.options.indexOf(q.answer);
    component['answerMath'](correct ? right : (right + 1) % q.options.length);
    vi.advanceTimersByTime(650);
  };

  const answerEnglish = (correct: boolean) => {
    const q = component['englishQuestion']()!;
    component['answerEnglish'](correct ? q.correctIndex : (q.correctIndex + 1) % q.options.length);
    vi.advanceTimersByTime(650);
  };

  it('נפתח על רשימת המשחקים', () => {
    expect(component['activeGame']()).toBeNull();
    expect(component['games'].map((g) => g.id)).toEqual(['math', 'english', 'reading']);
  });

  it('סבב חשבון: תשובה נכונה מזכה ב-10 נקודות ומעבירה לשאלה הבאה', () => {
    component['open']('math');
    component['start']();
    const first = component['mathQuestion']();

    answerMath(true);

    expect(component['score']()).toBe(10);
    expect(component['streak']()).toBe(1);
    expect(component['mathQuestion']()).not.toBe(first);
    expect(component['picked']()).toBeNull();
  });

  it('רצף מזכה בבונוס עולה, עד תקרה; טעות מאפסת את הרצף', () => {
    component['open']('math');
    component['start']();

    // 10, 12, 14, 16, 18, 20, 20 — הבונוס נעצר אחרי חמש
    for (let i = 0; i < 7; i++) answerMath(true);
    expect(component['score']()).toBe(110);

    answerMath(false);
    expect(component['streak']()).toBe(0);
    expect(component['score']()).toBe(110);

    answerMath(true);
    expect(component['score']()).toBe(120);
  });

  it('לחיצה שנייה על אותה שאלה לא נספרת', () => {
    component['open']('math');
    component['start']();
    const q = component['mathQuestion']()!;
    const right = q.options.indexOf(q.answer);

    component['answerMath'](right);
    component['answerMath'](right);

    expect(component['score']()).toBe(10);
  });

  it('התשובה שנבחרה מסומנת כנכונה או כשגויה, והשאר לא', () => {
    component['open']('math');
    component['start']();
    const q = component['mathQuestion']()!;
    const wrong = (q.options.indexOf(q.answer) + 1) % 4;

    component['answerMath'](wrong);

    expect(component['optionClass'](wrong)).toBe('game-option-wrong');
    expect(component['optionClass'](q.options.indexOf(q.answer))).toBe('');
  });

  it('אחרי דקה הסבב נגמר, והשיא נשמר לפי משחק ורמה', () => {
    component['open']('math');
    component['start']();
    answerMath(true);
    answerMath(true);

    vi.advanceTimersByTime(60_000);

    expect(component['running']()).toBe(false);
    expect(component['finished']()).toBe(true);
    expect(component['best']()).toBe(22);
    expect(localStorage.getItem('talmidon_game_best_math_easy')).toBe('22');
  });

  it('סבב חלש יותר לא מוחק את השיא', () => {
    localStorage.setItem('talmidon_game_best_math_easy', '50');
    component['open']('math');
    expect(component['best']()).toBe(50);

    component['start']();
    answerMath(true);
    vi.advanceTimersByTime(60_000);

    expect(component['best']()).toBe(50);
    expect(localStorage.getItem('talmidon_game_best_math_easy')).toBe('50');
  });

  it('לכל רמה שיא משלה', () => {
    localStorage.setItem('talmidon_game_best_english_hard', '80');
    component['open']('english');
    expect(component['best']()).toBe(0);

    component['difficulty'] = 'hard';
    component['onDifficultyChange']();

    expect(component['best']()).toBe(80);
  });

  it('אנגלית: תשובה נכונה ושגויה נספרות כמו בחשבון', () => {
    component['open']('english');
    component['start']();

    answerEnglish(true);
    answerEnglish(false);

    expect(component['score']()).toBe(10);
    expect(component['streak']()).toBe(0);
  });

  it('מציג כמה מילים או קטעים יש ברמה שנבחרה', () => {
    component['open']('english');
    expect(component['poolSize']()).toBeGreaterThanOrEqual(4);

    component['open']('reading');
    expect(component['poolSize']()).toBeGreaterThanOrEqual(1);

    component['open']('math');
    expect(component['poolSize']()).toBe(0);
  });

  it('הבנת הנקרא: בלי שעון, 20 נקודות לתשובה נכונה, והסבב נגמר אחרי השאלה האחרונה', () => {
    component['open']('reading');
    component['start']();
    const passage = component['passage']()!;

    for (const [i, q] of passage.questions.entries()) {
      expect(component['questionIndex']()).toBe(i);
      component['answerReading'](
        i === 0 ? (q.correctIndex + 1) % q.options.length : q.correctIndex,
      );
      vi.advanceTimersByTime(900);
    }

    expect(component['finished']()).toBe(true);
    expect(component['score']()).toBe(20 * (passage.questions.length - 1));
    expect(component['readingAnswers']()).toHaveLength(passage.questions.length);
    expect(component['secondsLeft']()).toBe(60);
  });

  it('חזרה לרשימה עוצרת את השעון', () => {
    component['open']('math');
    component['start']();

    component['back']();
    vi.advanceTimersByTime(120_000);

    expect(component['activeGame']()).toBeNull();
    expect(component['finished']()).toBe(false);
  });

  it('דפדפן שחוסם אחסון לא מפיל את המשחק', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });

    expect(() => component['open']('math')).not.toThrow();
    component['start']();
    answerMath(true);
    expect(() => vi.advanceTimersByTime(60_000)).not.toThrow();
    expect(component['finished']()).toBe(true);

    vi.restoreAllMocks();
  });

  it('כותרת המסך היא שם המשחק', () => {
    component['open']('reading');
    expect(component['gameTitle']()).toBe('הבנת הנקרא');
  });
});
