import { describe, expect, it } from 'vitest';
import { READING_PASSAGES, WORD_PAIRS } from './games.content';
import {
  nextEnglishQuestion,
  nextMathQuestion,
  nextPassage,
  passageCount,
  shuffle,
  wordCount,
} from './games.engine';
import { Difficulty } from './games.models';

const LEVELS: Difficulty[] = ['easy', 'medium', 'hard'];

/** כל שאלה אקראית, ולכן כל כלל נבדק על מאות שאלות ולא על אחת. */
const ROUNDS = 500;

const evaluate = (text: string): number => {
  const [a, op, b] = text.split(' ');
  const [x, y] = [Number(a), Number(b)];
  switch (op) {
    case '+':
      return x + y;
    case '-':
      return x - y;
    case '×':
      return x * y;
    case ':':
      return x / y;
    default:
      throw new Error(`unknown operator in "${text}"`);
  }
};

/**
 * מנוע המשחקים: מה שתלמידה רואה בכל שאלה. תשובה שגויה בתוך האפשרויות, או תרגיל שאין
 * לו תשובה בכיתה ג' (‎3 − 8‎), שוברים את האמון במשחק כולו.
 */
describe('games engine', () => {
  describe('חשבון', () => {
    it.each(LEVELS)('ברמה %s התשובה נכונה, שלמה ואי-שלילית', (level) => {
      for (let i = 0; i < ROUNDS; i++) {
        const q = nextMathQuestion(level);
        expect(evaluate(q.text)).toBe(q.answer);
        expect(Number.isInteger(q.answer)).toBe(true);
        expect(q.answer).toBeGreaterThanOrEqual(0);
      }
    });

    it.each(LEVELS)('ברמה %s יש ארבע אפשרויות שונות, אי-שליליות, ואחת מהן נכונה', (level) => {
      for (let i = 0; i < ROUNDS; i++) {
        const q = nextMathQuestion(level);
        expect(q.options).toHaveLength(4);
        expect(new Set(q.options).size).toBe(4);
        expect(q.options).toContain(q.answer);
        expect(q.options.every((o) => o >= 0)).toBe(true);
      }
    });

    it('קל: רק חיבור וחיסור; כפל מבינוני; חילוק רק במאתגר', () => {
      const ops = (level: Difficulty) =>
        new Set(Array.from({ length: ROUNDS }, () => nextMathQuestion(level).text.split(' ')[1]));

      expect([...ops('easy')].sort()).toEqual(['+', '-']);
      expect([...ops('medium')].sort()).toEqual(['+', '-', '×']);
      expect([...ops('hard')].sort()).toEqual(['+', '-', ':', '×']);
    });
  });

  describe('אנגלית', () => {
    it.each(LEVELS)('ברמה %s התשובה המסומנת היא התרגום של המילה שהוצגה', (level) => {
      const pool = WORD_PAIRS.filter((w) => w.level === level);
      for (let i = 0; i < ROUNDS; i++) {
        const q = nextEnglishQuestion(level);
        const shown = pool.find((w) => (q.englishToHebrew ? w.english : w.hebrew) === q.prompt)!;
        expect(shown).toBeDefined();
        expect(q.options[q.correctIndex]).toBe(q.englishToHebrew ? shown.hebrew : shown.english);
        expect(q.options).toHaveLength(4);
        expect(new Set(q.options).size).toBe(4);
      }
    });

    it('שני הכיוונים מופיעים', () => {
      const directions = new Set(
        Array.from({ length: 100 }, () => nextEnglishQuestion('easy').englishToHebrew),
      );
      expect(directions).toEqual(new Set([true, false]));
    });
  });

  describe('הבנת הנקרא', () => {
    it.each(LEVELS)('ברמה %s נבחר קטע מאותה רמה, ולא זה שהיה עכשיו', (level) => {
      const titles = READING_PASSAGES.filter((p) => p.level === level).map((p) => p.title);
      for (let i = 0; i < 50; i++) {
        const passage = nextPassage(level, titles[0]);
        expect(passage.level).toBe(level);
        if (titles.length > 1) expect(passage.title).not.toBe(titles[0]);
      }
    });
  });

  describe('התוכן עצמו', () => {
    it.each(LEVELS)('ברמה %s יש מספיק מילים לארבע אפשרויות, ולפחות קטע אחד', (level) => {
      expect(wordCount(level)).toBeGreaterThanOrEqual(4);
      expect(passageCount(level)).toBeGreaterThanOrEqual(1);
    });

    it('אין מילה שמופיעה פעמיים באותה רמה — אחרת שתי אפשרויות נכונות', () => {
      for (const level of LEVELS) {
        const pool = WORD_PAIRS.filter((w) => w.level === level);
        expect(new Set(pool.map((w) => w.english)).size).toBe(pool.length);
        expect(new Set(pool.map((w) => w.hebrew)).size).toBe(pool.length);
      }
    });

    it('לכל שאלה בהבנת הנקרא יש תשובה נכונה בתוך האפשרויות', () => {
      for (const passage of READING_PASSAGES) {
        expect(passage.questions.length).toBeGreaterThan(0);
        for (const q of passage.questions) {
          expect(q.options.length).toBeGreaterThanOrEqual(2);
          expect(q.correctIndex).toBeGreaterThanOrEqual(0);
          expect(q.correctIndex).toBeLessThan(q.options.length);
        }
      }
    });
  });

  it('ערבוב שומר על כל האיברים ולא משנה את המקור', () => {
    const items = [1, 2, 3, 4, 5, 6];
    const shuffled = shuffle(items);
    expect([...shuffled].sort()).toEqual(items);
    expect(items).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
