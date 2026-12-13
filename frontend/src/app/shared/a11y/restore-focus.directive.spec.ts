import { Component, DebugElement, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { vi } from 'vitest';
import { DialogFocusHistory, RestoreFocusOnCloseDirective } from './restore-focus.directive';

/** p-dialog מדומה: רק התגית והאירועים, בלי PrimeNG. */
@Component({
  imports: [RestoreFocusOnCloseDirective],
  template: `
    <button id="open">פתיחה</button>
    <button id="other">אחר</button>
    @if (showTrigger()) {
      <button id="removable">מחיקה</button>
    }
    <p-dialog>
      <input id="inside" />
    </p-dialog>
  `,
})
class HostComponent {
  readonly showTrigger = signal(true);
}

describe('RestoreFocusOnCloseDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let dialog: DebugElement;

  const el = (id: string) => fixture.nativeElement.querySelector(`#${id}`) as HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    dialog = fixture.debugElement.query(By.css('p-dialog'));
  });

  afterEach(() => {
    vi.useRealTimers();
    fixture.nativeElement.remove();
  });

  /** הדפדפן מעביר את המיקוד לתוך הדיאלוג כשהוא נפתח. */
  function open(from: string): void {
    el(from).focus();
    dialog.triggerEventHandler('onShow');
    el('inside').focus();
  }

  /** סגירה: המיקוד נופל ל-body, והדיאלוג מודיע שנסגר. */
  function close(): void {
    el('inside').blur();
    dialog.triggerEventHandler('onHide');
  }

  it('המיקוד חוזר לכפתור שפתח את הדיאלוג', () => {
    open('open');
    close();

    expect(document.activeElement).toBe(document.body);
    vi.runAllTimers();
    expect(document.activeElement).toBe(el('open'));
  });

  it('אם המיקוד כבר עבר למקום אחר, הוא נשאר שם', () => {
    open('open');
    close();
    el('other').focus();

    vi.runAllTimers();

    expect(document.activeElement).toBe(el('other'));
  });

  it('אם הכפתור שפתח כבר אינו קיים, לא קורה דבר', () => {
    open('removable');
    fixture.componentInstance.showTrigger.set(false);
    fixture.detectChanges();
    close();

    vi.runAllTimers();

    expect(document.activeElement).toBe(document.body);
  });

  it('סגירה בלי פתיחה לפניה אינה מזיזה את המיקוד', () => {
    el('open').focus();
    el('open').blur();
    dialog.triggerEventHandler('onHide');

    vi.runAllTimers();

    expect(document.activeElement).toBe(document.body);
  });

  it('המיקוד מוחזר פעם אחת בלבד לכל פתיחה', () => {
    open('open');
    close();
    vi.runAllTimers();
    el('other').focus();
    el('other').blur();

    dialog.triggerEventHandler('onHide');
    vi.runAllTimers();

    expect(document.activeElement).toBe(document.body);
  });
});

describe('DialogFocusHistory', () => {
  let history: DialogFocusHistory;
  let container: HTMLElement;
  let buttons: HTMLButtonElement[];

  beforeEach(() => {
    history = TestBed.inject(DialogFocusHistory);
    history.start();
    container = document.createElement('div');
    container.innerHTML = '<input id="in-dialog" />';
    buttons = Array.from({ length: 7 }, (_, i) => {
      const b = document.createElement('button');
      b.textContent = `b${i}`;
      return b;
    });
    document.body.append(container, ...buttons);
  });

  afterEach(() => {
    container.remove();
    buttons.forEach((b) => b.remove());
  });

  it('מדלג על מה שהיה ממוקד בתוך הדיאלוג', () => {
    buttons[0].focus();
    (container.querySelector('#in-dialog') as HTMLElement).focus();

    expect(history.lastOutside(container)).toBe(buttons[0]);
  });

  it('מדלג על רכיבים שכבר הוסרו מהדף', () => {
    buttons[0].focus();
    buttons[1].focus();
    buttons[1].remove();

    expect(history.lastOutside(container)).toBe(buttons[0]);
  });

  it('זוכר רק את חמשת האחרונים', () => {
    buttons.slice(0, 6).forEach((b) => b.focus());
    // b0 נדחק מההיסטוריה; כל השאר הוסרו מהדף
    buttons.slice(1, 6).forEach((b) => b.remove());

    expect(history.lastOutside(container)).toBeNull();
  });

  it('מאזין פעם אחת, כמה דיאלוגים שיבקשו', () => {
    const spy = vi.spyOn(document, 'addEventListener');

    history.start();
    history.start();

    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
