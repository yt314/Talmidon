import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import { IDLE_LIMIT_MS, IDLE_WARNING_MS } from './idle';
import { IdleLogoutService } from './idle-logout.service';

const LAST_ACTIVITY_KEY = 'talmidon_last_activity';
const MINUTE = 60_000;

/**
 * ההתנתקות האוטומטית: מסך שנשאר פתוח בלי נגיעה נסגר אחרי חצי שעה, עם אזהרה דקה קודם.
 * השעון מזויף, כך שחצי שעה עוברת ברגע, והטיימרים של השירות רצים כמו בדפדפן.
 */
describe('IdleLogoutService', () => {
  let signedIn: ReturnType<typeof signal<boolean>>;
  let logout: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.spyOn>;
  let service: IdleLogoutService;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
    localStorage.clear();

    signedIn = signal(true);
    logout = vi.fn(() => signedIn.set(false));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { isAuthenticated: signedIn, logout } },
      ],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    service = TestBed.inject(IdleLogoutService);
    TestBed.tick();
  });

  afterEach(() => {
    signedIn.set(false);
    TestBed.tick();
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
  });

  const idleFor = (ms: number) => vi.advanceTimersByTime(ms);
  const press = () => document.dispatchEvent(new KeyboardEvent('keydown'));
  const lastActivity = () => Number(localStorage.getItem(LAST_ACTIVITY_KEY));

  const setVisibility = (state: DocumentVisibilityState) => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
    document.dispatchEvent(new Event('visibilitychange'));
  };

  it('מתחילה לספור מרגע ההתחברות', () => {
    expect(lastActivity()).toBe(Date.now());
    expect(service.warning()).toBe(false);
  });

  it('אחרי חצי שעה בלי נגיעה מתנתקים, ועוברים למסך ההתחברות עם הסבר', () => {
    idleFor(IDLE_LIMIT_MS);

    expect(logout).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { timeout: 1 } });
    expect(service.warning()).toBe(false);
  });

  it('דקה לפני ההתנתקות מופיעה אזהרה, והספירה לאחור יורדת כל שנייה', () => {
    idleFor(IDLE_LIMIT_MS - IDLE_WARNING_MS);

    expect(service.warning()).toBe(true);
    expect(service.secondsLeft()).toBe(60);
    expect(logout).not.toHaveBeenCalled();

    idleFor(1_000);
    expect(service.secondsLeft()).toBe(59);
  });

  it('לפני האזהרה — שקט', () => {
    idleFor(IDLE_LIMIT_MS - IDLE_WARNING_MS - 10_000);

    expect(service.warning()).toBe(false);
    expect(logout).not.toHaveBeenCalled();
  });

  it('"אני כאן" סוגר את האזהרה ומתחיל את חצי השעה מחדש', () => {
    idleFor(IDLE_LIMIT_MS - 30_000);
    expect(service.warning()).toBe(true);

    service.keepAlive();
    expect(service.warning()).toBe(false);

    idleFor(IDLE_LIMIT_MS - IDLE_WARNING_MS - 10_000);
    expect(service.warning()).toBe(false);
    expect(logout).not.toHaveBeenCalled();
  });

  it('הקלדה היא פעילות: מי שעובדת לא מתנתקת', () => {
    idleFor(20 * MINUTE);
    press();
    idleFor(20 * MINUTE);

    expect(logout).not.toHaveBeenCalled();
    expect(service.warning()).toBe(false);
  });

  it('גם לחיצה וגלילה הן פעילות', () => {
    idleFor(20 * MINUTE);
    document.dispatchEvent(new Event('pointerdown'));
    expect(lastActivity()).toBe(Date.now());

    idleFor(20 * MINUTE);
    document.dispatchEvent(new Event('scroll'));
    expect(lastActivity()).toBe(Date.now());
  });

  it('לא כותבת לאחסון על כל לחיצה — לכל היותר פעם בעשר שניות', () => {
    idleFor(MINUTE);
    press();
    const written = lastActivity();

    idleFor(5_000);
    press();
    expect(lastActivity()).toBe(written);

    idleFor(5_000);
    press();
    expect(lastActivity()).toBe(Date.now());
  });

  it('עבודה בלשונית אחרת מונעת ניתוק גם בזו — השעון משותף', () => {
    idleFor(25 * MINUTE);
    // לשונית אחרת כותבת לאותו מפתח, כמו שהשירות שלה היה עושה
    localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
    idleFor(25 * MINUTE);

    expect(logout).not.toHaveBeenCalled();
  });

  it('מחשב שהתעורר משינה מנתק מיד כשחוזרים ללשונית, בלי לחכות לטיימר', () => {
    // בשינה הטיימרים קפואים, אבל השעון ממשיך
    vi.setSystemTime(Date.now() + IDLE_LIMIT_MS + MINUTE);
    setVisibility('visible');

    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('מעבר ללשונית אחרת לא נחשב פעילות ולא מפעיל בדיקה', () => {
    vi.setSystemTime(Date.now() + IDLE_LIMIT_MS + MINUTE);
    setVisibility('hidden');

    expect(logout).not.toHaveBeenCalled();
  });

  it('אחרי התנתקות רגילה השירות נעצר, ולא מנתק שוב חצי שעה אחר כך', () => {
    signedIn.set(false);
    TestBed.tick();
    idleFor(2 * IDLE_LIMIT_MS);
    press();

    expect(logout).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('התחברות מחדש מתחילה חצי שעה חדשה', () => {
    signedIn.set(false);
    TestBed.tick();
    idleFor(2 * IDLE_LIMIT_MS);

    signedIn.set(true);
    TestBed.tick();
    expect(lastActivity()).toBe(Date.now());

    idleFor(IDLE_LIMIT_MS - IDLE_WARNING_MS - 10_000);
    expect(logout).not.toHaveBeenCalled();
  });

  it('ערך פגום באחסון לא מנתק מיד — נחשב כפעילות של עכשיו', () => {
    localStorage.setItem(LAST_ACTIVITY_KEY, 'not-a-number');
    idleFor(10_000);

    expect(logout).not.toHaveBeenCalled();
    expect(service.warning()).toBe(false);
  });

  it('דפדפן שחוסם אחסון לא מפיל את המסך', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });

    expect(() => service.keepAlive()).not.toThrow();
    expect(() => idleFor(MINUTE)).not.toThrow();
    expect(logout).not.toHaveBeenCalled();
  });
});
