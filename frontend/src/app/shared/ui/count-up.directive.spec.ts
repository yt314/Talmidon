import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMatchMedia } from '../../../testing/match-media';
import { CountUpDirective } from './count-up.directive';

@Component({
  imports: [CountUpDirective],
  template: `<span [appCountUp]="value()" [prefix]="prefix" [durationMs]="1000"></span>`,
})
class Host {
  readonly value = signal<number | null>(null);
  prefix = '';
}

/** המונים בדף הנחיתה: מתגלגלים מאפס לערכם, ומוצגים מיד למי שביקש פחות תנועה. */
describe('CountUpDirective', () => {
  let frames: FrameRequestCallback[];

  function render(value: number | null, prefix = '') {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.prefix = prefix;
    fixture.componentInstance.value.set(value);
    detectChanges(fixture);
    const span = fixture.nativeElement.querySelector('span') as HTMLElement;
    return {
      fixture,
      text: () => span.textContent,
      set: (next: number | null) => {
        fixture.componentInstance.value.set(next);
        detectChanges(fixture);
      },
    };
  }

  /**
   * גם Angular עצמה מבקשת פריימים כדי לתזמן רינדור. מנקים אותם לפני הרינדור, כך
   * שבתור נשארים רק הפריימים של המונה.
   */
  function detectChanges(fixture: { detectChanges(): void }): void {
    frames = [];
    vi.mocked(window.requestAnimationFrame).mockClear();
    fixture.detectChanges();
  }

  /** מריץ את הפריים הבא שהתבקש, כאילו עברו ms מתחילת האנימציה. */
  const frameAt = (ms: number) => frames.shift()!(ms);

  beforeEach(() => {
    frames = [];
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => frames.push(cb));
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('בלי ערך עדיין — מקף, לא אפס', () => {
    stubMatchMedia();
    const { text } = render(null);

    expect(text()).toBe('—');
  });

  it('מתגלגל מאפס לערך, מהר בהתחלה, ונעצר בדיוק עליו', () => {
    stubMatchMedia();
    const { text } = render(1000);

    frameAt(0);
    expect(text()).toBe('0');

    frameAt(500);
    // ease-out: בחצי הזמן כבר הרבה יותר מחצי הדרך
    expect(Number(text()!.replace(/\D/g, ''))).toBeGreaterThan(500);

    frameAt(1000);
    expect(text()).toBe((1000).toLocaleString('he-IL'));
    expect(frames).toHaveLength(0);
  });

  it('עם קידומת — למשל ₪ לפני המחיר', () => {
    stubMatchMedia(true);
    const { text } = render(120, '₪');

    expect(text()).toBe('₪120');
  });

  it('מי שביקש פחות תנועה — הערך מוצג מיד, בלי אנימציה', () => {
    stubMatchMedia(true);
    const { text } = render(42);

    expect(text()).toBe('42');
    expect(window.requestAnimationFrame).not.toHaveBeenCalled();
  });

  it('ערך חדש באמצע אנימציה — הריצה הקודמת מבוטלת, והמונה מגיע ליעד החדש', () => {
    stubMatchMedia();
    const { text, set } = render(10);
    frameAt(0);

    set(20);
    frameAt(1000);

    expect(window.cancelAnimationFrame).toHaveBeenCalled();
    expect(text()).toBe('20');
  });

  it('ביציאה מהמסך — הפריים הבא מבוטל', () => {
    stubMatchMedia();
    const { fixture } = render(10);
    vi.mocked(window.cancelAnimationFrame).mockClear();

    fixture.destroy();

    expect(window.cancelAnimationFrame).toHaveBeenCalled();
  });
});
