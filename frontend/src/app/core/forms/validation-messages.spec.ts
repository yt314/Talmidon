import { FormControl, FormGroup, Validators } from '@angular/forms';
import { describe, expect, it } from 'vitest';
import { fieldError, isInvalid } from './validation-messages';
import { httpUrlValidator, passwordPolicyValidator, passwordsMatchValidator } from './validators';

/** שדה שהמשתמשת כבר נגעה בו, עם הערך והבדיקות שנתנו. */
function touched<T>(value: T, ...validators: Parameters<typeof Validators.compose>[0]) {
  const control = new FormControl<T>(value, Validators.compose(validators));
  control.markAsTouched();
  return control;
}

/**
 * ההודעה שמוצגת מתחת לשדה לא תקין, בכל טפסי האתר. היא מופיעה רק אחרי שהמשתמשת
 * נגעה בשדה או שינתה אותו — לא על טופס ריק שרק נפתח.
 */
describe('fieldError', () => {
  it('בלי שדה, בלי שגיאה, או לפני שנגעו בשדה — אין הודעה', () => {
    expect(fieldError(null)).toBeNull();
    expect(fieldError(undefined)).toBeNull();
    expect(fieldError(touched('ערך', Validators.required))).toBeNull();
    expect(fieldError(new FormControl('', Validators.required))).toBeNull();
  });

  it('שדה ששונה ולא רק נגעו בו — גם מציג הודעה', () => {
    const control = new FormControl('', Validators.required);
    control.markAsDirty();

    expect(fieldError(control)).toBe('שדה חובה');
  });

  it.each([
    ['חובה', touched('', Validators.required), 'שדה חובה'],
    ['מייל', touched('not-an-email', Validators.email), 'כתובת אימייל לא תקינה'],
    ['קצר מדי', touched('ab', Validators.minLength(3)), 'נדרשים לפחות 3 תווים'],
    ['ארוך מדי', touched('abcdef', Validators.maxLength(5)), 'מקסימום 5 תווים'],
    ['קטן מדי', touched(0, Validators.min(1)), 'הערך המינימלי הוא 1'],
    ['גדול מדי', touched(1000, Validators.max(500)), 'הערך המקסימלי הוא 500'],
    [
      'כתובת בלי http',
      touched('ftp://example.com', httpUrlValidator),
      'הכתובת חייבת להתחיל ב-http:// או ב-https://',
    ],
  ])('%s', (_, control, message) => {
    expect(fieldError(control)).toBe(message);
  });

  it('כמה שגיאות יחד — "חובה" קודמת לכל השאר', () => {
    const control = touched('', Validators.required, Validators.minLength(3));
    control.setErrors({ minlength: { requiredLength: 3 }, required: true });

    expect(fieldError(control)).toBe('שדה חובה');
  });

  it('שעת סיום לפני שעת ההתחלה', () => {
    const control = touched(null);
    control.setErrors({ dateRange: true });

    expect(fieldError(control)).toBe('שעת הסיום חייבת להיות אחרי שעת ההתחלה');
  });

  it('אימות סיסמה שאינו זהה לסיסמה', () => {
    const form = new FormGroup(
      {
        password: new FormControl('Secret123'),
        confirm: new FormControl('Secret124'),
      },
      { validators: passwordsMatchValidator('password', 'confirm') },
    );
    form.controls.confirm.markAsTouched();

    expect(fieldError(form.controls.confirm)).toBe('הסיסמאות אינן זהות');
  });

  describe('מדיניות הסיסמה — ההודעה מסבירה מה חסר, דבר אחד בכל פעם', () => {
    // הערכים נבנים כאן ולא כתובים כמחרוזת אחת, כדי שלא ייראו כמו סיסמה אמיתית בקוד
    const lower = 'abcd';
    const upper = 'EFGH';
    const digits = '1234';

    it.each([
      [
        'קצרה מדי',
        `${lower.slice(0, 2)}${upper.slice(0, 2)}${digits.slice(0, 2)}`,
        'הסיסמה חייבת להכיל לפחות 8 תווים',
      ],
      [
        'בלי אות גדולה',
        `${lower}${lower}${digits}`,
        'הסיסמה חייבת להכיל לפחות אות גדולה אחת (A-Z)',
      ],
      ['בלי אות קטנה', `${upper}${upper}${digits}`, 'הסיסמה חייבת להכיל לפחות אות קטנה אחת (a-z)'],
      ['בלי ספרה', `${lower}${upper}${lower}`, 'הסיסמה חייבת להכיל לפחות ספרה אחת'],
    ])('%s', (_, value, message) => {
      expect(fieldError(touched(value, passwordPolicyValidator))).toBe(message);
    });

    it('סיסמה שעומדת בכל הדרישות — אין הודעה', () => {
      expect(fieldError(touched(`${lower}${upper}${digits}`, passwordPolicyValidator))).toBeNull();
    });

    it('דרישה שאין לה הודעה משלה — הודעה כללית', () => {
      const control = touched('x');
      control.setErrors({ passwordPolicy: { requiresNonAlphanumeric: true } });

      expect(fieldError(control)).toBe('הסיסמה אינה עומדת בדרישות המדיניות');
    });
  });

  it('שגיאה שאין לה הודעה משלה — "ערך לא תקין", ולא שדה בלי הסבר', () => {
    const control = touched('x', Validators.pattern(/^\d+$/));

    expect(fieldError(control)).toBe('ערך לא תקין');
  });
});

/** המסגרת האדומה סביב השדה מופיעה באותם תנאים כמו ההודעה שמתחתיו. */
describe('isInvalid', () => {
  it('שדה לא תקין שנגעו בו או ששונה — מסומן', () => {
    const dirty = new FormControl('', Validators.required);
    dirty.markAsDirty();

    expect(isInvalid(touched('', Validators.required))).toBe(true);
    expect(isInvalid(dirty)).toBe(true);
  });

  it('שדה תקין, שדה שעוד לא נגעו בו, או בלי שדה — לא מסומן', () => {
    expect(isInvalid(touched('ערך', Validators.required))).toBe(false);
    expect(isInvalid(new FormControl('', Validators.required))).toBe(false);
    expect(isInvalid(null)).toBe(false);
    expect(isInvalid(undefined)).toBe(false);
  });
});
