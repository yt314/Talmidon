import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ThemeService } from './theme.service';

const STORAGE_KEY = 'talmidon.theme';

/** matchMedia שאפשר לשנות את תוצאתו ולהפעיל את מאזין ה-change שלו. */
function stubSystemTheme(dark: boolean) {
  let listener: (() => void) | undefined;
  const media = {
    matches: dark,
    addEventListener: vi.fn((_type: string, fn: () => void) => (listener = fn)),
  };
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn(() => media),
  });
  return {
    change(nowDark: boolean) {
      media.matches = nowDark;
      listener?.();
    },
  };
}

const htmlIsDark = () => document.documentElement.classList.contains('app-dark');

describe('ThemeService', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('app-dark');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    document.documentElement.classList.remove('app-dark');
  });

  function create(): ThemeService {
    return TestBed.inject(ThemeService);
  }

  it('כשלא נבחר דבר, עוקב אחרי מערכת ההפעלה', () => {
    stubSystemTheme(true);
    const service = create();

    expect(service.mode()).toBe('system');
    expect(service.isDark()).toBe(true);
    expect(htmlIsDark()).toBe(true);
  });

  it('נפתח בהיר כשהמערכת בהירה', () => {
    stubSystemTheme(false);
    const service = create();

    expect(service.isDark()).toBe(false);
    expect(htmlIsDark()).toBe(false);
  });

  it('בחירה שנשמרה גוברת על הגדרת המערכת', () => {
    stubSystemTheme(true);
    localStorage.setItem(STORAGE_KEY, 'light');
    const service = create();

    expect(service.mode()).toBe('light');
    expect(service.isDark()).toBe(false);
  });

  it('ערך שמור לא מוכר נדחה', () => {
    stubSystemTheme(false);
    localStorage.setItem(STORAGE_KEY, 'sepia');

    expect(create().mode()).toBe('system');
  });

  it('כשאי אפשר לקרוא את האחסון, עוקב אחרי המערכת', () => {
    stubSystemTheme(true);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const service = create();

    expect(service.mode()).toBe('system');
    expect(service.isDark()).toBe(true);
  });

  it('בחירה ידנית נשמרת ומוחלת', () => {
    stubSystemTheme(false);
    const service = create();

    service.set('dark');

    expect(service.mode()).toBe('dark');
    expect(service.isDark()).toBe(true);
    expect(htmlIsDark()).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).toBe('dark');
  });

  it('חזרה להגדרת המערכת מוחקת את הבחירה השמורה', () => {
    stubSystemTheme(false);
    localStorage.setItem(STORAGE_KEY, 'dark');
    const service = create();

    service.set('system');

    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(service.isDark()).toBe(false);
    expect(htmlIsDark()).toBe(false);
  });

  it('גם כשהאחסון חסום, הבחירה מוחלת', () => {
    stubSystemTheme(false);
    const service = create();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    service.set('dark');

    expect(service.isDark()).toBe(true);
    expect(htmlIsDark()).toBe(true);
  });

  it('המתג עובר בין בהיר לכהה לפי מה שמוצג עכשיו', () => {
    stubSystemTheme(true);
    const service = create();

    service.toggle();
    expect(service.mode()).toBe('light');
    expect(htmlIsDark()).toBe(false);

    service.toggle();
    expect(service.mode()).toBe('dark');
    expect(htmlIsDark()).toBe(true);
  });

  it('במצב "מערכת", שינוי במערכת מתעדכן מיד', () => {
    const system = stubSystemTheme(false);
    const service = create();

    system.change(true);

    expect(service.isDark()).toBe(true);
    expect(htmlIsDark()).toBe(true);
  });

  it('אחרי בחירה ידנית, שינוי במערכת אינו משפיע', () => {
    const system = stubSystemTheme(false);
    const service = create();
    service.set('light');

    system.change(true);

    expect(service.isDark()).toBe(false);
    expect(htmlIsDark()).toBe(false);
  });
});
